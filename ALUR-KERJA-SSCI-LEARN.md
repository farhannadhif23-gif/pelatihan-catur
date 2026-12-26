# Alur Kerja Upgrade SSCI Learn

Panduan kerja Codex dan Antigravity untuk menjalankan [PRD SSCI Learn](./PRD-SSCI-Learn.md) dari paket pertama sampai rilis. Status awal panduan ini **siap dijalankan**.

## 1. Pembagian peran

| Peran | Tanggung jawab |
|---|---|
| Antigravity | Membaca kebutuhan paket dan kode terkait, mengimplementasikan perubahan, lalu menjalankan uji dasar. Gunakan sesi baru per paket bila konteks lama sudah panjang. |
| Codex | Menentukan batas paket, menyiapkan handoff, meninjau diff dan kriteria penerimaan, menjalankan QA yang relevan, dan memeriksa kesiapan rilis. |
| Pemilik proyek | Menentukan pilihan produk yang mengubah lingkup dan tujuan deployment jika belum ditetapkan. |

Satu agen mengerjakan perubahan dalam satu paket pada satu waktu. Agen lain boleh membaca atau menguji ketika perubahan sudah siap. Gunakan referensi file dan ID kebutuhan agar konteks tidak perlu disalin. Perubahan yang sudah ada di workspace perlu dicatat sebelum paket dimulai supaya reviewer bisa membedakan pekerjaan paket dan perubahan sebelumnya.

## 2. Urutan paket

| Paket | ID PRD | Hasil yang harus bisa ditunjukkan |
|---|---|---|
| 01 · Absensi & SPP | UI-09 | Satu formulir pada tab. ID unik, label benar, badge terbaca, skenario absensi dan top-up berhasil dengan data uji. |
| 02 · Roster dan akses | SYS-02 | Roster bernama diakses dari server. Bundle publik dan kondisi tanpa sesi bebas dari roster. Respons sesuai hak sesi. |
| 03 · Penyimpanan progres | SYS-01 | Status simpan jelas, percobaan ulang aman, dan progres siswa tidak tertimpa saat pembaruan serentak. Data lama tetap terbaca. |
| 04 · Landing, Beranda, dan navigasi | UI-01, UI-02, UI-03 | Mini puzzle mudah ditemukan, CTA Beranda sesuai kondisi siswa, tampilan tidak meluber, Back/Forward dan tujuan setelah login bekerja. |
| 05 · Papan dan dialog | UI-04 | Papan dan dialog bisa dioperasikan dengan keyboard. Informasi bidak, fokus, dan status langkah dapat dipahami oleh pembaca layar. |
| 06 · Modul belajar | UI-05, UI-06 | Materi, taktik, sparring, analisis, Latihan Ulang, dan Visi Papan tetap berjalan. Kondisi kosong, gagal, atau memuat ditangani dengan jelas. |
| 07 · Profil, rapor, dan panel sekolah | UI-07, UI-08, UI-10 | Preferensi dan rapor berfungsi. Coach dan admin dapat menjalankan alur kerja melalui panel yang lebih jelas. |
| 08 · Performa dan QA integrasi | SYS-03 dan regresi semua ID | Perbandingan performa build, uji lintas peran, hasil uji alur inti, dan catatan rilis tersedia. |

Mulai dari paket 01 sebagai perubahan yang dapat diuji terpisah. Paket 02 dan 03 menjadi fondasi sebelum rilis awal. Setelah paket 01–05 lulus, versi awal dapat dinilai untuk rilis sesuai syarat PRD. Paket 06–08 menuntaskan upgrade lengkap.

## 3. Siklus tiap paket

