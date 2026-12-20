-- ============================================================================
-- pin.sql  Login username + PIN 4 digit.
-- Jalankan SETELAH semua file lain (schema, treasury, roles, tasks, vault, payout, reset, admin). Aman diulang.
--
-- Prinsip keamanan:
--  * PIN tidak pernah disimpan polos. Hash dihitung di server aplikasi (scrypt + "pepper" rahasia di env Vercel),
--    lalu disimpan di user_pins. Tabel ini tidak bisa dibaca anon/authenticated (hanya service_role lewat fungsi).
--  * Pembatas percobaan ada di database dan MENGHITUNG SEBELUM PIN DIPERIKSA, dengan kunci baris. Jadi 1000 tebakan
--    paralel pun hanya mendapat 5 kesempatan per jendela kunci. Kunci berlipat ganda (15 mnt, 30 mnt, 1 jam ... 24 jam).
--  * Batas per IP mencegah satu penyerang menyisir banyak akun.
--  * Akun lama tidak dihapus dan role tidak berubah. Mereka mengatur PIN pertama kali dengan kode akses lama
--    atau kode pemulihan dari Owner.
-- ============================================================================

-- 1. Tabel ---------------------------------------------------------------------------------------------------
create table if not exists public.user_pins(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  pin_hash text,
  failed int not null default 0,
  lock_count int not null default 0,
  locked_until timestamptz,
  pin_set_at timestamptz,
  updated_at timestamptz not null default now());
create table if not exists public.pin_recovery(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null, used_at timestamptz,
  created_by uuid, created_at timestamptz not null default now());
create table if not exists public.login_attempts(
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references public.profiles(id) on delete set null,
  ip text, kind text not null check(kind in('login','setup','register')),
  outcome text not null default 'pending' check(outcome in('pending','ok','fail','blocked')),
  note text);
create index if not exists login_attempts_ip_at on public.login_attempts(ip, at desc);
create index if not exists login_attempts_user_at on public.login_attempts(user_id, at desc);

do $$ declare t text; begin
  foreach t in array array['user_pins','pin_recovery','login_attempts'] loop
    execute format('alter table public.%I enable row level security; revoke all on public.%I from anon, authenticated', t, t);
  end loop;
end $$;

-- 2. Pendaftaran lewat server (PIN) tanpa kode undangan; pendaftaran publik lama tetap wajib kode ---------------
-- raw_app_meta_data hanya bisa diisi oleh service role (Admin API), tidak oleh signUp publik.
create or replace function public.check_invite() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if coalesce(new.raw_app_meta_data->>'pin_registration','')='true' then return new; end if;
  perform 1 from invites where code_hash=split_part(new.email,'@',1) and used_by is null and not revoked and expires_at>now() for update;
  if not found then raise exception 'kode undangan tidak valid'; end if;
  return new;
end $$;

-- 3. Penjaga: fungsi di bawah hanya untuk service role (server aplikasi). Dicek lewat klaim JWT, jadi tetap aman
--    walau hak EXECUTE suatu saat terbuka lagi oleh skrip lain (mis. "grant execute on all functions").
create or replace function public.pin_is_service() returns boolean language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role') = 'service_role' $$;

create or replace function public.pin_service_guard() returns void language plpgsql as $$
begin if not pin_is_service() then raise exception 'Tidak berwenang'; end if; end $$;

-- 3b. Tiket pendaftaran (lihat register-fix.sql untuk penjelasan)
create table if not exists public.pin_reg_tickets(
  email text primary key,
  expires_at timestamptz not null default now() + interval '5 minutes');
alter table public.pin_reg_tickets enable row level security;
revoke all on public.pin_reg_tickets from anon, authenticated;

create or replace function public.pin_reg_ticket(p_email text) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform pin_service_guard();
  delete from pin_reg_tickets where expires_at < now();
  insert into pin_reg_tickets(email) values (lower(p_email)) on conflict (email) do update set expires_at = now() + interval '5 minutes';
end $$;
revoke all on function public.pin_reg_ticket(text) from public, anon, authenticated;
do $$ begin
  if exists(select 1 from pg_roles where rolname='service_role') then grant execute on function public.pin_reg_ticket(text) to service_role; end if;
end $$;

create or replace function public.check_invite() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if coalesce(new.raw_app_meta_data->>'pin_registration','')='true' then return new; end if;
  delete from pin_reg_tickets where email = lower(new.email) and expires_at > now();
  if found then return new; end if;
  perform 1 from invites where code_hash=split_part(new.email,'@',1) and used_by is null and not revoked and expires_at>now() for update;
  if not found then raise exception 'kode undangan tidak valid'; end if;
  return new;
end $$;

-- 4. Fungsi untuk server ---------------------------------------------------------------------------------------
create or replace function public.pin_users_public() returns table(id uuid, name text, has_pin boolean)
language plpgsql stable security definer set search_path=public as $$
begin
  perform pin_service_guard();
  return query select p.id, p.name, (up.pin_hash is not null)
    from profiles p left join user_pins up on up.user_id=p.id
    where p.status='active' and p.role is not null order by lower(p.name);
