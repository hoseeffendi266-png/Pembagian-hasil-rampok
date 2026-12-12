# Bagi Rampokan

Kalkulator pembagian hasil rampokan FiveM Roleplay. Next.js (App Router) + TypeScript + Tailwind CSS v4 + Lucide.
Data disimpan di `localStorage` (tanpa server, tanpa API berbayar), dengan backup/restore JSON.

## Aturan perhitungan

Harga alat adalah **harga uang bersih** (setelah dicuci). Tidak ada potongan atas total hasil rampokan.

1. Uang kotor dibutuhkan per alat = harga bersih ÷ 0,75, dibulatkan ke atas (Thermit Rp7.500 → Rp10.000, Purple Key Rp100.000 → Rp133.334)
2. Penggantian pembeli = uang kotor per alat × jumlah (2 Thermit = Rp20.000)
3. Sisa pembagian = total hasil rampokan − total penggantian alat
4. Bagian per orang = sisa pembagian ÷ jumlah peserta (maks. 15)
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
npm test           # tes logika perhitungan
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
src/lib/calc.ts       logika perhitungan murni (diuji di calc.test.ts)
src/lib/schema.ts     validasi + pembersihan data impor/localStorage
src/lib/storage.ts    adapter penyimpanan (saat ini localStorage)
src/lib/store.tsx     state aplikasi + aksi
src/lib/export.ts     ekspor CSV, PDF, JSON
src/app/*             halaman
src/components/*      komponen UI
```

## Menyambung ke Supabase nanti

Semua pembacaan/penulisan data lewat interface `StorageAdapter` di `src/lib/storage.ts` (`load()` dan `save()`).
Buat `SupabaseAdapter` (mis. satu tabel `app_data(user_id uuid primary key, data jsonb, updated_at timestamptz)`),
lalu ganti ekspor `storage` di file itu. Halaman dan logika perhitungan tidak perlu diubah.
