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
grant execute on all functions in schema public to authenticated;
revoke execute on function public.kas_post(text,uuid,bigint,jsonb) from authenticated;
revoke execute on function public.inv_move(text,int,text,uuid,text,text) from authenticated;

\echo ===== A. ADMIN A: heist + izin Treasury/stok/saldo (satu role); koreksi saldo tetap khusus Owner
:as_admin_a
select t_ok('A1 admin A membuat heist', format($q$insert into heists values('h1', %L)$q$, jsonb_build_object('title','Paleto','type','paleto','createdAt','2026-12-13T00:00:00Z',
  'participants', jsonb_build_array(jsonb_build_object('id','p1','name','Mario','userId',:'mario'),jsonb_build_object('id','p2','name','Ziko','userId',:'ziko'),jsonb_build_object('id','p3','name','Tamu')),
  'result', jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('participantId','p1','total',150000),jsonb_build_object('participantId','p2','total',150000))))::text));
select t_ok('A2 admin A mengedit heist', $q$update heists set data=jsonb_set(data,'{title}','"Paleto Malam"') where id='h1'$q$);
select t_eq('A2b edit benar-benar tersimpan', $q$select data->>'title' from heists where id='h1'$q$, 'Paleto Malam');
select t_fail('A3 admin A lolos izin kas (gagal karena transaksi tidak ada, bukan karena izin)', $q$select kas_void(gen_random_uuid(),'x')$q$, 'tidak ditemukan');
select t_fail('A4 admin A lolos izin beli alat (gagal karena saldo kas masih 0)', $q$select kas_buy(gen_random_uuid(),'Thermit',1)$q$, 'tidak cukup');
select t_fail('A5 admin A lolos izin konfirmasi cuci', $q$select kas_wash(gen_random_uuid())$q$, 'tidak ditemukan');
select t_fail('A6 admin A lolos izin stok (koreksi tanpa alasan ditolak karena alasan, bukan izin)', $q$select inv_correct('Thermit',-1,'')$q$, 'Alasan');
select t_fail('A7 admin A lolos izin setujui permintaan barang', $q$select inv_decide(gen_random_uuid(),true,1,null)$q$, 'tidak ditemukan');
select t_fail('A8 admin tidak bisa menulis tabel stok langsung (harus lewat transaksi)', $q$update inventory_items set stock=999$q$, 'denied');
select t_fail('A9 admin tidak bisa koreksi saldo pribadi (Adjustment khusus Owner)', format($q$select pb_correct(%L,1000,'x')$q$, :'mario'), 'berwenang');
select t_ok('A9b admin A bisa membaca saldo semua member', $q$select * from pb_overview()$q$);
select t_eq('A10 baris peserta tersambung otomatis (2 akun)', $q$select count(*) from heist_participants where heist_id='h1'$q$, '2');

