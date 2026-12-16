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


\set r1 'a0000000-0000-0000-0000-000000000001'
\set r2 'a0000000-0000-0000-0000-000000000002'
\set r3 'a0000000-0000-0000-0000-000000000003'
\set r4 'a0000000-0000-0000-0000-000000000004'
\set r5 'a0000000-0000-0000-0000-000000000005'
\set r6 'a0000000-0000-0000-0000-000000000006'
\set m1 'a0000000-0000-0000-0000-0000000000a1'
\set m2 'a0000000-0000-0000-0000-0000000000a2'
\set w1 'b0000000-0000-0000-0000-000000000001'
\set w2 'b0000000-0000-0000-0000-000000000002'
\set w3 'b0000000-0000-0000-0000-000000000003'
\set w4 'b0000000-0000-0000-0000-000000000004'
\set w5 'b0000000-0000-0000-0000-000000000005'
\set w6 'b0000000-0000-0000-0000-000000000006'
\set w7 'b0000000-0000-0000-0000-000000000007'
\set w8 'b0000000-0000-0000-0000-000000000008'
\set w9 'b0000000-0000-0000-0000-000000000009'
\set wk 'wp_week_start(now())'

\echo ===== P0. Pembagian minggu & alokasi awal (Mario 500.000, Ziko 350.000, Vincent 250.000)
select t_eq('P0a awal minggu WIB: Selasa 03.00 WIB -> Senin', $q$select wp_week_start('2026-12-14 20:00:00+00')::text$q$, '2026-12-14');
select t_eq('P0b Senin 00.30 WIB tetap minggu itu', $q$select wp_week_start('2026-12-13 17:30:00+00')::text$q$, '2026-12-14');
select t_eq('P0c Minggu 23.59 WIB masuk minggu sebelumnya', $q$select wp_week_start('2026-12-13 16:59:00+00')::text$q$, '2026-12-07');
:as_admin_a
select t_ok('P0d admin A membuat heist', format($q$insert into heists values('h1', %L)$q$, jsonb_build_object('title','Pacific','type','pacific','createdAt','2026-12-13T00:00:00Z',
  'participants', jsonb_build_array(jsonb_build_object('id','p1','name','Mario','userId',:'mario'),jsonb_build_object('id','p2','name','Ziko','userId',:'ziko'),jsonb_build_object('id','p3','name','Vincent','userId',:'vinc')))::text));
select t_ok('P0e admin A mengalokasikan saldo', format($q$select pb_allocate('h1', %L::jsonb)$q$,
  jsonb_build_array(jsonb_build_object('user_id',:'mario','amount',500000),jsonb_build_object('user_id',:'ziko','amount',350000),jsonb_build_object('user_id',:'vinc','amount',250000))::text));

