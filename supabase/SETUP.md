# Menyalakan akun dan role
1. Buat project Supabase. SQL Editor: jalankan `schema.sql` sekali.
2. Authentication: aktifkan pendaftaran email, matikan "Confirm email", matikan provider lain. Cek Rate Limits dan masa berlaku JWT.
3. Vercel env: `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` (bukan service_role), lalu redeploy.
4. Kode pertama untuk Owner (ganti dengan teks acak panjang, huruf kecil):
   `insert into invites(code_hash) values (encode(sha256('ganti-kode-acak'::bytea),'hex'));`
5. Daftar di aplikasi dengan kode itu, lalu:
   `update profiles set role='owner', status='active' where name='NAMA ANDA';`

## Kas Heist
Setelah `schema.sql`, jalankan `treasury.sql` sekali (nonaktifkan dulu akun Sekretaris ganda bila ada). Lalu push ke GitHub; Vercel membangun ulang otomatis.
Uji singkat di situs: catat setoran Rp100.000, konfirmasi (saldo Rp75.000), beli 1 Thermit (saldo Rp67.500).

Tanpa env di atas, aplikasi berjalan lokal tanpa login seperti sebelumnya.