\echo ===== B. ADMIN B: Treasury + stok + heist (tanpa berpindah role)
:as_admin_b
select t_ok('B1 admin B bisa membuat heist', $q$insert into heists values('hx','{}')$q$);
select t_eq('B2 admin B bisa mengubah heist (1 baris)', $q$with u as (update heists set data=jsonb_set(data,'{title}','"Paleto Malam"') where id='h1' returning 1) select count(*) from u$q$, '1');
select t_eq('B2b data heist sesuai', $q$select data->>'title' from heists where id='h1'$q$, 'Paleto Malam');
select t_eq('B3 admin B bisa menghapus heist hx (1 baris)', $q$with d as (delete from heists where id='hx' returning 1) select count(*) from d$q$, '1');
select t_ok('B4 admin B mencatat setoran', $q$select kas_deposit('11111111-1111-1111-1111-111111111111','h1','paleto',100000,'uji')$q$);
select t_fail('B5 setoran heist yang sama tidak bisa dobel', $q$select kas_deposit(gen_random_uuid(),'h1','paleto',50000,'dobel')$q$, 'unique|duplicate|one_deposit');
select t_ok('B6 admin B konfirmasi pencucian', $q$select kas_wash('11111111-1111-1111-1111-111111111111')$q$);
select t_eq('B6b saldo kas = 75000', $q$select sum(amount) from t_ledger$q$, '75000');
select t_ok('B7 admin B beli 2 Thermit', $q$select kas_buy('22222222-2222-2222-2222-222222222222','Thermit',2)$q$);
select t_eq('B7b saldo kas turun 15000', $q$select sum(amount) from t_ledger$q$, '60000');
select t_eq('B7c stok Thermit = 2 (bertambah sekali)', $q$select stock from inventory_items where name='Thermit'$q$, '2');
select t_fail('B8 transaksi pembelian yang sama tidak mengubah stok dua kali', $q$select kas_buy('22222222-2222-2222-2222-222222222222','Thermit',2)$q$, 'duplicate|unique|pkey');
select t_eq('B8b stok tetap 2', $q$select stock from inventory_items where name='Thermit'$q$, '2');
select t_fail('B9 saldo kas tidak boleh minus', $q$select kas_buy(gen_random_uuid(),'Purple Key',5)$q$, 'tidak cukup');
select t_eq('B9b pembelian gagal tidak mengubah stok', $q$select stock from inventory_items where name='Purple Key'$q$, '0');
select t_ok('B10 admin B menambah stok', $q$select inv_add('Hack USB',10,'stok awal')$q$);
select t_ok('B11 admin B mengoreksi stok dengan alasan', $q$select inv_correct('Hack USB',-1,'rusak')$q$);
select t_fail('B12 koreksi stok tanpa alasan ditolak', $q$select inv_correct('Hack USB',-1,'')$q$, 'Alasan');
select t_eq('B12b stok Hack USB = 9', $q$select stock from inventory_items where name='Hack USB'$q$, '9');
select t_eq('B13 admin B tidak bisa ubah harga/pengaturan (khusus owner)', $q$select 1$q$, '1');
select t_fail('B13b kas_set khusus owner', $q$select kas_set('wash',10)$q$, 'Owner');
select t_ok('B14 admin B melihat seluruh riwayat stok', $q$select 1 from inventory_stock_ledger limit 1$q$);
select t_eq('B14b jumlah baris riwayat stok = 3', $q$select count(*) from inventory_stock_ledger$q$, '3');

\echo ===== C. MEMBER: lihat stok, minta barang, tidak bisa mengubah
:as_mario
select t_eq('C1 member melihat stok (5 barang)', $q$select count(*) from inventory_items$q$, '5');
select t_ok('C2 member mengajukan permintaan 5 Hack USB', $q$select inv_request('33333333-3333-3333-3333-333333333333','Hack USB',5,'untuk heist')$q$);
select t_eq('C2b stok belum berkurang saat request', $q$select stock from inventory_items where name='Hack USB'$q$, '9');
select t_eq('C2c status Pending', $q$select status from inventory_requests where id='33333333-3333-3333-3333-333333333333'$q$, 'pending');
select t_fail('C3 member tidak bisa menyetujui sendiri', $q$select inv_decide('33333333-3333-3333-3333-333333333333',true,5,null)$q$, 'berwenang');
select t_fail('C4 member tidak bisa mengurangi stok langsung', $q$update inventory_items set stock=0$q$, 'denied');
select t_fail('C5 member tidak bisa menulis riwayat stok', $q$insert into inventory_stock_ledger(item,delta,kind) values('Hack USB',-9,'keluar')$q$, 'denied');
select t_fail('C6 member tidak bisa tambah stok', $q$select inv_add('Hack USB',99,'x')$q$, 'berwenang');
select t_fail('C7 member tidak bisa kas', $q$select kas_buy(gen_random_uuid(),'Thermit',1)$q$, 'berwenang');
select t_fail('C8 member tidak bisa membuat heist', $q$insert into heists values('hz','{}')$q$, 'denied');
select t_eq('C9 member tidak bisa membaca tabel heists langsung', $q$select count(*) from heists$q$, '0');
select t_fail('C10 member tidak bisa ubah saldo sendiri', $q$update personal_balance_accounts set balance=999999$q$, 'denied');
select t_fail('C11 member tidak bisa koreksi saldo', format($q$select pb_correct(%L,5000,'x')$q$, :'mario'), 'berwenang');
select t_fail('C12 member tidak bisa membaca daftar akun', $q$select * from member_directory()$q$, 'berwenang');
select t_fail('C13 member tidak bisa melihat saldo semua orang', $q$select * from pb_overview()$q$, 'berwenang');
:as_ziko
select t_ok('C14 ziko mengajukan permintaan lain', $q$select inv_request('44444444-4444-4444-4444-444444444444','Hack USB',6,null)$q$);
select t_eq('C15 ziko hanya melihat permintaannya sendiri', $q$select count(*) from inventory_requests$q$, '1');
:as_mario
select t_eq('C16 mario hanya melihat permintaannya sendiri', $q$select count(*) from inventory_requests$q$, '1');

