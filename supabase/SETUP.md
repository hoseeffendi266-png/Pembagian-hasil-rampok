# Menyalakan akun dan role
(Langkah 4 dan 5 di bawah hanya untuk database baru yang belum punya Owner. Setelah `pin.sql`, login memakai username + PIN; lihat bagian "Login username + PIN".)
1. Buat project Supabase. SQL Editor: jalankan `schema.sql` sekali.
2. Authentication: aktifkan pendaftaran email, matikan "Confirm email", matikan provider lain. Cek Rate Limits dan masa berlaku JWT.
3. Vercel env: `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` (bukan service_role), lalu redeploy.
4. Kode pertama untuk Owner (ganti dengan teks acak panjang, huruf kecil):
   `insert into invites(code_hash) values (encode(sha256('ganti-kode-acak'::bytea),'hex'));`
5. Daftar di aplikasi dengan kode itu, lalu:
   `update profiles set role='owner', status='active' where name='NAMA ANDA';`

## Login username + PIN 4 digit (pin.sql)
Menggantikan login dengan kode akses. Pendaftaran, persetujuan Owner, role, dan semua izin **tidak berubah**.

**Pasang (urutan wajib):**
1. SQL Editor: jalankan `supabase/pin.sql` sekali (setelah semua file SQL lain; aman diulang).
2. Vercel > Settings > Environment Variables, tambahkan **dua variabel rahasia** (jangan beri awalan `NEXT_PUBLIC_`), lalu **Redeploy**:
   - `SUPABASE_SERVICE_ROLE_KEY` = kunci `service_role` dari Supabase (Project Settings > API). Hanya dipakai server.
   - `PIN_PEPPER` = teks acak panjang, minimal 24 karakter (mis. keluaran `openssl rand -base64 32`). **Simpan salinannya.** Bila hilang atau berubah, semua PIN tidak cocok dan harus diatur ulang lewat kode pemulihan.
3. Tetap biarkan provider Email aktif di Supabase (dipakai server untuk membuat sesi). Disarankan mematikan "Allow new users to sign up": akun baru dibuat server lewat Admin API sehingga tidak terpengaruh.

**Akun lama (tidak ada yang dihapus, role tidak berubah):** di dropdown mereka tampil "(set PIN first)". Pilih nama, tekan **Set my PIN**, masukkan kode akses lama, lalu buat PIN. Kode akses lama hanya berlaku sekali untuk ini (selama akun belum punya PIN).

**Lupa PIN / kode akses lama hilang:** Owner membuka **Akun**, tekan **Kode pemulihan** pada nama itu, lalu berikan kodenya (tampil sekali, berlaku 24 jam, sekali pakai). Pengguna memilih **Forgot PIN?** dan memakai kode itu.

**Owner sendiri terkunci tanpa kode:** jalankan di SQL Editor (bukan lewat aplikasi): `select pin_issue_recovery_admin('Nama Owner');`

**Pendaftar baru:** tekan Register, isi nama dan PIN. Akun berstatus PENDING sampai Owner menyetujui dan memberi role di halaman Akun. Pendaftar tidak bisa menentukan role sendiri.

**Keamanan:**
- PIN tidak pernah disimpan polos maupun di browser. Hash (scrypt + pepper) dihitung di server dan disimpan di `user_pins`, yang tidak bisa dibaca lewat API sama sekali.
- 5 PIN salah mengunci akun 15 menit; kunci berikutnya berlipat ganda sampai 24 jam. Hitungan dilakukan database sebelum PIN diperiksa, jadi tebakan paralel tetap hanya mendapat 5 kesempatan. Batas tambahan per IP (30 gagal/15 menit) dan pendaftaran (5/jam/IP).
- Owner dapat **Buka kunci**, **Cabut sesi**, dan melihat percobaan login di halaman Akun. Menonaktifkan akun langsung memutus aksesnya (token yang sudah terbit tetap tidak berguna karena status akun dicek di setiap permintaan data).
- Daftar nama di dropdown login terlihat oleh siapa pun yang membuka halaman login (itu yang diminta). Hanya nama akun aktif; role dan data lain tidak ditampilkan.
- Uji lokal: `./supabase/tests/run-local.sh` dan `./supabase/tests/pin_concurrency.sh` (butuh PostgreSQL lokal).

