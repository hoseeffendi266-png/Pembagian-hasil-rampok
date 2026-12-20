-- ============================================================================
-- reset.sql  (jalankan SETELAH schema.sql, treasury.sql, roles.sql, tasks.sql, vault.sql, payout.sql)
-- Reset seluruh DATA OPERASIONAL tanpa menyentuh akun, role, izin, dan katalog.
--
-- FILE INI HANYA MEMBUAT FUNGSI. Tidak ada reset yang berjalan saat file ini dieksekusi
-- (tidak ada reset otomatis saat deploy). Reset baru terjadi bila Owner menekan tombol di menu
-- System Management, yang memanggil ops_reset('RESET DATA').
--
-- Aman diulang. Jalankan lagi bila payout.sql dijalankan ulang (payout.sql menyetel ulang hak eksekusi fungsi).
--
-- DIPERTAHANKAN (tidak pernah disentuh): auth.users, profiles (nama, role, status), invites, role_permissions,
--   t_items (katalog + harga), t_config (pengaturan pencucian), heist_tasks (10 task + kebutuhan alat),
--   vault_items (katalog loot), baris inventory_items (hanya stok yang kembali ke 0),
--   audit_log dan personal_balance_audit_logs (jejak audit), system_state, ops_reset_backups.
-- DIRESET: lihat ops_registry() di bawah (satu-satunya daftar; dicek otomatis oleh `npm test`).
-- ============================================================================

do $$ begin
  if to_regprocedure('public.ops_reset_active()') is null then
    raise exception 'Jalankan payout.sql versi terbaru dulu (fungsi ops_reset_active belum ada).';
  end if;
end $$;

-- 1. Status sistem + backup otomatis ----------------------------------------------------------------
-- reset_epoch berubah setiap reset. Browser yang menyimpan salinan lokal (riwayat heist di localStorage)
-- membandingkannya dan membuang salinan lama, sehingga data lama tidak "hidup kembali" lewat sinkronisasi.
create table if not exists public.system_state(
  id int primary key check(id=1),
  reset_epoch uuid, last_reset_at timestamptz, last_reset_by text);
insert into public.system_state(id) values(1) on conflict do nothing;

-- Salinan penuh data yang dihapus, dibuat di dalam transaksi reset yang sama (tidak ada reset tanpa backup).
create table if not exists public.ops_reset_backups(
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor uuid, actor_name text,
  counts jsonb not null, data jsonb not null);

