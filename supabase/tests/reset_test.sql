\set ON_ERROR_STOP off
\set QUIET on
\set as_su 'reset role;'
\set as_owner 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000001'';'
\set as_sec 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000002'';'
\set as_tre 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000003'';'
\set as_mario 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000004'';'
\set as_viewer 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000007'';'
\set as_pend 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000008'';'
\set as_anon 'reset role; set role anon; set request.jwt.claim.sub = '''';'

\echo ===== R. RESET DATA OPERASIONAL
:as_su
-- data uji tambahan agar semua tabel berisi: heist + peserta, notifikasi, kas, stok, saldo
insert into heists values('hr1','{"title":"Sebelum reset","participants":[{"id":"p1","name":"Mario","userId":"00000000-0000-0000-0000-000000000004"}]}');
select t_eq('R0a data operasional ada sebelum reset (heists)', $q$select (count(*)>0)::text from heists$q$, 'true');
select t_eq('R0b kas berisi', $q$select (count(*)>0)::text from t_ledger$q$, 'true');
select t_eq('R0c saldo pribadi berisi', $q$select (count(*)>0)::text from personal_balance_accounts$q$, 'true');
select t_eq('R0d stok berisi', $q$select (sum(stock)>0)::text from inventory_items$q$, 'true');
select t_eq('R0e permintaan barang berisi', $q$select (count(*)>0)::text from inventory_requests$q$, 'true');
select t_eq('R0f notifikasi berisi', $q$select (count(*)>0)::text from notifications$q$, 'true');
create temp table snap as select
  (select md5(string_agg(to_jsonb(p)::text,'|' order by p.id)) from profiles p) profiles_md5,
  (select md5(string_agg(to_jsonb(i)::text,'|' order by i.name)) from t_items i) items_md5,
  (select md5(string_agg(to_jsonb(c)::text,'|')) from t_config c) cfg_md5,
  (select count(*) from role_permissions) perms, (select count(*) from auth.users) users,
  (select count(*) from invites) invites, (select count(*) from audit_log) audits,
  (select string_agg(role||':'||n,',' order by role) from (select role,count(*) n from profiles group by role) x) roles;
grant select on snap to authenticated;

\echo --- hanya Owner yang boleh
:as_sec
select t_fail('R1 sekretaris tidak bisa reset', $q$select reset_operational_data('RESET DATA')$q$, 'berwenang');
select t_fail('R1b sekretaris tidak bisa preview/export', $q$select reset_preview()$q$, 'berwenang');
:as_tre
select t_fail('R2 bendahara tidak bisa reset', $q$select reset_operational_data('RESET DATA')$q$, 'berwenang');
select t_fail('R2b bendahara tidak bisa export', $q$select reset_export()$q$, 'berwenang');
:as_mario
select t_fail('R3 member tidak bisa reset', $q$select reset_operational_data('RESET DATA')$q$, 'berwenang');
:as_viewer
select t_fail('R4 viewer tidak bisa reset', $q$select reset_operational_data('RESET DATA')$q$, 'berwenang');
:as_pend
select t_fail('R5 akun tanpa role tidak bisa reset', $q$select reset_operational_data('RESET DATA')$q$, 'berwenang');
:as_anon
select t_fail('R6 anon tidak bisa reset', $q$select reset_operational_data('RESET DATA')$q$, 'denied');
:as_owner
select t_fail('R7 konfirmasi salah ditolak', $q$select reset_operational_data('reset data')$q$, 'RESET DATA');
select t_fail('R7b konfirmasi kosong ditolak', $q$select reset_operational_data(null)$q$, 'RESET DATA');
select t_fail('R7c owner tidak bisa menulis registry lewat API', $q$insert into reset_registry(table_name,action) values('x','keep')$q$, 'denied');
select t_eq('R7d tidak ada yang terhapus oleh percobaan gagal', $q$select (count(*)>0)::text from t_ledger$q$, 'true');

\echo --- preview & backup
select t_eq('R8 preview: 8 akun', $q$select reset_preview()->'accounts'->>'total'$q$, '8');
select t_eq('R8b preview: tidak ada tabel belum terklasifikasi', $q$select jsonb_array_length(reset_preview()->'unclassified')::text$q$, '0');
select t_eq('R9 export memuat tabel operasional', $q$select (reset_export()->'tables' ? 'heists' and reset_export()->'tables' ? 't_ledger' and not (reset_export()->'tables' ? 'profiles'))::text$q$, 'true');

\echo --- penjaga: tabel baru yang belum terklasifikasi
:as_su
create table zz_new(id int); insert into zz_new values(1);
:as_owner
select t_fail('R10 reset ditolak bila ada tabel belum terklasifikasi', $q$select reset_operational_data('RESET DATA')$q$, 'zz_new belum diklasifikasikan');
select t_eq('R10b tidak ada data berubah', $q$select (count(*)>0)::text from heists$q$, 'true');

\echo --- atomik: gagal di tengah jalan => semuanya batal
:as_su
insert into reset_registry(table_name,action,ord) values('zz_new','delete',100);
create table zz_bad(id int); insert into zz_bad values(1);
create function zz_block() returns trigger language plpgsql as $$ begin raise exception 'sengaja gagal di tengah'; end $$;
create trigger zz_block before delete on zz_bad for each row execute function zz_block();
insert into reset_registry(table_name,action,ord) values('zz_bad','delete',55);
:as_owner
select t_fail('R11 reset gagal di tengah dilaporkan error', $q$select reset_operational_data('RESET DATA')$q$, 'sengaja gagal');
select t_eq('R11b notifikasi (tabel pertama) TIDAK terhapus: rollback penuh', $q$select (count(*)>0)::text from notifications$q$, 'true');
select t_eq('R11c permintaan barang masih ada', $q$select (count(*)>0)::text from inventory_requests$q$, 'true');
select t_eq('R11d kas masih ada', $q$select (count(*)>0)::text from t_ledger$q$, 'true');
select t_eq('R11e tidak ada catatan "berhasil" di audit', $q$select count(*)::text from audit_log where action='reset data'$q$, '0');
select t_ok('R11f kegagalan dicatat lewat reset_log_failure', $q$select reset_log_failure('sengaja gagal di tengah')$q$);
:as_sec
select t_fail('R11g sekretaris tidak bisa menulis log reset', $q$select reset_log_failure('x')$q$, 'berwenang');
:as_su
drop table zz_bad; delete from reset_registry where table_name='zz_bad';
select t_fail('R12 akun TIDAK bisa didaftarkan untuk direset', $q$insert into reset_registry(table_name,action,ord) values('profiles','delete',1)$q$, 'tidak boleh');
select t_fail('R12b role_permissions juga dilindungi', $q$insert into reset_registry(table_name,action,ord) values('role_permissions','delete',1)$q$, 'tidak boleh');

\echo --- reset sungguhan
:as_owner
select t_eq('R13 reset berhasil (ok=true)', $q$select (reset_operational_data('RESET DATA')->>'ok')$q$, 'true');
select t_eq('R13b epoch naik jadi 1', $q$select (select reset_epoch from app_state)::text$q$, '1');

\echo --- data operasional bersih
:as_su
select t_eq('R14 heists kosong', $q$select count(*)::text from heists$q$, '0');
select t_eq('R14b peserta heist kosong', $q$select count(*)::text from heist_participants$q$, '0');
select t_eq('R14c kas Rp0 dan kosong', $q$select (coalesce(sum(amount),0)||'/'||count(*)) from t_ledger$q$, '0/0');
select t_eq('R14d setoran & pembelian kosong', $q$select ((select count(*) from t_deposits)+(select count(*) from t_purchases))::text$q$, '0');
select t_eq('R14e saldo pribadi kosong', $q$select ((select count(*) from personal_balance_accounts)+(select count(*) from personal_balance_ledger))::text$q$, '0');
select t_eq('R14f notifikasi, permintaan, riwayat stok kosong', $q$select ((select count(*) from notifications)+(select count(*) from inventory_requests)+(select count(*) from inventory_stock_ledger))::text$q$, '0');
select t_eq('R14g zz_new (terdaftar delete) kosong', $q$select count(*)::text from zz_new$q$, '0');
select t_eq('R15 katalog barang tetap 5, stok & total 0', $q$select count(*)||'/'||sum(stock)||'/'||sum(total_in)||'/'||sum(total_out) from inventory_items$q$, '5/0/0/0');

\echo --- akun, role, katalog, harga, biaya cuci TIDAK berubah
select t_eq('R16 profiles identik (nama, role, status, id)', $q$select (select md5(string_agg(to_jsonb(p)::text,'|' order by p.id)) from profiles p)=(select profiles_md5 from snap)::text$q$, 'true');
select t_eq('R16b distribusi role sama', $q$select (select string_agg(role||':'||n,',' order by role) from (select role,count(*) n from profiles group by role) x)=(select roles from snap)$q$, 'true');
select t_eq('R16c auth.users tidak berkurang', $q$select ((select count(*) from auth.users)=(select users from snap))::text$q$, 'true');
select t_eq('R16d katalog + harga alat identik', $q$select ((select md5(string_agg(to_jsonb(i)::text,'|' order by i.name)) from t_items i)=(select items_md5 from snap))::text$q$, 'true');
select t_eq('R16e biaya pencucian identik', $q$select ((select md5(string_agg(to_jsonb(c)::text,'|')) from t_config c)=(select cfg_md5 from snap))::text$q$, 'true');
select t_eq('R16f permission & undangan identik', $q$select ((select count(*) from role_permissions)=(select perms from snap) and (select count(*) from invites)=(select invites from snap))::text$q$, 'true');
select t_eq('R17 jejak audit lama utuh + 1 catatan reset (+1 log gagal)', $q$select ((select count(*) from audit_log)=(select audits from snap)+2)::text$q$, 'true');
select t_eq('R17b audit reset mencatat owner & hasil', $q$select (detail->>'owner')||'/'||(detail->>'hasil') from audit_log where action='reset data'$q$, 'Owner/berhasil');
select t_eq('R17c audit kegagalan tercatat', $q$select count(*)::text from audit_log where action='reset gagal'$q$, '1');

\echo --- aplikasi tetap bisa dipakai setelah reset
:as_tre
select t_ok('R18 bendahara bisa mencatat setoran baru', $q$select kas_deposit('99999999-9999-9999-9999-999999999991',null,'paleto',20000,'pasca reset')$q$);
:as_sec
select t_ok('R18b sekretaris bisa membuat heist baru', $q$insert into heists values('hn','{"title":"Baru"}')$q$);
:as_mario
select t_ok('R18c member bisa melihat stok (semua 0)', $q$select 1 from inventory_items limit 1$q$);
select t_eq('R18d perangkat bisa membaca penanda reset', $q$select reset_epoch::text from app_state$q$, '1');
:as_owner
select t_ok('R19 reset kedua juga aman (data kosong tetap kosong)', $q$select reset_operational_data('RESET DATA')$q$);
:as_su
select t_eq('R19b akun masih identik setelah reset kedua', $q$select ((select md5(string_agg(to_jsonb(p)::text,'|' order by p.id)) from profiles p)=(select profiles_md5 from snap))::text$q$, 'true');
