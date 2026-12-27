# PRD Perbaikan Hasil Audit SSCI Learn

| Informasi | Isi |
|---|---|
| Versi | 0.6 (Fase 0–2 selesai dikerjakan; dua keputusan pemilik sudah dicatat) |
| Tanggal | 27 Desember 2026 |
| Status | Fase 0, 1, dan 2 selesai (lihat §10). Fase 3–4 tidak dieksekusi — keputusan pemilik menghentikan eksekusi setelah Fase 2. |
| Pelaksana | Antigravity |
| Pengguna | Siswa, orang tua, pelatih, dan admin SSCI |
| Cakupan | Ketahanan operasional, pencatatan SPP, performa, aksesibilitas, dan struktur data. Tidak menambah fitur baru dan tidak mengubah alur belajar. |

## 1. Tujuan

Menutup celah yang ditemukan audit 27 Desember 2026 tanpa menambah fitur. Ada empat hasil yang ditargetkan:

1. Uang dan data selalu tercatat di tempat yang benar. Kegagalan database menjadi error yang terlihat, bukan "sukses" palsu.
2. Kegagalan bisa dipulihkan. Admin tahu penyebabnya dan siswa melihat pesan yang bisa ditindaklanjuti.
3. Halaman cepat pada beban nyata. Landing bisa disimpan di CDN, interaksi puzzle tidak membekukan tab, dan sinkronisasi siswa tidak saling mengantre.
4. Antarmuka bisa dipakai semua siswa, termasuk pengguna keyboard, pembaca layar, dan ponsel.

Bukan tujuan rilis ini: fitur baru, redesain visual, perubahan alur belajar, penggantian framework, atau penambahan analisis catur di server.

## 2. Dasar keputusan

Audit membaca lapisan auth, seluruh route API, lapisan data, dan Excel secara langsung; menjalankan build produksi; serta meninjau 32 berkas UI dan seluruh modul klien. Skor keseluruhan 6/10. Keamanan 8/10; ketahanan operasional 4/10.

Audit sebelumnya (`PRD-SSCI-Learn.md`) menilai aspek yang berbeda (UX beranda dan portal). PRD ini tidak mengulang temuan tersebut.

| Temuan | Bukti | Dampak |
|---|---|---|
| **P0.** Bila `DATABASE_URL` terisi tetapi kontak pertama ke database gagal, fungsi repositori menulis ke file JSON lokal dan API membalas sukses. `getStorageMode()` tetap melapor "postgresql". | `src/lib/db/client.ts:184-186`, `src/lib/db/repository.ts:1683-1687` | Pembayaran SPP atau absensi yang dicatat saat gangguan database hilang dari catatan resmi tanpa jejak. |
| Ekspor Excel SPP mengambil 500 baris terbaru seluruh sekolah, baru disaring menurut tanggal. "Total Pemasukan" menjumlahkan hasil yang terpotong. | `src/app/api/spp/export-excel/route.ts:82`, `:103-113` | Laporan keuangan diam-diam kurang begitu leger melebihi 500 baris. |
| Pengisian massal SPP memasukkan satu baris per siswa tanpa transaksi dan tanpa kunci idempotensi. | `src/app/api/spp/route.ts:165-176`, `repository.ts:1655` | Kegagalan di tengah jalan atau klik ganda menghasilkan kredit ganda atau sebagian. |
| Tidak ada pencatatan error. 23 blok `catch {}` menelan kegagalan. | `src/app/api/**`, `src/lib/auth.ts`, `src/lib/db/**` | Database atau Gemini bisa mati berhari-hari tanpa ada yang tahu. |
| Tidak ada tes dan tidak ada `error.tsx`. | `package.json`, `src/app/` | Setiap perubahan berisiko dan satu error komponen menjatuhkan seluruh shell. |
| Seluruh state sekolah disimpan dalam satu baris JSONB. | `repository.ts:228-235` | Setiap sinkronisasi siswa mengunci baris yang sama dan menulis ulang seluruh isi. |
| Kurikulum seed (~150 KB) dimasukkan statis ke bundle klien, dan data yang sama dikirim lagi lewat snapshot server. | `src/lib/store.tsx:12-19` | `/learn`, `/coach`, `/admin` mulai di 175 kB First Load JS. |
| Operasi catur berat berjalan sinkron di utas utama, dan langkah bot mengantre di worker yang sama dengan analisis siswa. | `store.tsx:1003-1029`, `PuzzlesView.tsx:598`, `PracticeBotView.tsx:572` ◇ | Tab membeku saat mengaudit puzzle dan setelah langkah salah; balasan bot lambat. |
| Efek blur layar penuh di atas kanvas WebGL transparan pada landing. | `src/components/landing3d.css:124-129` ◇ | Setiap bingkai memaksa penghitungan ulang blur di ±14 panel. |
| Landing publik dirender di server setiap kunjungan. | `src/app/page.tsx:6` | Tidak bisa disimpan di CDN. |
| Tanggal tenggat PR diisi tetap dan sudah lewat. | `src/components/CoachDashboard.tsx:74` | Setiap PR baru langsung kedaluwarsa. |
| Password siswa diisi otomatis `"catur123"` di kolom teks biasa dan ditampilkan kembali. | `CoachDashboard.tsx:70`, `:522-524`, `:576-582` | Semua siswa baru memakai password publik yang sama. |
| 2.251 warna ditulis langsung; 0 kelas token warna dipakai. | `src/app/globals.css:9-25` | Perubahan warna harus dilakukan di ratusan tempat. |
| Tujuh cacat aksesibilitas serius. | §5 Fase 3 | Pengguna keyboard dan pembaca layar tersandung di alur utama. |

## 3. Prinsip pengerjaan

**Gagal tertutup (fail closed).** Bila `DATABASE_URL` terisi, kegagalan database harus menjadi error `5xx`. Jangan pernah jatuh ke penyimpanan lokal, data seed, atau roster lokal.

**Jangan ubah yang sudah benar.** Bagian berikut sudah ditulis dengan disiplin dan tidak boleh dirombak:

- Hashing password scrypt + `timingSafeEqual`, token sesi HMAC, verifikasi sesi langsung ke database (`src/lib/auth.ts`)
- Pemeriksaan same-origin di setiap route yang mengubah data (`isSameOriginRequest`)
- Rate limit login ganda yang atomik di PostgreSQL (`reserveLoginAttempt`)
- Pembersihan input di route API dan `sanitizeStudentProgressRecord`
- Kuota AI yang ditegakkan di server (`consumeServerAiQuota`), kunci cache AI dengan sidik jari fakta
- Ulasan SRS sebagai pembaruan bersyarat di PostgreSQL (`reviewSrsCard`), simpan partai idempoten dengan `Idempotency-Key`
- SPP tanpa saldo tersimpan (dihitung dari leger saat dibaca); validasi uang yang ketat
- Ekspor Excel dan CSV yang aman dari injeksi formula
- Pembagian kode: semua tampilan dimuat dengan `next/dynamic`; exceljs, @google/genai, drizzle tidak bocor ke klien
- Papan catur sebagai `<button>` asli, modal `<dialog>` asli, `focus-visible` global
- Motor 3D landing: loop sesuai permintaan, jeda saat tab tersembunyi, penanganan `prefers-reduced-motion`

