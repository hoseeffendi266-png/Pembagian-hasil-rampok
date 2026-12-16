-- ============================================================================
-- reset.sql  (jalankan SETELAH roles.sql, cukup sekali; aman diulang)
-- Memasang alat "System Management": backup + reset data operasional, khusus Owner.
-- File ini TIDAK menjalankan reset apa pun. Reset hanya terjadi bila Owner menekan
-- tombol di halaman System Management dan mengetik RESET DATA.
-- ============================================================================

-- 1. Penanda reset (agar perangkat lain ikut membersihkan draf/riwayat lokalnya) ----------------
create table if not exists public.app_state(
  id int primary key default 1 check(id=1),
  reset_epoch bigint not null default 0, reset_at timestamptz, reset_by text);
insert into public.app_state(id) values(1) on conflict do nothing;
alter table public.app_state enable row level security;
revoke all on public.app_state from anon, authenticated;
grant select on public.app_state to authenticated;
drop policy if exists r on public.app_state;
create policy r on public.app_state for select using(my_role() is not null);

-- 2. Daftar tabel: yang direset, yang dinolkan, dan yang dipertahankan ---------------------------
-- delete = hapus semua baris | zero = baris tetap, kolom angka tertentu jadi 0 | keep = tidak disentuh
-- Tabel baru di schema public WAJIB didaftarkan di sini. Selama ada yang belum terdaftar, reset
-- menolak berjalan (agar tidak ada data tersisa dan tidak ada tabel yang terhapus tanpa sengaja).
create table if not exists public.reset_registry(
  table_name text primary key check(table_name ~ '^[a-z_][a-z0-9_]*$'),
  action text not null check(action in('delete','zero','keep')),
  ord int not null default 100,
  zero_columns text[], note text,
  check(action<>'zero' or zero_columns is not null));
alter table public.reset_registry enable row level security;
revoke all on public.reset_registry from anon, authenticated;

create or replace function public.reset_registry_guard() returns trigger language plpgsql as $$
begin
  if new.action in('delete','zero') and new.table_name in
     ('profiles','invites','role_permissions','t_items','t_config','app_state','reset_registry','audit_log','user_roles','users')
  then raise exception 'Tabel % tidak boleh didaftarkan untuk direset', new.table_name; end if;
  return new;
end $$;
drop trigger if exists reset_registry_guard on public.reset_registry;
create trigger reset_registry_guard before insert or update on public.reset_registry for each row execute function public.reset_registry_guard();

insert into public.reset_registry(table_name,action,ord,zero_columns,note) values
 ('notifications','delete',10,null,'Notifikasi member'),
 ('inventory_requests','delete',20,null,'Permintaan pengambilan barang + approval'),
 ('inventory_stock_ledger','delete',30,null,'Riwayat barang masuk/keluar'),
 ('personal_balance_ledger','delete',40,null,'Transaksi saldo pribadi (alokasi, koreksi)'),
 ('personal_balance_accounts','delete',50,null,'Saldo pribadi seluruh member (kembali Rp0)'),
 ('t_ledger','delete',60,null,'Buku kas Treasury (saldo kembali Rp0)'),
 ('t_purchases','delete',70,null,'Pembelian perlengkapan'),
 ('t_deposits','delete',80,null,'Setoran dirty money + pencucian'),
 ('heist_participants','delete',85,null,'Peserta heist yang terhubung ke akun'),
 ('heists','delete',90,null,'Riwayat heist, hasil, pembagian, loot, checklist'),
 ('inventory_items','zero',95,array['stock','total_in','total_out'],'Katalog barang tetap; stok dan total jadi 0'),
 ('profiles','keep',0,null,'AKUN + ROLE'),
 ('invites','keep',0,null,'Kode undangan'),
 ('role_permissions','keep',0,null,'Pengaturan permission'),
 ('t_items','keep',0,null,'Katalog alat + harga'),
 ('t_config','keep',0,null,'Biaya pencucian'),
 ('app_state','keep',0,null,'Penanda reset'),
 ('reset_registry','keep',0,null,'Daftar ini'),
 ('audit_log','keep',0,null,'Jejak audit dipertahankan')