## Hapus akun (delete-user.sql)
Jalankan `supabase/delete-user.sql` sekali di SQL Editor (aman diulang). Lalu Owner dapat menekan **Hapus akun** di halaman Akun (ada konfirmasi dulu). Akun Owner tidak bisa dihapus. Akun yang sudah punya riwayat saldo/payout/tugas ditolak dengan pesan jelas; untuk itu pakai status **Nonaktif**.

## Kas Heist
Setelah `schema.sql`, jalankan `treasury.sql` sekali (bila memakai versi lama yang punya Sekretaris ganda, jalankan `admin.sql` di bawah). Lalu push ke GitHub; Vercel membangun ulang otomatis.
Uji singkat di situs: catat setoran Rp100.000, konfirmasi (saldo Rp75.000), beli 1 Thermit (saldo Rp67.500).

Tanpa env di atas, aplikasi berjalan lokal tanpa login seperti sebelumnya.

## Role, saldo pribadi, dan inventory (roles.sql)
Jalankan berurutan, masing-masing sekali: `schema.sql`, `treasury.sql`, lalu **`roles.sql`** (jangan jalankan roles.sql dua kali sebelum membaca isinya; aman diulang, tetapi menimpa tabel `role_permissions`).

Role: `owner`, `admin` (seluruh operasional: gabungan Secretary + Treasurer lama), dan `member`; `viewer` hanya akun baca-saja lama (tidak bisa diberikan lagi). Izin tiap role ada di tabel `role_permissions` dan sama dengan `src/lib/permissions.ts` (dicek oleh `npm test`).

Cara memberi role: halaman **Akun** (Owner) atau SQL `update profiles set role='admin', status='active' where name='...'`. Hanya Owner yang dapat memberi atau mencabut role Admin.

Setelah menjalankan roles.sql:
- Pembelian alat dari Kas otomatis menambah stok (satu kali per transaksi).
- Heist hanya dibaca Owner, Admin, dan Viewer. Member membaca riwayatnya lewat fungsi `my_heist_history()` (hanya barisnya sendiri).
- Agar peserta bisa menerima saldo pribadi, hubungkan nama peserta ke akun member di halaman **Peserta** ("Hubungkan ke akun member"), simpan heist ke riwayat, lalu isi **Alokasi Saldo Pribadi** di Hasil Pembagian.
- Tabel lama tetap bernama `t_deposits`, `t_purchases`, `t_ledger`, `audit_log` (tidak diganti nama agar data lama aman).

Uji SQL di Postgres lokal: `supabase/tests/run-local.sh` (tiruan Supabase auth; pemeriksaan role/RLS, withdrawal & payout, dan reset data operasional) dan `supabase/tests/concurrency.sh` (11 pemeriksaan balapan antar sesi). Atau `npm run test:db`.

## Task Request
Setelah roles.sql, jalankan `supabase/tasks.sql` di SQL Editor Supabase.

## Heist Vault
Setelah roles.sql, jalankan `supabase/vault.sql` di SQL Editor Supabase.

## Withdrawal Saldo Pribadi & Weekly Payout
Setelah roles.sql, jalankan **`supabase/payout.sql`** di SQL Editor Supabase (aman diulang). Jalankan ulang file ini bila suatu saat `roles.sql` dijalankan lagi, karena roles.sql menimpa tabel izin dan fungsi saldo lama.

Yang ditambahkan: tabel `withdrawal_requests`, `withdrawal_payments`, `weekly_payouts`, `weekly_payout_details`, `personal_balance_audit_logs`; kolom `reserved` pada `personal_balance_accounts`; jenis ledger baru `penarikan` dan `payout mingguan`; izin baru untuk Admin dan Member.

Perubahan perilaku yang perlu diketahui:
- **Koreksi saldo (Adjustment) khusus Owner.** Admin tidak punya `PERSONAL_BALANCE_CORRECT`; Admin memakai Manual Withdrawal untuk mengurangi saldo yang sudah diserahkan.
- Koreksi negatif dan pengurangan alokasi menghormati saldo yang dicadangkan (hanya saldo tersedia yang bisa dikurangi).
- Riwayat saldo (ledger, pembayaran, payout, audit log) tidak bisa diubah atau dihapus, bahkan lewat SQL biasa (trigger menolaknya).

## Reset Data Operasional (System Management, khusus Owner)
Setelah `schema.sql`, `treasury.sql`, `roles.sql`, `tasks.sql`, `vault.sql`, dan `payout.sql`, jalankan **`supabase/reset.sql`** di SQL Editor Supabase (aman diulang; jalankan lagi bila `payout.sql` dijalankan ulang). File ini **hanya membuat fungsi dan tabel `system_state` + `ops_reset_backups`; tidak ada reset yang berjalan saat file dieksekusi atau saat deploy.** Reset hanya terjadi bila Owner menekan tombol di menu **System Management** (`/sistem`).