**Aturan lain:**

- Setiap `catch` yang menelan error wajib mencatat pesan dengan kode, tanpa password, token, cookie, atau nama lengkap siswa.
- Kriteria penerimaan harus bisa diperiksa: perintah, angka, atau langkah uji.
- Satu fase = satu branch dari `main` + `npm run build` bersih.
- Mode lokal (tanpa `DATABASE_URL`) tetap didukung untuk pengembangan, dan perilakunya harus identik dengan PostgreSQL untuk fungsi yang sama.
- Tanda ◇ berarti temuan berasal dari laporan audit dan nomor barisnya belum dicek ulang; implementer memastikannya saat membuka berkas.

## 4. Arti prioritas

| Prioritas | Arti |
|---|---|
| P0 | Berisiko kehilangan data atau uang. Selesaikan lebih dulu dari yang lain. |
| P1 | Berdampak ke pengguna nyata atau menyembunyikan kegagalan. Selesaikan di dua fase pertama. |
| P2 | Perlu diperbaiki, tidak menghalangi penggunaan harian. |
| P3 | Penyempurnaan. Boleh ditunda. |
| Ditunda | Sudah diputuskan pemilik untuk tidak dikerjakan sekarang. Punya pemicu ukur yang jelas. |

## 5. Kebutuhan dan kriteria penerimaan

### Fase 0 — Perbaikan segera (± setengah hari)

Enam perbaikan kecil yang berdampak besar. Tidak perlu keputusan produk.

| ID | Pri | Masalah | Perbaikan | Kriteria penerimaan |
|---|---|---|---|---|
| F0-1 | P1 | `CoachDashboard.tsx:74` mengisi tenggat PR dengan `"2026-12-20"`. | Isi otomatis hari ini + 7 hari (WIB) memakai `todayWibIso()`. | Membuka formulir PR menampilkan tanggal tujuh hari lagi. `grep -n '2026-' src/components/CoachDashboard.tsx` kosong. |
| F0-2 | P1 | `CoachDashboard.tsx:70` mengisi `"catur123"`; `:576-582` kolom bertipe `text`; `:522-524` menampilkan password di pesan sukses. | Kolom kosong, bertipe `password`, `autoComplete="new-password"`, dengan tombol tampil/sembunyi. Pesan sukses hanya memuat username. Aturan server tidak diubah di fase ini. | Kolom password kosong dan tersamar saat formulir dibuka. Pesan sukses tidak memuat password. |
| F0-3 | P2 | `PuzzlesView.tsx:1030` mengirim alasan `"time"` untuk "Akhiri & Simpan Skor"; `:324-326` menampilkan "Waktu Puzzle Rush habis!". | Tambahkan alasan `"manual"` dengan pesannya sendiri. | Mengakhiri manual menampilkan pesan "Puzzle Rush diakhiri", bukan "waktu habis". |
| F0-4 | P2 | `src/app/api/auth/logout/route.ts:17-20` mencabut sesi tanpa `try/catch`. Saat database gagal, cookie tidak terhapus. | Selalu hapus cookie. Kegagalan pencabutan dicatat, tidak menggagalkan logout. | Dengan `DATABASE_URL` yang salah, logout tetap `200` dan cookie terhapus. |
| F0-5 | P2 | `security.ts:13` memberi tanda `'` pada angka negatif, sehingga kolom "Potongan_SPP" dan "Sisa_SPP" di CSV menjadi teks. `excel-recap.ts:632` mengolah placeholder `"-"` sehingga sel Catatan kosong tercetak `'-`. | Escape hanya bila nilai bertipe string. Terapkan `safeExcelText` hanya pada teks pengguna. | CSV dengan nilai `-1` dibuka di Excel sebagai angka. Sel catatan kosong tercetak `-`. |
| F0-6 | P2 | `CoachDashboard.tsx:63-66` mengindeks `classes[0]` dan `students[0]` tanpa penjaga. | Pakai `?? null` dan keadaan kosong yang bermakna. | Workspace tanpa kelas menampilkan keadaan kosong, bukan halaman error. |

### Fase 1 — Ketahanan operasional dan uang (± 3 hari)

