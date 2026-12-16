\set ON_ERROR_STOP off
\set QUIET on
\set owner '00000000-0000-0000-0000-000000000001'
\set admin_a '00000000-0000-0000-0000-000000000002'
\set admin_b '00000000-0000-0000-0000-000000000003'
\set mario '00000000-0000-0000-0000-000000000004'
\set ziko '00000000-0000-0000-0000-000000000005'
\set vinc '00000000-0000-0000-0000-000000000006'
\set viewer '00000000-0000-0000-0000-000000000007'
\set pend '00000000-0000-0000-0000-000000000008'
\set as_su 'reset role;'
\set as_owner 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000001'';'
\set as_admin_a 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000002'';'
\set as_admin_b 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000003'';'
\set as_mario 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000004'';'
\set as_ziko 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000005'';'
\set as_vinc 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000006'';'
\set as_viewer 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000007'';'
\set as_pend 'reset role; set role authenticated; set request.jwt.claim.sub = ''00000000-0000-0000-0000-000000000008'';'
\set as_anon 'reset role; set role anon; set request.jwt.claim.sub = '''';'

create function t_ok(label text, q text) returns void language plpgsql as $$
begin execute q; raise notice 'PASS  %', label;
exception when others then raise exception 'FAIL  % -> %', label, sqlerrm; end $$;
create function t_fail(label text, q text, pat text) returns void language plpgsql as $$
begin
  begin execute q;
  exception when others then
    if sqlerrm ~* pat or (pat='denied' and sqlstate='42501') then raise notice 'PASS  % (ditolak: %)', label, left(sqlerrm,60); return; end if;
    raise exception 'FAIL  % -> pesan salah: %', label, sqlerrm;
  end;
  raise exception 'FAIL  % -> seharusnya ditolak tetapi berhasil', label;
end $$;
create function t_eq(label text, q text, expected text) returns void language plpgsql as $$
declare v text;
begin execute q into v;
  if v is not distinct from expected then raise notice 'PASS  % (=%)', label, v; else raise exception 'FAIL  % -> dapat %, harusnya %', label, v, expected; end if;
end $$;

-- akun uji
insert into invites(code_hash) select encode(sha256(k::bytea),'hex') from unnest(array['k1','k2','k3','k4','k5','k6','k7','k8']) k;
insert into auth.users(id,email,raw_user_meta_data) select u, encode(sha256(k::bytea),'hex')||'@gmail.com', jsonb_build_object('name',n)
 from (values (:'owner'::uuid,'k1','Owner'),(:'admin_a'::uuid,'k2','Admin A'),(:'admin_b'::uuid,'k3','Admin B'),(:'mario'::uuid,'k4','Mario'),
              (:'ziko'::uuid,'k5','Ziko'),(:'vinc'::uuid,'k6','Vincent'),(:'viewer'::uuid,'k7','Viewer'),(:'pend'::uuid,'k8','Baru')) v(u,k,n);
update profiles set role='owner',status='active' where name='Owner';
update profiles set role='admin',status='active' where name='Admin A';
update profiles set role='admin',status='active' where name='Admin B';
update profiles set role='member',status='active' where name in('Mario','Ziko','Vincent');
update profiles set role='viewer',status='active' where name='Viewer';

-- id tetap untuk data uji
\set d1 '11111111-1111-1111-1111-111111111111'
\set b1 '22222222-2222-2222-2222-222222222222'
\set vr '33333333-3333-3333-3333-333333333333'
\set vo '44444444-4444-4444-4444-444444444444'
\set w1 '55555555-5555-5555-5555-555555555555'
\set iq '66666666-6666-6666-6666-666666666666'
\set tq '77777777-7777-7777-7777-777777777777'
\set mw '88888888-8888-8888-8888-888888888888'
\set wp '99999999-9999-9999-9999-999999999999'

\echo ===== A. Siapkan data operasional di semua area
:as_admin_a
select t_ok('A1 heist dengan peserta terhubung akun', format($q$insert into heists values('h1', %L)$q$, jsonb_build_object('title','Paleto','type','paleto','createdAt','2026-12-13T00:00:00Z',
  'participants', jsonb_build_array(jsonb_build_object('id','p1','name','Mario','userId',:'mario'),jsonb_build_object('id','p2','name','Ziko','userId',:'ziko'))))::text));
select t_ok('A2 alokasi saldo Mario 200000 dan Ziko 100000', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'mario','amount',200000),jsonb_build_object('user_id',:'ziko','amount',100000))::text));
:as_admin_b
select t_ok('A3 setoran kas', format($q$select kas_deposit(%L,'h1','paleto',100000,'uji')$q$, :'d1'));
select t_ok('A4 konfirmasi cuci', format($q$select kas_wash(%L)$q$, :'d1'));
select t_ok('A5 beli 2 Thermit (stok masuk)', format($q$select kas_buy(%L,'Thermit',2)$q$, :'b1'));
select t_ok('A6 tambah stok Hack USB', $q$select inv_add('Hack USB',10,'stok awal')$q$);
select t_ok('A7 loot masuk ke vault', format($q$select vault_receive(%L,'h1','{"gold-bar":3,"dirty-money":500000}'::jsonb,'uji')$q$, :'vr'));
select t_ok('A8 loot keluar dari vault', format($q$select vault_out(%L,'gold-bar',1,'Mario','dijual','uji')$q$, :'vo'));
:as_mario
select t_ok('A9 withdrawal 50000 diminta', format($q$select wd_request(%L,50000,'operasional',null)$q$, :'w1'));
select t_ok('A10 request barang', format($q$select inv_request(%L,'Hack USB',2,null)$q$, :'iq'));
select t_ok('A11 request task', format($q$select task_request(%L,'Car Boost',null)$q$, :'tq'));
:as_admin_b
select t_ok('A12 approve withdrawal (saldo dicadangkan, belum dibayar)', format($q$select wd_approve(%L)$q$, :'w1'));
select t_ok('A13 manual withdrawal Ziko 10000', format($q$select wd_manual(%L,%L,10000,'kebutuhan',null,true)$q$, :'mw', :'ziko'));
select t_ok('A14 weekly payout Ziko 5000', format($q$select wp_pay(%L, wp_week_start(now()), %L, 5000, true)$q$, :'wp', :'ziko'));

:as_su
-- keadaan awal yang harus bertahan; disimpan di tabel TEMP (bukan schema public)
create temp table keep_before as select
  (select md5(string_agg(to_jsonb(x)::text, ',' order by to_jsonb(x)::text)) from profiles x) profiles,
  (select count(*) from auth.users) auth_users,
  (select count(*) from role_permissions) perms,
  (select md5(string_agg(to_jsonb(x)::text, ',' order by to_jsonb(x)::text)) from t_items x) items,
  (select md5(string_agg(to_jsonb(x)::text, ',' order by to_jsonb(x)::text)) from heist_tasks x) tasks,
  (select md5(string_agg(to_jsonb(x)::text, ',' order by to_jsonb(x)::text)) from vault_items x) vitems,
  (select count(*) from inventory_items) inv_rows,
  (select md5(string_agg(name, ',' order by name)) from inventory_items) inv_names,
  (select count(*) from invites) invites;
create temp table cnt_before as select
  (select count(*) from heists) heists, (select count(*) from personal_balance_ledger) ledger, (select count(*) from t_ledger) kas,
  (select count(*) from vault_transactions) vault, (select count(*) from task_requests) tasks, (select count(*) from notifications) notif;
select t_eq('A15 data operasional benar-benar ada di semua area', $q$select (heists>0 and ledger>0 and kas>0 and vault>0 and tasks>0 and notif>0)::text from cnt_before$q$, 'true');
select t_eq('A16 ada saldo dicadangkan (reserved) sebelum reset', $q$select (sum(reserved)>0)::text from personal_balance_accounts$q$, 'true');
select t_eq('A17 stok inventory > 0 sebelum reset', $q$select (sum(stock)>0)::text from inventory_items$q$, 'true');

\echo ===== B. Hanya Owner. Frasa wajib. Percobaan yang gagal tidak mengubah apa pun
:as_mario
select t_fail('B1 member tidak bisa pratinjau', $q$select ops_preview()$q$, 'Khusus Owner');
select t_fail('B2 member tidak bisa reset walau frasa benar', $q$select ops_reset('RESET DATA')$q$, 'Khusus Owner');
:as_admin_a
select t_fail('B3 admin A (admin) tidak bisa reset', $q$select ops_reset('RESET DATA')$q$, 'Khusus Owner');
select t_fail('B4 admin A tidak bisa ekspor backup', $q$select ops_export()$q$, 'Khusus Owner');
:as_admin_b
select t_fail('B5 admin B (admin) tidak bisa reset', $q$select ops_reset('RESET DATA')$q$, 'Khusus Owner');
select t_fail('B6 admin B tidak bisa pratinjau', $q$select ops_preview()$q$, 'Khusus Owner');
select t_fail('B7 fungsi bantu tidak bisa dipanggil langsung', $q$select ops_count('heists')$q$, 'denied');
select t_eq('B8 admin B tidak melihat baris backup (RLS khusus Owner)', $q$select count(*) from ops_reset_backups$q$, '0');
:as_viewer
select t_fail('B9 viewer tidak bisa reset', $q$select ops_reset('RESET DATA')$q$, 'Khusus Owner');
:as_pend
select t_fail('B10 akun belum disetujui tidak bisa reset', $q$select ops_reset('RESET DATA')$q$, 'Khusus Owner');
:as_anon
select t_fail('B11 anon tidak bisa reset', $q$select ops_reset('RESET DATA')$q$, 'denied');
:as_owner
select t_fail('B12 frasa salah: RESET', $q$select ops_reset('RESET')$q$, 'RESET DATA');
select t_fail('B13 frasa salah: huruf kecil', $q$select ops_reset('reset data')$q$, 'RESET DATA');
select t_fail('B14 frasa kosong', $q$select ops_reset('')$q$, 'RESET DATA');
select t_fail('B15 frasa null', $q$select ops_reset(null)$q$, 'RESET DATA');
:as_su
select t_eq('B16 semua percobaan gagal: data utuh', $q$select (select count(*) from heists)=heists and (select count(*) from personal_balance_ledger)=ledger and (select count(*) from t_ledger)=kas and (select count(*) from vault_transactions)=vault and (select count(*) from task_requests)=tasks and (select count(*) from notifications)=notif from cnt_before$q$, 'true');
select t_eq('B17 tidak ada backup tersimpan dari percobaan gagal', $q$select count(*) from ops_reset_backups$q$, '0');
select t_eq('B18 reset_epoch masih kosong', $q$select (reset_epoch is null)::text from system_state$q$, 'true');

\echo ===== C. Pratinjau dan backup (Owner)
:as_owner
select t_eq('C1 pratinjau memuat semua tabel registry', $q$select (jsonb_array_length(ops_preview()->'tables') = (select count(*) from ops_registry()))::text$q$, 'true');
select t_eq('C2 tidak ada tabel yang belum diklasifikasikan', $q$select (ops_preview()->'unclassified')::text$q$, '[]');
select t_eq('C3 pratinjau: 1 heist', $q$select e->>'rows' from jsonb_array_elements(ops_preview()->'tables') e where e->>'table'='heists'$q$, '1');
select t_eq('C4 pratinjau menghitung akun auth', $q$select ops_preview()->>'auth_users'$q$, '8');
select t_eq('C5 ekspor memuat heist', $q$select jsonb_array_length(ops_export()->'tables'->'heists')::text$q$, '1');
select t_eq('C6 ekspor memuat ledger saldo', $q$select (jsonb_array_length(ops_export()->'tables'->'personal_balance_ledger')>0)::text$q$, 'true');
select t_eq('C7 ekspor tidak memuat tabel akun', $q$select (ops_export()->'tables' ? 'profiles')::text$q$, 'false');
select t_eq('C8 ekspor mencatat audit', $q$select (count(*)>=3)::text from audit_log where action='sistem backup'$q$, 'true');

\echo ===== D. Kegagalan di tengah reset: rollback total
:as_su
create function zz_boom() returns trigger language plpgsql as $$ begin raise exception 'boom-uji'; end $$;
create trigger zz_boom before delete on t_deposits for each row execute function zz_boom();
:as_owner
select t_fail('D1 reset gagal di tengah jalan', $q$select ops_reset('RESET DATA')$q$, 'boom-uji');
:as_su
select t_eq('D2 heist, ledger saldo, kas, vault, task, notifikasi tetap utuh', $q$select (select count(*) from heists)=heists and (select count(*) from personal_balance_ledger)=ledger and (select count(*) from t_ledger)=kas and (select count(*) from vault_transactions)=vault and (select count(*) from task_requests)=tasks and (select count(*) from notifications)=notif from cnt_before$q$, 'true');
select t_eq('D3 saldo dicadangkan tetap ada', $q$select (sum(reserved)>0)::text from personal_balance_accounts$q$, 'true');
select t_eq('D4 backup dari reset gagal ikut dibatalkan', $q$select count(*) from ops_reset_backups$q$, '0');
select t_eq('D5 tidak ada penanda reset / audit reset', $q$select ((select reset_epoch is null from system_state) and not exists(select 1 from audit_log where action='sistem reset data operasional'))::text$q$, 'true');
select t_eq('D6 penanda reset tidak bocor setelah gagal', $q$select coalesce(nullif(current_setting('app.ops_reset', true),''),'off')$q$, 'off');
drop trigger zz_boom on t_deposits;
drop function zz_boom();

\echo ===== E. Tabel baru yang belum diklasifikasikan memblokir reset
:as_su
create table public.zz_tabel_baru(x int);
:as_owner
select t_fail('E1 reset ditolak bila ada tabel belum diklasifikasikan', $q$select ops_reset('RESET DATA')$q$, 'belum diklasifikasikan');
select t_eq('E2 pratinjau melaporkan tabelnya', $q$select (ops_preview()->'unclassified')::text$q$, '["zz_tabel_baru"]');
:as_su
select t_eq('E3 data tetap utuh', $q$select (select count(*) from heists)=heists and (select count(*) from personal_balance_ledger)=ledger from cnt_before$q$, 'true');
drop table public.zz_tabel_baru;

\echo ===== F. RESET sungguhan
:as_owner
select t_ok('F1 owner mereset dengan frasa benar', $q$select ops_reset('RESET DATA')$q$);
:as_su
select t_eq('F2 heist dan peserta kosong', $q$select (select count(*) from heists)+(select count(*) from heist_participants)$q$, '0');
select t_eq('F3 ledger saldo, akun saldo, withdrawal, payout kosong', $q$select (select count(*) from personal_balance_ledger)+(select count(*) from personal_balance_accounts)+(select count(*) from withdrawal_requests)+(select count(*) from withdrawal_payments)+(select count(*) from weekly_payouts)+(select count(*) from weekly_payout_details)$q$, '0');
select t_eq('F4 kas kosong dan saldo kas Rp0', $q$select (select count(*) from t_ledger)+(select count(*) from t_deposits)+(select count(*) from t_purchases)+(select coalesce(sum(amount),0) from t_ledger)$q$, '0');
select t_eq('F5 riwayat stok dan request barang kosong', $q$select (select count(*) from inventory_stock_ledger)+(select count(*) from inventory_requests)$q$, '0');
select t_eq('F6 semua stok dan total masuk/keluar = 0', $q$select coalesce(sum(abs(stock)+abs(total_in)+abs(total_out)),0) from inventory_items$q$, '0');
select t_eq('F7 vault kosong', $q$select (select count(*) from vault_transactions)+(select count(*) from vault_receipts)+(select count(*) from vault_adjustments)$q$, '0');
select t_eq('F8 task request dan notifikasi kosong', $q$select (select count(*) from task_requests)+(select count(*) from notifications)$q$, '0');
:as_owner
select t_eq('F9 5 item vault tetap ada, semuanya stok 0', $q$select count(*)||'/'||coalesce(sum(abs(stock)),0) from vault_stock()$q$, '5/0');
:as_admin_b
select t_eq('F10 saldo semua member Rp0 (ringkasan admin B)', $q$select coalesce(sum(balance),0)||'/'||coalesce(sum(reserved),0) from pb_overview()$q$, '0/0');
:as_su
select t_eq('F11 profiles (nama, role, status) sama persis', $q$select ((select md5(string_agg(to_jsonb(x)::text, ',' order by to_jsonb(x)::text)) from profiles x) = profiles)::text from keep_before$q$, 'true');
select t_eq('F12 akun auth.users sama', $q$select ((select count(*) from auth.users)=auth_users)::text from keep_before$q$, 'true');
select t_eq('F13 permission dan undangan sama', $q$select ((select count(*) from role_permissions)=perms and (select count(*) from invites)=invites)::text from keep_before$q$, 'true');
select t_eq('F14 katalog alat + harga sama', $q$select ((select md5(string_agg(to_jsonb(x)::text, ',' order by to_jsonb(x)::text)) from t_items x) = items)::text from keep_before$q$, 'true');
select t_eq('F15 10 task + kebutuhan alat sama', $q$select (((select md5(string_agg(to_jsonb(x)::text, ',' order by to_jsonb(x)::text)) from heist_tasks x) = tasks) and (select count(*) from heist_tasks)=10)::text from keep_before$q$, 'true');
select t_eq('F16 katalog loot sama (5 item)', $q$select (((select md5(string_agg(to_jsonb(x)::text, ',' order by to_jsonb(x)::text)) from vault_items x) = vitems) and (select count(*) from vault_items)=5)::text from keep_before$q$, 'true');
select t_eq('F17 katalog perlengkapan (baris inventory) sama', $q$select ((select count(*) from inventory_items)=inv_rows and (select md5(string_agg(name, ',' order by name)) from inventory_items)=inv_names)::text from keep_before$q$, 'true');
select t_eq('F18 pengaturan pencucian tetap 25%', $q$select wash from t_config$q$, '25');
select t_eq('F19 ada backup otomatis berisi data lama', $q$select count(*)||'/'||max(counts->>'heists')||'/'||max(jsonb_array_length(data->'heists')) from ops_reset_backups$q$, '1/1/1');
select t_eq('F20 backup memuat ledger saldo lama', $q$select (jsonb_array_length(data->'personal_balance_ledger')>0)::text from ops_reset_backups$q$, 'true');
select t_eq('F21 audit log reset tercatat (oleh Owner)', $q$select count(*)||'/'||max(actor_name) from audit_log where action='sistem reset data operasional'$q$, '1/Owner');
select t_eq('F22 audit log lama tetap ada', $q$select (count(*)>5)::text from audit_log$q$, 'true');
select t_eq('F23 jejak audit saldo menandai reset', $q$select count(*) from personal_balance_audit_logs where action='reset data operasional'$q$, '1');
select t_eq('F24 reset_epoch terisi', $q$select (reset_epoch is not null and last_reset_by='Owner')::text from system_state$q$, 'true');
select t_eq('F25 penanda internal sudah dilepas', $q$select current_setting('app.ops_reset', true)$q$, 'off');

\echo ===== G. Sesudah reset: sistem normal lagi, riwayat tetap tak bisa dihapus
:as_owner
select t_ok('G1 koreksi saldo baru', format($q$select pb_correct(%L,25000,'saldo awal setelah reset')$q$, :'mario'));
:as_admin_b
select t_ok('G2 setoran kas baru', format($q$select kas_deposit(%L,null,'paleto',40000,'baru')$q$, :'d1'));
:as_mario
select t_ok('G4 member meminta withdrawal baru', format($q$select wd_request(%L,10000,'operasional',null)$q$, :'w1'));
:as_su
select t_fail('G5 ledger tetap tidak bisa dihapus di luar reset', $q$delete from personal_balance_ledger$q$, 'tidak boleh diubah');
select t_fail('G6 ledger tetap tidak bisa diubah', $q$update personal_balance_ledger set amount=1$q$, 'tidak boleh diubah');
select t_fail('G7 permintaan withdrawal tetap tidak bisa dihapus', $q$delete from withdrawal_requests$q$, 'tidak boleh diubah');
select t_fail('G8 audit saldo tetap tidak bisa dihapus', $q$delete from personal_balance_audit_logs$q$, 'tidak boleh diubah');
:as_admin_b
select t_fail('G9 penanda reset tidak bisa dipalsukan oleh pengguna biasa', $q$set app.ops_reset='on'; delete from personal_balance_ledger$q$, 'denied');
:as_su
select t_eq('G10 ledger baru tetap ada', $q$select count(*) from personal_balance_ledger$q$, '1');
:as_owner
select t_ok('G11 reset kedua pada data baru berhasil', $q$select ops_reset('RESET DATA')$q$);
select t_ok('G12 reset ketiga pada sistem kosong juga aman', $q$select ops_reset('RESET DATA')$q$);
:as_su
select t_eq('G13 tiga backup dan tiga catatan audit reset', $q$select (select count(*) from ops_reset_backups)||'/'||(select count(*) from audit_log where action='sistem reset data operasional')$q$, '3/3');
select t_eq('G14 akun tetap 8 setelah tiga kali reset', $q$select ((select count(*) from auth.users)=8 and (select count(*) from profiles)=8)::text$q$, 'true');
select t_eq('G15 ledger kosong lagi', $q$select count(*) from personal_balance_ledger$q$, '0');
