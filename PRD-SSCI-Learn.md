# PRD Upgrade Website SSCI Learn

| Informasi | Isi |
|---|---|
| Versi | 0.2 |
| Tanggal | 12 Desember 2026 |
| Status | Draf untuk implementasi |
| Pelaksana | Antigravity |
| Pengguna | Siswa, orang tua, pelatih, dan admin SSCI |
| Cakupan | Landing, login, portal murid, portal coach, panel admin, rapor, serta komponen dan layanan penunjangnya |

## 1. Tujuan

Upgrade SSCI Learn agar siswa mudah menemukan dan melanjutkan aktivitas belajar, terutama di HP. Pelatih dan admin perlu bisa menjalankan pekerjaan kelas tanpa formulir duplikat atau status simpan yang membingungkan. Orang tua perlu bisa membuka dan mencetak rapor dari tautan yang dibagikan sekolah.

Rilis ini berfokus pada penyempurnaan fitur yang sudah dipakai. Landing dapat menonjolkan mini puzzle yang sudah ada. Beranda murid mengarahkan siswa ke materi terakhir, PR kelas yang aktif, atau latihan taktik sesuai keadaan akunnya. XP, streak, kurikulum, dan panel sekolah tetap menjadi bagian dari pengalaman yang sama.

## 2. Dasar keputusan

Audit lokal mencakup 6 rute dan 22 komponen. Skor total 69/100 dan skor kategori UI/UX 7,5/10. Angka tersebut berasal dari audit kode, pengujian repositori, serta pemeriksaan Chrome pada salinan lokal. Pengujian produksi dan baseline penggunaan siswa belum tersedia.

| Temuan audit | Dampak |
|---|---|
| Dua kartu Beranda menghasilkan dokumen selebar 413 px pada viewport 390 px. | Teks dan tombol dapat melewati tepi layar HP. |
| Tombol Kembali memperbarui URL tanpa memulihkan tab Beranda. | Siswa dapat kehilangan orientasi saat berpindah antara materi dan Beranda. |
| Petak papan hanya menyebut koordinat kepada pembaca layar. Fokus dialog juga belum dikelola secara konsisten. | Pengguna keyboard dan pembaca layar kesulitan membaca posisi atau menutup dialog. |
| Tab Absensi & SPP memasang tiga salinan formulir. | Operator melihat form dan label berulang dengan status lokal berbeda. |
| Kegagalan sinkronisasi dapat berlalu tanpa status yang terlihat. Penyimpanan snapshot berisiko menimpa progres baru. | Siswa bisa mengira progres sudah tersimpan, sementara tampilan lain membaca data lama. |
| Identifier roster terdeteksi di bundle layout publik lokal. | Pemisahan data sekolah dan konten publik perlu diperbaiki sebelum rilis. |

## 3. Pengguna dan kebutuhan utama

| Pengguna | Kebutuhan |
|---|---|
| Pengunjung baru | Mengenal SSCI Learn dan dapat mencoba papan sebelum memutuskan masuk. |
| Siswa | Menemukan aktivitas berikutnya, memahami umpan balik langkah, dan melihat apakah progres tersimpan. |
| Pelatih | Memilih kelas dan siswa, memantau progres, mengelola PR yang ada, dan membagikan rapor. |
| Admin | Mengelola akun, kelas, kurikulum, absensi, dan SPP melalui alur yang jelas dan konsisten. |
| Orang tua | Membaca rapor di HP dan mencetaknya dengan tata letak yang terbaca. |

## 4. Arah desain