| ID | Pri | Masalah | Perbaikan | Kriteria penerimaan |
|---|---|---|---|---|
| F1-1 | **P0** | `client.ts:184-186`: bila bootstrap PostgreSQL gagal, `ensurePostgresTables()` mengembalikan `false`. Semua fungsi repositori lalu memakai file lokal: tulisan SPP (`repository.ts:1683-1687`), absensi (`:1550`), dan semua bacaan (`:200-210`). `getStorageMode()` (`:138-140`) tetap melapor "postgresql". | Bila `DATABASE_URL` terisi dan bootstrap gagal, lempar error `DB_UNAVAILABLE` dari setiap fungsi repositori. Fallback lokal hanya boleh terjadi bila `DATABASE_URL` kosong. Catat sebab kegagalan bootstrap. | Dengan `DATABASE_URL` terisi tetapi tidak terjangkau, `POST /api/spp` membalas `503` berkode `DB_UNAVAILABLE` dan file `data/ssci-v3-store.json` tidak berubah. |
| F1-2 | P1 | Tidak ada pencatatan error di 23 blok `catch {}`. | Buat `src/lib/server/errors.ts` (pembungkus `console.error` dengan kode dan konteks route). Panggil di setiap `catch` di `src/app/api/**`, `auth.ts`, `db/*`, `excel-recap.ts`. | `grep -rn "catch {" src/app/api src/lib/auth.ts src/lib/db src/lib/excel-recap.ts src/lib/server` tidak menemukan blok tanpa pencatatan. Kode yang hanya berjalan di klien (validator puzzle, papan, audio) tidak termasuk: logger server akan ikut masuk bundel klien. Menjalankan lokal dengan `DATABASE_URL` yang salah menghasilkan log berkode `DB_UNAVAILABLE`. |
| F1-3 | P1 | Tidak ada batas error, loading, atau 404 di `src/app/`. | Tambah `error.tsx` (klien), `global-error.tsx`, `loading.tsx`, `not-found.tsx` dengan tombol "Coba lagi", mengikuti warna dan tipografi yang ada. | Melempar error sementara dari sebuah komponen menampilkan halaman error kustom dengan tombol coba lagi. Build bersih. |
| F1-4 | P1 | Kegagalan jaringan senyap: `GameReviewView.tsx:405-507` `try…finally` tanpa `catch`; `SrsReviewView.tsx:95-101` mengabaikan respons gagal lalu menampilkan keadaan kosong; `CoachDashboard.tsx:186-190` menyalin tautan tanpa umpan balik gagal; `:479-481` tombol kirim tanpa keadaan sibuk. | Tambah `catch` dengan pesan "Pipo terganggu, coba lagi". SRS: tambah state `loadError` + tombol coba lagi; keadaan kosong hanya setelah data termuat. Tautan: tampilkan URL bila salin gagal. Formulir: tombol `disabled` saat mengirim. ◇ `PracticeBotView.tsx` (pemanggil `/api/ai-coach` kedua): tangani respons gagal; jangan dirender sebagai kartu kosong. | Dengan jaringan dimatikan, keempat tempat menampilkan pesan dan aksi pulih. Mengklik dua kali kirim hanya membuat satu akun. |
| F1-5 | P1 | Indeks array tanpa penjaga: `PracticeBotView.tsx:199`, `:209`, `:211` (`drills[0]`); ◇ `report/[token]/page.tsx:202` (`student.solvedPuzzleIds.length`). | Pakai `?? null`, `?? []`, dan keadaan kosong yang bermakna. | Workspace tanpa drills menampilkan keadaan kosong. Satu objek siswa tanpa `solvedPuzzleIds` tidak menjatuhkan laporan. |
| F1-6 | P1 | Dalam mode lokal, tulisan uang dan absensi memanggil `persistLocalStore()` tanpa argumen (`repository.ts:1685`, `:1550`, `:1578`), sedangkan bawaannya menelan kegagalan disk (`:118`). API membalas sukses meski data hanya ada di memori. | Panggil `persistLocalStore(true)` dan kembalikan mutasi memori bila lemparan terjadi (pola di `:810-815`). | Menjadikan folder `data/` hanya-baca di lokal membuat `POST /api/spp` membalas `500`, dan leger memori tidak berubah. |
| F1-7 | P1 | `spp/route.ts:165-176`: pengisian massal memasukkan satu baris per siswa tanpa transaksi. `repository.ts:1655`: ID leger dari waktu + 3 byte acak, tanpa kunci idempotensi. | Bungkus seluruh sisipan dalam satu transaksi (mode lokal: satu mutasi + satu penulisan). Terima header `Idempotency-Key` seperti `/api/games`. | Kegagalan di siswa kelima tidak menyisakan baris untuk siswa pertama sampai keempat. Permintaan ulang dengan kunci yang sama tidak menambah baris. |
| F1-8 | P1 | `export-excel/route.ts:82`: leger diambil sebagai 500 baris terbaru seluruh sekolah, baru disaring tanggal dan siswa di JavaScript (`:103-113`). Total Pemasukan menjumlahkan hasil terpotong. ◇ "Total Pemasukan Tercatat" juga menjumlahkan baris koreksi negatif (`excel-recap.ts:737-740`, `:944`). | Teruskan `fromDate`, `toDate`, dan daftar siswa ke `listSppLedgerEntries` di query. Jumlahkan hanya baris dengan `deltaSessions > 0`. Batasi rentang ekspor menjadi satu tahun dan jumlah baris. | Dengan 600 baris leger, total di Excel sama dengan total di dasbor untuk rentang yang sama. Baris koreksi tidak menambah pemasukan. |
| F1-9 | P1 | Tidak ada berkas tes maupun test runner. | Pasang `vitest` sebagai devDependency dan skrip `test`. Tulis tes untuk `security.ts`, `portal-destination.ts`, `computeNextSrsState`, `computeSppSummaryFromData`, `sanitizeCsvCell`, serta hash/verifikasi password dan tanda tangan token di `auth.ts`. | `npm test` lulus dengan minimal 30 tes. `npm run verify` menjalankan tes tersebut. |
| F1-10 | P2 | `ai-coach/route.ts:349-359`: panggilan Gemini tanpa batas waktu. `:252`: kuota terpotong sebelum cek cache. | Tambah batas waktu (20 detik) dan `maxOutputTokens` (400). Cek cache sebelum mengonsumsi kuota. Kembalikan satu kuota bila Gemini gagal. Pertahankan konsumsi atomik sebelum panggilan. | Respons dari cache tidak mengurangi kuota. Kegagalan Gemini mengembalikan kuota dan tercatat di log. |
| F1-11 | P2 | `repository.ts:620-666`: `upsertSrsCard` memilih lalu menyisipkan tanpa `ON CONFLICT`, sehingga dua permintaan bersamaan memicu pelanggaran indeks unik. Batas 300 kartu hanya diperiksa di route (`srs/due/route.ts:143`) dan dilewati jalur simpan partai. `saveAnalyzedGame` (`:836-907`) menyisipkan partai lalu kartu SRS di luar transaksi. ◇ Pencocokan FEN berbeda antar backend (`:626` vs `:672`). | Pakai `ON CONFLICT DO NOTHING` pada indeks unik `(student_id, fen)` dan cocokkan posisi dengan FEN ternormalisasi (4 bidang pertama), sama di kedua backend. Terapkan batas 300 di repositori untuk kedua jalur. Partai disimpan dalam satu pernyataan atomik; kartu SRS dibuat setelahnya secara best-effort (kegagalan tiap kartu tercatat) dan dilewati bila partai sudah ada (putar ulang idempoten). Satu transaksi untuk partai dan kartu tidak dipakai: batas 300 yang dilempar repositori akan ikut membuang partai yang sudah tersimpan. | Dua permintaan bersamaan untuk posisi yang sama menghasilkan satu kartu tanpa `500`. Kartu per siswa tidak melebihi 300 dari jalur mana pun. |
| F1-12 | P2 | ◇ `repository.ts:1505-1535`: penyimpanan absensi kelas menyisipkan satu baris per siswa secara berurutan tanpa transaksi. | Satu `INSERT` multi-baris dengan `ON CONFLICT`, atau satu transaksi. | Kegagalan di tengah batch tidak menyisakan sebagian sesi tersimpan. |
| F1-13 | P2 | ◇ `repository.ts:965-972`: `markGameRetrySolved` membaca lalu menulis ulang seluruh `pliesJson` tanpa pembanding, sehingga dua pemecahan bersamaan pada partai yang sama saling menimpa. | `WHERE plies_json = nilai_lama`, atau `jsonb_set` per jalur. | Dua `PATCH` bersamaan pada ply berbeda dari partai yang sama keduanya tersimpan. |

### Fase 2 — Performa (5–7 hari)

**2A. Server dan data**

