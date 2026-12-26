# PRD — Upgrade Landing Page 3D Interaktif SSCI Learn

| Informasi | Isi |
|---|---|
| Versi | 1.1 |
| Tanggal | 13 Desember 2026 |
| Status | Implementasi lokal untuk peninjauan visual |
| Repositori Target | `C:\Users\Admin\.gemini\antigravity\scratch\ssci-learn` (Next.js 15, React 19, TypeScript, Tailwind CSS v4) |
| Pengguna | Pengunjung publik, siswa (6–15 tahun), wali murid, pelatih kelas, dan admin SSCI |
| Cakupan | Rute publik `/` (`LandingPage` beserta aset 3D, animasi scroll, integrasi `LandingMiniPuzzle`, dan pipeline model `.glb` Tahap 2) — **tidak mengubah** alur `/login`, `/learn`, `/coach`, `/admin`, maupun `/report/[token]` |
| Referensi Visual | `video_catur.mp4` (*warm sunset editorial*, tipografi serif monumental, papan & bidak catur 3D masuk sinematik dari kanan bawah, *glassmorphism carousel*) |

---

## Hasil implementasi 13 Desember 2026

- Halaman publik tersedia di [localhost:3100](http://localhost:3100/). Gunakan jendela privat untuk melihatnya jika sesi portal masih aktif.
- Papan memiliki 64 petak dan 9 bidak. Empat kartu memperagakan gerak pion, gajah, kuda, dan sudut pandang raja. Tombol panah dan tombol Home/End pada keyboard juga didukung.
- Data publik mencakup 30 materi, 142 puzzle, serta 10 bot saat pengujian. Enam bot ditampilkan sebagai contoh. Puzzle Re8# tetap mengarah ke tab puzzle setelah login.
- Blender 4.0.2 dijalankan secara headless di Google Colab melalui Colab MCP. Kompresi Draco dilakukan secara lokal. Aset akhir berukuran **99.856 byte** dengan 12 objek bernama. Decoder, model, dan poster tersedia dari server yang sama.
- Serat kayu dan bayangan kontak dihitung oleh shader agar mengikuti gerak bidak. Implementasi ini belum memakai peta tekstur PBR 1024 piksel atau ambient occlusion yang dipanggang di Blender.
- Pada layar di bawah 960 piksel, papan memudar ketika puzzle masuk agar teks dan papan interaktif tetap terbaca. Saat WebGL gagal, gambar statis menggantikan papan. Jika hanya GLB atau dekoder gagal, halaman tetap menggunakan geometri prosedural.
- Ide bagian 7 tetap menjadi backlog. Perubahan halaman publik tidak mengubah pengalihan akun maupun data kelas.

### Hasil uji lokal

| Pemeriksaan | Hasil |
|---|---|
| TypeScript, build produksi, verifikasi bawaan | Lulus. Rute utama 22,2 kB dan JavaScript awal 141 kB. Model dan pemuatnya diunduh terpisah. |
| Lebar dokumen di Chrome | Sesuai viewport pada 320, 390, 768, dan 1366 piksel. Pengujian menggunakan simulasi ukuran layar. |
| Interaksi | Perpindahan kartu lewat keyboard, putar papan, tiga suasana, sakelar suara, pengurangan gerak, serta skakmat Re8# diperiksa. |
| Pengganti 3D | Model diblokir dan WebGL dinonaktifkan dalam dua simulasi terpisah. Keduanya tetap menampilkan papan. |
| Portal | Beranda dan login merespons 200. Rute belajar, pelatih, serta admin mengarahkan sesi anonim ke login dengan tujuan yang sesuai. Tautan rapor tidak valid menampilkan pesan yang diharapkan. |

### Mereproduksi aset dan pengujian

Jalankan Blender di lingkungan kerja kosong dengan opsi berikut. Skrip menghasilkan GLB di direktori yang sama dengan skrip. Salin model mentah ke komputer pengembangan sebelum menjalankan kompresi.

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/landing-chess.py
npx --package @gltf-transform/cli gltf-transform draco scripts/ssci-chess.glb public/models/ssci-chess-draco.glb
node scripts/verify-landing-3d.mjs
```

Untuk memeriksa rute saat server berjalan di port 3100, gunakan `node scripts/verify-landing-3d.mjs --local`. Pemeriksaan ini menggunakan sesi anonim dan tautan rapor tidak valid. Bagian berikut memuat spesifikasi desain awal.

## 1. Tujuan & Keputusan Desain (Hasil `/grill-me`)

Mengubah landing page publik **SSCI Learn** (`/`) dari tampilan datar menjadi pengalaman **3D *real-time* yang imersif dan berkelas**, tanpa mengorbankan kecepatan muat di HP, keamanan CSP, aksesibilitas, maupun fitur unggulan yang sudah ada di `ssci-learn` (`LandingMiniPuzzle`, `PipoMascot`, data kurikulum asli, dan daftar lawan sparring).

| Dimensi | Keputusan Final |
|---|---|
| **Tujuan Utama (North Star)** | Fokus **Portal LMS siswa aktif** — CTA utama Hero (`Mulai Belajar`) dan Navbar (`Masuk`) tetap mengarah ke `/login` (dengan redirect otomatis ke `/learn` atau `/admin` bila sesi sudah aktif di `src/app/page.tsx`). |
| **Identitas Visual** | **Warm Fusion (SSCI Learn × Video Referensi)** — gradasi *warm cream–peach–taupe* + papan & bidak 3D kayu/gading ala video, dipadukan aksen mawar SSCI (`#c04954` / `#8e2e39`), logo `/ssci-logo.png`, `Figtree`, serta serif editorial untuk judul monumental. |
| **Arsitektur Halaman** | **Full Scroll-Driven 3D Storytelling** — Layar Hero 3D + *glass carousel* kurikulum (`Pra-Pemula`, `Basic`, `Intermediate`, `Sparring & Portal`), disusul kamera 3D bergerak mulus saat scroll ke `LandingMiniPuzzle` + Coach Pipo, peran 3 pengguna + lawan sparring `BotAvatar`, hingga panel CTA penutup. |
| **Interaktivitas & Performa** | **Real-time 3D Interaktif + Auto-Adaptive Mobile** — koreografi masuk sinematik, *cursor parallax*, klik kartu kurikulum mengarahkan kamera 3D + animasi langkah bidak (*tactical preview*), dan penyesuaian DPR/geometri otomatis di HP agar tetap ringan. |
| **Pipeline Aset 3D** | **Tahap 1 (Prototype / MVP Terintegrasi):** Engine WebGL2 procedural zero-dependency (ukuran route `/` ≈ 22 kB, 100% patuh CSP `'self'`). **Tahap 2 (Produksi Studio):** Aset `.glb` Staunton custom ber-kompresi Draco (`< 1,5 MB`) via **Google Colab MCP + Blender MCP**. |

---

## 2. Keselarasan dengan `PRD-SSCI-Learn.md` & Batasan Teknis Repo

Implementasi wajib menghormati seluruh pagar keamanan dan kualitas yang sudah ditetapkan pada `PRD-SSCI-Learn.md` dan `next.config.ts`:

1. **Kepatuhan Content Security Policy (`next.config.ts`):**
   - `default-src 'self'`, `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`, `connect-src 'self'`, `font-src 'self' data:`.
   - Seluruh kode 3D, shader, dan file `.glb` (pada Tahap 2) **wajib dilayani dari `'self'`** (`/models/...` atau bundle Next.js), tanpa bergantung pada CDN eksternal saat runtime.
2. **Isolasi Data Publik (`SYS-02`):**
   - Landing page publik hanya membaca data kurikulum publik (`SEED_LESSONS.length`, `SEED_PUZZLES.length`, `BOT_PERSONAS` dari `src/data/curriculum.ts`) dan **tidak boleh** memuat `student-roster.ts` ke bundle publik.
3. **Isolasi Styling:**
   - Seluruh gaya *Warm Fusion* 3D harus terisolasi di bawah selector `.ssci-landing-3d` (`src/components/landing3d.css`) agar `/login`, `/learn`, `/coach`, `/admin`, dan `/report/[token]` tetap mempertahankan tema kertas hangat `#f7f5f2` yang sudah ada.
4. **Mobile-First & Zero Overflow (`UI-01`):**
   - Dokumen tidak boleh melebar horizontal pada viewport `320px`, `390px`, `768px`, dan `1366px`.
   - Pengunjung tetap dapat menemukan `LandingMiniPuzzle` dan tombol `Masuk` dengan cepat, serta menghormati `prefers-reduced-motion: reduce`.

---

## 3. Arsitektur Halaman & Koreografi 3D

```mermaid
stateDiagram-v2
    [*] --> IntroLoad: 0.0s-2.4s Cinematic Entrance (slide + rotate dari kanan bawah)
    IntroLoad --> FocusPraPemula: Default Hero — Sorot Pion & langkah maju
    FocusPraPemula --> FocusBasic: Klik Tahap 01 Basic (Sorot Gajah & diagonal)
    FocusBasic --> FocusIntermediate: Klik Tahap 02 Intermediate (Sorot Kuda & lompat L)
    FocusIntermediate --> FocusPortal: Klik Sparring & Portal (Hero shot Raja)
    FocusPraPemula --> ScrollPuzzle: Scroll ke Section 2 (#puzzle)
    FocusBasic --> ScrollPuzzle: Scroll ke Section 2 (#puzzle)
    FocusIntermediate --> ScrollPuzzle: Scroll ke Section 2 (#puzzle)
    FocusPortal --> ScrollPuzzle: Scroll ke Section 2 (#puzzle)
    ScrollPuzzle --> ScrollPortal: Scroll ke Section 3 (#portal — 3 Peran & BotAvatar)
    ScrollPortal --> ScrollClosing: Scroll ke Section 4 (CTA Masuk Portal + Footer)
```

### Rincian 4 Section Utama

1. **Section 1 — Hero 3D & Glass Carousel (`#kurikulum`, `min-h-screen`):**
   - **Navbar transparan → kaca saat scroll:** Logo `/ssci-logo.png`, `SSCI Learn — Sekolah Satya Catur Indonesia`, tautan `Kurikulum`, `Coba Puzzle`, `Fitur & Sparring`, tombol pill putih `Masuk` → `/login`.
   - **Kiri:** Judul editorial serif dengan *masked reveal* (`BELAJAR` / `CATUR`), ringkasan jumlah real materi, puzzle, dan bot sparring, serta tombol `Mulai Belajar` (`/login`), `Coba 1 Puzzle` (`#puzzle`), dan `Putar 3D`.
   - **Kanan:** Papan & 9 bidak 3D *real-time* (Raja, 2 Kuda, 2 Gajah, Benteng, 3 Pion) dengan *Fresnel rim-light* hangat & bayangan kontak lembut.
   - **Bawah (Frosted Glass Carousel + panah `<` `>`):**
     - `Tahap 00 — Pra-Pemula` *(ikon Pion)* → Fokus Pion + animasi maju 1 petak + cincin sorot mawar.
     - `Tahap 01 — Basic` *(ikon Gajah)* → Fokus Gajah + animasi luncur diagonal.
     - `Tahap 02 — Intermediate` *(ikon Kuda)* → Fokus Kuda + animasi lompatan bentuk L.
     - `Ekosistem — Sparring & Portal` *(ikon Raja)* → Fokus Raja + tampilan menyeluruh.
2. **Section 2 — Papan Latihan Langsung (`#puzzle`):**
   - Saat scroll masuk, papan 3D bergeser mulus ke sisi kiri pada sudut pandang taktis agak atas.
   - Sisi kanan menampilkan `<PipoMascot mood="happy" />` bersama komponen asli `<LandingMiniPuzzle />` (skakmat 1 langkah `Re8#`, langsung terhubung ke `/login?next=%2Flearn%3Ftab%3Dpuzzles`) dalam wadah *glassmorphism*.
3. **Section 3 — Satu Portal & Lawan Sparring (`#portal`):**
   - Papan 3D bergeser ke sisi kanan dan berotasi perlahan.
   - Sisi kiri menampilkan 3 kartu kaca peran (**Siswa 6–15 tahun**, **Pelatih Kelas**, **Admin Sekolah**) beserta daftar 6 lawan sparring pilihan menggunakan komponen asli `<BotAvatar />` dan rating ELO (`400–2882`).
4. **Section 4 — Penutup & Footer:**
   - Kamera 3D bergerak ke sudut *low-angle* simetris menyorot Raja di belakang panel kaca CTA *"Siap Melanjutkan Latihan Hari Ini?"* + tombol `Masuk ke Portal Siswa` (`/login`) + footer hak cipta SSCI.

---

## 4. Kebutuhan Fungsional & Kriteria Penerimaan

| ID | Prioritas | Kebutuhan | Kriteria Penerimaan |
|---|---|---|---|
| L3D-01 | P0 | Koreografi Hero 3D & Warm Fusion | Animasi masuk 0–2,4 detik berjalan mulus di desktop & mobile; palet *Warm Fusion* memakai aksen mawar SSCI `#c04954` dan logo `/ssci-logo.png`. |
| L3D-02 | P0 | Interaksi Carousel Kurikulum | Klik 4 kartu (*Pra-Pemula, Basic, Intermediate, Sparring & Portal*) memindahkan kamera 3D ke bidak terkait dan memicu animasi langkah legal pendek + sorotan cincin petak. |
| L3D-03 | P0 | Scroll-Driven Camera & Kompatibilitas Fitur Lama | Scroll melewati 4 section memindahkan papan 3D secara mulus tanpa menghalangi keterbacaan teks; `LandingMiniPuzzle`, `PipoMascot`, dan `BotAvatar` tetap berfungsi 100%. |
| L3D-04 | P0 | Performa Mobile, CSP & Aksesibilitas | 0 horizontal overflow di 320/390/768/1366 px; 100% CSP `'self'` compliant; DPR otomatis turun di layar `< 960px`; `prefers-reduced-motion` mematikan gerak otomatis; fallback aman jika WebGL tidak tersedia. |
| L3D-05 | P1 | Suasana Cahaya & Audio Mikro | Toggle pencahayaan studio (**Sore / Pagi / Malam**) mengubah atmosfer CSS & shader 3D sekaligus; toggle suara kayu catur (*default senyap*) menghasilkan bunyi ketukan kayu sintetis ringan. |
| L3D-06 | P1 | Upgrade Aset `.glb` Studio (Colab + Blender MCP) | Model `.glb` terkompresi Draco (`< 1,5 MB`) dimuat dari `/models/ssci-chess-draco.glb` dengan nama node standar (`Board`, `Piece_King`, `Piece_Knight_Hero`, `Piece_Bishop`, `Piece_Rook`, `Piece_Pawn_Hero`) dan fallback ke engine procedural bila gagal muat. |

---

## 5. Arsitektur File di `ssci-learn`

```text
src/
├── components/
│   ├── LandingPage.tsx           # Server wrapper: ambil data publik dari curriculum.ts
│   ├── LandingPage3DClient.tsx   # Client shell: 4 section, carousel, kontrol studio, MiniPuzzle
│   ├── LandingChessStage3D.tsx   # Pembungkus canvas 3D + lifecycle cleanup (seam swap .glb)
│   └── landing3d.css             # Token Warm Fusion & glassmorphism terisolasi (.ssci-landing-3d)
└── lib/
    └── landing-3d-engine.ts      # Tahap 1: WebGL2 PBR procedural engine (zero-dependency)
public/
└── models/
    └── ssci-chess-draco.glb      # Tahap 2: Aset studio hasil Google Colab + Blender MCP (< 1.5 MB)
```

---

## 6. Pipeline Produksi Aset 3D — Google Colab MCP + Blender MCP (Tahap 2)

Setelah desain, tata letak, dan koreografi Tahap 1 disetujui, kualitas bidak (terutama siluet organik **Kuda / Knight** dan tekstur serat kayu walnut/maple) ditingkatkan ke kualitas studio melalui alur berikut:

1. **Google Colab (`colab-mcp`) — Mesh Sculpting & Asset Optimization:**
   - Generate *high-craft Staunton base mesh* (khususnya Kuda, Mahkota Raja, dan ukiran Gajah) atau peta tekstur PBR (*albedo, roughness, normal* serat kayu & gading) memanfaatkan GPU Colab.
   - Jalankan pipeline optimasi `gltf-transform` (**Draco geometry compression** + **WebP/KTX2 texture resize 1024px**) sehingga total ukuran file akhir `< 1,5 MB`.
2. **Blender (`blender` MCP) — Lookdev, Naming Contract & Export:**
   - Import *base mesh*, rapikan proporsi Staunton, tambahkan bevel halus pada bingkai papan kayu walnut & lis tipis aksen mawar SSCI (`#c04954`).
   - Terapkan kontrak penamaan node persis: `Board`, `Board_Frame`, `Piece_King`, `Piece_Knight_Hero`, `Piece_Knight_Ivory`, `Piece_Bishop`, `Piece_Rook`, `Piece_Pawn_Hero`, `Piece_Pawn_Terracotta`, `Piece_Pawn_Honey`.
   - Bake *Ambient Occlusion* pada permukaan papan agar bayangan kontak tetap tajam di HP tanpa beban shadow map berat.
   - Export ke `public/models/ssci-chess-draco.glb` dan sambungkan melalui loader di `LandingChessStage3D.tsx` (dengan `three` + `DRACOLoader` lokal di `public/draco/` agar tetap 100% patuh CSP `'self'`).

---

## 7. Ide-Ide Tambahan "Gacor" (Backlog P1 / P2)

1. **Pencahayaan Otomatis Mengikuti Jam WIB:** Menentukan mode awal (*Pagi* `05–11`, *Sore* `11–18`, *Malam* `18–05`) secara otomatis sesuai waktu lokal pengguna, sambil tetap bisa diganti manual lewat tombol kontrol studio.
2. **Sinkronisasi Gerak `LandingMiniPuzzle` → Papan 3D:** Ketika pengunjung berhasil melakukan skakmat `Re8#` pada mini-puzzle 2D di Section 2, Benteng pada papan 3D di latar ikut meluncur ke baris belakang dengan efek kilau cahaya mawar & konfeti ringan!
3. **3D Spinning Achievement Badge:** Menambahkan koin/medali 3D berlogo SSCI yang bisa diputar pelan di samping informasi peran Siswa untuk memancing semangat mengoleksi badge.
4. **Live Pulse Bar dari Database:** Menampilkan jumlah materi, puzzle, dan pencapaian aktif terkini secara dinamis dari server tanpa memuat data pribadi siswa (`SYS-02` tetap aman).
5. **Toggle Mode Hemat Baterai 1-Klik:** Opsi cepat menghentikan render 3D bagi perangkat HP lama agar akses ke `/login` tetap instan.
6. **Custom Sound Pack (ASMR Kayu Catur + Skakmat Chime):** Memanfaatkan `src/lib/sounds.ts` yang sudah ada di repo `ssci-learn` agar efek suara landing page konsisten dengan suara papan di dalam portal `/learn`.

---

## 8. Rencana Tahapan & Verifikasi

1. **Tahap 1 — Review PRD & Validasi Prototype 3D Terintegrasi:**
   - Review dokumen `PRD-LANDING-3D.md` ini, cek tampilan `npm run dev` pada viewport desktop (`1366px`) & mobile (`390px`), dan konfirmasi revisi layout/kamera/copy.
2. **Tahap 2 — Produksi Model Studio (Google Colab + Blender MCP):**
   - Generate & rapikan model papan + bidak Staunton di Colab/Blender → export `public/models/ssci-chess-draco.glb` (`< 1,5 MB`) → pasang loader lokal (`three` + decoder Draco di `public/draco/`) → uji performa & CSP.
3. **Tahap 3 — QA & Rilis:**
   - Lulus `tsc --noEmit`, `next build`, `npm run verify`, cek 0 horizontal overflow (`320 / 390 / 768 / 1366 px`), cek aksesibilitas keyboard + `prefers-reduced-motion`, dan verifikasi rute `/login`, `/learn`, `/coach`, `/admin`, `/report/[token]` tidak terdampak.
