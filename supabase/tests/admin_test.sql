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
\set iq '66666666-6666-6666-6666-666666666666'
\set tq '77777777-7777-7777-7777-777777777777'
\set w1 '55555555-5555-5555-5555-555555555555'
\set w2 '55555555-5555-5555-5555-555555555556'
\set mw '88888888-8888-8888-8888-888888888888'
\set wp '99999999-9999-9999-9999-999999999999'
\set vr '33333333-3333-3333-3333-333333333333'
\set vo '44444444-4444-4444-4444-444444444444'
\set va '44444444-4444-4444-4444-444444444445'
\set b1 '22222222-2222-2222-2222-222222222222'

\echo ===== 1. ADMIN mengelola SEMUA operasional tanpa berpindah role
:as_admin_a
\echo -- heist
select t_ok('AD1 admin membuat heist', format($q$insert into heists values('h1', %L)$q$, jsonb_build_object('title','Paleto','type','paleto','createdAt','2026-12-13T00:00:00Z',
  'participants', jsonb_build_array(jsonb_build_object('id','p1','name','Mario','userId',:'mario'),jsonb_build_object('id','p2','name','Ziko','userId',:'ziko')))::text));
select t_ok('AD2 admin mengedit heist', $q$update heists set data=jsonb_set(data,'{title}','"Paleto Malam"') where id='h1'$q$);
select t_ok('AD3 admin membuat heist sementara', $q$insert into heists values('h9','{}')$q$);
select t_eq('AD3b admin menghapus heist sementara', $q$with d as (delete from heists where id='h9' returning 1) select count(*) from d$q$, '1');
\echo -- personal balance
select t_ok('AD4 admin mengalokasikan saldo', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'mario','amount',200000),jsonb_build_object('user_id',:'ziko','amount',100000))::text));
\echo -- treasury
select t_ok('AD5 admin mencatat setoran', format($q$select kas_deposit(%L,'h1','paleto',100000,'uji')$q$, :'d1'));
select t_ok('AD6 admin konfirmasi pencucian', format($q$select kas_wash(%L)$q$, :'d1'));
select t_ok('AD7 admin membeli perlengkapan', format($q$select kas_buy(%L,'Thermit',2)$q$, :'b1'));
select t_eq('AD7b saldo kas = 75000 - 15000', $q$select sum(amount) from t_ledger$q$, '60000');
\echo -- inventory
select t_ok('AD8 admin menambah stok', $q$select inv_add('Lockpick',5,'stok awal')$q$);
select t_ok('AD9 admin mengurangi stok lewat koreksi bertransaksi', $q$select inv_correct('Lockpick',-1,'rusak')$q$);
\echo -- vault
select t_ok('AD10 admin memasukkan loot ke vault', format($q$select vault_receive(%L,'h1','{"gold-bar":3,"dirty-money":500000}'::jsonb,'uji')$q$, :'vr'));
select t_ok('AD11 admin mengeluarkan Gold Bar', format($q$select vault_out(%L,'gold-bar',1,'Mario','dijual','uji')$q$, :'vo'));
select t_ok('AD12 admin mengoreksi Special Metal', format($q$select vault_adjust(%L,'special-metal',2,'stok awal')$q$, :'va'));
select t_eq('AD13 admin melihat 5 item vault', $q$select count(*) from vault_stock()$q$, '5');
select t_eq('AD13b riwayat vault: 4 transaksi', $q$select count(*) from vault_transactions$q$, '4');
select t_eq('AD13c stok Gold Bar 2, Dirty Money 500000, Special Metal 2', $q$select string_agg(item||'='||stock, ',' order by item) from vault_stock() where stock>0$q$, 'dirty-money=500000,gold-bar=2,special-metal=2');
\echo -- task
select t_ok('AD14 admin mengelola task (ubah kebutuhan)', $q$select task_save('Car Boost','{"Lockpick":1}'::jsonb)$q$);
select t_ok('AD14b admin mengatur barang yang harus dikembalikan', $q$select item_returnable('Lockpick',false)$q$);
:as_mario
select t_ok('MB1 member mengajukan task', format($q$select task_request(%L,'Car Boost',null)$q$, :'tq'));
select t_ok('MB2 member mengajukan pengambilan barang', format($q$select inv_request(%L,'Lockpick',1,null)$q$, :'iq'));
select t_ok('MB3 member mengajukan withdrawal 50000', format($q$select wd_request(%L,50000,'operasional',null)$q$, :'w1'));
select t_ok('MB4 member mengajukan withdrawal 20000', format($q$select wd_request(%L,20000,'operasional',null)$q$, :'w2'));
:as_admin_a
select t_eq('AD15 admin melihat seluruh task request', $q$select count(*) from task_requests$q$, '1');
select t_ok('AD16 admin menyetujui task (stok dicek dan dikurangi)', format($q$select task_step(%L,'approve',null)$q$, :'tq'));
select t_ok('AD16b admin menyerahkan barang task', format($q$select task_step(%L,'issue',null)$q$, :'tq'));
select t_ok('AD16c admin menyelesaikan task', format($q$select task_step(%L,'complete',null)$q$, :'tq'));
select t_eq('AD17 admin melihat permintaan barang', $q$select count(*) from inventory_requests$q$, '1');
select t_ok('AD17b admin menyetujui permintaan barang', format($q$select inv_decide(%L,true,1,null)$q$, :'iq'));
select t_eq('AD17c stok Lockpick = 5 - 1 - 1 - 1 = 2', $q$select stock from inventory_items where name='Lockpick'$q$, '2');
select t_eq('AD18 admin melihat seluruh withdrawal request', $q$select count(*) from withdrawal_requests$q$, '2');
select t_ok('AD18b admin approve withdrawal', format($q$select wd_approve(%L)$q$, :'w1'));
select t_ok('AD18c admin mark as paid', format($q$select wd_pay(%L,true)$q$, :'w1'));
select t_ok('AD18d admin reject withdrawal dengan alasan', format($q$select wd_reject(%L,'ditolak uji')$q$, :'w2'));
select t_ok('AD19 admin manual withdrawal', format($q$select wd_manual(%L,%L,10000,'kebutuhan',null,true)$q$, :'mw', :'ziko'));
select t_ok('AD20 admin weekly payout', format($q$select wp_pay(%L,wp_week_start(now()),%L,5000,true)$q$, :'wp', :'ziko'));
select t_eq('AD21 saldo Mario = 200000 - 50000', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'mario'), '150000');
select t_eq('AD21b saldo Ziko = 100000 - 10000 - 5000', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'ziko'), '85000');
select t_ok('AD22 admin melihat riwayat saldo member', format($q$select * from pb_history(%L)$q$, :'mario'));
select t_ok('AD22b admin melihat weekly payout', $q$select * from wp_overview(wp_week_start(now()))$q$);
select t_ok('AD22c admin melihat ringkasan saldo semua member', $q$select * from pb_overview()$q$);