Alur di aplikasi: lihat data yang akan dihapus dan yang dipertahankan, unduh backup JSON (wajib, berlaku 30 menit), ketik `RESET DATA`, konfirmasi terakhir.

Yang dilakukan fungsi `ops_reset('RESET DATA')` (satu transaksi, gagal = rollback total):
1. Hanya Owner. Menolak bila ada tabel di schema `public` yang belum diklasifikasikan di `ops_registry()` (supaya data tabel baru tidak tertinggal).
2. Mengunci tulis tabel operasional, menyalin seluruh isinya ke `ops_reset_backups` (backup otomatis).
3. Menghapus per tabel dengan `DELETE` (anak sebelum induk, tanpa `TRUNCATE`/`CASCADE`); stok inventory dikembalikan ke 0 tanpa menghapus baris katalog.
4. Memverifikasi: tabel operasional kosong; akun `auth.users`, `profiles`, `invites`, `role_permissions`, katalog (`t_items`, `t_config`, `heist_tasks`, `vault_items`, baris `inventory_items`) identik dengan sebelumnya. Jika tidak, rollback.
5. Menulis `audit_log` dan `personal_balance_audit_logs`, lalu mengganti `system_state.reset_epoch`.

Trigger anti-hapus pada riwayat saldo (payout.sql) tetap aktif untuk semua orang. Satu-satunya pengecualian adalah `DELETE` di dalam `ops_reset()` (penanda `app.ops_reset` + role pemilik fungsi); `UPDATE` dan `TRUNCATE` tetap ditolak.

Salinan lokal: riwayat heist juga di-cache di `localStorage` tiap browser. Setelah reset, browser yang membuka aplikasi (atau menyimpan perubahan) membandingkan `reset_epoch`, membuang draf dan riwayat lokal lama, lalu dimuat ulang, supaya data lama tidak terunggah kembali. Harga alat dan persentase cuci lokal dipertahankan.

Audit log (`audit_log`, `personal_balance_audit_logs`) sengaja tidak dihapus: itu jejak siapa melakukan apa, termasuk reset ini. Backup otomatis ada di tabel `ops_reset_backups` (hanya Owner yang bisa membacanya).

Menambah tabel baru di masa depan: tambahkan ke `ops_registry()` di `reset.sql` (`reset` / `zero` / `keep`). `npm test` gagal bila ada tabel yang belum terdaftar atau urutan hapus melanggar foreign key.

## Penggabungan role: Secretary + Treasurer menjadi Admin
Mulai sekarang hanya ada tiga role utama: **owner**, **admin**, **member** (`viewer` = akun baca-saja lama, tidak diubah).

- **Database baru**: jalankan file seperti biasa (`schema` → `treasury` → `roles` → `tasks` → `vault` → `payout` → `reset`). Semua sudah memakai Admin.
- **Database yang sudah berjalan**: setelah semua file di atas, jalankan **`supabase/admin.sql`** (tempel SELURUH isi file lalu Run; file ini satu blok `DO` yang atomik, jangan memilih sebagian saja) (aman diulang, satu transaksi). Ia: (1) mengubah akun `secretary` dan `treasurer` menjadi `admin` tanpa menghapus akun, (2) membuat izin `admin` = gabungan izin kedua role lama (+ `TASK_MANAGE`) lalu menghapus baris role lama, (3) mengganti constraint role dan membuang aturan "satu sekretaris aktif", (4) membuat fungsi kelola task memakai `TASK_MANAGE`, (5) mengganti teks pesan "Bendahara/Sekretaris" di fungsi menjadi "Admin". Di akhir ia memeriksa: tidak ada role/izin/policy/fungsi yang masih menyebut role lama, dan jumlah akun, saldo, ledger, heist, kas, vault, dan stok **sama persis**; bila ada yang janggal, seluruh migrasi dibatalkan (rollback).
- Setelah migrasi, tidak ada role Secretary/Treasurer di database dan database menolak memberikannya lagi. Semua akun lama tetap bisa login dengan role Admin.
- Koreksi saldo pribadi (Adjustment) tetap khusus Owner; Admin tidak punya `FULL_ACCESS`.
- Jika `roles.sql` dijalankan ulang, jalankan lagi `payout.sql` dan `reset.sql` (seperti sebelumnya).