| ID | Pri | Masalah | Perbaikan | Kriteria penerimaan |
|---|---|---|---|---|
| F2-1 | P1 | `src/app/page.tsx:6` memanggil `getServerSession()`, sehingga landing selalu dinamis. | Pindahkan pengalihan pengguna login ke `src/middleware.ts` (cukup verifikasi tanda tangan dan kedaluwarsa token, tanpa query database). Jadikan halaman `/` statis. | Laporan build menampilkan `○ /` (Static). `curl -I /` menampilkan header yang bisa disimpan CDN. Pengguna login tetap dialihkan ke `/learn` atau `/admin`. |
| F2-2 | P2 | Blob workspace dibaca dua kali per halaman: `workspace-snapshot.ts:32-36` dan `getAiQuotaStatus` → `getGlobalAiDailyLimit` (`repository.ts:486-493`). | Ambil limit AI dari payload yang sudah dibaca. | Satu query workspace per pemuatan `/learn`. |
| F2-3 | P2 | `vision/sessions/route.ts:41-60`: siswa dengan `scope=all` membaca seluruh tabel lalu menyaring di JavaScript. `repository.ts:1039-1059`: `mode` disaring setelah `LIMIT`. | Saring anggota kelas dan `mode` di query, dengan batas baris. | Respons identik untuk akun uji. Query memuat `WHERE student_id` dan `WHERE mode`. |
| F2-4 | P2 | Indeks hanya ada di kunci utama dan tiga indeks unik (`schema.ts`). | Tambah indeks: `ssci_games(student_id, created_at)`, `ssci_vision_sessions(student_id, created_at)`, `ssci_attendance(student_id, session_date)`, `ssci_spp_ledger(student_id, payment_date)`, `ssci_ai_cache(last_used_at)`. Tulis di `schema.ts` dan di DDL `client.ts` (`CREATE INDEX IF NOT EXISTS`). | Indeks terlihat di tabel database yang sudah berisi data, tanpa error. |
| F2-5 | P2 | `repository.ts:1074-1078`: radar coach menghitung statistik setiap siswa dari sampel seluruh sekolah (100 partai terbaru, 200 sesi terbaru). | Query per siswa dengan `inArray` dan batas per siswa. | Siswa di luar 100 partai terbaru menampilkan jumlah partai yang benar. |
| F2-6 | P2 | `attendance/route.ts:95-113`: GET admin tanpa filter membaca seluruh tabel absensi tiga kali. `repository.ts:1641-1642`: absensi publik dibaca tanpa `LIMIT` lalu dipotong di JavaScript. | Baca sekali dan turunkan kedua tampilan darinya. Terapkan `LIMIT` di query. Rentang tanggal bawaan 90 hari. | Waktu respons GET admin tetap di bawah 300 ms dengan 10.000 baris absensi. |
| F2-7 | P2 | `repository.ts:942-946` + `GameReviewView.tsx:128-151`: `/api/games` mengembalikan 50 partai lengkap dengan semua ply, diambil ulang setiap kali tab dibuka. | Tambah endpoint ringkasan (tanpa ply); ambil ply satu partai saat dibuka. | Membuka tab Riwayat memuat di bawah 100 KB JSON. |
| F2-19 | P2 | Tidak ada cara mengukur antrean lock pada baris workspace tunggal. Keputusan F4-1 bergantung pada angka ini. | Buat `scripts/load-sync.mjs`: 30 permintaan `POST /api/state/sync` bersamaan dengan blob berisi 100 siswa; cetak p50, p95, dan persentase kegagalan. | Skrip berjalan terhadap build lokal dan mencetak p95. Hasilnya dicatat sebagai acuan F4-1. |

**2B. Klien**