\echo ===== 2. ADMIN bukan Owner: hanya Owner yang mengelola akun, role, koreksi, konfigurasi, reset
:as_admin_a
select t_fail('AO1 admin tidak bisa koreksi saldo pribadi', format($q$select pb_correct(%L,1000,'x')$q$, :'mario'), 'berwenang');
select t_fail('AO2 admin tidak bisa koreksi transaksi kas', format($q$select kas_correct(%L,120000,'x')$q$, :'d1'), 'Owner');
select t_fail('AO3 admin tidak bisa mengubah harga/pengaturan', $q$select kas_set('wash',10)$q$, 'Owner');
select t_fail('AO4 admin tidak bisa memberi role', format($q$select set_member(%L,'Mario','admin','active')$q$, :'mario'), 'khusus owner');
select t_fail('AO5 admin tidak bisa mencabut role Admin lain', format($q$select set_member(%L,'Admin B','member','active')$q$, :'admin_b'), 'khusus owner');
select t_fail('AO6 admin tidak bisa membuat undangan', $q$select create_invite('x',7)$q$, 'khusus owner');
select t_fail('AO7 admin tidak bisa reset data', $q$select ops_reset('RESET DATA')$q$, 'Khusus Owner');
select t_eq('AO8 admin tidak membaca audit log', $q$select count(*) from audit_log$q$, '0');
select t_eq('AO9 admin hanya melihat profilnya sendiri', $q$select count(*) from profiles$q$, '1');
select t_fail('AO10 admin tidak bisa menulis ledger saldo langsung', $q$insert into personal_balance_ledger(user_id,kind,amount) values(gen_random_uuid(),'koreksi',5)$q$, 'denied');
select t_fail('AO11 admin tidak bisa mengubah stok langsung', $q$update inventory_items set stock=999$q$, 'denied');
select t_fail('AO12 admin tidak bisa mengubah transaksi vault langsung', $q$update vault_transactions set delta=99$q$, 'denied');
:as_admin_b
select t_ok('AD23 admin B punya akses operasional yang sama (vault)', $q$select * from vault_stock()$q$);
select t_ok('AD23b admin B bisa mengelola task', $q$select task_save('Car Boost','{"Lockpick":2}'::jsonb)$q$);
select t_ok('AD23c admin B bisa weekly payout overview', $q$select * from wp_overview(wp_week_start(now()))$q$);