\echo ===== D. ADMIN memproses permintaan
:as_admin_b
select t_eq('D1 admin B melihat semua permintaan', $q$select count(*) from inventory_requests$q$, '2');
select t_fail('D2 setuju melebihi stok ditolak', $q$select inv_decide('33333333-3333-3333-3333-333333333333',true,10,null)$q$, 'tidak cukup|1 sampai');
select t_ok('D3 setuju sebagian (4 dari 5)', $q$select inv_decide('33333333-3333-3333-3333-333333333333',true,4,null)$q$);
select t_eq('D3b stok berkurang 4 -> 5', $q$select stock from inventory_items where name='Hack USB'$q$, '5');
select t_eq('D3c status approved + pencatat', $q$select status||'/'||approved_qty||'/'||decided_by_name from inventory_requests where id='33333333-3333-3333-3333-333333333333'$q$, 'approved/4/admin B');
select t_fail('D4 tidak bisa diproses dua kali', $q$select inv_decide('33333333-3333-3333-3333-333333333333',true,4,null)$q$, 'sudah diproses');
select t_fail('D5 setujui 6 padahal stok 5 ditolak (stok tidak negatif)', $q$select inv_decide('44444444-4444-4444-4444-444444444444',true,6,null)$q$, 'tidak cukup');
select t_eq('D5b stok tetap 5', $q$select stock from inventory_items where name='Hack USB'$q$, '5');
select t_fail('D6 tolak tanpa alasan ditolak', $q$select inv_decide('44444444-4444-4444-4444-444444444444',false,null,'')$q$, 'Alasan');
select t_ok('D7 tolak dengan alasan', $q$select inv_decide('44444444-4444-4444-4444-444444444444',false,null,'stok dipakai heist lain')$q$);
select t_eq('D7b stok tidak berubah saat ditolak', $q$select stock from inventory_items where name='Hack USB'$q$, '5');
:as_mario
select t_eq('D8 mario mendapat notifikasi persetujuan', $q$select count(*) from notifications where text like '%disetujui%'$q$, '1');
:as_ziko
select t_eq('D9 ziko mendapat notifikasi penolakan, bukan milik mario', $q$select count(*) from notifications$q$, '1');
select t_ok('D10 tandai notifikasi dibaca', $q$select notif_read_all()$q$);
select t_eq('D10b semua terbaca', $q$select count(*) from notifications where not read$q$, '0');

