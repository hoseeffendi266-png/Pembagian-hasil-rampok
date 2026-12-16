-- ============================================================================
-- roles.sql  (jalankan SETELAH schema.sql dan treasury.sql, cukup sekali)
-- Role baru + permission, saldo pribadi member, inventory, permintaan barang.
-- Seluruh aturan ditegakkan di database (RLS + fungsi), bukan hanya di tampilan.
-- ============================================================================

-- 1. Role: owner, admin, member (viewer = akun baca-saja lama) ----------------------------------
-- Secretary dan Treasurer sudah digabung menjadi Admin. Akun lama dimigrasikan di sini (tidak ada akun/data yang dihapus).
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set role='admin' where role in('secretary','treasurer');
drop index if exists public.one_secretary;
alter table public.profiles add constraint profiles_role_check
  check(role in('owner','admin','member','viewer'));

-- 2. Permission per role. Harus sama dengan src/lib/permissions.ts (dicek oleh tes) -------------
create table if not exists public.role_permissions(role text not null, permission text not null, primary key(role,permission));
delete from public.role_permissions;
insert into public.role_permissions(role,permission) values
 ('owner','FULL_ACCESS'),
 -- admin = gabungan seluruh hak Secretary dan Treasurer lama, ditambah TASK_MANAGE (kelola daftar task)
 ('admin','HEIST_READ'),('admin','HEIST_CREATE'),('admin','HEIST_UPDATE'),('admin','HEIST_DELETE'),
 ('admin','HEIST_DISTRIBUTION_UPDATE'),('admin','PERSONAL_BALANCE_ALLOCATION'),('admin','OWN_PROFILE_READ'),
 ('admin','TREASURY_READ'),('admin','TREASURY_DEPOSIT_CREATE'),('admin','TREASURY_LAUNDER_CONFIRM'),
 ('admin','TREASURY_PURCHASE'),('admin','TREASURY_CORRECT'),('admin','INVENTORY_READ'),('admin','INVENTORY_UPDATE'),
 ('admin','INVENTORY_REQUEST_APPROVE'),('admin','INVENTORY_REQUEST_REJECT'),('admin','PERSONAL_BALANCE_READ'),
 ('admin','TASK_MANAGE'),
 ('member','OWN_PROFILE_READ'),('member','OWN_BALANCE_READ'),('member','OWN_HISTORY_READ'),('member','INVENTORY_READ'),
 ('member','ITEM_REQUEST_CREATE'),('member','OWN_REQUEST_READ'),
 ('viewer','OWN_PROFILE_READ'),('viewer','HEIST_READ'),('viewer','TREASURY_READ'),('viewer','INVENTORY_READ');
alter table public.role_permissions enable row level security;
revoke all on public.role_permissions from anon, authenticated;

create or replace function public.has_perm(p text) returns boolean language sql stable security definer set search_path=public as
$$ select coalesce(exists(select 1 from role_permissions where role=my_role() and permission in(p,'FULL_ACCESS')),false) $$;
create or replace function public.can_treasury() returns boolean language sql stable security definer set search_path=public as
$$ select has_perm('TREASURY_PURCHASE') $$;

-- 3. Heist: tulis hanya untuk yang berwenang; member tidak membaca tabel heists langsung -------
drop policy if exists h_read on public.heists;
drop policy if exists h_write on public.heists;
create policy h_read on public.heists for select using(has_perm('HEIST_READ'));
create policy h_ins on public.heists for insert with check(has_perm('HEIST_CREATE'));
create policy h_upd on public.heists for update using(has_perm('HEIST_UPDATE')) with check(has_perm('HEIST_UPDATE'));
create policy h_del on public.heists for delete using(has_perm('HEIST_DELETE'));