\echo ===== 3. OWNER: akses penuh
:as_owner
select t_ok('OW1 owner koreksi saldo', format($q$select pb_correct(%L,1000,'owner')$q$, :'ziko'));
select t_ok('OW2 owner koreksi transaksi kas', format($q$select kas_correct(%L,120000,'owner')$q$, :'d1'));
select t_ok('OW3 owner ubah pengaturan', $q$select kas_set('wash',25)$q$);
select t_ok('OW4 owner kelola task', $q$select task_save('Car Boost','{"Lockpick":1}'::jsonb)$q$);
select t_ok('OW5 owner mengeluarkan dari vault', format($q$select vault_out(gen_random_uuid(),'gold-bar',1,'Owner','uji','x')$q$));
select t_ok('OW6 owner melihat pratinjau reset', $q$select ops_preview()$q$);
select t_ok('OW7 owner melihat audit log', $q$select 1 from audit_log limit 1$q$);
select t_ok('OW8 owner melihat seluruh akun', $q$select * from member_directory()$q$);
select t_ok('OW9 owner memberi role Admin', format($q$select set_member(%L,'Vincent','admin','active')$q$, :'vinc'));
select t_ok('OW10 owner mencabut role Admin', format($q$select set_member(%L,'Vincent','member','active')$q$, :'vinc'));
select t_fail('OW11 role Secretary ditolak database', format($q$select set_member(%L,'Vincent','secretary','active')$q$, :'vinc'), 'profiles_role_check');
select t_fail('OW12 role Treasurer ditolak database', format($q$select set_member(%L,'Vincent','treasurer','active')$q$, :'vinc'), 'profiles_role_check');