end $$;

create or replace function public.pin_profile(p_user uuid) returns table(id uuid, name text, role text, status text, has_pin boolean)
language plpgsql stable security definer set search_path=public as $$
begin
  perform pin_service_guard();
  return query select p.id, p.name, p.role, p.status, (up.pin_hash is not null)
    from profiles p left join user_pins up on up.user_id=p.id where p.id=p_user;
end $$;

create or replace function public.pin_name_taken(p_name text) returns boolean language plpgsql stable security definer set search_path=public as $$
begin
  perform pin_service_guard();
  return exists(select 1 from profiles where lower(name)=lower(trim(p_name)));
end $$;

-- Dipanggil SEBELUM PIN/kode diperiksa. Menggunakan satu kesempatan secara atomik (kunci baris).
create or replace function public.pin_attempt_begin(p_user uuid, p_ip text, p_kind text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare pr profiles; up user_pins; aid bigint; ipfail int; mins int; failed_now int;
begin
  perform pin_service_guard();
  if p_kind not in('login','setup') then raise exception 'jenis tidak valid'; end if;
  select * into pr from profiles where id=p_user;
  if pr.id is null then return jsonb_build_object('allowed',false,'reason','unknown'); end if;
  if p_ip is not null then
    select count(*) into ipfail from login_attempts
      where ip=p_ip and at>now()-interval '15 minutes' and kind in('login','setup') and outcome in('fail','pending');
    if ipfail >= 30 then
      insert into login_attempts(user_id,ip,kind,outcome,note) values(p_user,p_ip,p_kind,'blocked','batas per IP');
      return jsonb_build_object('allowed',false,'reason','ip_limited','retry_after',900);
    end if;
  end if;
  if pr.status<>'active' or pr.role is null then
    insert into login_attempts(user_id,ip,kind,outcome,note) values(p_user,p_ip,p_kind,'blocked','akun '||pr.status);
    return jsonb_build_object('allowed',false,'reason',case when pr.status='pending' then 'pending' else 'inactive' end);
  end if;
  insert into user_pins(user_id) values(p_user) on conflict do nothing;
  select * into up from user_pins where user_id=p_user for update;
  if up.locked_until is not null and up.locked_until>now() then
    insert into login_attempts(user_id,ip,kind,outcome,note) values(p_user,p_ip,p_kind,'blocked','akun terkunci');
    return jsonb_build_object('allowed',false,'reason','locked','retry_after',ceil(extract(epoch from up.locked_until-now()))::int);
  end if;
  if p_kind='login' and up.pin_hash is null then return jsonb_build_object('allowed',false,'reason','no_pin'); end if;
  failed_now := case when up.locked_until is not null then 1 else up.failed+1 end;  -- kunci lama sudah berakhir: hitung ulang
  if failed_now>=5 then
    mins := least(15 * (2 ^ least(up.lock_count,7))::int, 1440);
    update user_pins set failed=failed_now, lock_count=up.lock_count+1, locked_until=now()+make_interval(mins=>mins), updated_at=now() where user_id=p_user;
  else
    update user_pins set failed=failed_now, locked_until=null, updated_at=now() where user_id=p_user;
  end if;
  insert into login_attempts(user_id,ip,kind) values(p_user,p_ip,p_kind) returning id into aid;
  return jsonb_build_object('allowed',true,'attempt_id',aid,'attempts_left',greatest(5-failed_now,0),
    'hash',case when p_kind='login' then up.pin_hash end);
end $$;

create or replace function public.pin_attempt_finish(p_attempt bigint, p_user uuid, p_ok boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform pin_service_guard();
  update login_attempts set outcome=case when p_ok then 'ok' else 'fail' end where id=p_attempt and outcome='pending';
  if p_ok then update user_pins set failed=0, lock_count=0, locked_until=null, updated_at=now() where user_id=p_user; end if;
end $$;

create or replace function public.pin_set(p_user uuid, p_hash text, p_method text) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform pin_service_guard();
  if coalesce(p_hash,'')='' then raise exception 'hash kosong'; end if;
  if not exists(select 1 from profiles where id=p_user) then raise exception 'akun tidak ada'; end if;
  insert into user_pins(user_id,pin_hash,pin_set_at) values(p_user,p_hash,now())
    on conflict(user_id) do update set pin_hash=excluded.pin_hash, pin_set_at=now(), failed=0, lock_count=0, locked_until=null, updated_at=now();
  update pin_recovery set used_at=coalesce(used_at,now()) where user_id=p_user and used_at is null;
  insert into audit_log(action,target,detail) values('pin diatur',p_user::text,jsonb_build_object('metode',p_method));
end $$;

create or replace function public.pin_use_recovery(p_user uuid, p_code_hash text) returns boolean
language plpgsql security definer set search_path=public as $$
declare n int;
begin
  perform pin_service_guard();
  update pin_recovery set used_at=now() where user_id=p_user and code_hash=p_code_hash and used_at is null and expires_at>now();
  get diagnostics n = row_count;
  return n=1;
end $$;

create or replace function public.pin_register_check(p_ip text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare n int;
begin
  perform pin_service_guard();
  if (select count(*) from profiles where status='pending') >= 100 then
    return jsonb_build_object('allowed',false,'reason','too_many_pending');
  end if;
  if p_ip is not null then
    select count(*) into n from login_attempts where ip=p_ip and kind='register' and at>now()-interval '1 hour';
    if n>=5 then return jsonb_build_object('allowed',false,'reason','ip_limited','retry_after',3600); end if;
  end if;
  insert into login_attempts(ip,kind,outcome) values(p_ip,'register','ok');
  return jsonb_build_object('allowed',true);
end $$;

-- 5. Fungsi khusus Owner (dipanggil dari halaman Akun) ---------------------------------------------------------
create or replace function public.pin_owner_guard() returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or my_role() is distinct from 'owner' then raise exception 'Khusus Owner'; end if;
end $$;

create or replace function public.pin_issue_recovery(p_user uuid) returns text
language plpgsql security definer set search_path=public as $$
declare raw text := substr(replace(gen_random_uuid()::text,'-',''),1,16);
begin
  perform pin_owner_guard();
  if not exists(select 1 from profiles where id=p_user) then raise exception 'Akun tidak ditemukan'; end if;
  delete from pin_recovery where user_id=p_user and used_at is null;
  insert into pin_recovery(user_id,code_hash,expires_at,created_by)
    values(p_user,encode(sha256(convert_to(raw,'utf8')),'hex'),now()+interval '24 hours',auth.uid());
  insert into audit_log(action,target) values('buat kode pemulihan pin',p_user::text);
  return substr(raw,1,4)||'-'||substr(raw,5,4)||'-'||substr(raw,9,4)||'-'||substr(raw,13,4);
end $$;

create or replace function public.pin_unlock(p_user uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  perform pin_owner_guard();
  update user_pins set failed=0, lock_count=0, locked_until=null, updated_at=now() where user_id=p_user;
  insert into audit_log(action,target) values('buka kunci pin',p_user::text);
end $$;

create or replace function public.revoke_sessions(p_user uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  perform pin_owner_guard();
  delete from auth.sessions where user_id=p_user;
  insert into audit_log(action,target) values('cabut sesi',p_user::text);
end $$;

create or replace function public.pin_admin_overview() returns table(user_id uuid, has_pin boolean, failed int, locked_until timestamptz, pin_set_at timestamptz)
language plpgsql stable security definer set search_path=public as $$
begin
  perform pin_owner_guard();
  return query select p.id, (up.pin_hash is not null), coalesce(up.failed,0), up.locked_until, up.pin_set_at
    from profiles p left join user_pins up on up.user_id=p.id;
end $$;

create or replace function public.login_attempts_recent(p_limit int default 30) returns table(at timestamptz, name text, ip text, kind text, outcome text, note text)
language plpgsql stable security definer set search_path=public as $$
begin
  perform pin_owner_guard();
  return query select a.at, p.name, a.ip, a.kind, a.outcome, a.note
    from login_attempts a left join profiles p on p.id=a.user_id order by a.id desc limit least(greatest(p_limit,1),200);
end $$;

-- Darurat untuk Owner yang kehilangan akses: jalankan DI SQL EDITOR (bukan lewat aplikasi), mis.
--   select pin_issue_recovery_admin('Nama Owner');
create or replace function public.pin_issue_recovery_admin(p_name text) returns text
language plpgsql security definer set search_path=public as $$
declare uid uuid; raw text := substr(replace(gen_random_uuid()::text,'-',''),1,16);
begin
  select id into uid from profiles where lower(name)=lower(p_name) order by created_at limit 1;
  if uid is null then raise exception 'Nama tidak ditemukan'; end if;
  delete from pin_recovery where user_id=uid and used_at is null;
  insert into pin_recovery(user_id,code_hash,expires_at) values(uid,encode(sha256(convert_to(raw,'utf8')),'hex'),now()+interval '24 hours');
  insert into audit_log(action,target) values('kode pemulihan pin (SQL)',uid::text);
  return substr(raw,1,4)||'-'||substr(raw,5,4)||'-'||substr(raw,9,4)||'-'||substr(raw,13,4);
end $$;

-- 6. Hak akses fungsi --------------------------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array[
    'pin_users_public()','pin_profile(uuid)','pin_attempt_begin(uuid,text,text)','pin_attempt_finish(bigint,uuid,boolean)',
    'pin_set(uuid,text,text)','pin_use_recovery(uuid,text)','pin_register_check(text)','pin_name_taken(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists(select 1 from pg_roles where rolname='service_role') then execute format('grant execute on function public.%s to service_role', f); end if;
  end loop;
  foreach f in array array['pin_issue_recovery(uuid)','pin_unlock(uuid)','revoke_sessions(uuid)','pin_admin_overview()','login_attempts_recent(int)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.pin_issue_recovery_admin(text) from public, anon, authenticated;
  revoke all on function public.pin_owner_guard() from public, anon, authenticated;
  revoke all on function public.pin_service_guard() from public, anon, authenticated;
end $$;