on conflict(table_name) do nothing;

-- audit trigger heist tidak perlu mencatat ratusan baris "heist delete" saat reset
create or replace function public.log_heist() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if coalesce(current_setting('app.resetting', true),'')='1' then return null; end if;
  insert into audit_log(action,target) values('heist '||lower(tg_op), coalesce(new.id,old.id));
  return null;
end $$;

-- 3. Fungsi (semuanya khusus Owner) -------------------------------------------------------------
create or replace function public.reset_unclassified() returns text[] language sql stable security definer set search_path=public as $$
  select coalesce(array_agg(c.relname::text order by c.relname),'{}') from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in('r','p') and not exists(select 1 from reset_registry r where r.table_name=c.relname) $$;

create or replace function public.reset_count(p_table text, p_action text, p_cols text[]) returns bigint language plpgsql stable security definer set search_path=public as $$
declare n bigint; cond text;
begin
  if to_regclass('public.'||quote_ident(p_table)) is null then return null; end if;
  if p_action='zero' then
    select string_agg(format('%I<>0',c),' or ') into cond from unnest(p_cols) c;
    execute format('select count(*) from public.%I where %s',p_table,cond) into n;
  else execute format('select count(*) from public.%I',p_table) into n; end if;
  return n;
end $$;

create or replace function public.reset_preview() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not has_perm('SYSTEM_RESET') then raise exception 'Tidak berwenang'; end if;
  return jsonb_build_object(
    'tables',(select coalesce(jsonb_agg(jsonb_build_object('table',table_name,'action',action,'note',note,
        'exists',to_regclass('public.'||quote_ident(table_name)) is not null,
        'rows',case when action='keep' then (select reset_count(table_name,'delete',null)) else reset_count(table_name,action,zero_columns) end)
        order by case action when 'keep' then 2 else 1 end, ord, table_name),'[]'::jsonb) from reset_registry),
    'unclassified',to_jsonb(reset_unclassified()),
    'accounts',jsonb_build_object('total',(select count(*) from profiles),
        'by_role',(select coalesce(jsonb_object_agg(coalesce(role,'belum ada role'),n),'{}'::jsonb) from (select role,count(*) n from profiles group by role) x)),
    'epoch',(select reset_epoch from app_state where id=1));
end $$;

create or replace function public.reset_export() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare r record; out jsonb:='{}'::jsonb; j jsonb;
begin
  if not has_perm('SYSTEM_RESET') then raise exception 'Tidak berwenang'; end if;
  for r in select table_name from reset_registry where action in('delete','zero') order by ord loop
    if to_regclass('public.'||quote_ident(r.table_name)) is null then continue; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(t)),''[]''::jsonb) from public.%I t',r.table_name) into j;
    out := out || jsonb_build_object(r.table_name,j);
  end loop;
  return jsonb_build_object('app','bagi-rampokan','exported_at',now(),'exported_by',my_name(),'tables',out,
    'accounts',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'role',role,'status',status) order by name),'[]'::jsonb) from profiles));
end $$;

create or replace function public.reset_operational_data(p_confirm text) returns jsonb language plpgsql security definer set search_path=public as $$
declare r record; unk text[]; n bigint; cur bigint; report jsonb:='[]'::jsonb; setcols text;
  acc0 jsonb; items0 jsonb; cfg0 jsonb; perm0 bigint; epoch bigint;
