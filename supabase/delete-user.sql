-- Hapus akun permanen (khusus Owner). Aman dijalankan ulang.
-- Jalankan sekali di SQL Editor Supabase, setelah schema.sql, roles.sql, dan pin.sql.
-- Akun yang punya riwayat keuangan/tugas (payout, withdrawal, tasks) TIDAK bisa dihapus agar catatan tidak rusak;
-- untuk akun seperti itu gunakan status "Nonaktif".
create or replace function public.delete_member(p_id uuid) returns void
language plpgsql security definer set search_path=public as $$
declare pr profiles;
begin
  if my_role() is distinct from 'owner' then raise exception 'khusus owner'; end if;
  select * into pr from profiles where id=p_id;
  if not found then raise exception 'akun tidak ditemukan'; end if;
  if pr.role='owner' or p_id=auth.uid() then raise exception 'akun owner tidak bisa dihapus'; end if;
  begin
    delete from auth.users where id=p_id;  -- profiles, PIN, kode pemulihan ikut terhapus (cascade)
  exception when foreign_key_violation then
    raise exception 'Akun % masih punya riwayat saldo/payout/tugas, jadi tidak bisa dihapus. Ubah statusnya menjadi Nonaktif.', pr.name;
  end;
  insert into audit_log(action,target) values('hapus akun: '||pr.name, p_id::text);
end $$;

revoke all on function public.delete_member(uuid) from public, anon;
grant execute on function public.delete_member(uuid) to authenticated;
