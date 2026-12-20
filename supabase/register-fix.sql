-- Perbaikan pendaftaran PIN: Supabase Auth mengisi app_metadata SETELAH baris user dibuat, sehingga trigger
-- check_invite tidak melihat penanda pin_registration dan menolak akun ("kode undangan tidak valid").
-- Solusi: server mendaftarkan "tiket" untuk email acak sekali pakai sebelum membuat akun; trigger menerima tiket itu.
-- Email berupa 128-bit acak buatan server, jadi tidak bisa ditebak oleh pendaftar publik. Aman dijalankan ulang.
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