-- daftar peserta heist yang terhubung ke akun (disalin otomatis dari data heist)
create table if not exists public.heist_participants(
  heist_id text not null references public.heists(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  participant_id text not null, name text not null, primary key(heist_id,user_id));
create or replace function public.sync_heist_participants(p_id text, p_data jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
  delete from heist_participants where heist_id=p_id;
  insert into heist_participants(heist_id,user_id,participant_id,name)
    select p_id,(p->>'userId')::uuid,coalesce(p->>'id',''),left(coalesce(p->>'name',''),40)
    from jsonb_array_elements(case when jsonb_typeof(p_data->'participants')='array' then p_data->'participants' else '[]'::jsonb end) p
    where p->>'userId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and exists(select 1 from profiles where id=(p->>'userId')::uuid)
    on conflict do nothing;
end $$;
create or replace function public.heist_sync_trg() returns trigger language plpgsql security definer set search_path=public as $$
begin perform sync_heist_participants(new.id,new.data); return null; end $$;
drop trigger if exists heist_sync on public.heists;
create trigger heist_sync after insert or update of data on public.heists for each row execute function public.heist_sync_trg();
do $$ declare r record; begin for r in select id,data from heists loop perform sync_heist_participants(r.id,r.data); end loop; end $$;

-- 4. Saldo pribadi (terpisah total dari kas bersama) ------------------------------------------
create table if not exists public.personal_balance_accounts(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance bigint not null default 0 check(balance>=0), updated_at timestamptz not null default now());
create table if not exists public.personal_balance_ledger(
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  heist_id text, heist_title text,
  kind text not null check(kind in('alokasi','koreksi alokasi','koreksi')),
  amount bigint not null check(amount<>0), note text,
  actor uuid default auth.uid(), actor_name text);
-- satu alokasi awal per (heist, member): tidak mungkin tercatat dua kali
create unique index if not exists pb_alloc_once on public.personal_balance_ledger(heist_id,user_id) where kind='alokasi';
create or replace function public.pb_apply() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into personal_balance_accounts(user_id,balance) values(new.user_id,0) on conflict do nothing;
  update personal_balance_accounts set balance=balance+new.amount, updated_at=now() where user_id=new.user_id;  -- constraint balance>=0 menjaga saldo tidak minus
  return new;
end $$;
drop trigger if exists pb_apply on public.personal_balance_ledger;
create trigger pb_apply after insert on public.personal_balance_ledger for each row execute function public.pb_apply();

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
    select coalesce(sum(amount),0), coalesce(bool_or(kind='alokasi'),false) into cur, had
      from personal_balance_ledger where heist_id=p_heist and user_id=u and kind in('alokasi','koreksi alokasi');
    if a=cur then continue; end if;
    if not had then
      insert into personal_balance_ledger(user_id,heist_id,heist_title,kind,amount,actor_name)
        values(u,p_heist,coalesce(nullif(ttl,''),'Heist'),'alokasi',a,my_name());
    else
      select coalesce(balance,0) into bal from personal_balance_accounts where user_id=u;
      if coalesce(bal,0)+(a-cur)<0 then raise exception 'Saldo member tidak cukup untuk mengurangi alokasi (saldo sekarang %)', coalesce(bal,0); end if;
      insert into personal_balance_ledger(user_id,heist_id,heist_title,kind,amount,note,actor_name)
        values(u,p_heist,coalesce(nullif(ttl,''),'Heist'),'koreksi alokasi',a-cur,'Perubahan alokasi: '||cur||' menjadi '||a,my_name());
    end if;
    n := n+1;
    insert into audit_log(action,target,detail) values('saldo alokasi',p_heist,jsonb_build_object('member',u,'nominal',a,'sebelum',cur));
  end loop;
  return n;
end $$;

create or replace function public.pb_correct(p_user uuid, p_amount bigint, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare bal bigint;
begin
  if not has_perm('PERSONAL_BALANCE_CORRECT') then raise exception 'Tidak berwenang'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan wajib diisi'; end if;
  if p_amount is null or p_amount=0 or abs(p_amount)>1000000000000 then raise exception 'Nominal koreksi tidak valid'; end if;
  if not exists(select 1 from profiles where id=p_user and status='active') then raise exception 'Akun tidak ditemukan'; end if;
  perform pg_advisory_xact_lock(hashtext('pbu:'||p_user::text));
  select coalesce(balance,0) into bal from personal_balance_accounts where user_id=p_user;
  if coalesce(bal,0)+p_amount<0 then raise exception 'Saldo tidak boleh minus (saldo sekarang %)', coalesce(bal,0); end if;
  insert into personal_balance_ledger(user_id,kind,amount,note,actor_name) values(p_user,'koreksi',p_amount,trim(p_reason),my_name());
  insert into audit_log(action,target,detail) values('saldo koreksi',p_user::text,jsonb_build_object('nominal',p_amount,'alasan',p_reason));
end $$;

create or replace function public.pb_overview() returns table(user_id uuid, name text, role text, balance bigint, total_in bigint, total_out bigint)
language plpgsql stable security definer set search_path=public as $$
begin
  if not has_perm('PERSONAL_BALANCE_READ') then raise exception 'Tidak berwenang'; end if;
  return query select p.id, p.name, p.role, coalesce(a.balance,0)::bigint,
    coalesce((select sum(l.amount) from personal_balance_ledger l where l.user_id=p.id and l.amount>0),0)::bigint,
    coalesce(-(select sum(l.amount) from personal_balance_ledger l where l.user_id=p.id and l.amount<0),0)::bigint
    from profiles p left join personal_balance_accounts a on a.user_id=p.id
    where p.status='active' and p.role is not null order by p.name;
end $$;

create or replace function public.member_directory() returns table(id uuid, name text, role text) language plpgsql stable security definer set search_path=public as $$
begin
  if not (has_perm('HEIST_READ') or has_perm('PERSONAL_BALANCE_READ')) then raise exception 'Tidak berwenang'; end if;
  return query select p.id, p.name, p.role from profiles p where p.status='active' and p.role is not null order by p.name;
end $$;

-- riwayat heist milik member sendiri (hanya baris dirinya, tanpa nominal peserta lain)
create or replace function public.my_heist_history() returns table(heist_id text, title text, heist_type text, happened_at timestamptz,
  participant_name text, total bigint, paid_at timestamptz, allocation bigint) language plpgsql stable security definer set search_path=public as $$
begin
  if not has_perm('OWN_HISTORY_READ') then raise exception 'Tidak berwenang'; end if;
  return query select h.id, coalesce(h.data->>'title',''), h.data->>'type',
    coalesce(nullif(h.data->>'createdAt','')::timestamptz, now()), hp.name,
    (select (r->>'total')::bigint from jsonb_array_elements(case when jsonb_typeof(h.data->'result'->'rows')='array' then h.data->'result'->'rows' else '[]'::jsonb end) r where r->>'participantId'=hp.participant_id limit 1),
    (select nullif(p->>'paidAt','')::timestamptz from jsonb_array_elements(case when jsonb_typeof(h.data->'participants')='array' then h.data->'participants' else '[]'::jsonb end) p where p->>'id'=hp.participant_id limit 1),
    (select coalesce(sum(l.amount),0)::bigint from personal_balance_ledger l where l.user_id=hp.user_id and l.heist_id=h.id and l.kind in('alokasi','koreksi alokasi'))
    from heist_participants hp join heists h on h.id=hp.heist_id where hp.user_id=auth.uid() order by 4 desc;
end $$;

-- 5. Inventory: stok bersama tim --------------------------------------------------------------
create table if not exists public.inventory_items(
  name text primary key references public.t_items(name) on update cascade,
  stock int not null default 0 check(stock>=0), total_in int not null default 0, total_out int not null default 0);
insert into public.inventory_items(name) select name from public.t_items on conflict do nothing;
create table if not exists public.inventory_stock_ledger(
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  item text not null references public.inventory_items(name) on update cascade,
  delta int not null check(delta<>0), kind text not null check(kind in('beli','tambah','keluar','koreksi','batal beli')),
  ref uuid, note text, actor uuid default auth.uid(), actor_name text, target_name text);
-- pembelian / pengambilan / pembatalan hanya boleh memengaruhi stok satu kali per transaksi
create unique index if not exists inv_ledger_once on public.inventory_stock_ledger(kind,ref) where kind in('beli','keluar','batal beli');

create or replace function public.inv_move(p_item text, p_delta int, p_kind text, p_ref uuid, p_note text, p_target text) returns void
language plpgsql security definer set search_path=public as $$
declare s int;
begin
  select stock into s from inventory_items where name=p_item for update;  -- kunci baris: tidak ada balapan
  if s is null then raise exception 'Barang tidak dikenal'; end if;
  if s+p_delta<0 then raise exception 'Stok % tidak cukup (tersedia %)', p_item, s; end if;
  update inventory_items set stock=stock+p_delta, total_in=total_in+greatest(p_delta,0), total_out=total_out+greatest(-p_delta,0) where name=p_item;
  insert into inventory_stock_ledger(item,delta,kind,ref,note,actor_name,target_name) values(p_item,p_delta,p_kind,p_ref,p_note,my_name(),p_target);
end $$;

create or replace function public.inv_add(p_item text, p_qty int, p_note text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('INVENTORY_UPDATE') then raise exception 'Tidak berwenang'; end if;
  if p_qty is null or p_qty<1 or p_qty>9999 then raise exception 'Jumlah harus 1 sampai 9999'; end if;
  perform inv_move(p_item,p_qty,'tambah',null,nullif(trim(p_note),''),null);
  insert into audit_log(action,target,detail) values('stok tambah',p_item,jsonb_build_object('jumlah',p_qty,'catatan',p_note));
end $$;
create or replace function public.inv_correct(p_item text, p_delta int, p_reason text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('INVENTORY_UPDATE') then raise exception 'Tidak berwenang'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan wajib diisi'; end if;
  if p_delta is null or p_delta=0 or abs(p_delta)>9999 then raise exception 'Jumlah koreksi tidak valid'; end if;
  perform inv_move(p_item,p_delta,'koreksi',null,trim(p_reason),null);
  insert into audit_log(action,target,detail) values('stok koreksi',p_item,jsonb_build_object('selisih',p_delta,'alasan',p_reason));
end $$;

-- 6. Kas: izin per aksi + pembelian alat menambah stok (satu kali) ----------------------------
create or replace function public.kas_lock(p_perm text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm(p_perm) then raise exception 'Tidak berwenang'; end if;
  perform pg_advisory_xact_lock(7001);
end $$;
create or replace function public.kas_deposit(p_id uuid, p_heist text, p_type text, p_gross bigint, p_note text) returns void language plpgsql security definer set search_path=public as $$
declare w int;
begin
  perform kas_lock('TREASURY_DEPOSIT_CREATE'); select wash into w from t_config;
  insert into t_deposits(id,heist_id,heist_type,gross,wash,net,note,by_name)
    values(p_id,p_heist,p_type,p_gross,w,p_gross-round(p_gross*w/100.0),p_note,my_name());
  insert into audit_log(action,target,detail) values('kas catat setoran',p_id::text,jsonb_build_object('nominal',p_gross));
end $$;
create or replace function public.kas_wash(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare d t_deposits;
begin
  perform kas_lock('TREASURY_LAUNDER_CONFIRM');
  update t_deposits set status='washed', washed_at=now() where id=p_id and status='pending' returning * into d;
  if d.id is null then raise exception 'Setoran sudah diproses'; end if;
  perform kas_post('setor',p_id,d.net,jsonb_build_object('bersih',d.net));
end $$;
create or replace function public.kas_buy(p_id uuid, p_item text, p_qty int) returns void language plpgsql security definer set search_path=public as $$
declare t bigint;
begin
  perform kas_lock('TREASURY_PURCHASE');
  select price*p_qty into t from t_items where name=p_item;
  if t is null then raise exception 'Alat tidak dikenal'; end if;
  insert into t_purchases(id,item,qty,total,by_name) values(p_id,p_item,p_qty,t,my_name());
  perform kas_post('beli',p_id,-t,jsonb_build_object('alat',p_item,'jumlah',p_qty,'total',t));
  perform inv_move(p_item,p_qty,'beli',p_id,null,null);
end $$;
create or replace function public.kas_void(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare d t_deposits; b t_purchases;
begin
  perform kas_lock('TREASURY_CORRECT');
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan wajib diisi'; end if;
  select * into d from t_deposits where id=p_id and status<>'void';
  select * into b from t_purchases where id=p_id and not void;
  if d.id is not null then
    update t_deposits set status='void' where id=p_id;
    perform kas_post('batal setoran',p_id,case when d.status='washed' then -d.net else 0 end,jsonb_build_object('alasan',p_reason,'sebelum',d.gross));
  elsif b.id is not null then
    update t_purchases set void=true where id=p_id;
    perform kas_post('batal beli',p_id,b.total,jsonb_build_object('alasan',p_reason,'sebelum',b.total));
    perform inv_move(b.item,-b.qty,'batal beli',p_id,trim(p_reason),null);
  else raise exception 'Transaksi tidak ditemukan'; end if;
end $$;
create or replace function public.kas_correct(p_id uuid, p_gross bigint, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare d t_deposits; n bigint;
begin
  perform kas_lock('TREASURY_CORRECT');
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan wajib diisi'; end if;
  if p_gross is null or p_gross<=0 then raise exception 'Nominal tidak valid'; end if;
  select * into d from t_deposits where id=p_id and status<>'void';
  if d.id is null then raise exception 'Transaksi tidak ditemukan'; end if;
  n := p_gross-round(p_gross*d.wash/100.0);
  update t_deposits set gross=p_gross, net=n where id=p_id;
  perform kas_post('koreksi',p_id,case when d.status='washed' then n-d.net else 0 end,jsonb_build_object('alasan',p_reason,'sebelum',d.gross,'sesudah',p_gross));
end $$;
drop function if exists public.kas_lock();

-- 7. Permintaan pengambilan barang (stok baru berkurang setelah disetujui) ---------------------
create table if not exists public.inventory_requests(
  id uuid primary key, user_id uuid not null references public.profiles(id) on delete cascade, user_name text not null,
  item text not null references public.inventory_items(name) on update cascade,
  qty int not null check(qty between 1 and 999), note text,
  status text not null default 'pending' check(status in('pending','approved','rejected')),
  approved_qty int, decided_by uuid, decided_by_name text, decided_at timestamptz, reject_reason text,
  created_at timestamptz not null default now());
create table if not exists public.notifications(
  id bigint generated always as identity primary key, user_id uuid not null references public.profiles(id) on delete cascade,
  text text not null, read boolean not null default false, created_at timestamptz not null default now());

create or replace function public.inv_request(p_id uuid, p_item text, p_qty int, p_note text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('ITEM_REQUEST_CREATE') then raise exception 'Tidak berwenang'; end if;
  if p_qty is null or p_qty<1 or p_qty>999 then raise exception 'Jumlah harus 1 sampai 999'; end if;
  if not exists(select 1 from inventory_items where name=p_item) then raise exception 'Barang tidak dikenal'; end if;
  if (select count(*) from inventory_requests where user_id=auth.uid() and status='pending')>=20 then
    raise exception 'Terlalu banyak permintaan yang masih menunggu'; end if;
  insert into inventory_requests(id,user_id,user_name,item,qty,note) values(p_id,auth.uid(),my_name(),p_item,p_qty,left(nullif(trim(p_note),''),200));
  insert into audit_log(action,target,detail) values('stok minta',p_id::text,jsonb_build_object('barang',p_item,'jumlah',p_qty));
end $$;

create or replace function public.inv_decide(p_id uuid, p_approve boolean, p_qty int, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare r inventory_requests; q int;
begin
  if p_approve then
    if not has_perm('INVENTORY_REQUEST_APPROVE') then raise exception 'Tidak berwenang'; end if;
  else
    if not has_perm('INVENTORY_REQUEST_REJECT') then raise exception 'Tidak berwenang'; end if;
  end if;
  select * into r from inventory_requests where id=p_id for update;
  if r.id is null then raise exception 'Permintaan tidak ditemukan'; end if;
  if r.status<>'pending' then raise exception 'Permintaan sudah diproses'; end if;
  if p_approve then
    q := coalesce(p_qty,r.qty);
    if q<1 or q>r.qty then raise exception 'Jumlah disetujui harus 1 sampai % (jumlah diminta)', r.qty; end if;
    perform inv_move(r.item,-q,'keluar',r.id,r.note,r.user_name);   -- gagal bila stok tidak cukup
    update inventory_requests set status='approved', approved_qty=q, decided_by=auth.uid(), decided_by_name=my_name(), decided_at=now() where id=p_id;
    insert into notifications(user_id,text) values(r.user_id,'Permintaan '||r.qty||' '||r.item||' disetujui ('||q||' pcs). Ambil dari Admin.');
    insert into audit_log(action,target,detail) values('stok setuju',p_id::text,jsonb_build_object('barang',r.item,'diminta',r.qty,'disetujui',q));
  else
    if coalesce(trim(p_reason),'')='' then raise exception 'Alasan penolakan wajib diisi'; end if;
    update inventory_requests set status='rejected', reject_reason=trim(p_reason), decided_by=auth.uid(), decided_by_name=my_name(), decided_at=now() where id=p_id;
    insert into notifications(user_id,text) values(r.user_id,'Permintaan '||r.qty||' '||r.item||' ditolak: '||trim(p_reason));
    insert into audit_log(action,target,detail) values('stok tolak',p_id::text,jsonb_build_object('barang',r.item,'alasan',p_reason));
  end if;
end $$;
create or replace function public.notif_read_all() returns void language sql security definer set search_path=public as
$$ update notifications set read=true where user_id=auth.uid() and not read $$;

-- 8. Audit: aktivitas kas, stok, dan saldo bisa dibaca yang berwenang ---------------------------
drop policy if exists a_kas on public.audit_log;
create policy a_kas on public.audit_log for select
  using((action like 'kas%' or action like 'stok%' or action like 'saldo%') and has_perm('TREASURY_PURCHASE'));

-- 9. RLS + hak akses tabel ---------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['heist_participants','personal_balance_accounts','personal_balance_ledger','inventory_items','inventory_stock_ledger','inventory_requests','notifications'] loop
    execute format('alter table public.%I enable row level security; revoke all on public.%I from anon, authenticated; grant select on public.%I to authenticated', t,t,t);
  end loop;
end $$;
drop policy if exists r on public.heist_participants;
create policy r on public.heist_participants for select using(user_id=auth.uid() or has_perm('HEIST_READ'));
drop policy if exists r on public.personal_balance_accounts;
create policy r on public.personal_balance_accounts for select using(user_id=auth.uid() or has_perm('PERSONAL_BALANCE_READ'));
drop policy if exists r on public.personal_balance_ledger;
create policy r on public.personal_balance_ledger for select
  using(user_id=auth.uid() or has_perm('PERSONAL_BALANCE_READ') or (has_perm('PERSONAL_BALANCE_ALLOCATION') and heist_id is not null));
drop policy if exists r on public.inventory_items;
create policy r on public.inventory_items for select using(has_perm('INVENTORY_READ'));
drop policy if exists r on public.inventory_stock_ledger;
create policy r on public.inventory_stock_ledger for select using(has_perm('INVENTORY_UPDATE') or has_perm('INVENTORY_REQUEST_APPROVE'));
drop policy if exists r on public.inventory_requests;
create policy r on public.inventory_requests for select using(user_id=auth.uid() or has_perm('INVENTORY_REQUEST_APPROVE'));
drop policy if exists r on public.notifications;
create policy r on public.notifications for select using(user_id=auth.uid());

-- 10. Fungsi hanya untuk pengguna login (bukan anon); fungsi internal tidak bisa dipanggil langsung --
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.kas_post(text,uuid,bigint,jsonb) from authenticated;
revoke execute on function public.inv_move(text,int,text,uuid,text,text) from authenticated;
revoke execute on function public.sync_heist_participants(text,jsonb) from authenticated;