begin
  if not has_perm('SYSTEM_RESET') then raise exception 'Tidak berwenang: hanya Owner'; end if;
  if p_confirm is distinct from 'RESET DATA' then raise exception 'Konfirmasi harus tepat: RESET DATA'; end if;
  perform pg_advisory_xact_lock(7777);
  unk := reset_unclassified();
  if array_length(unk,1) > 0 then
    raise exception 'Reset dibatalkan: tabel % belum diklasifikasikan di reset_registry (daftarkan sebagai delete/zero/keep)', array_to_string(unk,', ');
  end if;
  -- foto kondisi data yang WAJIB tetap sama
  select coalesce(jsonb_agg(to_jsonb(p) order by p.id),'[]') into acc0 from profiles p;
  select coalesce(jsonb_agg(to_jsonb(i) order by i.name),'[]') into items0 from t_items i;
  select coalesce(jsonb_agg(to_jsonb(c)),'[]') into cfg0 from t_config c;
  select count(*) into perm0 from role_permissions;
  perform set_config('app.resetting','1',true);
  for r in select * from reset_registry where action in('delete','zero') order by ord, table_name loop
    if to_regclass('public.'||quote_ident(r.table_name)) is null then
      report := report || jsonb_build_object('table',r.table_name,'status','dilewati (tabel belum ada)'); continue; end if;
    cur := reset_count(r.table_name,r.action,r.zero_columns);
    if r.action='delete' then execute format('delete from public.%I',r.table_name);
    else
      select string_agg(format('%I=0',c),', ') into setcols from unnest(r.zero_columns) c;
      execute format('update public.%I set %s',r.table_name,setcols);
    end if;
    n := reset_count(r.table_name,r.action,r.zero_columns);
    if n<>0 then raise exception 'Verifikasi gagal: % masih berisi % baris/nilai', r.table_name, n; end if;
    report := report || jsonb_build_object('table',r.table_name,'action',r.action,'sebelum',cur,'sesudah',n,'status','bersih');
  end loop;
  -- akun, role, permission, katalog, harga, dan biaya cuci harus identik
  if acc0 is distinct from (select coalesce(jsonb_agg(to_jsonb(p) order by p.id),'[]') from profiles p) then raise exception 'Akun/role berubah: reset dibatalkan'; end if;
  if items0 is distinct from (select coalesce(jsonb_agg(to_jsonb(i) order by i.name),'[]') from t_items i) then raise exception 'Katalog/harga berubah: reset dibatalkan'; end if;
  if cfg0 is distinct from (select coalesce(jsonb_agg(to_jsonb(c)),'[]') from t_config c) then raise exception 'Konfigurasi berubah: reset dibatalkan'; end if;
  if perm0 <> (select count(*) from role_permissions) then raise exception 'Permission berubah: reset dibatalkan'; end if;
  update app_state set reset_epoch=reset_epoch+1, reset_at=now(), reset_by=my_name() where id=1 returning reset_epoch into epoch;
  insert into audit_log(action,target,detail) values('reset data','operasional',
    jsonb_build_object('hasil','berhasil','owner',my_name(),'epoch',epoch,'akun_dipertahankan',jsonb_array_length(acc0),'tabel',report));
  return jsonb_build_object('ok',true,'epoch',epoch,'accounts',jsonb_array_length(acc0),'report',report);
end $$;

-- gagal tidak bisa mencatat dirinya sendiri (transaksi dibatalkan); aplikasi memanggil ini setelahnya
create or replace function public.reset_log_failure(p_error text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('SYSTEM_RESET') then raise exception 'Tidak berwenang'; end if;
  insert into audit_log(action,target,detail) values('reset gagal','operasional',jsonb_build_object('hasil','dibatalkan, tidak ada data berubah','owner',my_name(),'error',left(p_error,300)));
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.kas_post(text,uuid,bigint,jsonb) from authenticated;
revoke execute on function public.inv_move(text,int,text,uuid,text,text) from authenticated;
revoke execute on function public.sync_heist_participants(text,jsonb) from authenticated;
revoke execute on function public.reset_count(text,text,text[]) from authenticated;
revoke execute on function public.reset_registry_guard() from authenticated;