- **Mobile-first.** Di landing, letakkan judul singkat, instruksi, dan mini puzzle dalam urutan itu. Pertahankan akses masuk di header. Letakkan statistik dan kurikulum setelah area bermain. Pada desktop, teks dan mini puzzle dapat berdampingan.
- **Satu aksi utama per kondisi.** Di Beranda, tampilkan PR belum selesai yang jatuh tempo hari ini atau besok sebagai aksi utama jika tersedia. Setelah itu prioritaskan materi yang pernah dibuka dan masih dapat dilanjutkan. Jika keduanya kosong, tampilkan aksi memulai materi atau latihan sesuai data yang tersedia. Ikat aturan ini ke data yang sudah ada. Tampilkan materi terakhir, PR lain, XP, dan streak dengan hierarki pendukung.
- **Papan menjadi fokus.** Pada layar belajar dan latihan, susun instruksi, papan, status langkah, lalu kontrol tambahan. Pesan seperti “Langkah belum tepat. Coba lagi.” tampil dekat papan. Sisakan ruang untuk umpan balik agar papan tidak berpindah saat status berubah.
- **Identitas visual konsisten.** Gunakan Figtree, permukaan krem, dan aksen merah SSCI yang sudah ada. Susun ulang skala judul, jarak, dan kontras. Gunakan Pipo pada momen yang membantu siswa memahami langkah atau hasilnya.
- **Panel sekolah mudah dipindai.** Kelompokkan filter, ringkasan, dan aksi utama sebelum tabel. Gunakan istilah yang konsisten pada tombol, dialog, dan status simpan. Pada HP, tempatkan gulir tabel di dalam area tabel.
- **Status dapat dipahami.** Gunakan teks untuk kondisi memuat, kosong, gagal, dan berhasil. Aksi penting tetap dapat dioperasikan dengan keyboard. Gunakan komponen dan token yang sudah ada sebagai dasar.

## 5. Kebutuhan dan kriteria penerimaan

**P0** adalah syarat rilis awal. **P1** adalah penyempurnaan pada fase berikutnya yang tetap bagian dari upgrade. Perbaikan dibagi menurut alur agar setiap paket dapat diuji sendiri.

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| UI-01 | P0 | Landing dan login | Pada viewport 320 dan 390 px, pengguna dapat menemukan papan mini dan mulai tanpa melewati blok statistik. Masuk tetap mudah ditemukan. Langkah salah, benar, dan reset memberi umpan balik yang jelas. Form login berlabel dan login gagal tetap memberi pesan yang bisa ditindaklanjuti. |
| UI-02 | P0 | Beranda Murid | Satu aksi utama mengikuti aturan prioritas pada bagian desain. Teks panjang membungkus dan CTA dapat turun ke baris kedua. Keadaan siswa baru, materi berjalan, PR mendesak, dan tanpa PR aktif diuji. Dokumen tidak melebar secara horizontal. |
| UI-03 | P0 | Navigasi | Back dan Forward memulihkan layar sesuai URL. Refresh pada tautan materi dan puzzle membuka konten yang sama. Tautan internal yang valid dapat dipulihkan setelah login dengan pemeriksaan akses. Tujuan yang tidak dikenal memakai rute default sesuai sesi. |
| UI-04 | P0 | Papan, dialog, dan status | Petak menyebut koordinat, nama dan warna bidak jika terisi, serta status pilihan. Panah memindah fokus dan Enter atau Spasi mengaktifkan petak. Klik, ketuk, drag, dan promosi tetap berfungsi. Dialog menempatkan, membatasi, dan mengembalikan fokus. Escape menutup dialog yang dapat dibatalkan. Hasil langkah dan status simpan penting diumumkan melalui live region yang sesuai. |
| UI-05 | P1 | Materi dan latihan taktik | Materi, filter taktik, mode rated, tema, dan Rush tetap dapat digunakan. Judul, giliran, petunjuk, umpan balik, dan aksi lanjut terlihat sesuai konteks. Mode dan latihan berwaktu tetap dapat digunakan dari HP. |
| UI-06 | P1 | Sparring, Analisis Partai, Latihan Ulang, dan Visi Papan | Pengguna dapat melihat status menunggu, kondisi kosong, engine fallback, dan kegagalan yang relevan. Pembatalan analisis tetap bekerja. Analisis PGN dan sesi Latihan Ulang yang gagal tersimpan memberi status serta tindakan untuk mencoba lagi. Mode Visi Papan dan sesi bot lama tetap dapat dijalankan. |
| UI-07 | P1 | Profil dan Rapor | Tema papan, preferensi suara, dan TTS tetap dapat diubah. UI mengonfirmasi hasil salin tautan yang sebenarnya dan menyediakan tautan jika clipboard tidak tersedia. Rapor valid dapat dibuka dan dicetak. Token tidak valid atau kedaluwarsa menampilkan pesan yang dapat dipahami. |
| UI-08 | P1 | Portal Coach | Pilihan kelas dan siswa jelas. Radar, PR, dan rapor menampilkan loading, empty state, serta error bila data gagal dimuat. Alur membuat atau memperbarui PR yang ada diverifikasi menggunakan sesi yang berwenang. Copy portal mencerminkan model izin yang berlaku. |
| UI-09 | P0 | Absensi & SPP | Tab menampilkan satu instance form. ID kontrol unik, label merujuk ke kolom yang tepat, dan badge status dapat dibaca. Uji browser memverifikasi input, validasi, simpan absensi, dan top-up pada data uji. Uji bawaan absensi dan SPP lulus. |
| UI-10 | P1 | Panel Admin lainnya | Tujuh tab admin tetap dapat diakses. Akun, kelas, kurikulum, dan Puzzle Builder punya label, kondisi kosong, serta status simpan yang jelas. Dialog untuk tindakan berdampak memakai fokus yang benar. Editor memberi peringatan saat perubahan belum disimpan dan pengguna hendak meninggalkan editor. |
| SYS-01 | P0 | Keandalan progres | UI memeriksa hasil dari server, mengonfirmasi keberhasilan setelah tersimpan, dan menyediakan coba lagi saat gagal. Pembaruan dua siswa tidak saling menimpa. Pengiriman ulang operasi yang sama tidak menggandakan reward atau hasil pada alur yang diuji. Data sebelum upgrade tetap terbaca. |
| SYS-02 | P0 | Lingkup data siswa | Bundle publik dan keadaan tanpa sesi tidak memuat roster bernama. Roster dimuat dari server dan respons dibatasi sesuai hak sesi. Data siswa, pelatih, dan orang tua diuji dengan akun sintetis. |
| SYS-03 | P1 | Performa | Layar berat tetap dimuat sesuai kebutuhan dan mesin catur berjalan di worker sesuai implementasi yang ada. Ukur landing, login, dan Beranda pada build produksi sebelum dan sesudah perubahan dengan perangkat, jaringan, serta metode yang sama. Dokumentasikan selisih dan perbaiki regresi material sebelum rilis. |

