# Bagi Rampokan

Kalkulator pembagian hasil rampokan FiveM Roleplay. Next.js (App Router) + TypeScript + Tailwind CSS v4 + Lucide.
Data disimpan di `localStorage` (tanpa server, tanpa API berbayar), dengan backup/restore JSON.

## Jenis heist dan batas peserta

Jenis heist **wajib dipilih** di halaman *Rampokan Baru* sebelum pembagian dihitung. Batas peserta mengikuti jenisnya:

| Jenis heist | Maksimal peserta |
|---|---:|
| Paleto | 8 |
| Pacific | 10 |
| Maze Bank | 15 |
| Casino | 15 |

- Tidak bisa menambah peserta melebihi batas; saat batas tercapai muncul notifikasi dan form tambah dikunci.
- Mengganti jenis tidak pernah menghapus peserta. Bila peserta saat ini melebihi batas jenis baru, penggantian ditolak dan pengguna diminta mengurangi peserta dulu.
- Batas dijaga di lapisan data (`heist-types.ts`, `store.tsx`, `calc.ts`, `schema.ts`), bukan hanya di tampilan: menambah peserta, mengganti jenis, menyimpan ke riwayat, dan perhitungan semuanya memeriksa batas.
- Data lama tanpa jenis heist tetap dimuat (tidak ada yang hilang), tetapi pembagiannya baru dihitung setelah jenis dipilih lewat *Edit*.

## Checklist pembagian uang

Di *Hasil Pembagian* (dan *Detail Riwayat*) setiap peserta punya checkbox **Sudah Dibagikan** (hijau) / **Belum Dibagikan** (abu-abu) dengan tanggal dan waktu pembayaran.

- Ringkasan di atas halaman: total peserta, sudah/belum menerima, total uang sudah/belum dibagikan, dan progress bar (mis. 5 dari 8 peserta = 62,5%).
- Tombol *Tandai Semua Sudah Dibagikan*, *Batalkan Semua Checklist* (dengan konfirmasi), dan filter Semua / Sudah / Belum.
- Checklist hanya mencatat status. Nominal pembagian tidak pernah berubah karena centang.
- Status disimpan per rampokan (di data peserta rampokan itu), tersimpan di localStorage, bertahan saat refresh, dan ikut ke riwayat serta backup JSON. Mencentang rampokan yang sudah ada di riwayat langsung memperbarui salinan riwayatnya.
- Bila nominal berubah setelah seorang peserta ditandai (mis. total hasil dikoreksi), muncul peringatan beserta nominal yang tercatat.

## Aturan perhitungan

Harga alat adalah **harga uang bersih** (setelah dicuci). Tidak ada potongan atas total hasil rampokan.

1. Uang kotor dibutuhkan per alat = harga bersih ÷ 0,75, dibulatkan ke atas (Thermit Rp7.500 → Rp10.000, Purple Key Rp100.000 → Rp133.334)
2. Penggantian pembeli = uang kotor per alat × jumlah (2 Thermit = Rp20.000)
3. Sisa pembagian = total hasil rampokan − total penggantian alat
4. Bagian per orang = sisa pembagian ÷ jumlah peserta (maks. sesuai jenis heist: Paleto 8, Pacific 10, Maze Bank 15, Casino 15)
5. Pembeli alat menerima bagian yang sama + penggantian alatnya
6. Sisa pembulatan (maks. Rp14) dibagi Rp1 per orang secara adil; total bayar selalu sama dengan total hasil rampokan
7. Bila penggantian alat > total hasil rampokan, muncul peringatan dan pembagian tidak dihitung

Angka 0,75 berasal dari potongan pencucian 25% yang dapat diubah di halaman **Harga Alat**, bersama harga bersih tiap alat.

## Jalankan lokal

Butuh Node.js 20.9 atau lebih baru.

```bash
npm install
npm run dev        # http://localhost:3000
```

Perintah lain:

```bash
npm run typecheck  # cek TypeScript
npm test           # tes logika perhitungan, batas peserta, dan checklist
npm run build      # build produksi
npm start          # jalankan hasil build
```

## Deploy ke Vercel

### Cara 1: lewat GitHub (disarankan)

1. Buat repo baru di GitHub, lalu dari folder proyek:
   ```bash
   git init
   git add .
   git commit -m "Bagi Rampokan"
   git branch -M main
   git remote add origin https://github.com/USERNAME/bagi-rampokan.git
   git push -u origin main
   ```
2. Buka https://vercel.com/new, login, pilih **Import** pada repo `bagi-rampokan`.
3. Biarkan semua pengaturan default (Framework: Next.js terdeteksi otomatis, tanpa environment variable). Klik **Deploy**.
4. Setelah selesai, Vercel memberi URL `https://bagi-rampokan-xxxx.vercel.app`. Setiap `git push` ke `main` akan otomatis deploy ulang.

### Cara 2: lewat Vercel CLI

```bash
npm i -g vercel
vercel login
vercel          # deploy preview, jawab pertanyaan dengan Enter
vercel --prod   # deploy produksi
```

## Catatan data

- Data tersimpan per browser dan per perangkat. Untuk pindah perangkat: **Harga Alat → Backup data → Ekspor JSON**, lalu **Impor JSON** di perangkat lain.
- Menghapus data browser (clear site data) menghapus data aplikasi. Unduh backup secara berkala.

## Struktur kode

```
src/lib/types.ts      tipe data
src/lib/heist-types.ts jenis heist, batas peserta, validasi tambah peserta / ganti jenis
src/lib/calc.ts       logika perhitungan murni (diuji di calc.test.ts)
src/lib/payout.ts     ringkasan & logika checklist pembagian uang (diuji di payout.test.ts)
src/lib/schema.ts     validasi + pembersihan data impor/localStorage
src/lib/storage.ts    adapter penyimpanan (saat ini localStorage)
src/lib/store.tsx     state aplikasi + aksi
src/lib/export.ts     ekspor CSV, PDF, JSON
src/app/*             halaman
src/components/*      komponen UI (heist-type.tsx: kartu jenis heist; payout-panel.tsx: ringkasan & checklist)
```

## Menyambung ke Supabase nanti

Semua pembacaan/penulisan data lewat interface `StorageAdapter` di `src/lib/storage.ts` (`load()` dan `save()`).
Buat `SupabaseAdapter` (mis. satu tabel `app_data(user_id uuid primary key, data jsonb, updated_at timestamptz)`),
lalu ganti ekspor `storage` di file itu. Halaman dan logika perhitungan tidak perlu diubah.
