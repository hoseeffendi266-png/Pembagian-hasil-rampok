-- ============================================================================
-- payout.sql  (jalankan SETELAH roles.sql; aman diulang)
-- Personal Balance Withdrawal + Weekly Payout.
-- Saldo pribadi TIDAK PERNAH bercampur dengan kas bersama (t_ledger). Semua perubahan saldo
-- lewat fungsi di bawah (satu transaksi database, dikunci per member), bukan tulis tabel langsung.
--
-- Konsep:
--   balance   = jumlah seluruh baris personal_balance_ledger (uang yang belum diserahkan)
--   reserved  = total withdrawal berstatus APPROVED yang belum dibayar (dicadangkan)
--   tersedia  = balance - reserved  (hanya ini yang boleh diminta / dibayarkan mingguan)
--   Approve hanya mencadangkan. Saldo baru berkurang SEKALI saat MARK AS PAID / pembayaran mingguan.
-- Jika roles.sql dijalankan ulang setelah file ini, jalankan payout.sql lagi (roles.sql menimpa tabel izin dan fungsi lama).
-- ============================================================================

-- 1. Permission baru (harus sama dengan src/lib/permissions.ts; dicek oleh `npm test`) ----------------
-- PERMISSIONS-BEGIN
delete from public.role_permissions where role='treasurer' and permission='PERSONAL_BALANCE_CORRECT';
insert into public.role_permissions(role,permission) values
 ('treasurer','WITHDRAWAL_REVIEW'),('treasurer','WITHDRAWAL_APPROVE'),('treasurer','WITHDRAWAL_REJECT'),
 ('treasurer','WITHDRAWAL_PAY'),('treasurer','WITHDRAWAL_MANUAL'),
 ('treasurer','WEEKLY_PAYOUT_READ'),('treasurer','WEEKLY_PAYOUT_PAY'),
 ('member','WITHDRAWAL_REQUEST_CREATE')
on conflict do nothing;
-- PERMISSIONS-END

-- 2. Perubahan tabel saldo pribadi ---------------------------------------------------------------------
alter table public.personal_balance_accounts add column if not exists reserved bigint not null default 0;
alter table public.personal_balance_accounts drop constraint if exists pb_reserved_ok;
-- invarian utama: cadangan tidak pernah minus dan tidak pernah melebihi saldo (saldo tersedia tidak bisa minus)
alter table public.personal_balance_accounts add constraint pb_reserved_ok check(reserved>=0 and reserved<=balance);

alter table public.personal_balance_ledger add column if not exists ref_id uuid;
alter table public.personal_balance_ledger drop constraint if exists personal_balance_ledger_kind_check;
alter table public.personal_balance_ledger add constraint personal_balance_ledger_kind_check
  check(kind in('alokasi','koreksi alokasi','koreksi','penarikan','payout mingguan'));
-- satu baris ledger per withdrawal / per pembayaran mingguan: tidak mungkin tercatat dua kali
create unique index if not exists pb_ref_once on public.personal_balance_ledger(kind,ref_id) where ref_id is not null;

-- 3. Tabel baru ------------------------------------------------------------------------------------------
create table if not exists public.withdrawal_requests(
  id uuid primary key,
  user_id uuid not null references public.profiles(id),
  user_name text not null,
  source text not null default 'member' check(source in('member','manual')),
  amount bigint not null check(amount>0 and amount<=1000000000000),
  category text not null check(category in('sewa_kendaraan','perlengkapan','operasional','lainnya','manual')),
  reason text not null check(length(trim(reason))>0),
  note text,
  status text not null default 'pending' check(status in('pending','approved','rejected','paid')),
  created_at timestamptz not null default now(),
  decided_by uuid, decided_by_name text, decided_at timestamptz, reject_reason text,
  paid_by uuid, paid_by_name text, paid_at timestamptz);
create index if not exists wd_user_status on public.withdrawal_requests(user_id,status);
create index if not exists wd_status_time on public.withdrawal_requests(status,created_at desc);

create table if not exists public.withdrawal_payments(
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.withdrawal_requests(id),
  user_id uuid not null references public.profiles(id),
  amount bigint not null check(amount>0),
  balance_before bigint not null, balance_after bigint not null,
  paid_at timestamptz not null default now(),
  paid_by uuid not null default auth.uid(), paid_by_name text,
  ledger_id bigint references public.personal_balance_ledger(id));

create table if not exists public.weekly_payouts(
  week_start date primary key,
  week_end date not null,
  created_at timestamptz not null default now(),
  created_by_name text);
create table if not exists public.weekly_payout_details(
  id uuid primary key,
  week_start date not null references public.weekly_payouts(week_start),
  user_id uuid not null references public.profiles(id),
  user_name text,
  amount bigint not null check(amount>0),
  balance_before bigint not null, balance_after bigint not null,
  paid_at timestamptz not null default now(),
  paid_by uuid not null default auth.uid(), paid_by_name text,
  ledger_id bigint references public.personal_balance_ledger(id));