## 6. Panduan teknis untuk Antigravity

| Area | Titik awal |
|---|---|
| Landing, login, dan Beranda | `src/components/LandingPage.tsx`, `LandingMiniPuzzle.tsx`, `LoginForm.tsx`, dan `StudentDashboard.tsx`. Gunakan ulang papan publik dan materi yang sudah tersedia. |
| Navigasi dan komponen bersama | `src/components/AppShell.tsx`, `ChessBoard.tsx`, `ConfirmDialog.tsx`, `PlacementQuizModal.tsx`, dan `src/app/globals.css`. Letakkan perbaikan fokus, status, dan tata letak bersama di komponen yang memilikinya. |
| Operasional dan rapor | `AdminDashboard.tsx`, `AdminAttendanceSppView.tsx`, `AdminPuzzleBuilder.tsx`, `CoachDashboard.tsx`, `StudentProfileView.tsx`, dan `src/app/report/[token]/page.tsx`. Audit menemukan tiga pemanggilan komponen Absensi & SPP pada kondisi tab yang sama. |
| Persistensi | `src/lib/store.tsx`, `src/lib/db/repository.ts`, dan `src/app/api/state/sync/route.ts`. Petakan penulis progres yang ada dan prioritaskan pembaruan terarah dengan kontrol konkurensi. Uji mode penyimpanan yang dipakai untuk deployment dan fallback file lokal yang masih didukung. |
| Data publik dan peran | `src/app/layout.tsx`, data awal di `src/lib/store.tsx`, dan `src/data/curriculum.ts`. Pisahkan roster dari kurikulum yang dapat dimuat klien. Portal coach saat ini memakai sesi admin. Pertahankan kontrol akses tersebut dan sesuaikan copy dengan model akses yang ada. |

