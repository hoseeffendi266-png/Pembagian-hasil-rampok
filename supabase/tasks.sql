-- Jalankan SETELAH roles.sql. Aman dijalankan ulang.
alter table inventory_items drop constraint if exists inventory_items_name_fkey;
alter table inventory_items add column if not exists returnable boolean not null default false;
insert into inventory_items(name) select unnest(array['Micro Hack USB','Greenkey Card','Bluekey Card','Yellowkey Card','Redkey Card','Silver Keycard','Gold Keycard','Pisau','Senjata']) on conflict do nothing;
alter table inventory_stock_ledger drop constraint if exists inventory_stock_ledger_kind_check;
alter table inventory_stock_ledger add constraint inventory_stock_ledger_kind_check check(kind in('beli','tambah','keluar','koreksi','batal beli','kembali'));

create table if not exists heist_tasks(name text primary key, sort int not null default 99, needs jsonb not null);
insert into heist_tasks values
('Car Boost',1,'{"Micro Hack USB":1,"Lockpick":1}'),
('Laundromat',2,'{"Greenkey Card":1,"Hack USB":1,"Lockpick":1}'),
('Cash Exchange',3,'{"Greenkey Card":1,"Thermit":1,"Hack USB":1}'),
('Vangelico / Jewelry',4,'{"Bluekey Card":1,"Pisau":1,"Hack USB":1}'),
('Bobcat',5,'{"Yellowkey Card":1,"Thermit":2,"Hack USB":2,"Senjata":1}'),
('Fleeca',6,'{"Redkey Card":1,"Hack USB":1}'),
('Paleto Bank',7,'{"Purple Key":1,"Hack USB":5}'),
('Pacific Bank',8,'{"Silver Keycard":1,"Thermit":3,"Hack USB":5,"Senjata":1}'),
('Mazebank',9,'{"Gold Keycard":1,"Thermit":2,"Hack USB":11}'),
('LTD',10,'{"Lockpick":1}') on conflict do nothing;

create table if not exists task_requests(
  id uuid primary key, user_id uuid not null references profiles(id), user_name text not null, task text not null,
  needs jsonb not null, loan jsonb not null default '{}', note text, reason text,
  status text not null default 'pending' check(status in('pending','approved','rejected','cancelled','issued','returning','completed')),
  created_at timestamptz not null default now(), decided_by_name text, decided_at timestamptz);

create or replace function task_request(p_id uuid, p_task text, p_note text) returns void language plpgsql security definer set search_path=public as $$
declare n jsonb;
begin
  if not has_perm('ITEM_REQUEST_CREATE') then raise exception 'Tidak berwenang'; end if;
  select needs into n from heist_tasks where name=p_task;
  if n is null then raise exception 'Task tidak ditemukan'; end if;
  insert into task_requests(id,user_id,user_name,task,needs,note) values(p_id,auth.uid(),my_name(),p_task,n,left(p_note,200));
  insert into audit_log(action,target,detail) values('stok task minta',p_id::text,n);
end $$;

create or replace function task_step(p_id uuid, p_action text, p_reason text default null) returns void language plpgsql security definer set search_path=public as $$
declare r task_requests; k text; q int; s int; kurang text:=''; l jsonb:='{}'; boss boolean; mine boolean; nxt text;
begin
  select * into r from task_requests where id=p_id for update;
  if r.id is null then raise exception 'Request tidak ditemukan'; end if;
  boss := has_perm('INVENTORY_REQUEST_APPROVE'); mine := r.user_id=auth.uid();
  nxt := case
    when p_action='approve' and r.status='pending' and boss and not mine then 'approved'
    when p_action='reject' and r.status='pending' and boss and coalesce(trim(p_reason),'')<>'' then 'rejected'
    when p_action='cancel' and r.status='pending' and mine then 'cancelled'
    when p_action='issue' and r.status='approved' and boss then 'issued'
    when p_action='return' and r.status='issued' and mine then 'returning'
    when p_action='complete' and boss and (r.status='returning' or (r.status='issued' and r.loan='{}')) then 'completed'
  end;
  if nxt is null then raise exception 'Aksi tidak diizinkan atau request sudah diproses'; end if;
  if p_action='approve' then
    for k,q in select key,value::int from jsonb_each_text(r.needs) order by key loop
      select stock into s from inventory_items where name=k for update;
      if coalesce(s,0)<q then kurang := kurang||format('%s (ada %s, butuh %s); ',k,coalesce(s,0),q); end if;
    end loop;
    if kurang<>'' then raise exception 'Stok kurang: %',kurang; end if;
    for k,q in select key,value::int from jsonb_each_text(r.needs) order by key loop
      perform inv_move(k,-q,'keluar',null,'Task: '||r.task,r.user_name);
      if (select returnable from inventory_items where name=k) then l := l||jsonb_build_object(k,q); end if;
    end loop;
    update task_requests set loan=l, decided_by_name=my_name(), decided_at=now() where id=p_id;
  elsif p_action='complete' then
    for k,q in select key,value::int from jsonb_each_text(r.loan) order by key loop
      perform inv_move(k,q,'kembali',null,'Kembali: '||r.task,r.user_name);
    end loop;
  end if;
  update task_requests set status=nxt, reason=coalesce(nullif(trim(p_reason),''),reason) where id=p_id;
  if not mine then insert into notifications(user_id,text) values(r.user_id,'Request '||r.task||': '||nxt||coalesce(' ('||nullif(trim(p_reason),'')||')','')); end if;
  insert into audit_log(action,target,detail) values('stok task '||p_action,p_id::text,r.needs);
end $$;

create or replace function task_save(p_task text, p_needs jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('FULL_ACCESS') then raise exception 'Tidak berwenang'; end if;
  if p_needs='{}' or exists(select 1 from jsonb_each_text(p_needs) e where e.value !~ '^[1-9][0-9]{0,2}$' or not exists(select 1 from inventory_items where name=e.key))
    then raise exception 'Nama barang atau jumlah tidak valid'; end if;
  update heist_tasks set needs=p_needs where name=p_task;
  insert into audit_log(action,target,detail) values('stok task ubah',p_task,p_needs);
end $$;
create or replace function item_returnable(p_item text, p_on boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('FULL_ACCESS') then raise exception 'Tidak berwenang'; end if;
  update inventory_items set returnable=p_on where name=p_item;
  insert into audit_log(action,target,detail) values('stok tipe',p_item,jsonb_build_object('returnable',p_on));
end $$;

do $$ declare t text; begin
  foreach t in array array['heist_tasks','task_requests'] loop
    execute format('alter table %I enable row level security; revoke all on %I from anon, authenticated; grant select on %I to authenticated; drop policy if exists r on %I',t,t,t,t);
  end loop;
end $$;
create policy r on heist_tasks for select using(my_role() is not null);
create policy r on task_requests for select using(user_id=auth.uid() or has_perm('INVENTORY_REQUEST_APPROVE'));
revoke execute on function task_request(uuid,text,text), task_step(uuid,text,text), task_save(text,jsonb), item_returnable(text,boolean) from public, anon;
grant execute on function task_request(uuid,text,text), task_step(uuid,text,text), task_save(text,jsonb), item_returnable(text,boolean) to authenticated;

notify pgrst, 'reload schema';