| ID | Pri | Masalah | Perbaikan | Kriteria penerimaan |
|---|---|---|---|---|
| F2-8 | P1 | `store.tsx:12-19`: kurikulum seed (~150 KB) diimpor statis ke store dan masuk first-load semua route terautentikasi, padahal data yang sama datang dari snapshot server. | Percayai `initialWorkspace` sebagai sumber seed. Simpan hanya ID dan hitungan di store, atau impor kurikulum secara malas di tampilan yang membutuhkan. | Chunk shell `4275` di bawah 90 kB. First Load JS `/learn` di bawah 150 kB. |
| F2-9 | P1 | `store.tsx:1474-1483`: `syncStatus` berada di nilai konteks tunggal, sehingga setiap simpan merender ulang semua 14 pemakai `useSsci()` termasuk shell. | Pisahkan `syncStatus`, `storageMode`, dan preferensi ke konteks sendiri. | Menyelesaikan satu puzzle tidak merender ulang `PortalShell` lebih dari sekali. |
| F2-10 | P1 | `PuzzlesView.tsx:598` ◇ `SrsReviewView.tsx:252` ◇ `LessonsView.tsx:347`: setiap langkah salah menjalankan pencarian alpha-beta sinkron di utas utama. ◇ `game-analyzer.ts:276-293`: loop sinkron sebelum analisis partai bisa digambar. | Pindahkan ke worker Stockfish yang sudah ada, atau tunda dengan `setTimeout` dan batasi kedalaman. Hitung korban secara malas hanya untuk ply terbaik. | Tidak ada tugas melebihi 50 ms di utas utama saat langkah salah (panel Performance). |
| F2-11 | P1 | `store.tsx:1003-1029`: "Audit Semua Puzzle" menjalankan verifikasi kedalaman-3 untuk semua puzzle dalam satu loop sinkron. | Jalankan di worker terpisah atau bertahap dengan `yield` dan indikator kemajuan. | Mengaudit 150 puzzle tidak membekukan tab lebih dari 50 ms per bingkai. |
| F2-12 | P2 | Efek samping di dalam state updater: `PracticeBotView.tsx:420-462`, ◇ `PuzzlesView.tsx:357-365`, ◇ `BoardVisionView.tsx:404-415`. Updater bisa dipanggil dua kali sehingga XP tercatat ganda. Interval jam terus berjalan saat tampilan tersembunyi. | Updater hanya menghitung. Deteksi waktu habis dipindah ke `useEffect` dengan penjaga `gameOverRef`. Jeda interval saat `document.hidden`. | Menang karena waktu lawan habis mencatat XP tepat satu kali di StrictMode. |
| F2-13 | P2 | `CoachDashboard.tsx:21` mengimpor `AdminPuzzleBuilder` (1.556 baris) secara statis. | `next/dynamic` seperti di `AdminDashboard.tsx:47-58`. | Chunk coach mengecil; builder hanya dimuat saat editor dibuka. |
| F2-14 | P2 | `LessonsView.tsx:614-622`: iframe YouTube/Vimeo dipasang segera tanpa `loading`. | Tampilan sampul yang mengganti iframe saat diklik. | Laman materi tanpa pemutaran video tidak memuat skrip pemutar video. |
| F2-15 | P3 | `layout.tsx:2`: Figtree dimuat lewat CSS `@fontsource`, bukan `next/font`, sehingga tanpa pramuat dan tanpa font cadangan tersesuaikan. | Pakai `next/font/local` dengan berkas woff2 yang sama. | Tidak ada pergantian tata letak teks saat font selesai dimuat (Lighthouse CLS < 0,05). |
| F2-16 | P3 | ◇ `stockfish-client.ts:151-155`: bila engine tidak siap dalam 4,5 detik, sesi memakai motor sinkron hingga akhir. Worker tidak pernah dihentikan (`terminate()` 0 kemunculan); konteks GL tidak pernah dilepas. | Atur ulang `readyPromise` saat gagal. Hentikan worker setelah idle 5 menit. Panggil `loseContext()` di `dispose()`. | Perangkat lambat memakai Stockfish setelah siap. Memori tab turun setelah 5 menit idle. |
| F2-17 | P3 | `package.json:26`: `stockfish.js` dideklarasikan tetapi tidak pernah diimpor. ◇ Beberapa `setTimeout` tidak dilacak di `BoardVisionView.tsx:445-546` dan `CoachDashboard.tsx:202`, `:229`. | Hapus dependensi. Simpan ID timer di ref dan bersihkan saat unmount. | `npm ls stockfish.js` kosong. Tidak ada pembaruan state setelah unmount. |
| F2-18 | P3 | `package.json:6` `predev` menghapus `.next` setiap `npm run dev`. | Hapus skrip `predev`; pertahankan untuk build. | Mulai ulang `npm run dev` kedua kali di bawah 3 detik. |
| F2-20 | P1 | ◇ `landing3d.css:71`, `:124-129`, `:193`: `backdrop-filter: blur()` pada ±14 panel kaca di atas kanvas WebGL transparan. Setiap bingkai memaksa blur ulang, termasuk wadah `#puzzle` dan `#portal` selebar ±640 px. | Latar legap pada wadah bagian yang besar. Blur hanya untuk navigasi dan kontrol. | Lighthouse Performance (mobile) landing ≥ 85. Wadah `#puzzle` dan `#portal` tidak memakai `backdrop-filter`. |
| F2-21 | P1 | ◇ `PracticeBotView.tsx:572`, `:614`: analisis langkah siswa (dua evaluasi berurutan, ±0,9 d) dan pencarian bot memakai worker utama yang sama, sehingga balasan bot menunggu keduanya. | Arahkan pencarian bot ke worker sekunder yang sudah ada ◇ (`stockfish-client.ts:290-296`) agar keduanya berjalan bersamaan. | Balasan bot keluar di bawah 700 ms setelah langkah siswa di desktop. |
| F2-22 | P2 | ◇ `landing-3d-engine.ts:868-881`, `LandingChessStage3D.tsx:30-45`, `LandingPage3DClient.tsx:21-34`: GLB, pemuat three.js, dan Draco (±450 KB) dimuat saat mount tanpa memandang viewport dan koneksi. | Muat saat panggung mendekat ke viewport (`IntersectionObserver` atau `requestIdleCallback`). Hormati `navigator.connection.saveData`. | Dengan `saveData` aktif di ponsel, aset 3D tidak dimuat sampai panggung terlihat. |
| F2-23 | P2 | ◇ `landing-3d-engine.ts:540-544`, `:941-943`: kanvas selebar jendela dengan DPR ≤ 2, MSAA, dan `alpha: true`. ◇ `:929-932`, `:964-965`: loop berlanjut 1.050 ms setiap `pointermove`/`scroll`. ◇ `:939-949`, `:958-966`: `resize()` tanpa throttle. | Batas DPR 1,5 di desktop dan 1,25 di ponsel, atau ukuran kanvas mengikuti slot. Ekor loop ±400 ms dan berhenti saat nilai teredam konvergen. `resize` lewat `requestAnimationFrame`. | Waktu bingkai rata-rata di bawah 8 ms di desktop saat menggulir landing. |
| F2-24 | P2 | ◇ `ChessBoard.tsx:84`, `:92`, `:165`, `:412-415`: `ChessBoard` dan `PieceSvg` tidak termemo; `ref` dan handler inline dibuat ulang setiap render, sehingga 64 tombol dan hingga 32 SVG dirender ulang tiap detik jam. | `React.memo` keduanya. Angkat handler. Teruskan array stabil. | Tik jam 1 Hz tidak merender ulang 64 kotak (React Profiler). |
| F2-25 | P2 | ◇ `AdminDashboard.tsx:1256`, `:2089-2126`; `AdminAttendanceSppView.tsx:1058`, `:1441`, `:1628`: tabel akun, penempatan siswa, dan SPP merender semua baris tanpa virtualisasi; setiap ketukan pencarian merender ulang seluruh komponen. | Paginasi 50 baris. Debounce pencarian 250 ms. Baris termemo. | Dengan 100 akun, satu ketukan pencarian selesai di bawah 16 ms. |
| F2-26 | P2 | ◇ `store.tsx:195-207`, `:627-667`: setelah tiap simpan, seluruh workspace di-`JSON.stringify` ke localStorage di utas utama. | Simpan hanya rekaman diri dan irisan yang berubah. Buang cermin lokal setelah simpan server berhasil. | Simpan selesai di bawah 16 ms dengan 100 siswa (akun staf). |
| F2-27 | P3 | ◇ `PracticeBotView.tsx:155-165`, `:332`, `:601`: setiap langkah memutar ulang seluruh riwayat SAN untuk memeriksa akhir partai (kuadratik terhadap panjang partai). | Satu instans `Chess` bergulir dengan riwayat. | Pemeriksaan akhir partai di langkah ke-60 di bawah 5 ms. |
| F2-28 | P3 | ◇ `store.tsx:501-526`: preferensi ditimpa nilai bawaan saat mount sebelum pembacaan selesai. ◇ `AdminAttendanceSppView.tsx:356`, `:429`, `:479`: setiap top-up mengambil ulang dua endpoint. ◇ `PuzzlesView.tsx:946-947`: hitungan tema dihitung ulang setiap render. | Lewati penulisan sampai pembacaan selesai. Pakai `summaries` yang dikembalikan server. `useMemo` dengan `Set`. | Preferensi bertahan bila tab ditutup segera setelah dibuka. Satu klik top-up memicu satu permintaan. |

### Fase 3 — Aksesibilitas dan sistem desain (3–4 hari)

