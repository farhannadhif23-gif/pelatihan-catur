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