-- 2. Daftar klasifikasi SEMUA tabel di schema public ------------------------------------------------------
-- cls: reset = isi dihapus | zero = baris tetap, stok dikembalikan ke 0 | keep = tidak disentuh.
-- ord: urutan penghapusan, anak (yang punya foreign key) SEBELUM induknya. Jangan memakai TRUNCATE CASCADE.
-- Label tidak boleh memuat tanda kutip tunggal.
create or replace function public.ops_registry() returns table(ord int, area text, tbl text, label text, cls text) language sql immutable as $$
  select * from (values
    (10,  'Personal Balance', 'weekly_payout_details',       'Pembayaran weekly payout',                                   'reset'),
    (11,  'Personal Balance', 'weekly_payouts',              'Periode weekly payout',                                      'reset'),
    (12,  'Personal Balance', 'withdrawal_payments',         'Pembayaran withdrawal',                                      'reset'),
    (13,  'Personal Balance', 'withdrawal_requests',         'Permintaan withdrawal (member dan manual)',                  'reset'),
    (14,  'Personal Balance', 'personal_balance_ledger',     'Riwayat saldo pribadi (alokasi, withdrawal, payout, koreksi)', 'reset'),
    (15,  'Personal Balance', 'personal_balance_accounts',   'Saldo pribadi member (kembali Rp0)',                         'reset'),
    (20,  'Heist',            'heist_participants',          'Peserta heist yang terhubung ke akun',                       'reset'),
    (21,  'Heist',            'heists',                      'Riwayat heist: peserta, hasil, pembagian uang dan loot, checklist', 'reset'),
    (30,  'Treasury',         't_ledger',                    'Mutasi kas bersama (saldo kas kembali Rp0)',                 'reset'),
    (31,  'Treasury',         't_purchases',                 'Riwayat pembelian alat',                                     'reset'),
    (32,  'Treasury',         't_deposits',                  'Setoran dan transaksi pencucian uang',                       'reset'),
    (40,  'Equipment Inventory', 'inventory_stock_ledger',   'Riwayat barang masuk dan keluar',                            'reset'),
    (41,  'Equipment Inventory', 'inventory_requests',       'Request barang',                                             'reset'),
    (42,  'Equipment Inventory', 'inventory_items',          'Stok perlengkapan (stok jadi 0, katalog barang tetap)',      'zero'),
    (50,  'Heist Vault',      'vault_transactions',          'Mutasi vault (Gold Bar, Painting, Diamonds Box, Dirty Money, Special Metal)', 'reset'),
    (51,  'Heist Vault',      'vault_receipts',              'Penerimaan loot dari heist',                                 'reset'),
    (52,  'Heist Vault',      'vault_adjustments',           'Koreksi vault',                                              'reset'),
    (60,  'Task',             'task_requests',               'Request task dan approval',                                  'reset'),
    (70,  'Notifikasi',       'notifications',               'Notifikasi member',                                          'reset'),
    (100, 'Akun dan keamanan','profiles',                    'Akun, nama, dan role anggota',                               'keep'),
    (101, 'Akun dan keamanan','invites',                     'Kode undangan',                                              'keep'),
    (102, 'Akun dan keamanan','role_permissions',            'Izin setiap role',                                           'keep'),
    (103, 'Akun dan keamanan','user_pins',                   'PIN akun (hash) dan penghitung percobaan',                   'keep'),
    (104, 'Akun dan keamanan','pin_recovery',                'Kode pemulihan PIN',                                         'keep'),
    (105, 'Akun dan keamanan','login_attempts',              'Catatan percobaan login',                                    'keep'),
    (110, 'Katalog',          't_items',                     'Katalog perlengkapan dan harga',                             'keep'),
    (111, 'Katalog',          't_config',                    'Pengaturan pencucian uang',                                  'keep'),
    (112, 'Katalog',          'heist_tasks',                 '10 task heist dan kebutuhan alatnya',                        'keep'),
    (113, 'Katalog',          'vault_items',                 'Katalog loot',                                               'keep'),
    (120, 'Sistem',           'system_state',                'Status sistem dan penanda reset',                            'keep'),
    (121, 'Sistem',           'ops_reset_backups',           'Backup otomatis sebelum reset',                              'keep'),
    (130, 'Audit',            'audit_log',                   'Audit log umum (jejak aksi, termasuk reset ini)',            'keep'),
    (131, 'Audit',            'personal_balance_audit_logs', 'Audit log saldo pribadi',                                    'keep')
  ) v(ord, area, tbl, label, cls) $$;

-- 3. Fungsi bantu -----------------------------------------------------------------------------------------
-- Hanya Owner. Dipakai juga oleh fungsi bantu supaya tetap aman walau hak eksekusinya terbuka.
create or replace function public.ops_guard() returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or my_role() is distinct from 'owner' or not has_perm('FULL_ACCESS') then raise exception 'Khusus Owner'; end if;
end $$;

-- Tabel di schema public yang BELUM ada di ops_registry(). Bila tidak kosong, reset menolak jalan
-- (supaya tabel baru di masa depan tidak diam-diam tertinggal datanya).
create or replace function public.ops_unclassified() returns text[] language sql stable as $$
  select coalesce(array_agg(c.relname::text order by c.relname), '{}'::text[])
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in('r','p') and c.relname::text not in (select tbl from ops_registry()) $$;

