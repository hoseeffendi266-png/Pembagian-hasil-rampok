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

## Reset data operasional + System Management (reset.sql)
Jalankan **`supabase/reset.sql`** sekali, setelah `roles.sql`. File ini hanya memasang fungsi; **tidak menghapus apa pun**. Reset hanya terjadi bila Owner membuka menu **System Management**, mengunduh backup, mengetik `RESET DATA`, lalu mengonfirmasi dua kali.

Yang dipertahankan: akun dan role (`profiles`), kode undangan, permission, katalog alat dan harga, biaya pencucian, katalog barang (hanya stok menjadi 0), jejak audit. Yang direset: heist (hasil, pembagian, loot, checklist), peserta heist, saldo dan transaksi saldo pribadi, setoran, pencucian, pembelian, buku kas, riwayat stok, permintaan barang, notifikasi.

Cara kerja yang aman:
- Satu transaksi database. Gagal di tahap mana pun = semuanya dibatalkan.
- Hanya tabel yang terdaftar di `reset_registry` yang disentuh (DELETE per tabel, tanpa TRUNCATE CASCADE). `profiles`, `invites`, `role_permissions`, `t_items`, `t_config`, `audit_log` tidak bisa didaftarkan untuk dihapus.
- Setelah menghapus, fungsi memverifikasi tabel kosong dan akun/role/katalog/harga/biaya cuci **identik** dengan sebelumnya; bila beda, reset dibatalkan.
- **Tabel baru wajib didaftarkan.** Selama ada tabel di schema `public` yang belum ada di `reset_registry`, reset menolak berjalan. Contoh bila nanti ada tabel baru:
  ```sql
  insert into reset_registry(table_name,action,ord) values('withdrawal_requests','delete',15);   -- hapus isinya
  insert into reset_registry(table_name,action,zero_columns) values('vault_items','zero',array['qty']);  -- nolkan kolom
  insert into reset_registry(table_name,action) values('katalog_baru','keep');                    -- jangan disentuh
  ```
  (`ord` kecil dihapus lebih dulu: hapus tabel anak sebelum tabel induknya.)
- Reset dicatat di `audit_log` (Owner, waktu, hasil). Kegagalan juga dicatat.
- Perangkat lain: draf dan riwayat lokal di browser dibersihkan sekali saat aplikasi dibuka berikutnya (harga alat dan pengaturan lokal tetap), supaya data lama tidak terunggah kembali.