1. **Siapkan.** Codex membaca ID yang relevan, mencatat baseline dan perubahan lokal, serta menetapkan file awal dan uji minimum. Antigravity mendapat satu paket dengan hasil yang terukur.
2. **Implementasikan.** Antigravity memeriksa kode terkait, menerapkan perubahan, dan menjalankan uji paket. Jika perlu keputusan, gunakan MCP untuk satu pertanyaan. Lanjutkan pekerjaan yang tidak bergantung pada keputusan tersebut.
3. **Serahkan.** Antigravity mengirim ringkasan dengan ID, daftar file, hasil uji aktual, dan catatan pending. Tandai paket **Siap Review**.
4. **Review.** Codex membandingkan diff dengan baseline, memeriksa alur pengguna yang terdampak, dan menjalankan uji yang memberi bukti tambahan. Jika ada masalah yang dapat diperbaiki, tandai **Perlu Perbaikan** dan kirim daftar masalah dengan lokasi serta gejala yang jelas. Antigravity menangani perbaikannya pada paket yang sama. Jika Codex mengambil alih, penyuntingan Antigravity dihentikan lebih dahulu.
5. **Terima dan lanjut.** Codex menandai **Lulus** setelah kriteria penerimaan terbukti. Gunakan **Terblokir** jika penyelesaian membutuhkan akses atau keputusan pengguna. Catat alasan dan lanjutkan paket independen yang aman. Setiap kali pindah paket, serahkan bukti yang relevan saja.

Status paket yang digunakan adalah **Belum Mulai**, **Dikerjakan**, **Siap Review**, **Perlu Perbaikan**, **Lulus**, dan **Terblokir**.

### Prompt implementasi pertama untuk Antigravity

> Baca bagian UI-09 pada PRD-SSCI-Learn.md dan Paket 01 pada ALUR-KERJA-SSCI-LEARN.md. Periksa AdminDashboard dan AdminAttendanceSppView. Pastikan satu formulir Absensi & SPP, ID kontrol unik, label yang tepat, dan badge terbaca. Gunakan akun serta data sintetis saat menguji absensi dan top-up. Jalankan verifikasi terkait, lalu serahkan ringkasan singkat dalam format handoff pada dokumen ini. Pertahankan perubahan lokal yang sudah ada.

### Format handoff yang sama untuk semua paket

```text
Paket dan status:
ID PRD yang dikerjakan:
File atau commit yang perlu direview:
Perubahan yang bisa dilihat pengguna:
Uji yang dijalankan dan hasilnya:
Temuan atau keputusan yang masih terbuka:
```

Jika memanggil MCP `chatgpt_ask`, kirim satu pertanyaan, satu ID PRD, dan file yang relevan. Contoh untuk paket 01 ialah “Untuk UI-09, lokasi mount Absensi & SPP mana yang harus dipertahankan agar tab lain dan state admin tetap berfungsi? Tinjau AdminDashboard.tsx secara read-only.” Gunakan ringkasan jawaban untuk handoff.

## 4. QA sampai rilis

| Gerbang | Bukti |
|---|---|
| QA per paket | Diff sesuai ID PRD. Alur yang disentuh diuji di browser atau melalui pemeriksaan yang relevan. Untuk Paket 01, jalankan `node scripts/verify-attendance-spp.mjs` pada salinan atau lingkungan dengan store uji. |
| QA kode dan build | `npm run lint`, `npm run verify`, `npx tsc --noEmit --incremental false`, dan `npm run build` selesai di checkout bersih atau lingkungan staging. Catat hasil dan perbaiki kegagalan yang berasal dari upgrade. |
| QA lintas peran | Uji pengunjung, murid biasa, admin yang mengakses coach, serta pengunjung rapor. Cek desktop dan HP pada 320, 390, 768, dan 1366 CSS px. Verifikasi keyboard, fokus, status simpan gagal, Back/Forward, dan token rapor kedaluwarsa. |
| QA data | Gunakan data sintetis. Verifikasi kompatibilitas data lama, pembaruan serentak, percobaan ulang, dan kontrol akses. Jika ada migrasi, catat cadangan dan prosedur pemulihan yang sudah dicoba di staging. |
| Rilis | Rilis awal memerlukan semua P0 lulus. Rilis upgrade lengkap memerlukan semua P1 lulus dan hasil ukur performa. Terapkan ke lingkungan tujuan yang memang diotorisasi dan verifikasi smoke test setelah deployment. Catat versi, hasil QA, dan temuan yang masih belum terverifikasi. |

Alur selesai ketika seluruh ID yang masuk rilis memiliki bukti penerimaan dan verifikasi setelah deployment berhasil. Kalau tujuan deployment belum ditentukan atau akses belum tersedia, selesaikan staging dan tandai **Siap Rilis**, dengan pekerjaan deployment tetap tercatat sebagai pending.

