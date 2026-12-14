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

## Role, saldo pribadi, dan inventory (roles.sql)
Jalankan berurutan, masing-masing sekali: `schema.sql`, `treasury.sql`, lalu **`roles.sql`** (jangan jalankan roles.sql dua kali sebelum membaca isinya; aman diulang, tetapi menimpa tabel `role_permissions`).

Role: `owner`, `secretary` (heist), `treasurer` (kas + stok), `member`, dan `viewer` (akun baca-saja lama). Izin tiap role ada di tabel `role_permissions` dan sama dengan `src/lib/permissions.ts` (dicek oleh `npm test`).

Cara memberi role: halaman **Akun** (Owner) atau SQL `update profiles set role='treasurer', status='active' where name='...'`.

Setelah menjalankan roles.sql:
- Sekretaris tidak lagi mencatat setoran/pembelian; itu tugas Bendahara. Pembelian alat dari Kas otomatis menambah stok (satu kali per transaksi).
- Heist hanya dibaca Owner, Sekretaris, Bendahara, dan Viewer. Member membaca riwayatnya lewat fungsi `my_heist_history()` (hanya barisnya sendiri).
- Agar peserta bisa menerima saldo pribadi, hubungkan nama peserta ke akun member di halaman **Peserta** ("Hubungkan ke akun member"), simpan heist ke riwayat, lalu isi **Alokasi Saldo Pribadi** di Hasil Pembagian.
- Tabel lama tetap bernama `t_deposits`, `t_purchases`, `t_ledger`, `audit_log` (tidak diganti nama agar data lama aman).

Uji SQL di Postgres lokal: `supabase/tests/run-local.sh` (tiruan Supabase auth; 125 pemeriksaan per role).

## Task Request
Setelah roles.sql, jalankan `supabase/tasks.sql` di SQL Editor Supabase.