\echo ===== A. MEMBER: request withdrawal
:as_mario
select t_ok('A1 Mario request Rp100.000 (sewa kendaraan)', format($q$select wd_request(%L,100000,'sewa_kendaraan','Sewa mobil heist')$q$, :'r1'));
select t_eq('A2 saldo belum berkurang & belum dicadangkan', $q$select balance||'/'||reserved from personal_balance_accounts$q$, '500000/0');
select t_eq('A3 status PENDING', format($q$select status from withdrawal_requests where id=%L$q$, :'r1'), 'pending');
select t_fail('A4 nominal nol ditolak', format($q$select wd_request(%L,0,'operasional','x')$q$, gen_random_uuid()), 'lebih besar dari nol');
select t_fail('A5 nominal negatif ditolak', format($q$select wd_request(%L,-5,'operasional','x')$q$, gen_random_uuid()), 'lebih besar dari nol');
select t_fail('A6 nominal melebihi saldo tersedia ditolak', format($q$select wd_request(%L,500001,'operasional','x')$q$, gen_random_uuid()), 'melebihi saldo tersedia');
select t_fail('A7 kategori lainnya tanpa alasan ditolak', format($q$select wd_request(%L,1000,'lainnya','  ')$q$, gen_random_uuid()), 'Alasan wajib');
select t_fail('A8 kategori tidak dikenal ditolak', format($q$select wd_request(%L,1000,'jalan-jalan','x')$q$, gen_random_uuid()), 'Kategori');
select t_ok('A9 kategori lainnya dengan alasan sendiri', format($q$select wd_request(%L,10000,'lainnya','Beli bensin')$q$, :'r2'));
select t_fail('A10 ID yang sama tidak bisa dikirim dua kali', format($q$select wd_request(%L,1000,'operasional','x')$q$, :'r1'), 'sudah pernah dikirim');
select t_fail('A11 member tidak bisa approve', format($q$select wd_approve(%L)$q$, :'r1'), 'berwenang');
select t_fail('A12 member tidak bisa reject', format($q$select wd_reject(%L,'x')$q$, :'r1'), 'berwenang');
select t_fail('A13 member tidak bisa mark as paid', format($q$select wd_pay(%L,true)$q$, :'r1'), 'berwenang');
select t_fail('A14 member tidak bisa manual withdrawal', format($q$select wd_manual(%L,%L,1000,'x',null,true)$q$, gen_random_uuid(), :'mario'), 'berwenang');
select t_fail('A15 member tidak bisa membayar mingguan', format($q$select wp_pay(%L,wp_week_start(now()),%L,1000,true)$q$, gen_random_uuid(), :'mario'), 'berwenang');
select t_fail('A16 member tidak bisa melihat weekly payout', $q$select * from wp_overview(wp_week_start(now()))$q$, 'berwenang');
select t_fail('A17 member tidak bisa melihat dashboard Admin', $q$select * from pb_dashboard()$q$, 'berwenang');
select t_fail('A18 member tidak bisa menulis permintaan langsung', format($q$insert into withdrawal_requests(id,user_id,user_name,amount,category,reason,status) values(%L,%L,'x',1,'operasional','x','approved')$q$, gen_random_uuid(), :'mario'), 'denied');
select t_fail('A19 member tidak bisa mengurangi saldo langsung', $q$update personal_balance_accounts set balance=0$q$, 'denied');
select t_fail('A20 member tidak bisa menyetujui permintaannya sendiri lewat update', format($q$update withdrawal_requests set status='approved' where id=%L$q$, :'r1'), 'denied');
select t_eq('A21 Mario hanya melihat 2 permintaannya sendiri', $q$select count(*) from withdrawal_requests$q$, '2');
select t_fail('A22 member tidak bisa melihat riwayat member lain', format($q$select * from pb_history(%L)$q$, :'ziko'), 'berwenang');
select t_fail('A23 member tidak bisa melihat ringkasan member lain', format($q$select * from pb_summary(%L)$q$, :'ziko'), 'berwenang');
:as_ziko
select t_eq('A24 Ziko tidak melihat permintaan Mario', $q$select count(*) from withdrawal_requests$q$, '0');
select t_eq('A25 Ziko tidak melihat ledger Mario', $q$select count(*) from personal_balance_ledger where user_id<>auth.uid()$q$, '0');
:as_viewer
select t_fail('A26 viewer tidak bisa request', format($q$select wd_request(%L,1,'operasional','x')$q$, gen_random_uuid()), 'berwenang');
:as_admin_a
\echo ===== S. ADMIN A (admin kedua): akses operasional sama dengan Admin B; hanya koreksi saldo yang khusus Owner
select t_fail('S1 admin A lolos izin approve (gagal karena permintaan tidak ada, bukan karena izin)', format($q$select wd_approve(%L)$q$, gen_random_uuid()), 'tidak ditemukan');
select t_fail('S2 admin A lolos izin reject', format($q$select wd_reject(%L,'x')$q$, gen_random_uuid()), 'tidak ditemukan');
select t_fail('S3 admin A lolos izin mark as paid', format($q$select wd_pay(%L,true)$q$, gen_random_uuid()), 'tidak ditemukan');
select t_fail('S4 admin A lolos izin manual withdrawal (ditolak karena konfirmasi belum dicentang)', format($q$select wd_manual(%L,%L,1000,'x',null,false)$q$, gen_random_uuid(), :'mario'), 'Konfirmasi');
select t_fail('S5 admin A lolos izin payout mingguan (ditolak karena konfirmasi belum dicentang)', format($q$select wp_pay(%L,wp_week_start(now()),%L,1000,false)$q$, gen_random_uuid(), :'mario'), 'Konfirmasi');
select t_fail('S6 admin A lolos izin pay_all (ditolak karena konfirmasi belum dicentang)', format($q$select wp_pay_all(wp_week_start(now()),%L::jsonb,false)$q$, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'user_id',:'mario'))::text), 'Konfirmasi');
select t_eq('S7 admin A melihat permintaan withdrawal', $q$select count(*) from withdrawal_requests$q$, '2');
select t_eq('S8 admin A bisa membaca tabel pembayaran (masih kosong)', $q$select count(*) from weekly_payout_details$q$, '0');
select t_ok('S9 admin A bisa membuka weekly payout', $q$select * from wp_overview(wp_week_start(now()))$q$);
select t_fail('S10 admin tidak bisa koreksi saldo (Adjustment khusus Owner)', format($q$select pb_correct(%L,1000,'x')$q$, :'mario'), 'berwenang');
select t_fail('S11 admin tidak bisa mengubah ledger', $q$update personal_balance_ledger set amount=1$q$, 'denied');