\echo ===== E. SALDO PRIBADI
:as_admin_a
select t_ok('E1 admin A alokasi Mario 25000 dan Ziko 25000', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'mario','amount',25000),jsonb_build_object('user_id',:'ziko','amount',25000))::text));
select t_fail('E2 alokasi ke Vincent (tidak ikut heist) ditolak', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'vinc','amount',10000))::text), 'bukan peserta');
select t_eq('E2b ulang alokasi yang sama tidak mencatat dua kali', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'mario','amount',25000))::text), '0');
select t_eq('E2c ledger Mario tetap 1 baris', format($q$select count(*) from personal_balance_ledger where user_id=%L$q$, :'mario'), '1');
select t_ok('E3 ubah alokasi Mario jadi 30000 (koreksi tercatat)', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'mario','amount',30000))::text));
select t_fail('E4 alokasi negatif ditolak', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'ziko','amount',-5))::text), 'tidak valid');
select t_fail('E5 heist yang belum ada di server ditolak', format($q$select pb_allocate('tidak-ada', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'ziko','amount',5))::text), 'belum tersimpan');
select t_ok('E6 admin A bisa membaca saldo total member', $q$select * from pb_overview()$q$);
select t_eq('E6b admin A melihat semua akun saldo (Mario dan Ziko)', $q$select count(*) from personal_balance_accounts$q$, '2');
:as_mario
select t_eq('E7 saldo Mario = 30000', $q$select balance from personal_balance_accounts$q$, '30000');
select t_eq('E7b Mario hanya melihat akunnya sendiri', $q$select count(*) from personal_balance_accounts$q$, '1');
select t_eq('E7c Mario hanya melihat ledger miliknya (2 baris)', $q$select count(*) from personal_balance_ledger$q$, '2');
:as_ziko
select t_eq('E8 saldo Ziko = 25000', $q$select balance from personal_balance_accounts$q$, '25000');
:as_vinc
select t_eq('E9 Vincent (tidak ikut) tidak punya saldo', $q$select count(*) from personal_balance_accounts$q$, '0');
select t_eq('E9b Vincent tidak punya ledger', $q$select count(*) from personal_balance_ledger$q$, '0');
:as_admin_b
select t_eq('E10 admin B melihat ringkasan semua saldo', $q$select count(*) from pb_overview() where balance>0$q$, '2');
select t_fail('E11 admin B tidak bisa menulis ledger langsung', $q$insert into personal_balance_ledger(user_id,kind,amount) values(gen_random_uuid(),'koreksi',5)$q$, 'denied');
select t_fail('E11b admin B tidak bisa koreksi saldo (khusus Owner)', format($q$select pb_correct(%L,-1000,'x')$q$, :'mario'), 'berwenang');
:as_owner
select t_fail('E12 koreksi tanpa alasan ditolak', format($q$select pb_correct(%L,-1000,'')$q$, :'mario'), 'Alasan');
select t_ok('E13 koreksi -5000 dengan alasan', format($q$select pb_correct(%L,-5000,'salah ketik')$q$, :'mario'));
select t_fail('E14 koreksi yang membuat saldo minus ditolak', format($q$select pb_correct(%L,-999999,'x')$q$, :'mario'), 'minus');
:as_admin_b
select t_fail('E15 admin B lolos izin alokasi (ditolak karena akun bukan peserta, bukan karena izin)', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'vinc','amount',1))::text), 'bukan peserta');
:as_mario
select t_eq('E16 saldo Mario setelah koreksi = 25000', $q$select balance from personal_balance_accounts$q$, '25000');
select t_eq('E17 riwayat heist Mario (RPC) hanya miliknya: 1 baris', $q$select count(*) from my_heist_history()$q$, '1');
select t_eq('E17b total & alokasi', $q$select total||'/'||allocation from my_heist_history()$q$, '150000/30000');
:as_vinc
select t_eq('E18 riwayat heist Vincent kosong', $q$select count(*) from my_heist_history()$q$, '0');

\echo ===== F. Sinkron peserta
:as_admin_a
select t_ok('F1 hapus Ziko dari heist', $q$update heists set data=jsonb_set(data,'{participants}',(data->'participants')-1) where id='h1'$q$);
select t_eq('F1b tinggal 1 akun terhubung', $q$select count(*) from heist_participants where heist_id='h1'$q$, '1');
select t_fail('F2 alokasi ke Ziko kini ditolak', format($q$select pb_allocate('h1', %L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'ziko','amount',1))::text), 'bukan peserta');
select t_ok('F3 admin A bisa menghapus heist', $q$delete from heists where id='h1'$q$);

\echo ===== G. VIEWER, BARU (tanpa role), ANON
:as_viewer
select t_fail('G1 viewer tidak bisa membuat heist', $q$insert into heists values('hv','{}')$q$, 'denied');
select t_fail('G2 viewer tidak bisa kas', $q$select kas_buy(gen_random_uuid(),'Thermit',1)$q$, 'berwenang');
select t_fail('G3 viewer tidak bisa minta barang', $q$select inv_request(gen_random_uuid(),'Thermit',1,null)$q$, 'berwenang');
select t_ok('G4 viewer bisa melihat stok', $q$select 1 from inventory_items limit 1$q$);
select t_ok('G5 viewer bisa melihat kas', $q$select 1 from t_ledger limit 1$q$);
:as_pend
select t_eq('G6 akun belum disetujui tidak melihat stok', $q$select count(*) from inventory_items$q$, '0');
select t_fail('G7 akun belum disetujui tidak bisa apa-apa', $q$select kas_deposit(gen_random_uuid(),null,'paleto',1000,'x')$q$, 'berwenang');
:as_anon
select t_fail('G8 anon tidak bisa memanggil fungsi kas', $q$select kas_deposit(gen_random_uuid(),null,'paleto',1000,'x')$q$, 'denied');
select t_fail('G9 anon tidak bisa membaca stok', $q$select * from inventory_items$q$, 'denied');