\echo ===== 4. MEMBER: hanya hak sendiri
:as_mario
select t_eq('MB5 saldo pribadi sendiri', $q$select balance from personal_balance_accounts$q$, '150000');
select t_eq('MB5b hanya melihat ledger sendiri', $q$select count(*) from personal_balance_ledger where user_id<>auth.uid()$q$, '0');
select t_eq('MB6 melihat status request sendiri (2 withdrawal)', $q$select count(*) from withdrawal_requests$q$, '2');
select t_eq('MB6b withdrawal: 1 paid dan 1 rejected', $q$select string_agg(status, ',' order by status) from withdrawal_requests$q$, 'paid,rejected');
select t_eq('MB7 melihat stok perlengkapan', $q$select count(*) from inventory_items$q$, '5');
select t_eq('MB7b melihat stok vault (ringkasan)', $q$select count(*) from vault_stock()$q$, '5');
select t_eq('MB8 melihat riwayat heist sendiri', $q$select count(*) from my_heist_history()$q$, '1');
select t_fail('MB9 member tidak bisa menginput vault', format($q$select vault_receive(gen_random_uuid(),'h1','{"gold-bar":1}'::jsonb,'x')$q$), 'berwenang');
select t_fail('MB10 member tidak bisa mengeluarkan vault', $q$select vault_out(gen_random_uuid(),'gold-bar',1,'x','y',null)$q$, 'berwenang');
select t_fail('MB11 member tidak bisa mengoreksi vault', $q$select vault_adjust(gen_random_uuid(),'gold-bar',1,'x')$q$, 'berwenang');
select t_fail('MB12 member tidak bisa mengelola task', $q$select task_save('Car Boost','{"Lockpick":1}'::jsonb)$q$, 'berwenang');
select t_fail('MB13 member tidak bisa approve withdrawal', format($q$select wd_approve(%L)$q$, :'w2'), 'berwenang');
select t_fail('MB14 member tidak bisa mark as paid', format($q$select wd_pay(%L,true)$q$, :'w2'), 'berwenang');
select t_fail('MB15 member tidak bisa manual withdrawal', format($q$select wd_manual(gen_random_uuid(),%L,1000,'x',null,true)$q$, :'mario'), 'berwenang');
select t_fail('MB16 member tidak bisa payout mingguan', format($q$select wp_pay(gen_random_uuid(),wp_week_start(now()),%L,1000,true)$q$, :'mario'), 'berwenang');
select t_fail('MB17 member tidak bisa mengalokasikan saldo', format($q$select pb_allocate('h1',%L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'mario','amount',1))::text), 'berwenang');
select t_fail('MB18 member tidak bisa mengelola Treasury', format($q$select kas_deposit(gen_random_uuid(),null,'paleto',1000,'x')$q$), 'berwenang');
select t_fail('MB19 member tidak bisa menambah stok', $q$select inv_add('Lockpick',1,'x')$q$, 'berwenang');
select t_fail('MB20 member tidak bisa menyetujui request barang', format($q$select inv_decide(%L,true,1,null)$q$, :'iq'), 'berwenang');
select t_fail('MB21 member tidak bisa menyetujui task sendiri', format($q$select task_step(%L,'approve',null)$q$, :'tq'), 'tidak diizinkan');
select t_fail('MB22 member tidak bisa mengubah saldo langsung', $q$update personal_balance_accounts set balance=999999$q$, 'denied');
select t_fail('MB23 member tidak bisa mengubah transaksi vault', $q$update vault_transactions set delta=99$q$, 'denied');
select t_fail('MB24 member tidak bisa melihat saldo semua member', $q$select * from pb_overview()$q$, 'berwenang');
select t_fail('MB25 member tidak bisa menulis heist', $q$insert into heists values('hz','{}')$q$, 'denied');
select t_eq('MB26 member tidak membaca tabel heists langsung', $q$select count(*) from heists$q$, '0');
select t_fail('MB27 member tidak bisa memberi dirinya role Admin', format($q$select set_member(%L,'Mario','admin','active')$q$, :'mario'), 'khusus owner');

\echo ===== 5. MIGRASI role lama (Secretary/Treasurer) ke Admin dengan admin.sql
:as_su
-- keadaan database LAMA sebelum penggabungan
alter table profiles drop constraint profiles_role_check;
alter table profiles add constraint profiles_role_check check(role in('owner','admin','member','viewer','secretary','treasurer'));
update profiles set role='secretary' where name='Admin A';
update profiles set role='treasurer' where name='Admin B';
delete from role_permissions where role='admin';
insert into role_permissions(role,permission) values
 ('secretary','HEIST_READ'),('secretary','HEIST_CREATE'),('secretary','HEIST_UPDATE'),('secretary','PERSONAL_BALANCE_ALLOCATION'),
 ('treasurer','TREASURY_READ'),('treasurer','TREASURY_PURCHASE'),('treasurer','INVENTORY_REQUEST_APPROVE'),('treasurer','PERSONAL_BALANCE_READ'),('treasurer','PERSONAL_BALANCE_CORRECT'),('treasurer','WITHDRAWAL_PAY');
create unique index one_secretary on profiles(role) where role='secretary' and status='active';
create policy zz_old on heists for select using(my_role() in('owner','secretary'));
create function zz_pesan() returns text language sql as $$ select 'Ambil dari Bendahara oleh Sekretaris'::text $$;
create temp table mig_before as select (select count(*) from profiles) p, (select count(*) from personal_balance_ledger) l,
  (select coalesce(sum(balance),0) from personal_balance_accounts) b, (select count(*) from heists) h, (select count(*) from t_ledger) k,
  (select count(*) from vault_transactions) v, (select count(*) from inventory_stock_ledger) s;
select t_eq('MG0 keadaan lama terpasang (1 secretary + 1 treasurer)', $q$select count(*) from profiles where role in('secretary','treasurer')$q$, '2');

