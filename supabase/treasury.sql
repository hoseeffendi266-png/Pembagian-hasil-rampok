-- Ganti ke ('owner','treasurer') bila kas harus dipegang Bendahara
create function public.can_treasury() returns boolean language sql stable security definer set search_path=public as
$$ select coalesce(my_role() in ('owner','secretary'),false) $$;
create unique index one_secretary on profiles(role) where role='secretary' and status='active';

create table t_items(name text primary key, price bigint not null check(price>0));
insert into t_items values('Thermit',7500),('Hack USB',7500),('Lockpick',3000),('Purple Key',100000),('Fleeca Key',75000);
create table t_config(id int primary key check(id=1), wash int not null check(wash between 0 and 99));
insert into t_config values(1,25);
create table t_deposits(id uuid primary key, heist_id text, heist_type text not null, gross bigint not null check(gross>0), wash int not null,
  net bigint not null, status text not null default 'pending' check(status in('pending','washed','void')),
  note text, by_name text, created_at timestamptz not null default now(), washed_at timestamptz);
create unique index one_deposit_per_heist on t_deposits(heist_id) where status<>'void';
create table t_purchases(id uuid primary key, item text not null, qty int not null check(qty between 1 and 999), total bigint not null,
  void boolean not null default false, by_name text, created_at timestamptz not null default now());
create table t_ledger(id bigint generated always as identity primary key, at timestamptz not null default now(), kind text not null, ref uuid not null, amount bigint not null);
create unique index ledger_once on t_ledger(kind,ref) where kind<>'koreksi';
create function public.my_name() returns text language sql stable security definer set search_path=public as
$$ select name from profiles where id=auth.uid() $$;
alter table audit_log add column detail jsonb, add column actor_name text default public.my_name();
create policy a_kas on audit_log for select using(action like 'kas%' and can_treasury());

create function public.kas_post(p_kind text, p_ref uuid, p_amount bigint, p_detail jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
  if p_amount<>0 then insert into t_ledger(kind,ref,amount) values(p_kind,p_ref,p_amount); end if;
  if (select coalesce(sum(amount),0) from t_ledger)<0 then raise exception 'Saldo kas tidak cukup'; end if;
  insert into audit_log(action,target,detail) values('kas '||p_kind,p_ref::text,p_detail);
end $$;
-- semua perubahan kas antre pada satu kunci, jadi saldo tidak bisa minus karena balapan
create function public.kas_lock() returns void language plpgsql security definer set search_path=public as $$
begin
  if not can_treasury() then raise exception 'Tidak berwenang'; end if;
  perform pg_advisory_xact_lock(7001);
end $$;
create function public.kas_deposit(p_id uuid, p_heist text, p_type text, p_gross bigint, p_note text) returns void language plpgsql security definer set search_path=public as $$
declare w int;
begin
  perform kas_lock(); select wash into w from t_config;
  insert into t_deposits(id,heist_id,heist_type,gross,wash,net,note,by_name)
    values(p_id,p_heist,p_type,p_gross,w,p_gross-round(p_gross*w/100.0),p_note,(select name from profiles where id=auth.uid()));
  insert into audit_log(action,target,detail) values('kas catat setoran',p_id::text,jsonb_build_object('nominal',p_gross));
end $$;
create function public.kas_wash(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare d t_deposits;
begin
  perform kas_lock();
  update t_deposits set status='washed', washed_at=now() where id=p_id and status='pending' returning * into d;
  if d.id is null then raise exception 'Setoran sudah diproses'; end if;
  perform kas_post('setor',p_id,d.net,jsonb_build_object('bersih',d.net));
end $$;
create function public.kas_buy(p_id uuid, p_item text, p_qty int) returns void language plpgsql security definer set search_path=public as $$
declare t bigint;
begin
  perform kas_lock(); select price*p_qty into t from t_items where name=p_item;
  insert into t_purchases(id,item,qty,total,by_name) values(p_id,p_item,p_qty,t,(select name from profiles where id=auth.uid()));
  perform kas_post('beli',p_id,-t,jsonb_build_object('alat',p_item,'jumlah',p_qty,'total',t));
end $$;
create function public.kas_void(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare d t_deposits; b t_purchases;
begin
  perform kas_lock();
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan wajib diisi'; end if;
  select * into d from t_deposits where id=p_id and status<>'void';
  select * into b from t_purchases where id=p_id and not void;
  if d.id is not null then
    update t_deposits set status='void' where id=p_id;
    perform kas_post('batal setoran',p_id,case when d.status='washed' then -d.net else 0 end,jsonb_build_object('alasan',p_reason,'sebelum',d.gross));
  elsif b.id is not null then
    update t_purchases set void=true where id=p_id;
    perform kas_post('batal beli',p_id,b.total,jsonb_build_object('alasan',p_reason,'sebelum',b.total));
  else raise exception 'Transaksi tidak ditemukan'; end if;
end $$;
create function public.kas_correct(p_id uuid, p_gross bigint, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare d t_deposits; n bigint;
begin
  perform kas_lock();
  if my_role()<>'owner' then raise exception 'Khusus Owner'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan wajib diisi'; end if;
  select * into d from t_deposits where id=p_id and status<>'void';
  if d.id is null then raise exception 'Transaksi tidak ditemukan'; end if;
  n := p_gross-round(p_gross*d.wash/100.0);
  update t_deposits set gross=p_gross, net=n where id=p_id;
  perform kas_post('koreksi',p_id,case when d.status='washed' then n-d.net else 0 end,jsonb_build_object('alasan',p_reason,'sebelum',d.gross,'sesudah',p_gross));
end $$;
create function public.kas_set(p_key text, p_val bigint) returns void language plpgsql security definer set search_path=public as $$
begin
  if my_role() is distinct from 'owner' then raise exception 'Khusus Owner'; end if;
  if p_key='wash' then update t_config set wash=p_val; else update t_items set price=p_val where name=p_key; end if;
  insert into audit_log(action,target,detail) values('kas ubah pengaturan',p_key,jsonb_build_object('sesudah',p_val));
end $$;
revoke execute on function kas_post(text,uuid,bigint,jsonb) from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['t_items','t_config','t_deposits','t_purchases','t_ledger'] loop
    execute format('alter table %I enable row level security; revoke all on %I from anon, authenticated; grant select on %I to authenticated; create policy r on %I for select using(my_role() is not null)',t,t,t,t);
  end loop;
end $$;