create or replace function public.ops_count(p_tbl text) returns bigint language plpgsql security definer set search_path=public as $$
declare n bigint;
begin
  perform ops_guard();
  if not exists(select 1 from ops_registry() where tbl=p_tbl) then raise exception 'Tabel tidak dikenal'; end if;
  execute format('select count(*) from public.%I', p_tbl) into n;
  return n;
end $$;

-- Sidik jari isi tabel (untuk membuktikan tabel yang dipertahankan tidak berubah sedikit pun)
create or replace function public.ops_fingerprint(p_tbl text) returns text language plpgsql security definer set search_path=public as $$
declare v text;
begin
  perform ops_guard();
  if not exists(select 1 from ops_registry() where tbl=p_tbl) then raise exception 'Tabel tidak dikenal'; end if;
  if p_tbl='inventory_items' then   -- stok boleh berubah; katalog barangnya tidak
    select md5(coalesce(string_agg(name, ',' order by name), '')) into v from public.inventory_items;
  else
    execute format('select md5(coalesce(string_agg(to_jsonb(x)::text, '','' order by to_jsonb(x)::text), '''')) from public.%I x', p_tbl) into v;
  end if;
  return v;
end $$;

create or replace function public.ops_summary() returns jsonb language plpgsql security definer set search_path=public as $$
declare kas bigint:=0; sm bigint:=0; sr bigint:=0; st bigint:=0; vt jsonb:='{}'::jsonb;
begin
  perform ops_guard();
  if to_regclass('public.t_ledger') is not null then select coalesce(sum(amount),0) into kas from t_ledger; end if;
  if to_regclass('public.personal_balance_accounts') is not null then select coalesce(sum(balance),0), coalesce(sum(reserved),0) into sm, sr from personal_balance_accounts; end if;
  if to_regclass('public.inventory_items') is not null then select coalesce(sum(stock),0) into st from inventory_items; end if;
  if to_regclass('public.vault_items') is not null and to_regclass('public.vault_transactions') is not null then
    select coalesce(jsonb_object_agg(i.id, coalesce(s.q,0)), '{}'::jsonb) into vt
    from vault_items i left join (select item, sum(delta) q from vault_transactions group by item) s on s.item=i.id;
  end if;
  return jsonb_build_object('kas', kas, 'saldo_member', sm, 'saldo_dicadangkan', sr, 'stok_inventory', st, 'vault', vt);
end $$;

-- 4. Pratinjau: apa yang akan dihapus dan apa yang dipertahankan --------------------------------------------
create or replace function public.ops_preview() returns jsonb language plpgsql security definer set search_path=public as $$
declare r record; t jsonb := '[]'::jsonb;
begin
  perform ops_guard();
  for r in select * from ops_registry() order by ord loop
    if to_regclass('public.'||r.tbl) is null then continue; end if;
    t := t || jsonb_build_array(jsonb_build_object('area', r.area, 'table', r.tbl, 'label', r.label, 'class', r.cls, 'rows', ops_count(r.tbl)));
  end loop;
  return jsonb_build_object('tables', t, 'unclassified', to_jsonb(ops_unclassified()), 'summary', ops_summary(),
    'auth_users', (select count(*) from auth.users), 'last_reset', (select to_jsonb(s) from system_state s where id=1));
end $$;

-- 5. Backup yang bisa diunduh Owner (JSON) -----------------------------------------------------------------
create or replace function public.ops_export() returns jsonb language plpgsql security definer set search_path=public as $$
declare r record; t jsonb := '{}'::jsonb; d jsonb;
begin
  perform ops_guard();
  for r in select * from ops_registry() where cls in('reset','zero') order by ord loop
    if to_regclass('public.'||r.tbl) is null then continue; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', r.tbl) into d;
    t := t || jsonb_build_object(r.tbl, d);
  end loop;
  insert into audit_log(action,target,detail) values('sistem backup','ops',jsonb_build_object('tabel',(select count(*) from jsonb_object_keys(t))));
  return jsonb_build_object('format','bagi-rampokan-ops-backup','version',1,'created_at',now(),'created_by',my_name(),'tables',t);
end $$;

-- 6. RESET -------------------------------------------------------------------------------------------------
-- Satu transaksi: backup -> hapus (anak dulu) -> verifikasi -> audit. Kegagalan apa pun = rollback total.
create or replace function public.ops_reset(p_confirm text) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  r record; n bigint; d jsonb;
  bk uuid := gen_random_uuid(); ep uuid := gen_random_uuid();
  snap jsonb := '{}'::jsonb; cnt jsonb := '{}'::jsonb; kept jsonb := '{}'::jsonb;
  fp_before jsonb := '{}'::jsonb; fp_after jsonb := '{}'::jsonb; leftover jsonb := '{}'::jsonb;
  au_before text; au_after text; au_n bigint; au_n2 bigint;
  unk text[]; locks text;
begin
  perform ops_guard();
  if p_confirm is distinct from 'RESET DATA' then raise exception 'Ketik RESET DATA persis untuk melanjutkan'; end if;
  perform pg_advisory_xact_lock(7002);          -- dua reset tidak bisa berjalan bersamaan
  set local lock_timeout = '15s';               -- gagal rapi (rollback) bila ada transaksi lain yang menahan tabel

  unk := ops_unclassified();
  if coalesce(array_length(unk,1),0)>0 then
    raise exception 'Ada tabel yang belum diklasifikasikan di ops_registry(): %. Reset dibatalkan agar tidak ada data tertinggal.', array_to_string(unk, ', ');
  end if;

  -- cegah penulisan baru selama reset (pembacaan tetap boleh)
  select string_agg(format('public.%I', tbl), ', ' order by tbl) into locks from ops_registry() where cls in('reset','zero') and to_regclass('public.'||tbl) is not null;
  if locks is not null then execute 'lock table '||locks||' in exclusive mode'; end if;

  -- kondisi awal yang harus tetap sama setelah reset
  select md5(coalesce(string_agg(id::text, ',' order by id), '')), count(*) into au_before, au_n from auth.users;
  for r in select tbl from ops_registry() where cls='keep' and tbl not in('system_state','ops_reset_backups','audit_log','personal_balance_audit_logs') and to_regclass('public.'||tbl) is not null loop
    fp_before := fp_before || jsonb_build_object(r.tbl, ops_fingerprint(r.tbl));
  end loop;
  if to_regclass('public.inventory_items') is not null then fp_before := fp_before || jsonb_build_object('inventory_items', ops_fingerprint('inventory_items')); end if;

  -- 1) backup di dalam transaksi yang sama
  for r in select * from ops_registry() where cls in('reset','zero') order by ord loop
    if to_regclass('public.'||r.tbl) is null then continue; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', r.tbl) into d;
    snap := snap || jsonb_build_object(r.tbl, d);
    cnt := cnt || jsonb_build_object(r.tbl, jsonb_array_length(d));
  end loop;
  insert into ops_reset_backups(id,actor,actor_name,counts,data) values(bk, auth.uid(), my_name(), cnt, snap);

  -- 2) hapus. "where true" disengaja: ekstensi pg_safeupdate Supabase menolak DELETE/UPDATE tanpa WHERE.
  perform set_config('app.ops_reset', 'on', true);   -- hanya membuka jalur DELETE di trigger anti-hapus, hanya dalam transaksi ini
  for r in select * from ops_registry() where cls in('reset','zero') order by ord loop
    if to_regclass('public.'||r.tbl) is null then continue; end if;
    if r.cls='zero' then
      if r.tbl<>'inventory_items' then raise exception 'Kelas zero hanya untuk inventory_items'; end if;
      update public.inventory_items set stock=0, total_in=0, total_out=0 where true;
    else
      execute format('delete from public.%I where true', r.tbl);
    end if;
  end loop;
  perform set_config('app.ops_reset', 'off', true);

  -- 3) verifikasi: tidak ada data operasional tersisa
  for r in select * from ops_registry() where cls='reset' order by ord loop
    if to_regclass('public.'||r.tbl) is null then continue; end if;
    execute format('select count(*) from public.%I', r.tbl) into n;
    if n<>0 then leftover := leftover || jsonb_build_object(r.tbl, n); end if;
  end loop;
  if to_regclass('public.inventory_items') is not null then
    select count(*) into n from inventory_items where stock<>0 or total_in<>0 or total_out<>0;
    if n<>0 then leftover := leftover || jsonb_build_object('inventory_items', n); end if;
  end if;
  if leftover<>'{}'::jsonb then raise exception 'Reset dibatalkan, data operasional masih tersisa: %', leftover; end if;

  -- 4) verifikasi: akun, role, katalog, dan pengaturan sama persis seperti sebelumnya
  for r in select tbl from ops_registry() where cls='keep' and tbl not in('system_state','ops_reset_backups','audit_log','personal_balance_audit_logs') and to_regclass('public.'||tbl) is not null loop
    fp_after := fp_after || jsonb_build_object(r.tbl, ops_fingerprint(r.tbl));
    kept := kept || jsonb_build_object(r.tbl, ops_count(r.tbl));
  end loop;
  if to_regclass('public.inventory_items') is not null then
    fp_after := fp_after || jsonb_build_object('inventory_items', ops_fingerprint('inventory_items'));
    kept := kept || jsonb_build_object('inventory_items', ops_count('inventory_items'));
  end if;
  if fp_after<>fp_before then raise exception 'Data yang seharusnya dipertahankan berubah. Reset dibatalkan (rollback).'; end if;
  select md5(coalesce(string_agg(id::text, ',' order by id), '')), count(*) into au_after, au_n2 from auth.users;
  if au_after is distinct from au_before or au_n2<>au_n then raise exception 'Akun berubah. Reset dibatalkan (rollback).'; end if;

  -- 5) penanda reset + audit
  update system_state set reset_epoch=ep, last_reset_at=now(), last_reset_by=my_name() where id=1;
  insert into audit_log(action,target,detail) values('sistem reset data operasional', bk::text,
    jsonb_build_object('backup', bk, 'dihapus', cnt, 'dipertahankan', kept, 'akun_auth', au_n2));
  insert into personal_balance_audit_logs(actor_name,action,reason,detail)
    values(my_name(), 'reset data operasional', 'Reset seluruh data operasional oleh Owner', jsonb_build_object('backup', bk, 'dihapus', cnt));

  return jsonb_build_object('backup_id', bk, 'epoch', ep, 'deleted', cnt, 'preserved', kept, 'auth_users', au_n2);
end $$;

-- 7. RLS + hak akses ---------------------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['system_state','ops_reset_backups'] loop
    execute format('alter table public.%I enable row level security; revoke all on public.%I from anon, authenticated; grant select on public.%I to authenticated', t,t,t);
  end loop;
end $$;
drop policy if exists r on public.system_state;
create policy r on public.system_state for select using(my_role() is not null);
drop policy if exists r on public.ops_reset_backups;
create policy r on public.ops_reset_backups for select using(my_role()='owner');

revoke execute on function public.ops_registry(), public.ops_unclassified(), public.ops_guard(), public.ops_count(text),
  public.ops_fingerprint(text), public.ops_summary(), public.ops_preview(), public.ops_export(), public.ops_reset(text) from public, anon;
revoke execute on function public.ops_registry(), public.ops_unclassified(), public.ops_guard(), public.ops_count(text),
  public.ops_fingerprint(text), public.ops_summary() from authenticated;
grant execute on function public.ops_preview(), public.ops_export(), public.ops_reset(text) to authenticated;