Gunakan skill Antigravity `frontend-design`, `web-design-guidelines`, `react-best-practices`, dan `agent-browser` sesuai tahap. Baca instruksi repo dan periksa perubahan worktree sebelum mengedit. Pertahankan URL, materi, riwayat progres, PR, akun, dan data sekolah yang sudah dipakai. Jika perlu migrasi data, dokumentasikan prasyarat, cara memverifikasi hasil, dan cara pemulihan sebelum migrasi produksi.

## 7. Ukuran keberhasilan

| Ukuran | Cara verifikasi |
|---|---|
| 0 overflow pada halaman inti | Ukur lebar dokumen pada 320, 390, 768, dan 1366 CSS px. Cek landing, login, Beranda, layar bermain, coach, admin, dan rapor. Gulir horizontal tabel di dalam kontainer dapat diterima. |
| 100% alur QA inti lulus | Uji login murid, lanjut materi, selesaikan satu puzzle, main bot, lihat rapor, catat absensi, dan top-up SPP dengan data sintetis. Simpan bukti per skenario. |
| 0 duplikasi form dan ID pada tab Absensi & SPP | Periksa jumlah formulir di DOM dan asosiasi label setelah refresh dan perpindahan tab. |
| 0 progres hilang atau ganda pada skenario uji | Simulasikan kegagalan jaringan, refresh setelah simpan, coba lagi, dan pembaruan progres serentak. Verifikasi dari sesi atau perangkat lain pada penyimpanan yang sama. |
| 0 pelanggaran aksesibilitas baru yang serius pada alur inti | Jalankan axe, uji manual keyboard dan pembaca layar, serta periksa kontras pada status, fokus, dan form. Tuntaskan temuan aksesibilitas P0. |
| Penggunaan dasar terukur setelah rilis | Bandingkan waktu menuju aktivitas pertama, persentase sesi murid yang memulai aktivitas, dan persentase penyelesaian. Ambil baseline terlebih dahulu. Gunakan angka agregat dan beri konteks jika jumlah pengguna kecil. |

## 8. Fase implementasi

1. **Fondasi dan perbaikan operasional.** Audit aliran roster, perbaiki persistensi progres, dan rapikan satu instance Absensi & SPP. Kerjakan dengan data sintetis dan uji kompatibilitas data lama.
2. **UI inti murid.** Implementasikan landing dan Beranda mobile-first, pemulihan navigasi, peningkatan papan, serta fokus dan status dialog. Verifikasi dengan akun murid biasa, termasuk akun baru dan akun dengan progres.
3. **Poles modul dan panel sekolah.** Perbaiki materi, taktik, bot, analisis, Latihan Ulang, Visi Papan, Profil, Rapor, Coach, dan panel admin lainnya sesuai temuan pada tiap alur. Ukur performa build produksi.
4. **QA dan rilis bertahap.** Jalankan lint, verifikasi konten, typecheck pada checkout bersih, build produksi di lingkungan target, dan uji Absensi & SPP. Validasi penggunaan desktop dan HP. Uji melalui sesi siswa, admin, dan pengunjung rapor. Catat integrasi yang belum dapat diverifikasi.

Rilis awal siap ketika seluruh kriteria P0 lulus, kontrol akses server terverifikasi, dan tidak ada kehilangan data pada skenario simpan dan migrasi yang diuji. Rilis upgrade lengkap siap setelah kriteria P1 lulus dan hasil pengukuran performa dicatat.

## 9. Serah terima ke Antigravity

> Baca `PRD-SSCI-Learn.md` dan audit kode yang ada. Petakan pekerjaan P0 ke komponen dan jalur data terkait, lalu implementasikan dalam paket yang bisa cara  sendiri. Gunakan data sintetis. Pertahankan kompatibilitas progres, PR, akun, dan data sekolah. Sertakan hasil uji per ID kebutuhan dan sebutkan bagian yang masih membutuhkan verifikasi di lingkungan produksi.

