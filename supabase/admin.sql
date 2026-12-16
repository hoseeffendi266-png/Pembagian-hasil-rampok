-- ============================================================================
-- admin.sql  (jalankan SETELAH schema, treasury, roles, tasks, vault, payout, reset; aman diulang)
-- Menggabungkan role SECRETARY dan TREASURER menjadi satu role ADMIN pada database yang sudah berjalan.
-- Role sekarang: owner, admin, member (viewer = akun baca-saja lama, tidak diubah).
--
-- Tidak ada akun, heist, transaksi, saldo, atau stok yang dihapus atau diubah. Hanya:
--   1. kolom profiles.role: secretary/treasurer -> admin
--   2. tabel role_permissions: baris admin = gabungan hak Secretary + Treasurer (+ TASK_MANAGE), baris lama dihapus
--   3. constraint role, indeks "satu sekretaris aktif" dibuang
--   4. fungsi kelola task memakai TASK_MANAGE (sebelumnya khusus Owner)
--   5. teks pesan fungsi: "Bendahara"/"Sekretaris" -> "Admin"
-- Seluruhnya SATU pernyataan (satu blok DO): atomik di mana pun dijalankan, termasuk SQL Editor Supabase.
-- Tidak memakai begin/commit atau tabel sementara; tidak bergantung pada sesi/koneksi yang sama antar pernyataan.
-- Pemeriksaan di akhir membatalkan (rollback) semuanya bila ada yang janggal.
-- JALANKAN SELURUH FILE SEKALIGUS (Ctrl+A lalu Run). Menjalankan sebagian saja tidak aman.
-- ============================================================================
do $mig$
declare b record; n bigint; bad text; r record;
begin
  -- Kondisi awal yang harus sama persis setelah migrasi
  select
    (select count(*) from public.profiles) profiles_n,
    (select count(role) from public.profiles) with_role_n,
    (select md5(coalesce(string_agg(id::text||'|'||coalesce(name,'')||'|'||status, ',' order by id), '')) from public.profiles) profiles_fp,
    (select count(*) from auth.users) auth_n,
    (select count(*) from public.heists) heists_n,
    (select count(*) from public.personal_balance_ledger) ledger_n,
    (select coalesce(sum(balance),0) from public.personal_balance_accounts) balance_sum,
    (select count(*) from public.t_ledger) kas_n,
    (select count(*) from public.inventory_stock_ledger) stock_n,
    (select count(*) from public.vault_transactions) vault_n
  into b;

  -- 1. Hak akses admin = gabungan hak Secretary dan Treasurer yang sudah ada di database ------------------------
  -- (PERSONAL_BALANCE_CORRECT tetap khusus Owner: koreksi saldo bukan tugas operasional.)
  insert into public.role_permissions(role,permission)
    select distinct 'admin', permission from public.role_permissions
    where role in('secretary','treasurer') and permission<>'PERSONAL_BALANCE_CORRECT'
  on conflict do nothing;
  -- Daftar lengkap (sama dengan src/lib/permissions.ts; dicek oleh `npm test`) agar hasilnya pasti utuh di database mana pun
  -- ADMIN-PERMISSIONS-BEGIN
  insert into public.role_permissions(role,permission)
    select 'admin', p from unnest(array[
      'HEIST_READ','HEIST_CREATE','HEIST_UPDATE','HEIST_DELETE','HEIST_DISTRIBUTION_UPDATE',
      'PERSONAL_BALANCE_ALLOCATION','PERSONAL_BALANCE_READ','OWN_PROFILE_READ',
      'TREASURY_READ','TREASURY_DEPOSIT_CREATE','TREASURY_LAUNDER_CONFIRM','TREASURY_PURCHASE','TREASURY_CORRECT',
      'INVENTORY_READ','INVENTORY_UPDATE','INVENTORY_REQUEST_APPROVE','INVENTORY_REQUEST_REJECT',
      'WITHDRAWAL_REVIEW','WITHDRAWAL_APPROVE','WITHDRAWAL_REJECT','WITHDRAWAL_PAY','WITHDRAWAL_MANUAL',
      'WEEKLY_PAYOUT_READ','WEEKLY_PAYOUT_PAY','TASK_MANAGE'
    ]) p
  on conflict do nothing;
  -- ADMIN-PERMISSIONS-END
  delete from public.role_permissions where role in('secretary','treasurer');

  -- 2. Role akun: migrasi, lalu constraint baru ---------------------------------------------------------------
  alter table public.profiles drop constraint if exists profiles_role_check;
  update public.profiles set role='admin' where role in('secretary','treasurer');
  alter table public.profiles add constraint profiles_role_check check(role in('owner','admin','member','viewer'));
  drop index if exists public.one_secretary;   -- dulu: hanya satu Admin aktif. Admin boleh lebih dari satu.


  -- 3. Kelola task / tipe barang: Admin boleh (Owner tetap lewat FULL_ACCESS) ----------------------------------
  execute $f$
    create or replace function public.task_save(p_task text, p_needs jsonb) returns void language plpgsql security definer set search_path=public as $$
    begin
      if not has_perm('TASK_MANAGE') then raise exception 'Tidak berwenang'; end if;
      if p_needs='{}' or exists(select 1 from jsonb_each_text(p_needs) e where e.value !~ '^[1-9][0-9]{0,2}$' or not exists(select 1 from inventory_items where name=e.key))
        then raise exception 'Nama barang atau jumlah tidak valid'; end if;
      update heist_tasks set needs=p_needs where name=p_task;
      insert into audit_log(action,target,detail) values('stok task ubah',p_task,p_needs);
    end $$ $f$;
  execute $f$
    create or replace function public.item_returnable(p_item text, p_on boolean) returns void language plpgsql security definer set search_path=public as $$
    begin
      if not has_perm('TASK_MANAGE') then raise exception 'Tidak berwenang'; end if;
      update inventory_items set returnable=p_on where name=p_item;
      insert into audit_log(action,target,detail) values('stok tipe',p_item,jsonb_build_object('returnable',p_on));
    end $$ $f$;

  -- 4. Teks pesan ("Ambil dari Bendahara", dst.) -> "Admin". Hanya mengganti kata di fungsi yang memuatnya;
  --    izin eksekusi dan logika tidak berubah. Riwayat notifikasi lama tidak disentuh.
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.prokind='f' and p.prosrc ~ '(Bendahara|Sekretaris)'
  loop
    execute regexp_replace(pg_get_functiondef(r.oid), '(Bendahara|Sekretaris)', 'Admin', 'g');
  end loop;

  -- 5. Pemeriksaan akhir. Gagal = seluruh migrasi dibatalkan -------------------------------------------------
  select count(*) into n from public.profiles where role in('secretary','treasurer');
  if n<>0 then raise exception 'Masih ada % akun dengan role lama', n; end if;
  select count(*) into n from public.role_permissions where role in('secretary','treasurer');
  if n<>0 then raise exception 'Masih ada izin role lama'; end if;
  select string_agg(policyname, ', ') into bad from pg_policies
    where schemaname='public' and (coalesce(qual,'') ~ '(secretary|treasurer)' or coalesce(with_check,'') ~ '(secretary|treasurer)');
  if bad is not null then raise exception 'Policy RLS masih membatasi role lama (Admin akan kehilangan akses): %. Jalankan ulang roles.sql lalu admin.sql.', bad; end if;
  select string_agg(p.proname, ', ') into bad from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='public' and p.prokind='f' and p.prosrc ~ '''(secretary|treasurer)''';
  if bad is not null then raise exception 'Fungsi masih memeriksa role lama: %. Jalankan ulang file SQL terbaru.', bad; end if;
  select count(*) into n from public.role_permissions where role='admin';
  if n<25 then raise exception 'Izin admin tidak lengkap (% baris)', n; end if;
  if exists(select 1 from public.role_permissions where role='admin' and permission in('FULL_ACCESS','PERSONAL_BALANCE_CORRECT')) then raise exception 'Admin tidak boleh punya FULL_ACCESS / koreksi saldo'; end if;
  if (select count(*) from public.profiles)<>b.profiles_n or (select count(role) from public.profiles)<>b.with_role_n then raise exception 'Jumlah akun berubah'; end if;
  if (select md5(coalesce(string_agg(id::text||'|'||coalesce(name,'')||'|'||status, ',' order by id), '')) from public.profiles)<>b.profiles_fp then raise exception 'Nama/status akun berubah'; end if;
  if (select count(*) from auth.users)<>b.auth_n then raise exception 'Akun auth berubah'; end if;
  if (select count(*) from public.heists)<>b.heists_n or (select count(*) from public.personal_balance_ledger)<>b.ledger_n
     or (select coalesce(sum(balance),0) from public.personal_balance_accounts)<>b.balance_sum or (select count(*) from public.t_ledger)<>b.kas_n
     or (select count(*) from public.inventory_stock_ledger)<>b.stock_n or (select count(*) from public.vault_transactions)<>b.vault_n
  then raise exception 'Data heist/transaksi/saldo berubah. Dibatalkan.'; end if;
  raise notice 'admin.sql selesai: % akun admin, % izin admin, data heist/transaksi/saldo/stok/vault identik.',
    (select count(*) from public.profiles where role='admin'), (select count(*) from public.role_permissions where role='admin');
end $mig$;
