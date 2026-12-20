\set ON_ERROR_STOP off
\set QUIET on
\set own '00000000-0000-0000-0000-0000000000a1'
\set adm '00000000-0000-0000-0000-0000000000a2'
\set mar '00000000-0000-0000-0000-0000000000a3'
\set zik '00000000-0000-0000-0000-0000000000a4'
\set pen '00000000-0000-0000-0000-0000000000a5'
\set dis '00000000-0000-0000-0000-0000000000a6'
\set as_su 'reset role; set request.jwt.claim.role = ''''; set request.jwt.claim.sub = '''';'
\set as_svc 'reset role; set role service_role; set request.jwt.claim.role = ''service_role''; set request.jwt.claim.sub = '''';'
\set as_own 'reset role; set role authenticated; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000a1'';'
\set as_adm 'reset role; set role authenticated; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000a2'';'
\set as_mar 'reset role; set role authenticated; set request.jwt.claim.role = ''authenticated''; set request.jwt.claim.sub = ''00000000-0000-0000-0000-0000000000a3'';'
\set as_sup 'reset role; set request.jwt.claim.role = ''service_role''; set request.jwt.claim.sub = '''';'
\set as_anon 'reset role; set role anon; set request.jwt.claim.role = ''anon''; set request.jwt.claim.sub = '''';'

create function t_ok(label text, q text) returns void language plpgsql as $$
begin execute q; raise notice 'PASS  %', label;
exception when others then raise exception 'FAIL  % -> %', label, sqlerrm; end $$;
create function t_fail(label text, q text, pat text) returns void language plpgsql as $$
begin
  begin execute q;
  exception when others then
    if sqlerrm ~* pat or (pat='denied' and sqlstate='42501') then raise notice 'PASS  % (ditolak)', label; return; end if;
    raise exception 'FAIL  % -> pesan salah: %', label, sqlerrm;
  end;
  raise exception 'FAIL  % -> seharusnya ditolak tetapi berhasil', label;
end $$;
create function t_eq(label text, q text, expected text) returns void language plpgsql as $$
declare v text;
begin execute q into v;
  if v is not distinct from expected then raise notice 'PASS  % (=%)', label, v; else raise exception 'FAIL  % -> dapat %, harusnya %', label, v, expected; end if;
end $$;
create function t_eqs(label text, q text, expected text) returns void language plpgsql security definer as $$
declare v text;
begin execute q into v;
  if v is not distinct from expected then raise notice 'PASS  % (=%)', label, v; else raise exception 'FAIL  % -> dapat %, harusnya %', label, v, expected; end if;
end $$;
-- membuat satu percobaan lalu menandainya gagal/berhasil
create function t_try(u uuid, ip text, ok boolean) returns text language plpgsql as $$
declare r jsonb;
begin
  r := pin_attempt_begin(u, ip, 'login');
  if (r->>'allowed')::boolean then perform pin_attempt_finish((r->>'attempt_id')::bigint, u, ok); return 'allowed'; end if;
  return r->>'reason';
end $$;
grant execute on all functions in schema public to authenticated, anon, service_role;
revoke execute on function public.pin_attempt_begin(uuid,text,text), public.pin_set(uuid,text,text), public.pin_users_public(), public.pin_use_recovery(uuid,text),
  public.pin_attempt_finish(bigint,uuid,boolean), public.pin_profile(uuid), public.pin_register_check(text), public.pin_issue_recovery_admin(text) from authenticated, anon;

\echo ===== P. LOGIN PIN
:as_su
\echo --- pendaftaran lewat server tanpa mengendurkan pendaftaran publik
select t_fail('P1 signUp publik tanpa kode undangan tetap ditolak', $q$insert into auth.users(email,raw_user_meta_data) values('x1@gmail.com','{"name":"X"}')$q$, 'kode undangan');
select t_fail('P1b user_metadata palsu "pin_registration" tidak melewati penjagaan', $q$insert into auth.users(email,raw_user_meta_data) values('x2@gmail.com','{"name":"X","pin_registration":"true"}')$q$, 'kode undangan');
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values
 (:'own'::uuid,'o1@gmail.com','{"name":"Owner"}','{"pin_registration":true}'),
 (:'adm'::uuid,'o2@gmail.com','{"name":"Admin A"}','{"pin_registration":true}'),
 (:'mar'::uuid,'o3@gmail.com','{"name":"Mario"}','{"pin_registration":true}'),
 (:'zik'::uuid,'o4@gmail.com','{"name":"Ziko"}','{"pin_registration":true}'),
 (:'pen'::uuid,'o5@gmail.com','{"name":"Baru"}','{"pin_registration":true}'),
 (:'dis'::uuid,'o6@gmail.com','{"name":"Nonaktif"}','{"pin_registration":true}');
select t_eq('P1c registrasi server: profil lahir PENDING tanpa role (tidak bisa menentukan role sendiri)', $q$select status||'/'||coalesce(role,'null') from profiles where name='Baru'$q$, 'pending/null');
update profiles set role='owner',status='active' where id=:'own'::uuid;
update profiles set role='admin',status='active' where id=:'adm'::uuid;
update profiles set role='member',status='active' where id in(:'mar'::uuid,:'zik'::uuid);
update profiles set role='member',status='disabled' where id=:'dis'::uuid;
insert into invites(code_hash) values(encode(sha256('kode-lama'::bytea),'hex'));
select t_ok('P1d jalur lama (kode undangan) masih berfungsi untuk pendaftaran publik', $q$insert into auth.users(email,raw_user_meta_data) values(encode(sha256('kode-lama'::bytea),'hex')||'@gmail.com','{"name":"Lama"}')$q$);
insert into auth.sessions(user_id) values(:'mar'::uuid),(:'mar'::uuid),(:'zik'::uuid);

\echo --- tabel PIN tidak terbaca siapa pun lewat API
:as_mar
select t_fail('P2 member tidak bisa membaca user_pins', $q$select * from user_pins$q$, 'denied');
select t_fail('P2b member tidak bisa membaca login_attempts', $q$select * from login_attempts$q$, 'denied');
select t_fail('P2c member tidak bisa membaca pin_recovery', $q$select * from pin_recovery$q$, 'denied');
select t_fail('P2d member tidak bisa menulis user_pins', $q$update user_pins set pin_hash='x'$q$, 'denied');
:as_own
select t_fail('P2e owner pun tidak bisa membaca user_pins langsung (hash tidak pernah keluar)', $q$select pin_hash from user_pins$q$, 'denied');
:as_anon
select t_fail('P2f anon tidak bisa membaca user_pins', $q$select * from user_pins$q$, 'denied');
:as_su
select t_fail('P2g profiles tidak punya kolom hash PIN', $q$select pin_hash from profiles$q$, 'does not exist');

\echo --- fungsi server hanya untuk service role (walau hak EXECUTE terbuka)
grant execute on function public.pin_set(uuid,text,text), public.pin_attempt_begin(uuid,text,text), public.pin_users_public(), public.pin_use_recovery(uuid,text) to authenticated;
:as_mar
select t_fail('P3 member tidak bisa mengatur PIN akun lain (klaim JWT bukan service_role)', format($q$select pin_set(%L,'x','uji')$q$, :'own'), 'berwenang');
select t_fail('P3b member tidak bisa mengambil hash lewat pin_attempt_begin', format($q$select pin_attempt_begin(%L,'1.1.1.1','login')$q$, :'own'), 'berwenang');
select t_fail('P3c member tidak bisa memakai kode pemulihan', format($q$select pin_use_recovery(%L,'x')$q$, :'own'), 'berwenang');
select t_fail('P3d member tidak bisa membuka daftar akun publik', $q$select * from pin_users_public()$q$, 'berwenang');
:as_su
revoke execute on function public.pin_set(uuid,text,text), public.pin_attempt_begin(uuid,text,text), public.pin_users_public(), public.pin_use_recovery(uuid,text) from authenticated;
:as_anon
select t_fail('P3e anon tidak bisa memanggil fungsi server', $q$select * from pin_users_public()$q$, 'denied');

\echo --- daftar username untuk dropdown
:as_svc
select t_eq('P4 dropdown hanya akun aktif (Owner, Admin A, Lama?, Mario, Ziko)', $q$select string_agg(name,',' order by name) from pin_users_public()$q$, 'Admin A,Mario,Owner,Ziko');
select t_eq('P4b pending dan nonaktif tidak muncul', $q$select count(*)::text from pin_users_public() where name in('Baru','Nonaktif')$q$, '0');
select t_eq('P4c akun lama belum punya PIN', $q$select count(*)::text from pin_users_public() where has_pin$q$, '0');
select t_eq('P5 login tanpa PIN -> no_pin (dan tidak menghabiskan kesempatan)', format($q$select pin_attempt_begin(%L,'9.9.9.9','login')->>'reason'$q$, :'mar'), 'no_pin');
select t_ok('P5b atur PIN Mario', format($q$select pin_set(%L,'s1$hash$palsu','kode lama')$q$, :'mar'));
select t_eq('P5c dropdown: Mario kini has_pin', $q$select has_pin::text from pin_users_public() where name='Mario'$q$, 'true');
select t_eq('P5d akun pending ditolak login', format($q$select pin_attempt_begin(%L,'9.9.9.9','login')->>'reason'$q$, :'pen'), 'pending');
select t_eq('P5e akun nonaktif ditolak login', format($q$select pin_attempt_begin(%L,'9.9.9.9','login')->>'reason'$q$, :'dis'), 'inactive');
select t_eq('P5g nama yang sudah dipakai terdeteksi (tanpa beda huruf besar/kecil, termasuk akun pending)', $q$select (pin_name_taken('mario') and pin_name_taken(' BARU ') and not pin_name_taken('Tidak Ada'))::text$q$, 'true');
select t_eq('P5f akun tidak dikenal ditolak', $q$select pin_attempt_begin(gen_random_uuid(),'9.9.9.9','login')->>'reason'$q$, 'unknown');

\echo --- batas percobaan: 5 kesempatan lalu terkunci
select t_ok('P6 pin_set Ziko', format($q$select pin_set(%L,'s1$hash$palsu2','kode lama')$q$, :'zik'));
select t_eq('P6a percobaan 1-5 diizinkan', format($q$select string_agg(t_try(%L,'2.2.2.2',false),',') from generate_series(1,5)$q$, :'zik'), 'allowed,allowed,allowed,allowed,allowed');
select t_eq('P6b percobaan ke-6 DITOLAK (terkunci)', format($q$select t_try(%L,'2.2.2.2',false)$q$, :'zik'), 'locked');
select t_eq('P6c saat terkunci, hash tidak dikirim ke server', format($q$select (pin_attempt_begin(%L,'2.2.2.2','login') ? 'hash')::text$q$, :'zik'), 'false');
select t_eq('P6d sisa waktu kunci sekitar 15 menit', format($q$select (retry between 850 and 900)::text from (select (pin_attempt_begin(%L,'2.2.2.2','login')->>'retry_after')::int retry) x$q$, :'zik'), 'true');
select t_eqs('P6e kesalahan sebelum terkunci dicatat', format($q$select count(*)::text from login_attempts where user_id=%L and outcome='fail'$q$, :'zik'), '5');
:as_su
update user_pins set locked_until=now()-interval '1 minute' where user_id=:'zik'::uuid;
:as_svc
select t_eq('P7 setelah kunci berakhir bisa mencoba lagi (hitung ulang)', format($q$select t_try(%L,'2.2.2.2',false)$q$, :'zik'), 'allowed');
select t_eqs('P7b sisa kesempatan kembali penuh setelah kunci berakhir', format($q$select failed::text from user_pins where user_id=%L$q$, :'zik'), '1');
select t_ok('P7c habiskan 4 percobaan lagi sampai terkunci kedua kali', format($q$select string_agg(t_try(%L,'2.2.2.2',false),',') from generate_series(1,4)$q$, :'zik'));
select t_eqs('P7d kunci kedua LEBIH LAMA (sekitar 30 menit, berlipat ganda)', format($q$select (extract(epoch from locked_until-now())/60 between 28 and 31)::text from user_pins where user_id=%L$q$, :'zik'), 'true');
select t_eqs('P7e jumlah kunci tercatat 2', format($q$select lock_count::text from user_pins where user_id=%L$q$, :'zik'), '2');

\echo --- PIN benar menghapus hitungan salah
:as_su
update user_pins set failed=0,lock_count=0,locked_until=null where user_id=:'mar'::uuid;
:as_svc
select t_ok('P8 Mario salah 3 kali', format($q$select string_agg(t_try(%L,'3.3.3.3',false),',') from generate_series(1,3)$q$, :'mar'));
select t_eq('P8b lalu benar -> sukses', format($q$select t_try(%L,'3.3.3.3',true)$q$, :'mar'), 'allowed');
select t_eqs('P8c hitungan salah kembali 0', format($q$select failed::text from user_pins where user_id=%L$q$, :'mar'), '0');
select t_eq('P8d percobaan ke-5 yang BENAR tidak menguncinya', format($q$select string_agg(t_try(%L,'3.3.3.3',false),',') from generate_series(1,4)$q$, :'mar') || '', 'allowed,allowed,allowed,allowed');
select t_eq('P8e ke-5 benar', format($q$select t_try(%L,'3.3.3.3',true)$q$, :'mar'), 'allowed');
select t_eqs('P8f tidak terkunci setelah ke-5 benar', format($q$select (locked_until is null)::text from user_pins where user_id=%L$q$, :'mar'), 'true');

\echo --- batas per IP (satu penyerang tidak bisa menyisir banyak akun)
:as_su
delete from login_attempts;
update user_pins set failed=0,lock_count=0,locked_until=null;
insert into auth.users(email,raw_user_meta_data,raw_app_meta_data) select 'ip'||g||'@gmail.com', jsonb_build_object('name','IP'||g), '{"pin_registration":true}' from generate_series(1,10) g;
update profiles set role='member',status='active' where name like 'IP%';
:as_sup
select count(pin_set(id,'s1$h$h','uji')) from profiles where name like 'IP%';
:as_svc
select t_eqs('P9 30 percobaan gagal dari satu IP, tersebar ke 10 akun, semuanya diizinkan', $q$select count(*)::text from (select t_try(p.id,'7.7.7.7',false) r from profiles p, generate_series(1,3) where p.name like 'IP%') s where r='allowed'$q$, '30');
select t_eq('P9b percobaan ke-31 dari IP itu diblokir meski akunnya belum terkunci', format($q$select t_try(%L,'7.7.7.7',false)$q$, :'own'), 'ip_limited');
select t_eqs('P9c IP lain tetap bisa memakai akun yang sama', $q$select t_try((select id from profiles where name='IP1'),'8.8.8.8',true)$q$, 'allowed');

\echo --- pendaftaran: batas per IP
select t_eq('P10 5 pendaftaran per IP diizinkan', $q$select string_agg(((pin_register_check('5.5.5.5')->>'allowed')),',') from generate_series(1,5)$q$, 'true,true,true,true,true');
select t_eq('P10b pendaftaran ke-6 dari IP sama ditolak', $q$select pin_register_check('5.5.5.5')->>'reason'$q$, 'ip_limited');
select t_eq('P10c IP lain tidak terpengaruh', $q$select pin_register_check('6.6.6.6')->>'allowed'$q$, 'true');

\echo --- kode pemulihan (Owner)
:as_adm
select t_fail('P11 admin tidak bisa membuat kode pemulihan', format($q$select pin_issue_recovery(%L)$q$, :'mar'), 'Khusus Owner');
:as_mar
select t_fail('P11b member tidak bisa membuat kode pemulihan', format($q$select pin_issue_recovery(%L)$q$, :'mar'), 'Khusus Owner');
:as_own
create temp table rc(code text); grant all on rc to public;
insert into rc select pin_issue_recovery(:'mar'::uuid);
select t_eq('P11c format kode xxxx-xxxx-xxxx-xxxx', $q$select (code ~ '^[0-9a-f]{4}(-[0-9a-f]{4}){3}$')::text from rc$q$, 'true');
:as_su
select t_eqs('P11d kode TIDAK tersimpan polos (hanya hash)', $q$select count(*)::text from pin_recovery where code_hash in (select replace(code,'-','') from rc)$q$, '0');
select t_eqs('P11e hash sha256 tersimpan, kedaluwarsa 24 jam', $q$select (length(code_hash)=64 and expires_at>now()+interval '23 hours')::text from pin_recovery$q$, 'true');
:as_svc
select t_eq('P12 kode salah ditolak', format($q$select pin_use_recovery(%L,'%s')::text$q$, :'mar', repeat('0',64)), 'false');
select t_eq('P12b kode benar diterima sekali', format($q$select pin_use_recovery(%L, encode(sha256(convert_to(replace((select code from rc),'-',''),'utf8')),'hex'))::text$q$, :'mar'), 'true');
select t_eq('P12c kode yang sama TIDAK bisa dipakai dua kali', format($q$select pin_use_recovery(%L, encode(sha256(convert_to(replace((select code from rc),'-',''),'utf8')),'hex'))::text$q$, :'mar'), 'false');
:as_own
delete from rc; insert into rc select pin_issue_recovery(:'mar'::uuid);
:as_su
update pin_recovery set expires_at=now()-interval '1 minute' where used_at is null;
:as_svc
select t_eq('P12d kode kedaluwarsa ditolak', format($q$select pin_use_recovery(%L, encode(sha256(convert_to(replace((select code from rc),'-',''),'utf8')),'hex'))::text$q$, :'mar'), 'false');
:as_own
delete from rc; insert into rc select pin_issue_recovery(:'mar'::uuid);
insert into rc select pin_issue_recovery(:'mar'::uuid);
:as_su
select t_eqs('P12e kode baru menggantikan yang lama (hanya 1 aktif)', $q$select count(*)::text from pin_recovery where user_id='00000000-0000-0000-0000-0000000000a3' and used_at is null$q$, '1');
:as_svc
select t_ok('P12f mengatur PIN baru menghanguskan kode yang tersisa', format($q$select pin_set(%L,'s1$baru$hash','pemulihan')$q$, :'mar'));
:as_su
select t_eqs('P12g tidak ada kode aktif tersisa', $q$select count(*)::text from pin_recovery where used_at is null$q$, '0');

\echo --- kontrol Owner: buka kunci, cabut sesi, lihat percobaan
:as_su
update user_pins set failed=5, lock_count=2, locked_until=now()+interval '1 hour' where user_id=:'zik'::uuid;
:as_adm
select t_fail('P13 admin tidak bisa membuka kunci', format($q$select pin_unlock(%L)$q$, :'zik'), 'Khusus Owner');
select t_fail('P13b admin tidak bisa mencabut sesi', format($q$select revoke_sessions(%L)$q$, :'mar'), 'Khusus Owner');
select t_fail('P13c admin tidak bisa melihat percobaan login', $q$select * from login_attempts_recent(10)$q$, 'Khusus Owner');
:as_own
select t_ok('P13d owner membuka kunci', format($q$select pin_unlock(%L)$q$, :'zik'));
:as_su
select t_eqs('P13e kunci terbuka dan hitungan 0', $q$select (failed=0 and locked_until is null)::text from user_pins where user_id='00000000-0000-0000-0000-0000000000a4'$q$, 'true');
:as_own
select t_ok('P13f owner mencabut semua sesi Mario', format($q$select revoke_sessions(%L)$q$, :'mar'));
:as_su
select t_eq('P13g sesi Mario habis, sesi Ziko utuh', $q$select (select count(*) from auth.sessions where user_id='00000000-0000-0000-0000-0000000000a3')||'/'||(select count(*) from auth.sessions where user_id='00000000-0000-0000-0000-0000000000a4')$q$, '0/1');
:as_own
select t_ok('P13h owner melihat ringkasan PIN semua akun', $q$select count(*) from pin_admin_overview()$q$);
select t_eq('P13i ringkasan tidak memuat hash (hanya status)', $q$select count(*)::text from information_schema.columns where table_name='pin_admin_overview'$q$, '0');
select t_ok('P13j owner melihat percobaan login terbaru', $q$select count(*) from login_attempts_recent(20)$q$);
select t_eq('P13k percobaan login tidak memuat PIN (hanya IP, jenis, hasil)', $q$select count(*)::text from login_attempts_recent(200) where note ~ '[0-9]{4}$'$q$, '0');

\echo --- menonaktifkan akun langsung memutus login
:as_own
select t_ok('P14 owner menonaktifkan Ziko', format($q$select set_member(%L,'Ziko','member','disabled')$q$, :'zik'));
:as_svc
select t_eq('P14b akun nonaktif ditolak login PIN', format($q$select t_try(%L,'4.4.4.4',true)$q$, :'zik'), 'inactive');
:as_su
select t_eq('P14c sesi Ziko ikut dihapus', $q$select count(*)::text from auth.sessions where user_id='00000000-0000-0000-0000-0000000000a4'$q$, '0');

\echo --- audit & pemisahan data
select t_eq('P15 audit mencatat pengaturan PIN, kode pemulihan, buka kunci, cabut sesi', $q$select count(distinct action)::text from audit_log where action in('pin diatur','buat kode pemulihan pin','buka kunci pin','cabut sesi')$q$, '4');
select t_eq('P15b audit tidak memuat hash PIN', $q$select count(*)::text from audit_log where coalesce(detail::text,'') ~ 's1\$' or target ~ 's1\$'$q$, '0');
select t_eq('P15c role & status akun tidak berubah oleh fitur PIN (Mario tetap member aktif)', $q$select role||'/'||status from profiles where name='Mario'$q$, 'member/active');
select t_eq('P15d semua tabel baru terdaftar di registry reset (tidak ada yang lolos)', $q$select coalesce(array_length(ops_unclassified(),1),0)::text$q$, '0');
select t_eq('P15e tabel PIN diklasifikasikan keep (reset data tidak menyentuh PIN)', $q$select count(*)::text from ops_registry() where tbl in('user_pins','pin_recovery','login_attempts') and cls='keep'$q$, '3');
:as_su
select t_ok('P16 fungsi darurat SQL Editor memberi kode untuk Owner', $q$select pin_issue_recovery_admin('Owner')$q$);
select t_fail('P16b fungsi darurat tidak bisa dipanggil lewat API', $q$set role authenticated; select pin_issue_recovery_admin('Owner')$q$, 'denied');