-- percobaan 1: masih ada policy RLS lama -> migrasi MENOLAK dan membatalkan semuanya
\ir ../admin.sql
:as_su
select t_eq('MG1 migrasi ditolak saat ada policy lama: role akun tidak berubah (rollback)', $q$select count(*) from profiles where role in('secretary','treasurer')$q$, '2');
select t_eq('MG1b izin lama tidak terhapus (rollback)', $q$select count(*) from role_permissions where role in('secretary','treasurer')$q$, '10');
select t_eq('MG1c pesan lama tidak diganti (rollback)', $q$select zz_pesan()$q$, 'Ambil dari Bendahara oleh Sekretaris');
drop policy zz_old on heists;

-- percobaan 2: berhasil
\ir ../admin.sql
:as_su
select t_eq('MG2 tidak ada akun Secretary/Treasurer tersisa', $q$select count(*) from profiles where role in('secretary','treasurer')$q$, '0');
select t_eq('MG3 kedua akun lama kini Admin (id sama, tetap aktif)', format($q$select string_agg(name||'='||role||'/'||status, ',' order by name) from profiles where id in(%L,%L)$q$, :'admin_a', :'admin_b'), 'Admin A=admin/active,Admin B=admin/active');
select t_eq('MG4 tabel izin hanya berisi owner/admin/member/viewer', $q$select string_agg(distinct role, ',' order by role) from role_permissions$q$, 'admin,member,owner,viewer');
select t_eq('MG5 izin admin lengkap (25)', $q$select count(*) from role_permissions where role='admin'$q$, '25');
select t_eq('MG6 admin tidak mewarisi koreksi saldo / FULL_ACCESS', $q$select count(*) from role_permissions where role='admin' and permission in('PERSONAL_BALANCE_CORRECT','FULL_ACCESS')$q$, '0');
select t_fail('MG7 database menolak role lama', $q$update profiles set role='secretary' where name='Mario'$q$, 'profiles_role_check');
select t_eq('MG8 aturan "satu sekretaris aktif" sudah dibuang', $q$select count(*) from pg_indexes where indexname='one_secretary'$q$, '0');
select t_eq('MG9 data tidak berubah (akun, ledger, saldo, heist, kas, vault, stok)', $q$select ((select count(*) from profiles)=p and (select count(*) from personal_balance_ledger)=l and (select coalesce(sum(balance),0) from personal_balance_accounts)=b and (select count(*) from heists)=h and (select count(*) from t_ledger)=k and (select count(*) from vault_transactions)=v and (select count(*) from inventory_stock_ledger)=s)::text from mig_before$q$, 'true');
select t_eq('MG10 teks "Bendahara/Sekretaris" di fungsi diganti Admin', $q$select zz_pesan()$q$, 'Ambil dari Admin oleh Admin');
select t_eq('MG11 semua akun aktif tetap punya role (bisa login)', $q$select count(*) from profiles where status='active' and role is null$q$, '0');
select t_eq('MG12 boleh ada lebih dari satu Admin aktif', $q$select count(*) from profiles where role='admin' and status='active'$q$, '2');
:as_admin_a
select t_ok('MG13 admin lama (ex-Secretary) kini bisa Treasury: lihat kas', $q$select sum(amount) from t_ledger$q$);
select t_ok('MG13b ex-Secretary bisa weekly payout overview', $q$select * from wp_overview(wp_week_start(now()))$q$);
select t_ok('MG13c ex-Secretary bisa mengelola task', $q$select task_save('Car Boost','{"Lockpick":1}'::jsonb)$q$);
select t_ok('MG13d ex-Secretary bisa input vault', format($q$select vault_out(gen_random_uuid(),'gold-bar',1,'Mario','uji','x')$q$));
:as_admin_b
select t_ok('MG14 admin lama (ex-Treasurer) kini bisa mengelola heist', $q$update heists set data=jsonb_set(data,'{title}','"Paleto Pagi"') where id='h1'$q$);
select t_fail('MG14b ex-Treasurer tetap tidak bisa koreksi saldo', format($q$select pb_correct(%L,1,'x')$q$, :'mario'), 'berwenang');
:as_su
-- idempoten: menjalankan lagi tidak mengubah apa pun
\ir ../admin.sql
:as_su
select t_eq('MG15 jalankan ulang aman: izin admin tetap 25', $q$select count(*) from role_permissions where role='admin'$q$, '25');
select t_eq('MG15b jalankan ulang aman: akun tetap sama', $q$select count(*) from profiles where role='admin'$q$, '2');
drop function zz_pesan();
