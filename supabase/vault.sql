-- Jalankan SETELAH roles.sql. Aman dijalankan ulang. Stok = jumlah delta di ledger.
create table if not exists vault_items(id text primary key, name text not null);
insert into vault_items values('gold-bar','Gold Bar'),('painting','Painting'),('diamonds-box','Diamonds Box'),('dirty-money','Dirty Money'),('special-metal','Special Metal') on conflict do nothing;
create table if not exists vault_receipts(id uuid primary key, at timestamptz not null default now(), heist_id text not null, heist_title text, heist_type text, note text, actor uuid not null default auth.uid(), actor_name text);
create table if not exists vault_adjustments(id uuid primary key, at timestamptz not null default now(), reason text not null, actor uuid not null default auth.uid(), actor_name text);
create table if not exists vault_transactions(
  id uuid primary key default gen_random_uuid(), at timestamptz not null default now(), item text not null references vault_items,
  delta bigint not null check(delta<>0), kind text not null check(kind in('masuk','keluar','koreksi')),
  receipt_id uuid references vault_receipts, adjustment_id uuid references vault_adjustments,
  heist_title text, heist_type text, recipient text, purpose text, note text, actor uuid not null default auth.uid(), actor_name text);

create or replace function vault_post(p_id uuid, p_item text, p_delta bigint, p_kind text, p_receipt uuid, p_adj uuid, p_title text, p_type text, p_to text, p_purpose text, p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare s bigint;
begin
  if p_delta is null or p_delta=0 or abs(p_delta)>1000000000000 then raise exception 'Jumlah tidak valid'; end if;
  perform 1 from vault_items where id=p_item for update; -- kunci per barang
  if not found then raise exception 'Barang tidak dikenal'; end if;
  select coalesce(sum(delta),0) into s from vault_transactions where item=p_item;
  if s+p_delta<0 then raise exception 'Stok % tidak cukup (tersedia %)', p_item, s; end if;
  insert into vault_transactions(id,item,delta,kind,receipt_id,adjustment_id,heist_title,heist_type,recipient,purpose,note,actor_name)
    values(coalesce(p_id,gen_random_uuid()),p_item,p_delta,p_kind,p_receipt,p_adj,p_title,p_type,p_to,p_purpose,p_note,my_name());
  insert into audit_log(action,target,detail) values('stok vault '||p_kind,p_item,jsonb_build_object('selisih',p_delta,'catatan',p_note));
end $$;

create or replace function vault_receive(p_id uuid, p_heist text, p_items jsonb, p_note text) returns void language plpgsql security definer set search_path=public as $$
declare t text; ty text; k text; q bigint;
begin
  if not has_perm('TREASURY_PURCHASE') then raise exception 'Tidak berwenang'; end if;
  select data->>'title', data->>'type' into t,ty from heists where id=p_heist;
  if not found then raise exception 'Heist tidak ditemukan'; end if;
  if coalesce(p_items,'{}')='{}' then raise exception 'Isi minimal satu barang'; end if;
  insert into vault_receipts(id,heist_id,heist_title,heist_type,note,actor_name) values(p_id,p_heist,t,ty,p_note,my_name()); -- id unik: tidak bisa dobel
  for k,q in select key,value::bigint from jsonb_each_text(p_items) order by key loop
    if q<1 then raise exception 'Jumlah tidak valid'; end if;
    perform vault_post(null,k,q,'masuk',p_id,null,t,ty,null,null,p_note);
  end loop;
end $$;

create or replace function vault_out(p_id uuid, p_item text, p_qty bigint, p_to text, p_purpose text, p_note text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('TREASURY_PURCHASE') then raise exception 'Tidak berwenang'; end if;
  if coalesce(trim(p_to),'')='' or coalesce(trim(p_purpose),'')='' or p_qty<1 then raise exception 'Penerima, tujuan, dan jumlah wajib diisi'; end if;
  perform vault_post(p_id,p_item,-p_qty,'keluar',null,null,null,null,p_to,p_purpose,p_note);
end $$;

create or replace function vault_adjust(p_id uuid, p_item text, p_delta bigint, p_reason text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_perm('TREASURY_PURCHASE') then raise exception 'Tidak berwenang'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan wajib diisi'; end if;
  insert into vault_adjustments(id,reason,actor_name) values(p_id,p_reason,my_name());
  perform vault_post(null,p_item,p_delta,'koreksi',null,p_id,null,null,null,null,p_reason);
end $$;

-- ringkasan untuk semua pengguna berperan (member hanya melihat ini)
create or replace function vault_stock() returns table(item text, stock bigint, total_in bigint, total_out bigint) language sql stable security definer set search_path=public as $$
  select i.id, coalesce(sum(t.delta),0)::bigint, coalesce(sum(t.delta) filter(where t.kind='masuk'),0)::bigint, coalesce(-sum(t.delta) filter(where t.kind='keluar'),0)::bigint
  from vault_items i left join vault_transactions t on t.item=i.id where my_role() is not null group by i.id $$;

do $$ declare t text; begin
  foreach t in array array['vault_items','vault_receipts','vault_adjustments','vault_transactions'] loop
    execute format('alter table %I enable row level security; revoke all on %I from anon, authenticated; grant select on %I to authenticated; drop policy if exists r on %I; create policy r on %I for select using(has_perm(''HEIST_READ''))',t,t,t,t,t);
  end loop;
end $$;
revoke execute on function vault_post(uuid,text,bigint,text,uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke execute on function vault_receive(uuid,text,jsonb,text), vault_out(uuid,text,bigint,text,text,text), vault_adjust(uuid,text,bigint,text), vault_stock() from public, anon;
grant execute on function vault_receive(uuid,text,jsonb,text), vault_out(uuid,text,bigint,text,text,text), vault_adjust(uuid,text,bigint,text), vault_stock() to authenticated;

notify pgrst, 'reload schema';