\echo ===== B. ADMIN B: approve, reject, mark as paid (alur Mario)
:as_admin_b
select t_eq('B0 admin B melihat 2 permintaan', $q$select count(*) from withdrawal_requests$q$, '2');
select t_ok('B1 approve r1', format($q$select wd_approve(%L)$q$, :'r1'));
select t_eq('B2 approve = dicadangkan, saldo belum berkurang', format($q$select balance||'/'||reserved from personal_balance_accounts where user_id=%L$q$, :'mario'), '500000/100000');
select t_eq('B3 saldo tersedia = 400000', format($q$select available from pb_summary(%L)$q$, :'mario'), '400000');
select t_fail('B4 approve dua kali ditolak', format($q$select wd_approve(%L)$q$, :'r1'), 'sudah diproses');
select t_fail('B5 reject tanpa alasan ditolak', format($q$select wd_reject(%L,'')$q$, :'r2'), 'Alasan');
select t_fail('B6 mark as paid tanpa konfirmasi ditolak', format($q$select wd_pay(%L,false)$q$, :'r1'), 'Konfirmasi');
select t_fail('B7 mark as paid sebelum approve ditolak', format($q$select wd_pay(%L,true)$q$, :'r2'), 'harus disetujui');
select t_eq('B8 saldo belum berubah setelah penolakan2 di atas', format($q$select balance||'/'||reserved from personal_balance_accounts where user_id=%L$q$, :'mario'), '500000/100000');
select t_ok('B9 mark as paid r1', format($q$select wd_pay(%L,true)$q$, :'r1'));
select t_eq('B10 saldo berkurang SEKALI (500000-100000), cadangan lepas', format($q$select balance||'/'||reserved from personal_balance_accounts where user_id=%L$q$, :'mario'), '400000/0');
select t_eq('B11 status PAID + waktu + nama Admin B', format($q$select (status='paid' and paid_at is not null and paid_by_name='Admin B')::text from withdrawal_requests where id=%L$q$, :'r1'), 'true');
select t_eq('B12 ledger withdrawal tepat satu baris', format($q$select count(*) from personal_balance_ledger where kind='penarikan' and ref_id=%L and amount=-100000$q$, :'r1'), '1');
select t_eq('B13 catatan pembayaran: saldo sebelum/sesudah', format($q$select balance_before||'/'||balance_after from withdrawal_payments where request_id=%L$q$, :'r1'), '500000/400000');
select t_eq('B14 audit log withdrawal dibayar tercatat', format($q$select count(*) from personal_balance_audit_logs where action='withdrawal dibayar' and ref_id=%L and actor_name='Admin B'$q$, :'r1'), '1');
select t_fail('B15 mark as paid dua kali ditolak', format($q$select wd_pay(%L,true)$q$, :'r1'), 'sudah dibayar');
select t_eq('B16 saldo tidak berkurang dua kali', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'mario'), '400000');
select t_ok('B17 reject r2 dengan alasan', format($q$select wd_reject(%L,'Tidak perlu, bensin ditanggung tim')$q$, :'r2'));
select t_eq('B18 reject tidak mengurangi saldo', format($q$select balance||'/'||reserved from personal_balance_accounts where user_id=%L$q$, :'mario'), '400000/0');
select t_fail('B19 reject dua kali ditolak', format($q$select wd_reject(%L,'lagi')$q$, :'r2'), 'sudah diproses');
select t_fail('B20 permintaan ditolak tidak bisa di-approve', format($q$select wd_approve(%L)$q$, :'r2'), 'sudah diproses');
select t_fail('B21 admin B tidak bisa koreksi saldo (khusus Owner)', format($q$select pb_correct(%L,1,'x')$q$, :'mario'), 'berwenang');
select t_fail('B22 admin B tidak bisa menulis ledger langsung', format($q$insert into personal_balance_ledger(user_id,kind,amount) values(%L,'penarikan',-1)$q$, :'mario'), 'denied');
select t_fail('B23 admin B boleh mengalokasikan saldo heist (ditolak karena akun bukan peserta, bukan karena izin)', format($q$select pb_allocate('h1',%L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'viewer','amount',1))::text), 'bukan peserta');
:as_mario
select t_eq('B24 Mario melihat alasan penolakan', format($q$select reject_reason from withdrawal_requests where id=%L$q$, :'r2'), 'Tidak perlu, bensin ditanggung tim');
select t_eq('B25 Mario dapat notifikasi (disetujui, dibayar, ditolak)', $q$select count(*) from notifications$q$, '3');

