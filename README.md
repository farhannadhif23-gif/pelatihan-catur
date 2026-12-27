# pelatihan-catur (SSCI Learn)

Platform pembelajaran catur interaktif untuk **Sekolah Satya Catur Indonesia (SSCI)** — dilengkapi Interactive Lessons, Tactical Puzzles, Practice Drills vs Bot + AI Coach Pipo, Gamifikasi, Coach LMS, dan Panel Admin Sekolah.

## Menjalankan di Lokal

1. Salin `.env.example` menjadi `.env.local` lalu isi `SESSION_SECRET` (dan `GEMINI_API_KEY` opsional).
2. Instal dependensi & jalankan server:

```powershell
npm install
npm run dev
```

Buka `http://localhost:3000`.

Untuk membuat akun admin lokal saat registri masih kosong, isi `ADMIN_INITIAL_PASSWORD` di `.env.local`.
Aplikasi membaca daftar siswa dari `data/ssci-roster.local.json` jika tersedia. Simpan file ini di lingkungan yang menjalankan aplikasi.

Batas laju: `POST /api/state/sync` paling banyak 30 kali per menit per akun, dan `POST /api/games` paling banyak 20 partai per siswa per hari (WIB). Permintaan yang melewati batas dibalas `429`.

## Login produksi di Vercel

Hubungkan database PostgreSQL khusus proyek lewat `DATABASE_URL`. Tambahkan `SESSION_SECRET` acak (minimal 32 karakter) dan `ADMIN_INITIAL_PASSWORD` baru (16–128 karakter) sebagai variabel sensitif Production, lalu deploy. Login pertama dengan `admin@ssci.id` membuat akun admin di database jika belum ada admin. Setelah masuk, hapus variabel password awal dan redeploy. Buat akun siswa dari panel Admin. Aplikasi menyimpan hash dan salt; registri akun lokal tidak ikut migrasi.