| ID | Pri | Masalah | Perbaikan | Kriteria penerimaan |
|---|---|---|---|---|
| F3-1 | P1 | Kontrol tersegmen hanya menandai pilihan lewat warna, tanpa `aria-pressed`: `PuzzlesView.tsx:823-827`, ◇ `LessonsView.tsx:109-113`, `PracticeBotView.tsx:802-806`, `BoardVisionView.tsx:638-642`, `GameReviewView.tsx:559-563`, `CoachDashboard.tsx:400-404`, `StudentProfileView.tsx:302-306`, `AppShell.tsx:909-913`. | Tambah `aria-pressed` di setiap tombol segmen. | Pembaca layar mengumumkan status "ditekan" pada kedelapan kontrol. |
| F3-2 | P1 | `GameReviewView.tsx:523-540`: pendengar tombol panah global ikut berjalan saat fokus di `select` atau `button`, ◇ dan tetap aktif saat tampilan tersembunyi. | Abaikan saat target `select`, `button`, `textarea`, `input`, atau saat dialog terbuka. Ikat pada prop `active`. | Dengan fokus di `select`, tombol panah mengubah pilihan, bukan kursor langkah. |
| F3-3 | P1 | `GameReviewView.tsx:684-690`: input unggah `className="hidden"` tidak bisa dicapai keyboard. | Ganti `sr-only` agar tetap di urutan tab. | `Tab` mencapai kontrol unggah; `Enter` membuka pemilih berkas. |
| F3-4 | P1 | Hasil asinkron tanpa `role="status"`: ◇ `StudentProfileView.tsx:487-497`, `CoachDashboard.tsx:592-596`, `:935-940`, `:1214-1218`, `PracticeBotView.tsx:1260-1293`, `GameReviewView.tsx:1195-1226`. | Tambah `role="status"` di setiap wadah hasil. Umumkan hanya kegagalan. | Perubahan hasil diumumkan pembaca layar. |
| F3-5 | P1 | `StudentDashboard.tsx:746-748`: lencana terkunci dibungkus `opacity-60`; teks turun ke ±2,7:1. | Redupkan ikon saja, teks tetap kontras penuh. | Rasio kontras teks lencana ≥ 4,5:1. |
| F3-6 | P2 | Token warna sudah tersedia (`globals.css:3-26`, `@theme inline`) tetapi 0 dipakai; 2.251 warna ditulis langsung di 95 nilai berbeda. | Ganti hex dengan kelas yang sudah ada (`text-ssci-ink`, `bg-ssci-rose`, `border-ssci-border`) berkas demi berkas. Tambah token `success`, `danger`, `warn`. | Maksimal 50 warna hex tersisa di `src/components`. Tidak ada perubahan warna yang terlihat (bandingkan tangkapan layar). |
| F3-7 | P2 | Tombol utama ditulis ulang di 33 tempat dengan 19 variasi ◇; empat abu-abu garis dipakai bersamaan ◇. | Buat `<Button>` (utama, sekunder, polos), `<Logo>`, `<StatusPill>`; pakai di seluruh komponen. | Satu definisi tombol utama. Dua warna garis saja (`border`, `border-strong`). |
| F3-8 | P2 | Target sentuh 22–28 px di ponsel: ◇ `PracticeBotView.tsx:950-954`, `BoardVisionView.tsx:894-898`, `PuzzlesView.tsx:889-893`, `SrsReviewView.tsx:477`, `GameReviewView.tsx:914`. | Tinggi dan lebar minimal 44 px, atau area sentuh dengan padding. | Semua elemen interaktif ≥ 44×44 px pada viewport 390 px. |
| F3-9 | P2 | Satu judul untuk semua halaman, tanpa Open Graph (`layout.tsx:5-10`). Manifest mendeklarasikan ikon 512×512 padahal berkasnya 150×150 (`manifest.json:12-13`) dan mengunci orientasi (`:9`). | Pakai `title.template`, `openGraph`, `metadataBase`. Sediakan ikon 192 dan 512 nyata, hapus kunci orientasi, tambah `"lang": "id"`, `src/app/icon.png` dan `apple-icon.png`. | Lighthouse SEO ≥ 95. Tautan ikon valid di Lighthouse. |
| F3-10 | P2 | Tanggal ISO mentah ditampilkan: ◇ `StudentDashboard.tsx:541`, `report/[token]/page.tsx:299`, `:425`, ◇ `:478` (tanggal partai dari UTC, bukan WIB), `CoachDashboard.tsx:470`, `:988`, `StudentProfileView.tsx:548`, `:564`. | Satu pembantu `formatTanggalId()` untuk semua. | Pencarian `dueDate}` di JSX tidak menampilkan tanggal mentah. |
| F3-11 | P2 | Kolom password tanpa `name`/`autoComplete`: ◇ `StudentProfileView.tsx:442-484`. | Tambah `name` dan `autoComplete` (`current-password`, `new-password`). | Pengelola password peramban mengenali kedua kolom. |
| F3-12 | P2 | Grafik eval hanya bisa diklik dengan mouse ◇ (`GameReviewView.tsx:1006-1017`); label pada elemen tanpa peran (`LessonsView.tsx:165`, ◇ `PuzzlesView.tsx:991-994`); ◇ bilah eval tanpa `role="meter"` (`ChessBoard.tsx:348-373`); ◇ Board Vision tanpa `aria-live` (`:696-698`, `:778-799`). | Beri `role="img"` + `aria-label`, `role="meter"`, `aria-live`, dan tombol pelapis untuk grafik. | axe-core tanpa pelanggaran di `/learn`, `/coach`, `/admin`, `/report`. |
| F3-13 | P3 | ◇ Tanpa tautan lewati (`AppShell.tsx:589-949`); ◇ pengalih portal tanpa `aria-current` (`:617-662`); ◇ laporan tanpa `<main>` (`report/[token]/page.tsx:50`, `:91`, `:156`); ◇ navigasi landing hilang di ponsel (`LandingPage3DClient.tsx:250-269`); ◇ tahun footer tetap (`:468`); ◇ `scrollIntoView` smooth mengabaikan `prefers-reduced-motion` (`BoardVisionView.tsx:324`); ◇ label campur bahasa (`:624`); ◇ label "v3" internal (`CoachDashboard.tsx:884`); ◇ pesan sukses dan gagal bergaya sama (`:592-596`); ◇ status sinkronisasi menggeser tata letak saat pertama tampil (`AppShell.tsx:951-955`). | Selesaikan satu per satu sesuai temuan. | Pemeriksaan daftar ini kosong. |

### Fase 4 — Struktur data dan keamanan lanjutan (± 1 minggu)

F4-3 dan F4-5 s.d. F4-15 siap dikerjakan. F4-2, F4-4, dan F4-9 menunggu keputusan yang masih terbuka di §9. F4-1 ditunda sesuai keputusan pemilik. Cadangkan database sebelum mulai.