\echo ===== M. Admin B: manual withdrawal (Vincent Rp50.000)
:as_admin_b
select t_fail('M1 tanpa alasan ditolak', format($q$select wd_manual(%L,%L,50000,'  ',null,true)$q$, :'m1', :'vinc'), 'Alasan');
select t_fail('M2 tanpa konfirmasi ditolak', format($q$select wd_manual(%L,%L,50000,'Bayar sewa mobil',null,false)$q$, :'m1', :'vinc'), 'Konfirmasi');
select t_fail('M3 nominal nol ditolak', format($q$select wd_manual(%L,%L,0,'Bayar sewa mobil',null,true)$q$, :'m1', :'vinc'), 'lebih besar dari nol');
select t_fail('M4 melebihi saldo ditolak', format($q$select wd_manual(%L,%L,250001,'Bayar sewa mobil',null,true)$q$, :'m1', :'vinc'), 'melebihi saldo tersedia');
select t_fail('M5 akun tidak dikenal ditolak', format($q$select wd_manual(%L,gen_random_uuid(),1000,'x',null,true)$q$, :'m1'), 'Akun tidak ditemukan');
select t_eq('M6 saldo Vincent masih utuh setelah penolakan', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'vinc'), '250000');
select t_ok('M7 manual withdrawal 50.000', format($q$select wd_manual(%L,%L,50000,'Bayar sewa mobil','diserahkan langsung',true)$q$, :'m1', :'vinc'));
select t_eq('M8 saldo langsung berkurang', format($q$select balance||'/'||reserved from personal_balance_accounts where user_id=%L$q$, :'vinc'), '200000/0');
select t_eq('M9 status PAID, sumber manual, Admin B tercatat', format($q$select (status='paid' and source='manual' and paid_by_name='Admin B' and reason='Bayar sewa mobil')::text from withdrawal_requests where id=%L$q$, :'m1'), 'true');
select t_eq('M10 masuk Personal Balance Ledger', format($q$select count(*) from personal_balance_ledger where kind='penarikan' and ref_id=%L and amount=-50000$q$, :'m1'), '1');
select t_eq('M11 audit log withdrawal manual dengan alasan', format($q$select count(*) from personal_balance_audit_logs where action='withdrawal manual' and ref_id=%L and reason='Bayar sewa mobil'$q$, :'m1'), '1');
select t_fail('M12 transaksi yang sama tidak bisa dicatat dua kali', format($q$select wd_manual(%L,%L,50000,'Bayar sewa mobil',null,true)$q$, :'m1', :'vinc'), 'sudah tercatat');
select t_eq('M13 saldo Vincent tidak berkurang dua kali', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'vinc'), '200000');
:as_mario
select t_fail('M14 member tidak bisa manual withdrawal', format($q$select wd_manual(%L,%L,1000,'x',null,true)$q$, gen_random_uuid(), :'mario'), 'berwenang');
:as_vinc
select t_eq('M15 Vincent melihat penarikan manualnya', $q$select count(*) from withdrawal_requests where source='manual' and status='paid'$q$, '1');

\echo ===== W1. WEEKLY PAYOUT: angka awal sesuai contoh (Mario 500/100/400, Ziko 350/0/350, Vincent 250/50/200)
:as_admin_b
select t_eq('W1a Mario', $q$select total_saldo||'/'||withdrawn||'/'||ready||'/'||status from wp_overview(wp_week_start(now())) where name='Mario'$q$, '500000/100000/400000/Pending');
select t_eq('W1b Ziko', $q$select total_saldo||'/'||withdrawn||'/'||ready||'/'||status from wp_overview(wp_week_start(now())) where name='Ziko'$q$, '350000/0/350000/Pending');
select t_eq('W1c Vincent', $q$select total_saldo||'/'||withdrawn||'/'||ready||'/'||status from wp_overview(wp_week_start(now())) where name='Vincent'$q$, '250000/50000/200000/Pending');
select t_eq('W1d hanya member bersaldo yang tampil', $q$select count(*) from wp_overview(wp_week_start(now()))$q$, '3');
select t_eq('W1e ringkasan dashboard Admin', $q$select total_balance||'/'||total_reserved||'/'||pending_count||'/'||pending_amount||'/'||weekly_paid||'/'||unsettled from pb_dashboard()$q$, '950000/0/0/0/0/3');
select t_eq('W1f minggu lalu kosong (saldo baru masuk minggu ini)', $q$select count(*) from wp_overview(wp_week_start(now())-7)$q$, '0');
select t_fail('W1g periode bukan Senin ditolak', $q$select * from wp_overview(wp_week_start(now())+1)$q$, 'Senin');

