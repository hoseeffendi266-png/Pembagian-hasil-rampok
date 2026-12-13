create table public.profiles(id uuid primary key references auth.users on delete cascade, name text not null,
  role text check(role in('owner','secretary','treasurer','viewer')),
  status text not null default 'pending' check(status in('pending','active','rejected','disabled')),
  created_at timestamptz not null default now());
create table public.invites(id uuid primary key default gen_random_uuid(), code_hash text unique not null, note text,
  expires_at timestamptz not null default now()+interval '7 days', revoked boolean not null default false,
  used_by uuid references auth.users on delete set null, created_at timestamptz not null default now());
create table public.heists(id text primary key, data jsonb not null);
create table public.audit_log(id bigint generated always as identity primary key, at timestamptz not null default now(),
  actor uuid default auth.uid(), action text not null, target text);

create function public.my_role() returns text language sql stable security definer set search_path=public as
$$ select role from profiles where id=auth.uid() and status='active' $$;

-- akun hanya bisa lahir dari kode undangan yang sah (email = sha256(kode))
create function public.check_invite() returns trigger language plpgsql security definer set search_path=public as $$
begin
  perform 1 from invites where code_hash=split_part(new.email,'@',1) and used_by is null and not revoked and expires_at>now() for update;
  if not found then raise exception 'kode undangan tidak valid'; end if;
  return new;
end $$;
create function public.make_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into profiles(id,name) values(new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'),''),'Anggota'),40));
  update invites set used_by=new.id where code_hash=split_part(new.email,'@',1);
  insert into audit_log(actor,action,target) values(new.id,'daftar',new.id::text);
  return new;
end $$;
create trigger check_invite before insert on auth.users for each row execute function public.check_invite();
create trigger make_profile after insert on auth.users for each row execute function public.make_profile();

create function public.create_invite(p_note text, p_days int) returns text language plpgsql security definer set search_path=public as $$
declare code text := replace(gen_random_uuid()::text,'-','');
begin
  if my_role() is distinct from 'owner' then raise exception 'khusus owner'; end if;
  insert into invites(code_hash,note,expires_at) values(encode(sha256(convert_to(code,'utf8')),'hex'), p_note, now()+make_interval(days=>least(greatest(p_days,1),90)));
  insert into audit_log(action,target) values('buat undangan',p_note);
  return code;
end $$;
create function public.revoke_invite(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if my_role() is distinct from 'owner' then raise exception 'khusus owner'; end if;
  update invites set revoked=true where id=p_id;
  insert into audit_log(action,target) values('cabut undangan',p_id::text);
end $$;
create function public.set_member(p_id uuid, p_name text, p_role text, p_status text) returns void language plpgsql security definer set search_path=public as $$
begin
  if my_role() is distinct from 'owner' then raise exception 'khusus owner'; end if;
  if p_role='owner' or exists(select 1 from profiles where id=p_id and role='owner') then raise exception 'akun owner hanya diubah lewat SQL'; end if;
  if p_status='active' and p_role is null then raise exception 'pilih role dulu'; end if;
  update profiles set name=left(p_name,40), role=p_role, status=p_status where id=p_id;
  if p_status in('disabled','rejected') then delete from auth.sessions where user_id=p_id; end if;
  insert into audit_log(action,target) values(concat('ubah akun: ',p_role,' / ',p_status),p_id::text);
end $$;
create function public.log_heist() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into audit_log(action,target) values('heist '||lower(tg_op), coalesce(new.id,old.id)); return null; end $$;
create trigger log_heist after insert or update or delete on public.heists for each row execute function public.log_heist();

alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.heists enable row level security;
alter table public.audit_log enable row level security;
revoke all on public.profiles, public.invites, public.heists, public.audit_log from anon, authenticated;
grant select on public.profiles, public.invites, public.audit_log to authenticated;
grant select, insert, update, delete on public.heists to authenticated;
create policy p_read on public.profiles for select using(id=auth.uid() or my_role()='owner');
create policy i_read on public.invites for select using(my_role()='owner');
create policy a_read on public.audit_log for select using(my_role()='owner');
create policy h_read on public.heists for select using(my_role() is not null);
create policy h_write on public.heists for all using(my_role() in('owner','secretary')) with check(my_role() in('owner','secretary'));