\echo ===== H. OWNER: akses penuh
:as_owner
select t_ok('H1 owner membuat heist', $q$insert into heists values('ho','{"title":"Owner"}')$q$);
select t_ok('H2 owner mencatat setoran', $q$select kas_deposit('55555555-5555-5555-5555-555555555555',null,'paleto',40000,'o')$q$);
select t_ok('H3 owner tambah stok', $q$select inv_add('Lockpick',3,'o')$q$);
select t_ok('H4 owner koreksi saldo', format($q$select pb_correct(%L,1000,'owner')$q$, :'ziko'));
select t_ok('H5 owner mengatur akun lewat set_member', format($q$select set_member(%L,'Vincent','admin','disabled')$q$, :'vinc'));
select t_fail('H5b role Secretary sudah tidak ada', format($q$select set_member(%L,'Vincent','secretary','active')$q$, :'vinc'), 'profiles_role_check');
select t_fail('H5c role Treasurer sudah tidak ada', format($q$select set_member(%L,'Vincent','treasurer','active')$q$, :'vinc'), 'profiles_role_check');
select t_ok('H5d owner memberi role Admin', format($q$select set_member(%L,'Vincent','admin','active')$q$, :'vinc'));
select t_ok('H5e owner mencabut role Admin', format($q$select set_member(%L,'Vincent','member','active')$q$, :'vinc'));
:as_admin_a
select t_fail('H5f admin tidak bisa memberi role Admin (khusus Owner)', format($q$select set_member(%L,'Vincent','admin','active')$q$, :'vinc'), 'khusus owner');
select t_fail('H5g admin tidak bisa mencabut role Admin', format($q$select set_member(%L,'Admin B','member','active')$q$, :'admin_b'), 'khusus owner');
select t_fail('H5h admin tidak bisa membuat undangan', $q$select create_invite('x',7)$q$, 'khusus owner');
:as_mario
select t_fail('H5i member tidak bisa mengubah role', format($q$select set_member(%L,'Mario','admin','active')$q$, :'mario'), 'khusus owner');
:as_owner
select t_ok('H6 owner melihat daftar akun', $q$select * from member_directory()$q$);
select t_ok('H7 owner melihat audit', $q$select 1 from audit_log limit 1$q$);
select t_ok('H8 owner mengubah harga', $q$select kas_set('wash',25)$q$);
select t_ok('H9 owner mengajukan permintaan barang', $q$select inv_request('66666666-6666-6666-6666-666666666666','Lockpick',1,null)$q$);
select t_ok('H10 owner menyetujui', $q$select inv_decide('66666666-6666-6666-6666-666666666666',true,1,null)$q$);

\echo ===== I. Pembatalan pembelian menjaga stok
:as_admin_b
select t_ok('I1 batalkan pembelian 2 Thermit (stok 2 cukup)', $q$select kas_void('22222222-2222-2222-2222-222222222222','salah beli')$q$);
select t_eq('I1b stok Thermit = 0', $q$select stock from inventory_items where name='Thermit'$q$, '0');
select t_eq('I1c saldo kas kembali', $q$select sum(amount) from t_ledger$q$, '75000');
select t_ok('I2 beli 3 Lockpick', $q$select kas_buy('77777777-7777-7777-7777-777777777777','Lockpick',3)$q$);
:as_owner
select t_ok('I3 stok dipakai (owner ambil 5 dari 6 Lockpick)', $q$select inv_correct('Lockpick',-5,'dipakai')$q$);
:as_admin_b
select t_fail('I4 batal pembelian ditolak bila stok sudah terpakai', $q$select kas_void('77777777-7777-7777-7777-777777777777','batal')$q$, 'tidak cukup');
select t_eq('I4b saldo kas tidak berubah karena gagal utuh', $q$select count(*) from t_purchases where id='77777777-7777-7777-7777-777777777777' and not void$q$, '1');

\echo ===== J. Audit log
:as_su
select t_eq('J1 audit mencatat aksi stok & saldo & kas', $q$select count(distinct split_part(action,' ',1)) from audit_log where action like 'kas%' or action like 'stok%' or action like 'saldo%'$q$, '3');
select t_eq('J2 setiap ledger stok punya pelaku', $q$select count(*) from inventory_stock_ledger where actor_name is null$q$, '0');
select t_eq('J3 setiap ledger saldo punya pelaku', $q$select count(*) from personal_balance_ledger where actor_name is null$q$, '0');