\echo ===== C. Saldo yang sudah dicadangkan tidak bisa dipakai dua kali (Ziko 350.000)
:as_ziko
select t_ok('C1 request 200000 (r3)', format($q$select wd_request(%L,200000,'perlengkapan',null)$q$, :'r3'));
select t_ok('C2 request 200000 (r4): pending belum mencadangkan', format($q$select wd_request(%L,200000,'operasional',null)$q$, :'r4'));
:as_admin_b
select t_ok('C3 approve r3 -> cadangan 200000', format($q$select wd_approve(%L)$q$, :'r3'));
select t_fail('C4 approve r4 ditolak: saldo tersedia tinggal 150000', format($q$select wd_approve(%L)$q$, :'r4'), 'tidak cukup');
:as_ziko
select t_fail('C5 request 160000 ditolak (tersedia 150000)', format($q$select wd_request(%L,160000,'operasional',null)$q$, gen_random_uuid()), 'melebihi saldo tersedia');
select t_ok('C6 request 150000 (r5) boleh', format($q$select wd_request(%L,150000,'operasional',null)$q$, :'r5'));
:as_admin_b
select t_ok('C7 approve r5 -> semua saldo dicadangkan', format($q$select wd_approve(%L)$q$, :'r5'));
select t_eq('C8 cadangan 350000, tersedia 0', format($q$select reserved||'/'||available from pb_summary(%L)$q$, :'ziko'), '350000/0');
select t_fail('C9 manual withdrawal tidak bisa memakai saldo yang dicadangkan', format($q$select wd_manual(%L,%L,1,'x',null,true)$q$, gen_random_uuid(), :'ziko'), 'melebihi saldo tersedia');
select t_fail('C10 pembayaran mingguan tidak bisa memakai saldo yang dicadangkan', format($q$select wp_pay(%L,wp_week_start(now()),%L,1,true)$q$, :'w9', :'ziko'), 'melebihi saldo tersedia');
:as_owner
select t_fail('C11 koreksi minus tidak bisa memakai saldo yang dicadangkan', format($q$select pb_correct(%L,-1,'x')$q$, :'ziko'), 'minus');
:as_admin_a
select t_fail('C12 pengurangan alokasi tidak bisa memakai saldo yang dicadangkan', format($q$select pb_allocate('h1',%L::jsonb)$q$, jsonb_build_array(jsonb_build_object('user_id',:'ziko','amount',100000))::text), 'tidak cukup');
:as_ziko
select t_fail('C13 request baru ditolak (tersedia 0)', format($q$select wd_request(%L,1,'operasional',null)$q$, gen_random_uuid()), 'melebihi saldo tersedia');
:as_admin_b
select t_ok('C14 reject r4 (masih pending)', format($q$select wd_reject(%L,'Saldo dicadangkan untuk permintaan lain')$q$, :'r4'));
select t_ok('C15 batalkan approval r5 -> cadangan dilepas', format($q$select wd_reject(%L,'Dibatalkan, uang tidak jadi diambil')$q$, :'r5'));
select t_eq('C16 cadangan tinggal r3 = 200000', format($q$select reserved||'/'||available from pb_summary(%L)$q$, :'ziko'), '200000/150000');
select t_fail('C17 permintaan yang dibatalkan tidak bisa dibayar', format($q$select wd_pay(%L,true)$q$, :'r5'), 'harus disetujui');