create index if not exists wpd_week on public.weekly_payout_details(week_start,user_id);

create table if not exists public.personal_balance_audit_logs(
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid default auth.uid(), actor_name text,
  action text not null,
  user_id uuid, ref_id uuid, amount bigint, reason text, detail jsonb);

-- 4. Riwayat keuangan tidak boleh diubah atau dihapus ----------------------------------------------------
-- Satu-satunya pengecualian: DELETE yang dijalankan oleh fungsi ops_reset() milik Owner (reset.sql).
-- Penanda hanya berlaku di dalam transaksi itu dan hanya untuk role pemilik fungsi (bukan authenticated/anon).
-- UPDATE dan TRUNCATE tetap selalu ditolak.
create or replace function public.ops_reset_active() returns boolean language sql stable as
$$ select coalesce(current_setting('app.ops_reset', true),'')='on' and current_user not in ('authenticated','anon','authenticator','service_role') $$;

create or replace function public.pb_immutable() returns trigger language plpgsql as $$
begin
  if tg_op='DELETE' and public.ops_reset_active() then return old; end if;
  raise exception 'Riwayat transaksi keuangan tidak boleh diubah atau dihapus';
end $$;
do $$ declare t text; begin
  foreach t in array array['personal_balance_ledger','withdrawal_payments','weekly_payout_details','weekly_payouts','personal_balance_audit_logs'] loop
    execute format('drop trigger if exists %I on public.%I', t||'_immutable', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.pb_immutable()', t||'_immutable', t);
    execute format('drop trigger if exists %I on public.%I', t||'_nottruncate', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function public.pb_immutable()', t||'_nottruncate', t);
  end loop;
end $$;

-- permintaan: tidak bisa dihapus; nominal/pemilik tidak bisa diubah; status hanya maju
create or replace function public.wd_guard() returns trigger language plpgsql as $$
begin
  if tg_op='DELETE' and public.ops_reset_active() then return old; end if;   -- hanya ops_reset() (reset.sql)
  if tg_op='DELETE' or tg_op='TRUNCATE' then raise exception 'Riwayat transaksi keuangan tidak boleh diubah atau dihapus'; end if;
  if new.id<>old.id or new.user_id<>old.user_id or new.amount<>old.amount or new.source<>old.source or new.category<>old.category
     or new.reason<>old.reason or new.created_at<>old.created_at then
    raise exception 'Data permintaan penarikan tidak boleh diubah'; end if;
  if new.status<>old.status and not ((old.status='pending' and new.status in('approved','rejected')) or (old.status='approved' and new.status in('paid','rejected'))) then
    raise exception 'Perubahan status dari % ke % tidak diizinkan', old.status, new.status; end if;
  if old.status in('paid','rejected') and to_jsonb(new)<>to_jsonb(old) then raise exception 'Permintaan yang sudah selesai tidak boleh diubah'; end if;
  return new;
end $$;
drop trigger if exists withdrawal_requests_guard on public.withdrawal_requests;
create trigger withdrawal_requests_guard before update or delete on public.withdrawal_requests for each row execute function public.wd_guard();
drop trigger if exists withdrawal_requests_nottruncate on public.withdrawal_requests;
create trigger withdrawal_requests_nottruncate before truncate on public.withdrawal_requests for each statement execute function public.pb_immutable();

-- 5. Fungsi internal -------------------------------------------------------------------------------------
-- Kunci per member + pastikan akun saldo ada. Semua operasi saldo satu member antre di kunci yang sama.
create or replace function public.pb_lock(p_user uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  perform pg_advisory_xact_lock(hashtext('pbu:'||p_user::text));
  insert into personal_balance_accounts(user_id,balance) values(p_user,0) on conflict do nothing;
end $$;

create or replace function public.pb_audit(p_action text, p_user uuid, p_ref uuid, p_amount bigint, p_reason text, p_detail jsonb)
returns void language plpgsql security definer set search_path=public as $$
begin
  insert into personal_balance_audit_logs(actor_name,action,user_id,ref_id,amount,reason,detail)
    values(my_name(),p_action,p_user,p_ref,p_amount,p_reason,p_detail);
  -- salinan ke audit_log umum agar Owner melihatnya di satu tempat
  insert into audit_log(action,target,detail)
    values('saldo '||p_action, coalesce(p_ref::text,p_user::text), coalesce(p_detail,'{}'::jsonb)||jsonb_build_object('member',p_user,'nominal',p_amount,'alasan',p_reason));
end $$;

create or replace function public.pb_notify(p_user uuid, p_text text) returns void language sql security definer set search_path=public as
$$ insert into notifications(user_id,text) values(p_user,p_text) $$;

create or replace function public.wp_week_start(p_ts timestamptz) returns date language sql stable as
$$ select date_trunc('week', p_ts at time zone 'Asia/Jakarta')::date $$;

-- 6. Withdrawal: member meminta ------------------------------------------------------------------------
create or replace function public.wd_request(p_id uuid, p_amount bigint, p_category text, p_note text) returns void
language plpgsql security definer set search_path=public as $$
declare me uuid := auth.uid(); bal bigint; res bigint; rsn text; nt text := nullif(trim(coalesce(p_note,'')),'');
begin
  if me is null or not has_perm('WITHDRAWAL_REQUEST_CREATE') then raise exception 'Tidak berwenang'; end if;
  if p_id is null then raise exception 'ID permintaan wajib ada'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Nominal harus lebih besar dari nol'; end if;
  if p_amount>1000000000000 then raise exception 'Nominal tidak valid'; end if;
  rsn := case p_category
    when 'sewa_kendaraan' then 'Sewa kendaraan untuk heist'
    when 'perlengkapan' then 'Kebutuhan perlengkapan heist'
    when 'operasional' then 'Keperluan operasional'
    when 'lainnya' then nt
    else null end;
  if p_category not in('sewa_kendaraan','perlengkapan','operasional','lainnya') then raise exception 'Kategori alasan tidak valid'; end if;
  if rsn is null then raise exception 'Alasan wajib diisi (tulis alasanmu di keterangan)'; end if;
  perform pb_lock(me);
  if exists(select 1 from withdrawal_requests where id=p_id) then raise exception 'Permintaan ini sudah pernah dikirim'; end if;
  if (select count(*) from withdrawal_requests where user_id=me and status='pending')>=10 then
    raise exception 'Terlalu banyak permintaan yang masih menunggu'; end if;
  select balance,reserved into bal,res from personal_balance_accounts where user_id=me for update;
  if p_amount>bal-res then raise exception 'Nominal melebihi saldo tersedia (tersedia %)', bal-res; end if;
  insert into withdrawal_requests(id,user_id,user_name,amount,category,reason,note)
    values(p_id,me,my_name(),p_amount,p_category,left(rsn,200),left(nt,200));
  perform pb_audit('withdrawal diminta',me,p_id,p_amount,rsn,jsonb_build_object('kategori',p_category));
end $$;

-- Bendahara: APPROVE = mencadangkan nominal dari saldo tersedia (saldo belum berkurang)
create or replace function public.wd_approve(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare r withdrawal_requests; bal bigint; res bigint;
begin
  if not has_perm('WITHDRAWAL_APPROVE') then raise exception 'Tidak berwenang'; end if;
  select * into r from withdrawal_requests where id=p_id;
  if r.id is null then raise exception 'Permintaan tidak ditemukan'; end if;
  perform pb_lock(r.user_id);
  select * into r from withdrawal_requests where id=p_id for update;
  if r.status<>'pending' then raise exception 'Permintaan sudah diproses (status %)', r.status; end if;
  select balance,reserved into bal,res from personal_balance_accounts where user_id=r.user_id for update;
  if r.amount>bal-res then raise exception 'Saldo tersedia member tidak cukup (tersedia %)', bal-res; end if;
  update personal_balance_accounts set reserved=reserved+r.amount, updated_at=now() where user_id=r.user_id;
  update withdrawal_requests set status='approved', decided_by=auth.uid(), decided_by_name=my_name(), decided_at=now() where id=p_id;
  perform pb_notify(r.user_id,'Permintaan penarikan Rp'||r.amount||' disetujui. Ambil uangnya dari Bendahara.');
  perform pb_audit('withdrawal disetujui',r.user_id,p_id,r.amount,r.reason,jsonb_build_object('saldo',bal,'cadangan_sebelum',res));
end $$;

-- Bendahara: REJECT (alasan wajib). Permintaan yang sudah disetujui tetapi belum dibayar juga bisa dibatalkan: cadangan dilepas.
create or replace function public.wd_reject(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare r withdrawal_requests;
begin
  if not has_perm('WITHDRAWAL_REJECT') then raise exception 'Tidak berwenang'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan penolakan wajib diisi'; end if;
  select * into r from withdrawal_requests where id=p_id;
  if r.id is null then raise exception 'Permintaan tidak ditemukan'; end if;
  perform pb_lock(r.user_id);
  select * into r from withdrawal_requests where id=p_id for update;
  if r.status not in('pending','approved') then raise exception 'Permintaan sudah diproses (status %)', r.status; end if;
  if r.status='approved' then
    update personal_balance_accounts set reserved=reserved-r.amount, updated_at=now() where user_id=r.user_id;
  end if;
  update withdrawal_requests set status='rejected', reject_reason=left(trim(p_reason),200), decided_by=auth.uid(), decided_by_name=my_name(), decided_at=now() where id=p_id;
  perform pb_notify(r.user_id,'Permintaan penarikan Rp'||r.amount||' ditolak: '||left(trim(p_reason),200));
  perform pb_audit('withdrawal ditolak',r.user_id,p_id,r.amount,trim(p_reason),jsonb_build_object('status_sebelum',r.status));
end $$;

-- Bendahara: MARK AS PAID. Satu-satunya titik di mana saldo berkurang untuk withdrawal permintaan.
create or replace function public.wd_pay(p_id uuid, p_confirmed boolean) returns void language plpgsql security definer set search_path=public as $$
declare r withdrawal_requests; bal bigint; res bigint; aft bigint; lid bigint;
begin
  if not has_perm('WITHDRAWAL_PAY') then raise exception 'Tidak berwenang'; end if;
  if p_confirmed is not true then raise exception 'Konfirmasi bahwa uang sudah benar-benar diserahkan wajib dicentang'; end if;
  select * into r from withdrawal_requests where id=p_id;
  if r.id is null then raise exception 'Permintaan tidak ditemukan'; end if;
  perform pb_lock(r.user_id);
  select * into r from withdrawal_requests where id=p_id for update;
  if r.status='paid' then raise exception 'Permintaan sudah dibayar (tidak diproses dua kali)'; end if;
  if r.status<>'approved' then raise exception 'Permintaan harus disetujui (APPROVE) dulu sebelum ditandai dibayar'; end if;
  select balance,reserved into bal,res from personal_balance_accounts where user_id=r.user_id for update;
  if res<r.amount or bal<r.amount then raise exception 'Cadangan saldo tidak konsisten; hubungi Owner'; end if;
  update personal_balance_accounts set reserved=reserved-r.amount where user_id=r.user_id;   -- lepas cadangan dulu, lalu kurangi saldo (sekali)
  insert into personal_balance_ledger(user_id,kind,amount,note,actor_name,ref_id)
    values(r.user_id,'penarikan',-r.amount,'Withdrawal: '||r.reason,my_name(),r.id) returning id into lid;
  select balance into aft from personal_balance_accounts where user_id=r.user_id;
  insert into withdrawal_payments(request_id,user_id,amount,balance_before,balance_after,paid_by_name,ledger_id)
    values(r.id,r.user_id,r.amount,bal,aft,my_name(),lid);
  update withdrawal_requests set status='paid', paid_by=auth.uid(), paid_by_name=my_name(), paid_at=now() where id=p_id;
  perform pb_notify(r.user_id,'Penarikan Rp'||r.amount||' sudah dibayarkan oleh Bendahara.');
  perform pb_audit('withdrawal dibayar',r.user_id,p_id,r.amount,r.reason,jsonb_build_object('saldo_sebelum',bal,'saldo_sesudah',aft));
end $$;

-- Bendahara: Manual Withdrawal (uang sudah diserahkan langsung). Saldo langsung berkurang lewat ledger.
create or replace function public.wd_manual(p_id uuid, p_user uuid, p_amount bigint, p_reason text, p_note text, p_confirmed boolean) returns void
language plpgsql security definer set search_path=public as $$
declare bal bigint; res bigint; aft bigint; lid bigint; nm text; rsn text := trim(coalesce(p_reason,''));
begin
  if not has_perm('WITHDRAWAL_MANUAL') then raise exception 'Tidak berwenang'; end if;
  if p_confirmed is not true then raise exception 'Konfirmasi bahwa uang sudah benar-benar diserahkan wajib dicentang'; end if;
  if p_id is null then raise exception 'ID transaksi wajib ada'; end if;
  if rsn='' then raise exception 'Alasan penarikan wajib diisi'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Nominal harus lebih besar dari nol'; end if;
  if p_amount>1000000000000 then raise exception 'Nominal tidak valid'; end if;
  select name into nm from profiles where id=p_user and status='active' and role is not null;
  if nm is null then raise exception 'Akun tidak ditemukan'; end if;
  perform pb_lock(p_user);
  if exists(select 1 from withdrawal_requests where id=p_id) then raise exception 'Transaksi ini sudah tercatat (tidak diproses dua kali)'; end if;
  select balance,reserved into bal,res from personal_balance_accounts where user_id=p_user for update;
  if p_amount>bal-res then raise exception 'Nominal melebihi saldo tersedia (tersedia %)', bal-res; end if;
  insert into withdrawal_requests(id,user_id,user_name,source,amount,category,reason,note,status,decided_by,decided_by_name,decided_at,paid_by,paid_by_name,paid_at)
    values(p_id,p_user,nm,'manual',p_amount,'manual',left(rsn,200),left(nullif(trim(coalesce(p_note,'')),''),200),'paid',auth.uid(),my_name(),now(),auth.uid(),my_name(),now());
  insert into personal_balance_ledger(user_id,kind,amount,note,actor_name,ref_id)
    values(p_user,'penarikan',-p_amount,'Withdrawal manual: '||left(rsn,200),my_name(),p_id) returning id into lid;
  select balance into aft from personal_balance_accounts where user_id=p_user;
  insert into withdrawal_payments(request_id,user_id,amount,balance_before,balance_after,paid_by_name,ledger_id)
    values(p_id,p_user,p_amount,bal,aft,my_name(),lid);
  perform pb_notify(p_user,'Bendahara mencatat penarikan manual Rp'||p_amount||': '||left(rsn,100));
  perform pb_audit('withdrawal manual',p_user,p_id,p_amount,rsn,jsonb_build_object('saldo_sebelum',bal,'saldo_sesudah',aft));
end $$;

-- 7. Weekly Payout -----------------------------------------------------------------------------------------
-- Minggu = Senin 00.00 sampai Minggu 24.00 WIB. Angka per member untuk minggu P:
--   total_saldo = saldo pada batas periode + withdrawal minggu itu + pembayaran mingguan minggu itu
--   siap_dibayar = tersedia + sudah dibayar mingguan (cadangan withdrawal tidak ikut)
--   status: Pending (belum ada pembayaran) / Partially Paid (ada pembayaran, masih ada sisa) / Paid (sisa 0)
create or replace function public.wp_rows(p_week date)
returns table(user_id uuid, name text, role text, total_saldo bigint, withdrawn bigint, paid bigint, reserved bigint, remaining bigint, ready bigint, status text)
language plpgsql stable security definer set search_path=public as $$
declare s timestamptz; e timestamptz; cut timestamptz; cur boolean;
begin
  if p_week is null or extract(isodow from p_week)<>1 then raise exception 'Periode harus dimulai hari Senin'; end if;
  s := p_week::timestamp at time zone 'Asia/Jakarta';
  e := (p_week+7)::timestamp at time zone 'Asia/Jakarta';
  cut := least(e, now());
  cur := p_week = wp_week_start(now());
  return query
  with b as (
    select p.id uid, p.name nm, p.role rl,
      coalesce(sum(l.amount) filter (where l.at<cut),0)::bigint bal,
      coalesce(-sum(l.amount) filter (where l.kind='penarikan' and l.at>=s and l.at<cut),0)::bigint wd,
      coalesce(-sum(l.amount) filter (where l.kind='payout mingguan' and l.at>=s and l.at<cut),0)::bigint pd,
      (case when cur then coalesce(max(a.reserved),0) else 0 end)::bigint res
    from profiles p
    left join personal_balance_ledger l on l.user_id=p.id
    left join personal_balance_accounts a on a.user_id=p.id
    where p.status='active' and p.role is not null
    group by p.id, p.name, p.role)
  select b.uid, b.nm, b.rl, (b.bal+b.wd+b.pd)::bigint, b.wd, b.pd, b.res, greatest(b.bal-b.res,0)::bigint, (greatest(b.bal-b.res,0)+b.pd)::bigint,
    case when b.pd=0 then 'Pending' when b.bal-b.res>0 then 'Partially Paid' else 'Paid' end
  from b where (b.bal+b.wd+b.pd)<>0 or b.pd<>0 or b.res<>0
  order by b.nm;
end $$;

create or replace function public.wp_overview(p_week date)
returns table(user_id uuid, name text, role text, total_saldo bigint, withdrawn bigint, paid bigint, reserved bigint, remaining bigint, ready bigint, status text)
language plpgsql stable security definer set search_path=public as $$
begin
  if not has_perm('WEEKLY_PAYOUT_READ') then raise exception 'Tidak berwenang'; end if;
  return query select * from wp_rows(p_week);
end $$;

-- satu pembayaran. p_amount null = bayar seluruh saldo tersedia
create or replace function public.wp_pay_one(p_id uuid, p_week date, p_user uuid, p_amount bigint, p_skip_zero boolean) returns bigint
language plpgsql security definer set search_path=public as $$
declare bal bigint; res bigint; aft bigint; lid bigint; amt bigint; nm text;
begin
  select name into nm from profiles where id=p_user and status='active' and role is not null;
  if nm is null then raise exception 'Akun tidak ditemukan'; end if;
  perform pb_lock(p_user);
  if exists(select 1 from weekly_payout_details where id=p_id) then raise exception 'Pembayaran ini sudah tercatat (tidak diproses dua kali)'; end if;
  select balance,reserved into bal,res from personal_balance_accounts where user_id=p_user for update;
  amt := coalesce(p_amount, bal-res);
  if amt<=0 then
    if p_skip_zero and p_amount is null then return 0; end if;
    raise exception 'Nominal harus lebih besar dari nol (tidak ada saldo yang bisa dibayarkan)';
  end if;
  if amt>bal-res then raise exception 'Nominal melebihi saldo tersedia (tersedia %)', bal-res; end if;
  insert into weekly_payouts(week_start,week_end,created_by_name) values(p_week,p_week+6,my_name()) on conflict do nothing;
  insert into personal_balance_ledger(user_id,kind,amount,note,actor_name,ref_id)
    values(p_user,'payout mingguan',-amt,'Payout mingguan '||p_week||' s.d. '||(p_week+6),my_name(),p_id) returning id into lid;
  select balance into aft from personal_balance_accounts where user_id=p_user;
  insert into weekly_payout_details(id,week_start,user_id,user_name,amount,balance_before,balance_after,paid_by_name,ledger_id)
    values(p_id,p_week,p_user,nm,amt,bal,aft,my_name(),lid);
  perform pb_notify(p_user,'Payout mingguan Rp'||amt||' sudah dibayarkan oleh Bendahara.');
  perform pb_audit('payout mingguan',p_user,p_id,amt,'Payout mingguan '||p_week,jsonb_build_object('minggu',p_week,'saldo_sebelum',bal,'saldo_sesudah',aft,'sebagian',aft>res));
  return amt;
end $$;

create or replace function public.wp_check_pay(p_week date, p_confirmed boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('WEEKLY_PAYOUT_PAY') then raise exception 'Tidak berwenang'; end if;
  if p_confirmed is not true then raise exception 'Konfirmasi bahwa uang sudah benar-benar diserahkan wajib dicentang'; end if;
  if p_week is null or extract(isodow from p_week)<>1 then raise exception 'Periode harus dimulai hari Senin'; end if;
  if p_week<>wp_week_start(now()) then raise exception 'Pembayaran hanya bisa diproses untuk minggu berjalan'; end if;
end $$;

create or replace function public.wp_pay(p_id uuid, p_week date, p_user uuid, p_amount bigint, p_confirmed boolean) returns bigint
language plpgsql security definer set search_path=public as $$
begin
  perform wp_check_pay(p_week,p_confirmed);
  if p_id is null then raise exception 'ID pembayaran wajib ada'; end if;
  if p_amount is not null and (p_amount<=0 or p_amount>1000000000000) then raise exception 'Nominal harus lebih besar dari nol'; end if;
  return wp_pay_one(p_id,p_week,p_user,p_amount,false);
end $$;

-- Bayar seluruh member yang memenuhi syarat (saldo tersedia > 0). p_items: [{id,user_id}], id unik per member dari klien.
create or replace function public.wp_pay_all(p_week date, p_items jsonb, p_confirmed boolean) returns jsonb
language plpgsql security definer set search_path=public as $$
declare it jsonb; paid int:=0; skipped int:=0; total bigint:=0; a bigint;
begin
  perform wp_check_pay(p_week,p_confirmed);
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0 then raise exception 'Tidak ada member yang dipilih'; end if;
  if jsonb_array_length(p_items)>200 then raise exception 'Terlalu banyak member sekaligus'; end if;
  for it in select value from jsonb_array_elements(p_items) order by value->>'user_id' loop   -- urutan tetap: tidak ada deadlock antar sesi
    a := wp_pay_one((it->>'id')::uuid,p_week,(it->>'user_id')::uuid,null,true);
    if a>0 then paid:=paid+1; total:=total+a; else skipped:=skipped+1; end if;
  end loop;
  return jsonb_build_object('paid',paid,'skipped',skipped,'total',total);
end $$;

-- 8. Ringkasan & riwayat -------------------------------------------------------------------------------------
create or replace function public.pb_summary(p_user uuid default null)
returns table(balance bigint, reserved bigint, available bigint, total_earned bigint, total_withdrawn bigint, total_weekly_paid bigint, pending_count int, pending_amount bigint, approved_amount bigint)
language plpgsql stable security definer set search_path=public as $$
declare u uuid := coalesce(p_user,auth.uid());
begin
  if u is distinct from auth.uid() then
    if not has_perm('PERSONAL_BALANCE_READ') then raise exception 'Tidak berwenang'; end if;
  elsif not (has_perm('OWN_BALANCE_READ') or has_perm('PERSONAL_BALANCE_READ')) then raise exception 'Tidak berwenang'; end if;
  return query select coalesce(a.balance,0)::bigint, coalesce(a.reserved,0)::bigint, (coalesce(a.balance,0)-coalesce(a.reserved,0))::bigint,
    coalesce((select sum(l.amount) from personal_balance_ledger l where l.user_id=u and l.amount>0),0)::bigint,
    coalesce((select -sum(l.amount) from personal_balance_ledger l where l.user_id=u and l.kind='penarikan'),0)::bigint,
    coalesce((select -sum(l.amount) from personal_balance_ledger l where l.user_id=u and l.kind='payout mingguan'),0)::bigint,
    (select count(*) from withdrawal_requests r where r.user_id=u and r.status='pending')::int,
    coalesce((select sum(r.amount) from withdrawal_requests r where r.user_id=u and r.status='pending'),0)::bigint,
    coalesce((select sum(r.amount) from withdrawal_requests r where r.user_id=u and r.status='approved'),0)::bigint
  from (select 1) x left join personal_balance_accounts a on a.user_id=u;
end $$;

-- Riwayat keuangan satu member: ledger + permintaan yang belum selesai (pending/approved/rejected).
create or replace function public.pb_history(p_user uuid default null, p_limit int default 300)
returns table(row_key text, at timestamptz, kind text, heist_title text, reason text, amount_in bigint, amount_out bigint, balance_after bigint, status text, actor_name text, requested bigint)
language plpgsql stable security definer set search_path=public as $$
declare u uuid := coalesce(p_user,auth.uid());
begin
  if u is distinct from auth.uid() then
    if not has_perm('PERSONAL_BALANCE_READ') then raise exception 'Tidak berwenang'; end if;
  elsif not (has_perm('OWN_BALANCE_READ') or has_perm('PERSONAL_BALANCE_READ')) then raise exception 'Tidak berwenang'; end if;
  return query
  select h.row_key, h.at, h.kind, h.heist_title, h.reason, h.amount_in, h.amount_out, h.balance_after, h.status, h.actor_name, h.requested from (
    select 'l'||x.id as row_key, x.at, x.kind, x.heist_title, coalesce(x.note,'') as reason, greatest(x.amount,0)::bigint as amount_in, greatest(-x.amount,0)::bigint as amount_out,
           x.bal::bigint as balance_after,
           (case when x.kind in('penarikan','payout mingguan') then 'Paid' else 'Selesai' end) as status, x.actor_name, null::bigint as requested
    from (select l.*, sum(l.amount) over (order by l.at, l.id) as bal from personal_balance_ledger l where l.user_id=u) x
    union all
    select 'w'||r.id, r.created_at, 'penarikan', null, r.reason||(case when r.status='rejected' then ' (ditolak: '||coalesce(r.reject_reason,'')||')' else '' end),
           0::bigint, 0::bigint, null::bigint,
           (case r.status when 'pending' then 'Pending' when 'approved' then 'Approved' else 'Rejected' end), r.decided_by_name, r.amount
    from withdrawal_requests r where r.user_id=u and r.status in('pending','approved','rejected')
  ) h order by h.at desc, h.row_key desc limit least(greatest(coalesce(p_limit,300),1),1000);
end $$;

-- Ringkasan dashboard Bendahara
create or replace function public.pb_dashboard()
returns table(total_balance bigint, total_reserved bigint, pending_count int, pending_amount bigint, weekly_paid bigint, unsettled int)
language plpgsql stable security definer set search_path=public as $$
begin
  if not has_perm('PERSONAL_BALANCE_READ') then raise exception 'Tidak berwenang'; end if;
  return query select
    coalesce((select sum(a.balance) from personal_balance_accounts a),0)::bigint,
    coalesce((select sum(a.reserved) from personal_balance_accounts a),0)::bigint,
    (select count(*) from withdrawal_requests r where r.status='pending')::int,
    coalesce((select sum(r.amount) from withdrawal_requests r where r.status='pending'),0)::bigint,
    coalesce((select sum(w.paid) from wp_rows(wp_week_start(now())) w),0)::bigint,
    (select count(*) from wp_rows(wp_week_start(now())) w where w.remaining>0)::int;
end $$;

-- Ringkasan semua member (menggantikan versi lama; kolom lama tetap ada)
drop function if exists public.pb_overview();
create function public.pb_overview() returns table(user_id uuid, name text, role text, balance bigint, total_in bigint, total_out bigint, reserved bigint, available bigint)
language plpgsql stable security definer set search_path=public as $$
begin
  if not has_perm('PERSONAL_BALANCE_READ') then raise exception 'Tidak berwenang'; end if;
  return query select p.id, p.name, p.role, coalesce(a.balance,0)::bigint,
    coalesce((select sum(l.amount) from personal_balance_ledger l where l.user_id=p.id and l.amount>0),0)::bigint,
    coalesce(-(select sum(l.amount) from personal_balance_ledger l where l.user_id=p.id and l.amount<0),0)::bigint,
    coalesce(a.reserved,0)::bigint, (coalesce(a.balance,0)-coalesce(a.reserved,0))::bigint
    from profiles p left join personal_balance_accounts a on a.user_id=p.id
    where p.status='active' and p.role is not null order by p.name;
end $$;

-- 9. Koreksi (Owner) dan alokasi (Sekretaris) kini menghormati saldo yang dicadangkan --------------------------
create or replace function public.pb_correct(p_user uuid, p_amount bigint, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare bal bigint; res bigint;
begin
  if not has_perm('PERSONAL_BALANCE_CORRECT') then raise exception 'Tidak berwenang'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan wajib diisi'; end if;
  if p_amount is null or p_amount=0 or abs(p_amount)>1000000000000 then raise exception 'Nominal koreksi tidak valid'; end if;
  if not exists(select 1 from profiles where id=p_user and status='active') then raise exception 'Akun tidak ditemukan'; end if;
  perform pb_lock(p_user);
  select balance,reserved into bal,res from personal_balance_accounts where user_id=p_user for update;
  if bal-res+p_amount<0 then raise exception 'Saldo tidak boleh minus (saldo tersedia sekarang %)', bal-res; end if;
  insert into personal_balance_ledger(user_id,kind,amount,note,actor_name) values(p_user,'koreksi',p_amount,trim(p_reason),my_name());
  perform pb_audit('koreksi',p_user,null,p_amount,trim(p_reason),jsonb_build_object('saldo_sebelum',bal,'cadangan',res));
end $$;

create or replace function public.pb_allocate(p_heist text, p_items jsonb) returns int language plpgsql security definer set search_path=public as $$
declare it jsonb; u uuid; a bigint; cur bigint; had boolean; ttl text; n int:=0; bal bigint;
begin
  if not has_perm('PERSONAL_BALANCE_ALLOCATION') then raise exception 'Tidak berwenang'; end if;
  select data->>'title' into ttl from heists where id=p_heist;
  if not found then raise exception 'Heist belum tersimpan di server. Simpan ke riwayat dulu.'; end if;
  perform pg_advisory_xact_lock(hashtext('pb:'||p_heist));
  for it in select * from jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) loop
    u := (it->>'user_id')::uuid; a := (it->>'amount')::bigint;
    if a is null or a<0 or a>1000000000000 then raise exception 'Nominal alokasi tidak valid'; end if;
    if not exists(select 1 from heist_participants where heist_id=p_heist and user_id=u) then
      raise exception 'Akun bukan peserta heist ini (atau heist belum tersimpan dengan peserta terbaru)'; end if;
    perform pb_lock(u);
    select coalesce(sum(amount),0), coalesce(bool_or(kind='alokasi'),false) into cur, had
      from personal_balance_ledger where heist_id=p_heist and user_id=u and kind in('alokasi','koreksi alokasi');
    if a=cur then continue; end if;
    if not had then
      insert into personal_balance_ledger(user_id,heist_id,heist_title,kind,amount,actor_name)
        values(u,p_heist,coalesce(nullif(ttl,''),'Heist'),'alokasi',a,my_name());
    else
      select coalesce(balance-reserved,0) into bal from personal_balance_accounts where user_id=u;
      if coalesce(bal,0)+(a-cur)<0 then raise exception 'Saldo tersedia member tidak cukup untuk mengurangi alokasi (tersedia %)', coalesce(bal,0); end if;
      insert into personal_balance_ledger(user_id,heist_id,heist_title,kind,amount,note,actor_name)
        values(u,p_heist,coalesce(nullif(ttl,''),'Heist'),'koreksi alokasi',a-cur,'Perubahan alokasi: '||cur||' menjadi '||a,my_name());
    end if;
    n := n+1;
    insert into audit_log(action,target,detail) values('saldo alokasi',p_heist,jsonb_build_object('member',u,'nominal',a,'sebelum',cur));
    insert into personal_balance_audit_logs(actor_name,action,user_id,amount,reason,detail)
      values(my_name(),'alokasi',u,a,'Alokasi heist '||coalesce(nullif(ttl,''),'Heist'),jsonb_build_object('heist',p_heist,'sebelum',cur));
  end loop;
  return n;
end $$;

-- 10. RLS + hak akses ------------------------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['withdrawal_requests','withdrawal_payments','weekly_payouts','weekly_payout_details','personal_balance_audit_logs'] loop
    execute format('alter table public.%I enable row level security; revoke all on public.%I from anon, authenticated; grant select on public.%I to authenticated', t,t,t);
  end loop;
end $$;
drop policy if exists r on public.withdrawal_requests;
create policy r on public.withdrawal_requests for select using((user_id=auth.uid() and has_perm('OWN_BALANCE_READ')) or has_perm('WITHDRAWAL_REVIEW'));
drop policy if exists r on public.withdrawal_payments;
create policy r on public.withdrawal_payments for select using((user_id=auth.uid() and has_perm('OWN_BALANCE_READ')) or has_perm('WITHDRAWAL_REVIEW'));
drop policy if exists r on public.weekly_payouts;
create policy r on public.weekly_payouts for select using(has_perm('WEEKLY_PAYOUT_READ'));
drop policy if exists r on public.weekly_payout_details;
create policy r on public.weekly_payout_details for select using((user_id=auth.uid() and has_perm('OWN_BALANCE_READ')) or has_perm('WEEKLY_PAYOUT_READ'));
drop policy if exists r on public.personal_balance_audit_logs;
create policy r on public.personal_balance_audit_logs for select using(has_perm('PERSONAL_BALANCE_READ'));

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.kas_post(text,uuid,bigint,jsonb) from authenticated;
revoke execute on function public.inv_move(text,int,text,uuid,text,text) from authenticated;
revoke execute on function public.sync_heist_participants(text,jsonb) from authenticated;
revoke execute on function public.pb_lock(uuid) from authenticated;
revoke execute on function public.pb_audit(text,uuid,uuid,bigint,text,jsonb) from authenticated;
revoke execute on function public.pb_notify(uuid,text) from authenticated;
revoke execute on function public.wp_rows(date) from authenticated;
revoke execute on function public.wp_pay_one(uuid,date,uuid,bigint,boolean) from authenticated;
revoke execute on function public.wp_check_pay(date,boolean) from authenticated;