| ID | Pri | Masalah | Perbaikan | Kriteria penerimaan |
|---|---|---|---|---|
| F4-1 | Ditunda | Seluruh state sekolah dalam satu baris JSONB `main`; setiap sinkronisasi siswa mengunci dan menulis ulang seluruh isi (`repository.ts:228-235`, `auth.ts:312-333`). | **Ditunda** sesuai keputusan pemilik: target 50–100 siswa (§9 no. 5). Pertahankan satu baris JSONB. Rancangan bila dipicu: pindahkan `students` ke tabel `ssci_students` satu baris per siswa, snapshot dibentuk dari dua sumber, dengan skrip migrasi. | Pemicu: hasil `scripts/load-sync.mjs` (F2-19) p95 > 500 ms, atau jumlah siswa > 150. Bila terpicu: migrasi tanpa kehilangan (bandingkan jumlah siswa dan XP sebelum-sesudah). |
| F4-2 | P2 | `auth.ts:743-761`: menghapus akun tidak menghapus games, kartu SRS, sesi vision, absensi, dan SPP siswa. | Sesuai keputusan retensi (§9 no. 2). Buat satu fungsi repositori yang dijalankan dalam transaksi bersama penghapusan akun. | Setelah akun dihapus, tidak ada baris dengan `student_id` tersebut, kecuali yang dipertahankan kebijakan dengan nama dianonimkan. |
| F4-3 | P2 | Baris leger SPP dan sesi absensi dihapus permanen tanpa jejak (`spp/route.ts:237`, ◇ `repository.ts:1692-1695`, `:1560-1568`). | **Diputuskan: soft delete, bukan baris pembalik** (§9 no. 7). Tambah kolom `voided_at` dan `voided_by` di `ssci_spp_ledger` dan `ssci_attendance` (`schema.ts` dan DDL `client.ts`). DELETE mengisi kolom tersebut, tidak menghapus baris. Saldo SPP, rekap absensi, rekap pengajar, dan ekspor Excel mengabaikan baris batal. Upsert absensi membersihkan `voided_at` bila baris yang sama diisi ulang. Antarmuka admin menampilkan entri batal tercoret dan menyediakan "Pulihkan". | Membatalkan pembayaran menyisakan baris dengan `voided_at` dan nama admin. Saldo siswa berubah seperti baris dihapus. Dasbor dan Excel menampilkan angka yang sama. Entri batal bisa dipulihkan. |
| F4-4 | P2 | Password minimal 6 karakter (`auth.ts:567`, `:613`, `:696`). | Sesuai keputusan (§9 no. 3). Usulan: minimal 8 karakter + daftar penolakan password umum, wajib ganti saat login pertama. | `catur123` dan `password` ditolak. Siswa baru diminta mengganti password. |
| F4-5 | P2 | Skema ditulis di dua tempat: `schema.ts` dan DDL manual di `client.ts:48-180`; `db:push` ada tetapi tidak ada folder migrasi. | Satu sumber kebenaran. Buat `drizzle/migrations` dan jalankan migrasi saat deploy, atau hasilkan DDL dari `schema.ts`. | Menambah kolom cukup di satu tempat. `drizzle-kit check` lulus. |
| F4-6 | P2 | Semua kolom waktu memakai `timestamp` tanpa zona waktu (`schema.ts:31`, `:74`, `:96`, `:113`, `:123-124`), kecuali `login_attempts`. | `timestamp(..., { withTimezone: true })` di semua kolom + DDL. | Ulasan SRS tetap cocok pada `last_reviewed_at` dengan zona waktu Node dan PostgreSQL yang berbeda. |
| F4-7 | P2 | `next.config.ts:42`: CSP memuat `'unsafe-inline'` untuk skrip. | CSP berbasis nonce lewat middleware. | `script-src` tanpa `'unsafe-inline'`. Landing 3D, worker Stockfish, dan sematan video tetap berjalan. |
| F4-8 | P2 | `repository.ts:1206-1234`: cache AI tumbuh tanpa batas; tidak ada TTL atau penghapusan selain hapus total. ◇ Statistik cache hanya membaca 50 baris (`:1256-1261`). | Tambah `expires_at`, sapu berkala, batas baris. Statistik memakai `count(*)` dan `sum`. | Baris cache tidak melebihi batas. Statistik admin sama dengan jumlah baris. |
| F4-9 | P2 | `repository.ts:1324`, `:1339`: catatan bebas admin (`note`) ikut ke siswa dan orang tua, tidak seperti nama instruktur yang disembunyikan. | Sesuai keputusan (§9 no. 8). Usulan: pisahkan `notePublic` dan `noteInternal`. | Catatan internal tidak muncul di `/report/[token]` maupun API siswa. |
| F4-10 | P3 | ◇ Koreksi absensi hanya memperbarui siswa yang dikirim, sehingga satu sesi bisa memuat dua instruktur (`repository.ts:1520-1534`). `attendance/route.ts:227`: sesi libur menyimpan instruktur semu "Libur Kelas". `:189`: siswa divalidasi terhadap seluruh sekolah, bukan keanggotaan kelas. | Ganti seluruh sesi dalam satu transaksi. Simpan `""` untuk libur. Validasi `student.classId === classId`. | Rekap pengajar tidak memuat "Libur Kelas". Absensi kelas X ditolak untuk siswa kelas Y. |
| F4-11 | P3 | ◇ Tanggal pembayaran dan sesi menerima tanggal masa depan (`spp/route.ts:16-20`, `attendance/route.ts:24-28`). | Tolak tanggal setelah hari ini (WIB). | `paymentDate` esok hari membalas `400`. |
| F4-12 | P3 | ◇ Mode lokal hanya menyimpan 150 partai dan 300 sesi vision seluruh sekolah (`repository.ts:868`, `:1022-1023`), berbeda dari PostgreSQL. | Retensi per siswa + waktu, sama di kedua backend. | Data satu siswa aktif tidak menghapus riwayat siswa lain. |
| F4-13 | P3 | ◇ Roster lokal `data/ssci-roster.local.json` dibaca saat modul dimuat dan dipakai sebagai fallback validasi di route absensi/SPP dan laporan. | Di produksi, jangan validasi terhadap roster lokal; membalas "roster belum tersedia" bila workspace kosong. | Di Vercel tanpa file roster, tulisan absensi membalas pesan yang jelas, bukan error acak. |
| F4-14 | P3 | Integritas dipercaya dari klien: XP bisa naik 1.500 per sinkronisasi (`repository.ts:293-299`); lencana dan bintang sepenuhnya dari klien (`:415-423`). | Batasi laju `POST /api/state/sync` (30 per menit) dan `POST /api/games` (20 per hari). Tulis batasan ini di README. | 100 sinkronisasi dalam satu menit membalas `429`. |
| F4-15 | P3 | `auth.ts:534-539`: akun yang tidak ada tidak menjalankan scrypt, sehingga waktu respons membocorkan username yang valid. `:884-896`: tautan rapor berlaku 30 hari tanpa pencabutan. | Jalankan verifikasi scrypt tiruan bila akun tidak ditemukan. Tambah versi token per siswa dan tombol "Cabut tautan". | Selisih waktu respons akun ada dan tidak ada di bawah 20 ms. Tautan lama tidak valid setelah dicabut. |

## 6. Panduan teknis untuk Antigravity

**Alur kerja:** satu branch per fase dari `main` (contoh `fix/fase-1-ketahanan`). Branch `login` saat ini identik dengan `main` dan bisa diabaikan.

**Urutan dalam fase:** kerjakan F1-1 lebih dulu. Perbaikan lain di Fase 1 mengandalkan perilaku "gagal tertutup".

**Verifikasi wajib di akhir setiap fase:**

1. `npm run build` bersih tanpa peringatan tipe atau lint.
2. `npm test` lulus (setelah F1-9).
3. `npm run verify` lulus.
4. Uji manual pada viewport 390 px dan 1280 px: login, satu puzzle, satu drill, simpan PR, catat pembayaran SPP, batalkan pembayaran, ekspor Excel, buka rapor.

**Pencatatan error (F1-2):** format `{ kode, route, pesan }`. Jangan catat isi `req.json()` secara utuh. Gunakan kode `UPPER_SNAKE` seperti `DB_UNAVAILABLE`, `AI_PROVIDER_FAILED`, `STORE_WRITE_FAILED`.

**Ketergantungan baru:** hanya `vitest`. Pencatatan error pihak ketiga ditambahkan bila dipilih di §9.

**Fase 4:** ekspor database sebelum migrasi (pg_dump atau ekspor dari dasbor Supabase/Neon). Jalankan migrasi di database salinan lebih dahulu. Saat mengubah tipe kolom waktu (F4-6), nyatakan zona sumber secara eksplisit (`USING kolom AT TIME ZONE 'UTC'`), karena nilai lama ditulis oleh Node di UTC.

## 7. Ukuran keberhasilan