\echo ===== W2. WEEKLY PAYOUT: bayar satu / sebagian / semua
select t_eq('W2a Ziko: tersedia dihitung tanpa cadangan', $q$select reserved||'/'||remaining||'/'||ready from wp_overview(wp_week_start(now())) where name='Ziko'$q$, '200000/150000/150000');
select t_fail('W2b tanpa konfirmasi ditolak', format($q$select wp_pay(%L,wp_week_start(now()),%L,150000,false)$q$, :'w1', :'mario'), 'Konfirmasi');
select t_fail('W2c nominal nol ditolak', format($q$select wp_pay(%L,wp_week_start(now()),%L,0,true)$q$, :'w1', :'mario'), 'lebih besar dari nol');
select t_fail('W2d nominal melebihi saldo ditolak', format($q$select wp_pay(%L,wp_week_start(now()),%L,400001,true)$q$, :'w1', :'mario'), 'melebihi saldo tersedia');
select t_fail('W2e minggu lalu tidak bisa diproses', format($q$select wp_pay(%L,wp_week_start(now())-7,%L,1000,true)$q$, :'w1', :'mario'), 'minggu berjalan');
select t_fail('W2f minggu depan tidak bisa diproses', format($q$select wp_pay(%L,wp_week_start(now())+7,%L,1000,true)$q$, :'w1', :'mario'), 'minggu berjalan');
select t_fail('W2g periode bukan Senin ditolak', format($q$select wp_pay(%L,wp_week_start(now())+1,%L,1000,true)$q$, :'w1', :'mario'), 'Senin');
select t_eq('W2h semua penolakan tadi tidak mengubah saldo Mario', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'mario'), '400000');
select t_ok('W2i bayar sebagian Mario 150000', format($q$select wp_pay(%L,wp_week_start(now()),%L,150000,true)$q$, :'w1', :'mario'));
select t_eq('W2j saldo Mario 250000', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'mario'), '250000');
select t_eq('W2k status Partially Paid', $q$select status||'/'||paid||'/'||remaining||'/'||total_saldo||'/'||ready from wp_overview(wp_week_start(now())) where name='Mario'$q$, 'Partially Paid/150000/250000/500000/400000');
select t_fail('W2l pembayaran yang sama (ID sama) tidak diproses dua kali', format($q$select wp_pay(%L,wp_week_start(now()),%L,150000,true)$q$, :'w1', :'mario'), 'sudah tercatat');
select t_eq('W2m saldo Mario tetap 250000 setelah refresh/kirim ulang', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'mario'), '250000');
select t_eq('W2n detail pembayaran: Admin B, waktu, saldo sebelum/sesudah', format($q$select (paid_by_name='Admin B' and paid_at is not null and balance_before=400000 and balance_after=250000)::text from weekly_payout_details where id=%L$q$, :'w1'), 'true');
select t_eq('W2o ledger payout mingguan satu baris', format($q$select count(*) from personal_balance_ledger where kind='payout mingguan' and ref_id=%L and amount=-150000$q$, :'w1'), '1');
select t_ok('W2p bayar penuh Vincent (nominal otomatis)', format($q$select wp_pay(%L,wp_week_start(now()),%L,null,true)$q$, :'w3', :'vinc'));
select t_eq('W2q Vincent Paid, angka sesuai contoh (250/50/200)', $q$select status||'/'||total_saldo||'/'||withdrawn||'/'||ready||'/'||remaining from wp_overview(wp_week_start(now())) where name='Vincent'$q$, 'Paid/250000/50000/200000/0');
select t_fail('W2r tidak ada saldo lagi untuk dibayar', format($q$select wp_pay(%L,wp_week_start(now()),%L,null,true)$q$, :'w2', :'vinc'), 'tidak ada saldo|lebih besar dari nol');
select t_fail('W2s pay_all tanpa konfirmasi ditolak', format($q$select wp_pay_all(wp_week_start(now()),%L::jsonb,false)$q$, jsonb_build_array(jsonb_build_object('id',:'w4','user_id',:'mario'))::text), 'Konfirmasi');
select t_eq('W2t pay_all: bayar yang memenuhi syarat, lewati yang kosong', format($q$select wp_pay_all(wp_week_start(now()),%L::jsonb,true)::text$q$,
  jsonb_build_array(jsonb_build_object('id',:'w4','user_id',:'mario'),jsonb_build_object('id',:'w5','user_id',:'ziko'),jsonb_build_object('id',:'w6','user_id',:'vinc'))::text),
  '{"paid": 2, "total": 400000, "skipped": 1}');
select t_eq('W2u saldo setelah pay_all: Mario 0, Ziko 200000 (dicadangkan), Vincent 0', $q$select (select balance from personal_balance_accounts where user_id='00000000-0000-0000-0000-000000000004')||'/'||(select balance from personal_balance_accounts where user_id='00000000-0000-0000-0000-000000000005')||'/'||(select balance from personal_balance_accounts where user_id='00000000-0000-0000-0000-000000000006')$q$, '0/200000/0');
select t_fail('W2v kirim ulang pay_all dengan ID sama (refresh) ditolak utuh', format($q$select wp_pay_all(wp_week_start(now()),%L::jsonb,true)::text$q$,
  jsonb_build_array(jsonb_build_object('id',:'w7','user_id',:'mario'),jsonb_build_object('id',:'w5','user_id',:'ziko'))::text), 'sudah tercatat');
select t_eq('W2w pay_all baru tidak membayar apa pun lagi', format($q$select wp_pay_all(wp_week_start(now()),%L::jsonb,true)::text$q$,
  jsonb_build_array(jsonb_build_object('id',:'w7','user_id',:'mario'),jsonb_build_object('id',:'w8','user_id',:'ziko'),jsonb_build_object('id',:'w9','user_id',:'vinc'))::text),
  '{"paid": 0, "total": 0, "skipped": 3}');
select t_eq('W2x status akhir minggu: Mario Paid 500/100/400', $q$select status||'/'||total_saldo||'/'||withdrawn||'/'||ready from wp_overview(wp_week_start(now())) where name='Mario'$q$, 'Paid/500000/100000/400000');
select t_eq('W2y Ziko Paid, cadangan 200000 tidak ikut dibayar', $q$select status||'/'||paid||'/'||reserved||'/'||remaining from wp_overview(wp_week_start(now())) where name='Ziko'$q$, 'Paid/150000/200000/0');
select t_eq('W2z total pembayaran mingguan = 750000', $q$select weekly_paid||'/'||unsettled from pb_dashboard()$q$, '750000/0');
select t_ok('W3a mark as paid r3 (Ziko) dari cadangan', format($q$select wd_pay(%L,true)$q$, :'r3'));
select t_eq('W3b Ziko: saldo 0, cadangan 0 (tidak minus, tidak dua kali)', format($q$select balance||'/'||reserved from personal_balance_accounts where user_id=%L$q$, :'ziko'), '0/0');
select t_eq('W3c ringkasan Admin akhir: semua nol', $q$select total_balance||'/'||total_reserved||'/'||pending_count||'/'||unsettled from pb_dashboard()$q$, '0/0/0/0');

\echo ===== F. Riwayat keuangan member
:as_mario
select t_eq('F1 riwayat Mario: 4 baris ledger + 1 permintaan ditolak', $q$select count(*) from pb_history()$q$, '5');
select t_eq('F2 saldo setelah transaksi terakhir = saldo akun', $q$select balance_after from pb_history() where row_key like 'l%' order by at desc, row_key desc limit 1$q$, '0');
select t_eq('F3 alokasi tercatat sebagai saldo masuk + nama heist', $q$select amount_in||'/'||heist_title||'/'||balance_after from pb_history() where kind='alokasi'$q$, '500000/Pacific/500000');
select t_eq('F4 withdrawal: keluar 100000, saldo 400000, status Paid', $q$select amount_out||'/'||balance_after||'/'||status from pb_history() where kind='penarikan' and row_key like 'l%'$q$, '100000/400000/Paid');
select t_eq('F5 permintaan ditolak tampil dengan alasan, tanpa mengubah saldo', $q$select (status='Rejected' and amount_out=0 and requested=10000 and reason like '%bensin ditanggung tim%')::text from pb_history() where row_key like 'w%'$q$, 'true');
select t_eq('F6 ringkasan My Balance', $q$select balance||'/'||available||'/'||total_earned||'/'||total_withdrawn||'/'||total_weekly_paid from pb_summary()$q$, '0/0/500000/100000/400000');
:as_ziko
select t_eq('F7 riwayat Ziko: 3 ledger + 2 permintaan ditolak', $q$select count(*) from pb_history()$q$, '5');
select t_eq('F8 ringkasan Ziko', $q$select balance||'/'||total_earned||'/'||total_withdrawn||'/'||total_weekly_paid from pb_summary()$q$, '0/350000/200000/150000');
:as_admin_b
select t_eq('F9 admin B melihat riwayat member mana pun', format($q$select count(*) from pb_history(%L)$q$, :'mario'), '5');
select t_eq('F10 admin B melihat seluruh ledger', $q$select count(*) from personal_balance_ledger$q$, '10');
:as_admin_a
select t_eq('F11 admin A juga melihat riwayat keuangan member', format($q$select count(*) from pb_history(%L)$q$, :'mario'), '5');
select t_eq('F12 admin A melihat seluruh ledger', $q$select count(*) from personal_balance_ledger$q$, '10');