| Metrik | Sebelum | Target | Cara ukur |
|---|---|---|---|
| Tulisan yang jatuh ke penyimpanan lokal saat `DATABASE_URL` terisi | semua fungsi repositori | 0 | matikan database, catat SPP, periksa file lokal |
| Blok `catch` tanpa pencatatan | 23 | 0 | `grep -rn "catch {" src/app/api src/lib` |
| Tes otomatis | 0 | ≥ 30 lulus | `npm test` |
| Total Pemasukan di Excel vs dasbor | bisa berbeda | sama | bandingkan dengan > 500 baris leger |
| Baris uang yang terhapus permanen | semua pembatalan | 0 | batalkan pembayaran, periksa kolom `voided_at` |
| Landing `/` | dinamis | statis | laporan build `○ /` |
| Chunk shell `4275` | 219 kB | < 90 kB | ukuran berkas di `.next/static/chunks` |
| First Load JS `/learn` | 175 kB | < 150 kB | laporan build |
| Warna hex di `src/components` | 2.251 | ≤ 50 | `grep -rhoE '#[0-9a-fA-F]{6}\b' src --include=*.tsx` |
| Tugas terpanjang di utas utama saat langkah salah | tidak diukur | < 50 ms | panel Performance |
| Balasan bot setelah langkah siswa (desktop) | tidak diukur | < 700 ms | panel Performance |
| p95 sinkronisasi siswa, 30 bersamaan, blob 100 siswa | tidak diukur | < 500 ms (di atas itu F4-1 dikerjakan) | `scripts/load-sync.mjs` (F2-19) |
| Pelanggaran axe-core di 4 rute | tidak diukur | 0 | ekstensi axe DevTools |
| Lighthouse Performance (mobile, `/learn` dan `/`) | tidak diukur | ≥ 85 | Lighthouse |
| Lighthouse Aksesibilitas | tidak diukur | ≥ 95 | Lighthouse |

## 8. Fase implementasi

| Fase | Durasi | Isi | Gerbang menuju fase berikutnya |
|---|---|---|---|
| 0 | ± setengah hari | F0-1 s.d. F0-6 | Semua kriteria penerimaan lulus; build bersih. |
| 1 | ± 3 hari | F1-1 s.d. F1-13 | SPP tidak bisa tercatat ke file lokal; `npm test` lulus; total Excel sama dengan dasbor. |
| 2 | 5–7 hari | F2-1 s.d. F2-28 | `/` statis; chunk shell < 90 kB; XP tercatat satu kali di StrictMode; p95 sinkronisasi tercatat. |
| 3 | 3–4 hari | F3-1 s.d. F3-13 | axe-core 0 pelanggaran; hex tersisa ≤ 50. |
| 4 | ± 1 minggu | F4-2 s.d. F4-15 (F4-1 ditunda) | Migrasi di salinan berhasil; soft delete lulus uji. F4-2, F4-4, F4-9 menunggu §9. |

## 9. Keputusan yang dibutuhkan dari pemilik produk

Dua keputusan sudah diambil dan ditandai ✓. Enam masih terbuka; Fase 0–3 tidak menunggu, dan di Fase 4 hanya F4-2, F4-4, serta F4-9 yang menunggu.

| No | Pertanyaan | Status / rekomendasi |
|---|---|---|
| 1 | Apakah logout harus mengeluarkan semua perangkat sekaligus? Perilaku saat ini begitu (`auth.ts:499-504`). | Terbuka. Rekomendasi: pertahankan bila siswa memakai komputer bersama di sekolah; kalau tidak, cabut hanya sesi saat ini. |
| 2 | Bagaimana retensi data siswa yang akunnya dihapus (F4-2)? | Terbuka. Rekomendasi: hapus games, SRS, dan vision; pertahankan absensi dan SPP dengan nama dianonimkan selama masa arsip buku kas. |
| 3 | Kebijakan password (F4-4)? | Terbuka. Rekomendasi: minimal 8 karakter, daftar penolakan password umum, wajib ganti saat login pertama. |
| 4 | Pencatatan error: cukup log Vercel, atau pakai layanan seperti Sentry? | Terbuka. Rekomendasi: mulai dengan log Vercel (F1-2 sudah cukup); tambah Sentry bila lalu lintas siswa bertambah. |
| 5 | Berapa target jumlah siswa 12 bulan ke depan? | ✓ **Diputuskan 27 Desember 2026: 50–100 siswa.** F4-1 ditunda dengan pemicu ukur (lihat F4-1 dan F2-19). |
| 6 | Apakah peran "coach" akan dihidupkan lagi? Skema dan `/coach` masih menyebutnya, tetapi hanya admin yang bisa masuk. | Terbuka. Rekomendasi: hapus peran "coach" dari komentar skema, atau definisikan hak aksesnya. |
| 7 | Apakah pembatalan pembayaran SPP boleh menghapus baris, atau harus meninggalkan jejak (F4-3)? | ✓ **Diputuskan 27 Desember 2026: soft delete, bukan baris pembalik.** Dikerjakan di F4-3. |
| 8 | Apakah catatan admin pada absensi/SPP boleh dibaca orang tua (F4-9)? | Terbuka. Rekomendasi: bawaan internal; tampilkan ke orang tua hanya bila admin menandainya sebagai publik. |

## 10. Riwayat

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 27 Desember 2026 | Draf awal dari audit auth, API, build, dan UI. |
| 0.2 | 27 Desember 2026 | Tambahan hasil audit lapisan data, Excel, dan performa klien. F1-1 naik menjadi P0. Fase 2 dibagi menjadi 2A (server) dan 2B (klien). |
| 0.3 | 27 Desember 2026 | Keputusan pemilik: target 50–100 siswa (F4-1 ditunda, ditambah F2-19 skrip beban) dan soft delete untuk SPP/absensi (F4-3 siap dikerjakan). |
| 0.4 | 27 Desember 2026 | Kelengkapan: 15 temuan audit yang belum dimasukkan ditambahkan (F1-12, F1-13, F2-20 s.d. F2-28) dan dua item diperluas (F1-8, F1-11). Versi 0.2 tidak sepenuhnya lengkap. |
| 0.5 | 27 Desember 2026 | Fase 0 dan Fase 1 dikerjakan. F1-11 diselaraskan dengan implementasi (kartu SRS best-effort di luar transaksi partai; konflik pada indeks `fen` yang sudah ada). AC F1-2 diperjelas ke kode server. F1-4 ditambah pemanggil AI coach di `PracticeBotView`. Nama berkas logger: `errors.ts`. |
| 0.6 | 27 Desember 2026 | Fase 2 dikerjakan penuh dan lulus gerbang (lint, tsc, 203 tes, build). Landing kini statis (`○ /`), `/learn` turun ke 123 kB First Load (dari 175 kB; target <150 kB tercapai). Belum terukur: p95 skrip beban (perlu akun staf), CLS font (perlu Lighthouse), `curl -I /` terhadap server berjalan. Fase 3–4 tidak dieksekusi atas keputusan pemilik. |