\echo ===== O. OWNER: awasi & koreksi dengan audit log
:as_owner
select t_eq('O1 owner melihat semua permintaan', $q$select count(*) from withdrawal_requests$q$, '6');
select t_fail('O2 koreksi tanpa alasan ditolak', format($q$select pb_correct(%L,1000,'')$q$, :'vinc'), 'Alasan');
select t_ok('O3 koreksi +1000 dengan alasan', format($q$select pb_correct(%L,1000,'Selisih hitung manual')$q$, :'vinc'));
select t_eq('O4 koreksi masuk ledger sebagai Adjustment + audit', format($q$select (select count(*) from personal_balance_ledger where kind='koreksi' and user_id=%L and note='Selisih hitung manual')||'/'||(select count(*) from personal_balance_audit_logs where action='koreksi' and reason='Selisih hitung manual')$q$, :'vinc'), '1/1');
select t_ok('O5 owner juga boleh manual withdrawal (akses penuh)', format($q$select wd_manual(%L,%L,1000,'Pengembalian selisih',null,true)$q$, :'m2', :'vinc'));
select t_eq('O6 saldo Vincent 0 lagi', format($q$select balance from personal_balance_accounts where user_id=%L$q$, :'vinc'), '0');
select t_eq('O7 owner melihat audit log saldo', $q$select (count(*)>=10)::text from personal_balance_audit_logs$q$, 'true');
select t_eq('O8 audit_log umum juga menerima catatan saldo', $q$select (count(*)>=10)::text from audit_log where action like 'saldo%'$q$, 'true');

\echo ===== I. Riwayat tidak bisa dihapus / diubah, saldo tidak bisa minus (bahkan oleh superuser)
:as_su
select t_fail('I1 ledger tidak bisa diubah', $q$update personal_balance_ledger set amount=1$q$, 'tidak boleh diubah');
select t_fail('I2 ledger tidak bisa dihapus', $q$delete from personal_balance_ledger$q$, 'tidak boleh diubah');
select t_fail('I3 audit log tidak bisa dikosongkan', $q$truncate personal_balance_audit_logs$q$, 'tidak boleh diubah');
select t_fail('I4 permintaan tidak bisa dihapus', $q$delete from withdrawal_requests$q$, 'tidak boleh diubah');
select t_fail('I5 nominal permintaan tidak bisa diubah', $q$update withdrawal_requests set amount=amount+1$q$, 'tidak boleh diubah');
select t_fail('I6 permintaan paid tidak bisa dikembalikan ke pending', $q$update withdrawal_requests set status='pending' where status='paid'$q$, 'tidak diizinkan');
select t_fail('I7 catatan pembayaran tidak bisa dihapus', $q$delete from withdrawal_payments$q$, 'tidak boleh diubah');
select t_fail('I8 detail payout tidak bisa diubah', $q$update weekly_payout_details set amount=1$q$, 'tidak boleh diubah');
select t_fail('I9 audit log saldo tidak bisa dihapus', $q$delete from personal_balance_audit_logs$q$, 'tidak boleh diubah');
select t_fail('I10 saldo tidak bisa dibuat minus', $q$update personal_balance_accounts set balance=-1$q$, 'check');
select t_fail('I11 cadangan tidak bisa melebihi saldo', $q$update personal_balance_accounts set reserved=balance+1$q$, 'check');
select t_fail('I12 satu withdrawal tidak bisa punya dua baris ledger', format($q$insert into personal_balance_ledger(user_id,kind,amount,ref_id) values(%L,'penarikan',-1,%L)$q$, :'mario', :'r1'), 'duplicate|unique|pb_ref_once');
select t_eq('I13 invarian: saldo akun = jumlah ledger (semua akun)', $q$select count(*) from personal_balance_accounts a where a.balance<>coalesce((select sum(l.amount) from personal_balance_ledger l where l.user_id=a.user_id),0)$q$, '0');
select t_eq('I14 invarian: cadangan = jumlah permintaan approved', $q$select count(*) from personal_balance_accounts a where a.reserved<>coalesce((select sum(r.amount) from withdrawal_requests r where r.user_id=a.user_id and r.status='approved'),0)$q$, '0');
select t_eq('I15 invarian: tiap withdrawal paid punya tepat satu ledger & satu catatan pembayaran', $q$select count(*) from withdrawal_requests r where r.status='paid' and ((select count(*) from personal_balance_ledger l where l.kind='penarikan' and l.ref_id=r.id)<>1 or (select count(*) from withdrawal_payments p where p.request_id=r.id)<>1)$q$, '0');
select t_eq('I16 invarian: tiap payout mingguan punya tepat satu ledger', $q$select count(*) from weekly_payout_details d where (select count(*) from personal_balance_ledger l where l.kind='payout mingguan' and l.ref_id=d.id)<>1$q$, '0');
select t_eq('I17 saldo pribadi terpisah dari kas bersama: t_ledger tidak tersentuh sama sekali', $q$select count(*) from t_ledger$q$, '0');
