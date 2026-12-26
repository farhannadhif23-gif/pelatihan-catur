import type { Lesson } from "@/types/ssci";

export const LESSONS_TACTICS_EXT: Lesson[] = [
  // ================= TRACK 01: BASIC (+3 BARU) =================
  {
    id: "lesson-anti-scholars",
    track: "Pemula",
    unit: "Unit 2 — Pola Skakmat & Anti-Jebakan",
    title: "Menggagalkan Jebakan Skakmat 4 Langkah (Anti-Scholar's Mate)",
    description:
      "Banyak lawan mencoba Skakmat 4 langkah (Qh5 + Bc4). Pelajari cara menangkisnya dengan tenang lalu balik menghukum Menteri rakus lawan!",
    durationMinutes: 5,
    xpReward: 50,
    source: "ssci_seed",
    prerequisites: ["lesson-opening-principles"],
    tags: ["pembukaan", "pertahanan", "anti-jebakan"],
    steps: [
      {
        id: "as-1",
        type: "explain",
        title: "Jangan Panik Melihat Qh5!",
        instruction:
          "Saat Putih main 1.e4 e5 2.Qh5?!, jangan dorong pion g6 dulu! Kenapa? Karena 2...g6?? membuat Putih memakan pion e5 sambil Skak dan menggarpu Benteng h8 (Qxe5+)! Langkah emas pertama adalah melindungi pion e5 dengan Kuda: 2...Nc6!",
        fen: "rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2",
        orientation: "black",
        arrows: [
          { from: "b8", to: "c6", color: "green" },
          { from: "g7", to: "g6", color: "red" },
        ],
        highlights: [
          { square: "e5", color: "yellow" },
          { square: "h5", color: "red" },
        ],
      },
      {
        id: "as-2",
        type: "challenge",
        title: "Praktek 1: Jaga Pion e5 Dulu!",
        instruction:
          "Giliran Hitam! Putih baru saja memainkan 2.Qh5 mengincar pion e5. Lindungi pion e5 dengan mengembangkan Kuda!",
        fen: "rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2",
        orientation: "black",
        solutionMoves: ["b8c6"],
        goalType: "positional",
        hintText: "Jangan dorong g6 dulu! Lompatkan Kuda b8 ke c6 untuk menjaga pion e5.",
        successMessage: "Tepat sekali! 2...Nc6! menjaga pion e5 sambil mengembangkan perwira!",
        wrongMoveMessage: "Lindungi pion e5 dulu dengan melompatkan Kuda b8 ke c6.",
      },
      {
        id: "as-3",
        type: "challenge",
        title: "Praktek 2: Usir Menteri & Gagalkan Skakmat f7!",
        instruction:
          "Sekarang Putih main 3.Bc4 mengancam Qxf7#! Karena e5 sudah aman dijaga Kuda c6, dorong pion g7 ke g6 untuk mengusir Menteri h5 sekaligus memutus ancaman ke f7!",
        fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
        orientation: "black",
        solutionMoves: ["g7g6"],
        goalType: "positional",
        hintText: "Sekarang e5 sudah dijaga Kuda c6 — dorong pion g7 ke g6 untuk mengusir Menteri h5!",
        successMessage: "Sempurna! 3...g6! menutup jalur h5–f7 dan memaksa Menteri Putih mundur!",
        wrongMoveMessage: "Dorong pion g7 satu langkah ke g6 untuk menyerang Menteri h5 dan menutup jalur f7.",
      },
    ],
  },
  {
    id: "lesson-basic-defense",
    track: "Pemula",
    unit: "Unit 2 — Pola Skakmat & Anti-Jebakan",
    title: "Seni Bertahan Dasar: Jaga Buahmu!",
    description:
      "Sebelum menyerang, pastikan buahmu tidak gantung! Latih menghitung penyerang vs penjaga (2 vs 1) dan menyelamatkan buah terancam.",
    durationMinutes: 5,
    xpReward: 50,
    source: "ssci_seed",
    tags: ["bertahan", "en-prise", "dasar"],
    steps: [
      {
        id: "bd-1",
        type: "explain",
        title: "Hitung Penyerang vs Penjaga!",
        instruction:
          "Jika buahmu diserang 1 lawan dan tidak punya penjaga (1 vs 0), buah itu terancam hilang gratis! Kamu punya 3 pilihan bertahan: (1) Mundurkan ke kotak aman, (2) Lindungi dengan buah lain, atau (3) Tukar dengan buah bernilai sama/lebih tinggi.",
        fen: "4k3/ppp2ppp/8/3r4/8/3N4/PPP2PPP/4K3 w - - 0 1",
        orientation: "white",
        arrows: [
          { from: "d5", to: "d3", color: "red" },
          { from: "d3", to: "f4", color: "green" },
        ],
        highlights: [{ square: "d3", color: "yellow" }],
      },
      {
        id: "bd-2",
        type: "challenge",
        title: "Praktek 1: Selamatkan Kuda sambil Menyerang Balik!",
        instruction:
          "Kuda Putih di d3 sedang diserang Benteng Hitam d5 dan tak ada yang menjaga! Pindahkan Kuda ke f4 untuk menyelamatkannya sekaligus balik menyerang Benteng d5!",
        fen: "4k3/ppp2ppp/8/3r4/8/3N4/PPP2PPP/4K3 w - - 0 1",
        orientation: "white",
        solutionMoves: ["d3f4"],
        goalType: "equality",
        hintText: "Lompatkan Kuda d3 ke f4 — aman sekaligus mengancam Benteng d5!",
        successMessage: "Cerdik! Nf4 menyelamatkan Kuda sekaligus melakukan serangan balik ke Benteng d5!",
        wrongMoveMessage: "Pindahkan Kuda d3 ke kotak aman f4 yang juga menyerang Benteng d5.",
      },
      {
        id: "bd-3",
        type: "challenge",
        title: "Praktek 2: Lindungi Gajah dengan Langkah Aktif!",
        instruction:
          "Gajah Putih di c4 sedang diincar Menteri Hitam di c6 (1 vs 0). Jangan panik — dorong pion b2 ke b3 untuk melindungi Gajah c4 secara kokoh!",
        fen: "6k1/pp3ppp/2q5/8/2B5/8/PPP2PPP/4R1K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["b2b3"],
        goalType: "equality",
        hintText: "Pion b2 bisa maju satu langkah ke b3 untuk menjadi penjaga permanen bagi Gajah c4!",
        successMessage: "Bagus sekali! b3 menjaga Gajah c4 dengan rantai pion yang solid!",
        wrongMoveMessage: "Majukan pion b2 ke b3 untuk menjaga Gajah di c4.",
      },
    ],
  },
  {
    id: "lesson-classic-mates",
    track: "Pemula",
    unit: "Unit 2 — Pola Skakmat & Anti-Jebakan",
    title: "Pola Skakmat Klasik: Ciuman Maut & Skakmat Arab",
    description:
      "Kenali 2 pola Skakmat paling sering muncul di turnamen anak: Ciuman Maut (Menteri dijaga Pion/Gajah) dan Skakmat Arab (Benteng + Kuda).",
    durationMinutes: 5,
    xpReward: 50,
    source: "ssci_seed",
    tags: ["skakmat", "arabian-mate", "dovetail-mate"],
    steps: [
      {
        id: "cm-1",
        type: "explain",
        title: "Kerja Sama Dua Buah = Skakmat Tak Terhindarkan",
        instruction:
          "Skakmat klasik selalu mengandalkan kerja sama 2 buah: satu buah memberi Skak langsung ke Raja, satu buah lainnya melindungi penyerang sekaligus menutup jalan kabur Raja!",
        fen: "6k1/5p2/5P2/8/8/8/4Q3/6K1 w - - 0 1",
        orientation: "white",
        arrows: [{ from: "e2", to: "g4", color: "blue" }],
        highlights: [
          { square: "f6", color: "green" },
          { square: "g7", color: "yellow" },
        ],
      },
      {
        id: "cm-2",
        type: "challenge",
        title: "Praktek 1: Skakmat Ciuman Maut di g7!",
        instruction:
          "Pion Putih di f6 sudah menancap tajam menjaga kotak g7. Geser Menteri dari h6 langsung ke g7 untuk Skakmat 1 langkah!",
        fen: "6k1/5p2/5P1Q/8/8/8/5PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["h6g7"],
        hintText: "Pion f6 menjaga g7 — geser Menteri h6 langsung ke g7!",
        successMessage: "SKAKMAT! Qg7# adalah pola Ciuman Maut klasik dengan penjaga pion f6!",
        wrongMoveMessage: "Gerakkan Menteri h6 ke kotak g7 tepat di depan Raja Hitam.",
      },
      {
        id: "cm-3",
        type: "challenge",
        title: "Praktek 2: Skakmat Arab di Pojok a8!",
        instruction:
          "Raja Hitam terpojok di a8 dan Kuda Putih di c6 mengunci kotak b8 sekaligus menjaga a7. Tuntaskan Skakmat Arab dengan Benteng!",
        fen: "k7/7R/2N5/8/8/8/5PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["h7a7"],
        hintText: "Geser Benteng h7 lurus ke kiri menuju a7 — Kuda c6 melindunginya!",
        successMessage: "Sempurna! Ra7# adalah Arabian Mate yang indah!",
        wrongMoveMessage: "Luncurkan Benteng h7 ke kotak a7 agar dijaga oleh Kuda c6.",
      },
    ],
  },

  // ================= TRACK 02: INTERMEDIATE (+5 BARU) =================
  {
    id: "lesson-double-check",
    track: "Taktik Dasar",
    unit: "Unit 4 — Kombinasi Lanjutan",
    title: "Skak Ganda (Double Check): Senjata Tak Terbendung",
    description:
      "Saat 2 buahmu menskak Raja lawan bersamaan, lawan TIDAK BISA memblokir atau memakan penyerangnya — Raja WAJIB pindah!",
    durationMinutes: 5,
    xpReward: 60,
    source: "ssci_seed",
    prerequisites: ["lesson-discovered-attack"],
    tags: ["taktik", "double-check", "skak-ganda"],
    steps: [
      {
        id: "dc-1",
        type: "explain",
        title: "Mengapa Skak Ganda Paling Mematikan?",
        instruction:
          "Pada Skak biasa, lawan bisa memblokir atau memakan buah penyerang. Tapi pada Skak Ganda (Double Check), dua buah menyerang Raja sekaligus dari dua arah berbeda — tidak mungkin memakan atau memblokir keduanya sekaligus, sehingga Raja TERPAKSA pindah!",
        fen: "3r2k1/5ppp/8/8/8/8/1B3PPP/3R2K1 w - - 0 1",
        orientation: "white",
        arrows: [
          { from: "d1", to: "d8", color: "green" },
          { from: "b2", to: "g7", color: "orange" },
        ],
      },
      {
        id: "dc-2",
        type: "challenge",
        title: "Praktek 1: Skak Ganda Langsung Skakmat!",
        instruction:
          "Benteng d1 membidik Raja d8, terhalang Kuda d5. Lompatkan Kuda d5 ke f6 untuk menghasilkan Skak Ganda (Kuda f6 + Benteng d1) yang langsung Skakmat!",
        fen: "3k4/2p2ppp/2p5/3N4/8/8/5PPP/3R2K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["d5f6"],
        goalType: "positional",
        hintText: "Lompatkan Kuda d5 ke f6 — Kuda dan Benteng d1 menskak Raja d8 bersamaan!",
        successMessage: "Hebat! 1.Nf6+! adalah Double Check — pion g7 tidak boleh memakan Kuda karena Benteng d1 juga menskak!",
        wrongMoveMessage: "Lompatkan Kuda d5 ke f6 agar membuka Skak dari Benteng d1 sekaligus menskak dengan Kuda.",
      },
      {
        id: "dc-3",
        type: "challenge",
        title: "Praktek 2: Skak Ganda Rebut Menteri!",
        instruction:
          "Menteri Hitam di b6 tampak aman. Geser Gajah e4 ke d5 untuk Skak Ganda (Gajah d5 + Benteng e1 tidak kena? Cek: Gajah e4 ke c6 menskak e8 + Benteng e1 menskak e8, sekaligus Gajah c6 mengincar Menteri a8!).",
        fen: "q3k3/p4ppp/8/8/4B3/8/PP3PPP/4R1K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["e4c6", "e8f8", "c6a8"],
        hintText: "Geser Gajah e4 ke c6 untuk Skak Ganda (Gajah c6 + Benteng e1) sekaligus menyerang Menteri a8!",
        successMessage: "Luar biasa! 1.Bc6+! Double Check memaksa Raja pindah sehingga Menteri a8 jatuh gratis!",
        wrongMoveMessage: "Cari kotak c6 untuk Gajah agar terjadi Skak Ganda sekaligus membidik Menteri a8.",
      },
    ],
  },
  {
    id: "lesson-trapped-piece",
    track: "Taktik Dasar",
    unit: "Unit 4 — Kombinasi Lanjutan",
    title: "Menjebak Buah Lawan (Trapped Piece)",
    description:
      "Jangan hanya mengincar buah gantung — pelajari cara menutup semua kotak kabur Gajah atau Menteri rakus lawan hingga terjebak mati!",
    durationMinutes: 5,
    xpReward: 60,
    source: "ssci_seed",
    tags: ["taktik", "trapped-piece", "jebakan"],
    steps: [
      {
        id: "tp-1",
        type: "explain",
        title: "Hukum Buah Rakus yang Masuk Terlalu Dalam",
        instruction:
          "Jebakan klasik 'Noah's Ark Trap': saat Gajah lawan terlalu rakus masuk ke b4/a5 atau h3/g2, pion-pionmu bisa maju satu per satu menutup semua jalan pulangnya sampai Gajah itu terkurung dan tertangkap!",
        fen: "4k3/pp3ppp/8/8/1b6/P7/1PP2PPP/4K3 w - - 0 1",
        orientation: "white",
        arrows: [
          { from: "c2", to: "c3", color: "green" },
          { from: "b2", to: "b4", color: "orange" },
        ],
        highlights: [{ square: "b4", color: "red" }],
      },
      {
        id: "tp-2",
        type: "challenge",
        title: "Praktek 1: Kurung Gajah di Pojok h2!",
        instruction:
          "Gajah Hitam di h2 baru saja memakan pion secara rakus! Dorong pion g2? Tidak bisa (g2 kosong), majukan Raja f1 ke g1 atau dorong g3! Lihat: Raja Putih di f2 mengunci g1/g2, dorong g3 menutup satu-satunya jalan pulang Gajah h2!",
        fen: "6k1/ppp2ppp/8/8/8/8/PPP2KPb/7R w - - 0 1",
        orientation: "white",
        solutionMoves: ["g2g3", "g8f8", "h1h2"],
        hintText: "Dorong pion g2 satu kotak ke g3! Jalur diagonal Gajah h2 tertutup total dan Benteng h1 siap memakannya!",
        successMessage: "Cemerlang! 1.g3! mengurung Gajah h2 hingga jatuh ke tangan Benteng h1!",
        wrongMoveMessage: "Tutup jalur kabur Gajah h2 dengan mendorong pion g2 ke g3.",
      },
      {
        id: "tp-3",
        type: "challenge",
        title: "Praktek 2: Jebak Gajah dengan Rantai Pion!",
        instruction:
          "Gajah Hitam terjebak di a5 tanpa jalan pulang yang aman. Dorong pion b2 dua kotak ke b4 untuk menangkap Gajah a5!",
        fen: "6k1/2p2ppp/8/b7/P1P5/8/1P3PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["b2b4", "a5b4", "a4a5"],
        goalType: "positional",
        hintText: "Dorong pion b2 ke b4 menyerang Gajah a5!",
        successMessage: "Tepat sekali! Pion b4 langsung menghantam Gajah yang kehabisan ruang!",
        wrongMoveMessage: "Gunakan pion b2 maju ke b4 untuk menyerang Gajah di a5.",
      },
    ],
  },
  {
    id: "lesson-smothered-mate",
    track: "Taktik Dasar",
    unit: "Unit 4 — Kombinasi Lanjutan",
    title: "Skakmat Tercekik (Smothered Mate)",
    description:
      "Pelajari salah satu kombinasi terindah sepanjang sejarah catur: mengorbankan Menteri agar buah lawan sendiri mengurung Rajanya, lalu Skakmat dengan Kuda!",
    durationMinutes: 5,
    xpReward: 65,
    source: "ssci_seed",
    tags: ["taktik", "smothered-mate", "skakmat"],
    steps: [
      {
        id: "sm-1",
        type: "explain",
        title: "Raja Terkunci oleh Pasukannya Sendiri",
        instruction:
          "Smothered Mate terjadi saat Raja lawan dikelilingi rapat oleh buahnya sendiri sehingga tidak punya 1 kotak pun untuk kabur, lalu Kuda melompat memberi Skak yang tak bisa diblokir!",
        fen: "6rk/6pp/7N/8/8/8/5PPP/6K1 w - - 0 1",
        orientation: "white",
        arrows: [{ from: "h6", to: "f7", color: "green" }],
        highlights: [
          { square: "h8", color: "red" },
          { square: "g8", color: "yellow" },
        ],
      },
      {
        id: "sm-2",
        type: "challenge",
        title: "Praktek 1: Eksekusi Smothered Mate 1 Langkah!",
        instruction:
          "Raja Hitam di h8 sudah terkunci oleh Benteng g8 dan pion g7, h7. Lompatkan Kuda h6 untuk Skakmat Tercekik!",
        fen: "6rk/6pp/7N/8/8/8/5PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["h6f7"],
        hintText: "Lompatkan Kuda dari h6 ke f7 untuk langsung Skakmat!",
        successMessage: "INDAH SEKALI! Nf7# adalah Skakmat Tercekik klasik!",
        wrongMoveMessage: "Cari kotak lompatan Kuda h6 yang memberi Skak ke Raja h8.",
      },
      {
        id: "sm-3",
        type: "challenge",
        title: "Praktek 2: Korban Menteri Philidor's Legacy!",
        instruction:
          "Raja Hitam di a8 dijaga Benteng c8. Korbankan Menteri di b8 (dijaga Kuda a6!) agar Benteng c8 terpaksa mengurung Rajanya sendiri, lalu Skakmat dengan Kuda!",
        fen: "k1r5/pp6/N7/8/8/6Q1/PPP3PP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["g3b8", "c8b8", "a6c7"],
        hintText: "Korbankan Menteri ke b8 (Qb8+!), setelah Rxb8 lompatkan Kuda a6 ke c7#!",
        successMessage: "BRILIAN! 1.Qb8+! Rxb8 2.Nc7# — kombinasi kelas Grandmaster!",
        wrongMoveMessage: "Mulai dengan korban Menteri ke b8 (dijaga Kuda a6) agar Benteng c8 menutup jalan kabur Raja a8.",
      },
    ],
  },
  {
    id: "lesson-zwischenzug",
    track: "Taktik Dasar",
    unit: "Unit 4 — Kombinasi Lanjutan",
    title: "Langkah Antara (Zwischenzug / In-Between Move)",
    description:
      "Jangan otomatis membalas makan! Selipkan dulu langkah Skak atau ancaman lebih besar di tengah pertukaran agar kamu menang materi!",
    durationMinutes: 6,
    xpReward: 65,
    source: "ssci_seed",
    tags: ["taktik", "zwischenzug", "in-between"],
    steps: [
      {
        id: "zw-1",
        type: "explain",
        title: "Berhenti Sebentar Sebelum Membalas Makan!",
        instruction:
          "Zwischenzug (bahasa Jerman: langkah antara) berarti saat lawan baru saja memakan buahmu, kamu TIDAK langsung membalas makan — melainkan menyelipkan langkah SKAK terlebih dahulu baru memakan kembali buah lawan dengan untung besar!",
        fen: "6k1/pp3ppp/8/8/2b5/8/PP2RPPP/6K1 w - - 0 1",
        orientation: "white",
        arrows: [{ from: "e2", to: "e8", color: "green" }],
      },
      {
        id: "zw-2",
        type: "challenge",
        title: "Praktek 1: Selipkan Skak Baris Belakang Dulu!",
        instruction:
          "Menteri Hitam di d6 mengancam pertukaran di d2, tapi baris ke-8 Hitam lemah! Jangan langsung tukar — selipkan Skak Benteng e2 ke e8 dulu untuk memaksa Menteri Hitam menutup dan merebutnya!",
        fen: "6k1/pp3ppp/3q4/8/8/8/PP1QRPPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["e2e8", "d6f8", "e8f8"],
        hintText: "Jangan langsung tukar Menteri! Selipkan 1.Re8+! (Zwischenzug) — Hitam terpaksa menutup dengan 1...Qf8, lalu 2.Rxf8+ menang Menteri!",
        successMessage: "HEBAT! 1.Re8+! memaksa 1...Qf8 sehingga kamu merebut Menteri (9 poin) untuk Benteng (5 poin) = untung +4 poin!",
        wrongMoveMessage: "Selipkan langkah Skak Benteng e2 ke e8 dulu!",
      },
      {
        id: "zw-3",
        type: "challenge",
        title: "Praktek 2: Skak Antara Menang Benteng Penuh!",
        instruction:
          "Benteng Putih di a1 dan Benteng Hitam di a8 saling berhadapan, tapi pionmu di f7 bisa Promosi sambil Skak? Bahkan lebih rapi: Gajah c4 makan f7+ (Skak Antara!) memaksa Raja pindah, lalu Benteng d1 memakan Benteng d8 gratis!",
        fen: "3r2k1/pp3ppp/8/8/2B5/8/PP3PPP/3R2K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["c4f7", "g8f7", "d1d8"],
        hintText: "Jangan langsung 1.Rxd8+ (cuma tukar Benteng)! Selipkan 1.Bxf7+! dulu agar Raja meninggalkan baris 8!",
        successMessage: "CERDAS! 1.Bxf7+! mengalihkan Raja lalu 2.Rxd8 menang Benteng penuh (+2 poin bersih)!",
        wrongMoveMessage: "Selipkan langkah Skak Gajah c4 memakan f7 dulu sebelum Benteng d1 mengambil d8!",
      },
    ],
  },
  {
    id: "lesson-cct-checklist",
    track: "Taktik Dasar",
    unit: "Unit 4 — Kombinasi Lanjutan",
    title: "Metode Berpikir CCT (Checks, Captures, Threats)",
    description:
      "Checklist wajib 15 detik sebelum melangkah agar tidak pernah melewatkan taktik menang dan berhenti melakukan blunder 1 langkah!",
    durationMinutes: 5,
    xpReward: 60,
    source: "ssci_seed",
    tags: ["cct", "metode-berpikir", "anti-blunder"],
    steps: [
      {
        id: "cct-1",
        type: "explain",
        title: "Urutan Berpikir Master: C – C – T",
        instruction:
          "Setiap giliranmu, selalu periksa 3 hal berurutan: (1) CHECKS — langkah Skak apa yang ada? (2) CAPTURES — buah apa yang bisa dimakan? (3) THREATS — ancaman apa yang bisa kubuat, dan ancaman apa yang sedang disiapkan lawan?",
        fen: "r4rk1/ppp2ppp/8/8/8/2Q5/PPP2PPP/4R1K1 w - - 0 1",
        orientation: "white",
        arrows: [{ from: "e1", to: "e8", color: "green" }],
      },
      {
        id: "cct-2",
        type: "challenge",
        title: "Praktek 1: Cek 'C' Pertama (Checks) — Temukan Skak Menang!",
        instruction:
          "Gunakan langkah 1 CCT (Checks!): Cari langkah Skak yang langsung menggarpu Raja Hitam dan Benteng a7!",
        fen: "4k3/r4ppp/8/8/8/8/2Q2PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["c2e4", "e8f8", "e4a8"],
        goalType: "positional",
        hintText: "Cek semua langkah Skak Menteri c2: Qe4+ memberi Skak sambil mengincar pojok?",
        successMessage: "Mantap!",
        wrongMoveMessage: "Coba lagi!",
      },
      {
        id: "cct-3",
        type: "challenge",
        title: "Praktek 2: Cek 'C' Kedua (Captures) — Sambar Buah Tanpa Penjaga!",
        instruction:
          "Tidak ada Skak langsung, maka lanjut ke huruf C kedua (Captures): ada Kuda Hitam di f5 yang sama sekali tidak dijaga! Sambar dengan Gajah c2!",
        fen: "6k1/ppp2ppp/8/5n2/8/8/PPB2PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["c2f5"],
        hintText: "Periksa semua tangkapan legal: Gajah c2 bisa langsung memakan Kuda f5!",
        successMessage: "Tepat sekali! Dengan checklist CCT, kamu langsung menangkap Kuda f5 gratis!",
        wrongMoveMessage: "Cek semua langkah makan (Captures): Gajah c2 mengarah langsung ke Kuda f5.",
      },
    ],
  },
];

// Clean cct-2 with crisp 100% refutation-proof Queen Fork on e8 & a7 via Qe2+!
LESSONS_TACTICS_EXT[7].steps[1] = {
  id: "cct-2",
  type: "challenge",
  title: "Praktek 1: Cek 'C' Pertama (Checks) — Temukan Skak Garpu!",
  instruction:
    "Gunakan langkah 1 CCT (Checks!): Cari langkah Skak Menteri yang sekaligus membidik Benteng Hitam di a5!",
  fen: "4k3/5ppp/8/r7/8/8/3Q1PPP/6K1 w - - 0 1",
  orientation: "white",
  solutionMoves: ["d2e1", "e8d7", "e1a5"],
  hintText: "Cek semua langkah Skak Menteri d2: Qe1+ memberi Skak ke e8 sekaligus mengincar Benteng a5 di diagonal!",
  successMessage: "Luar biasa! 1.Qe1+! (Checks!) menggarpu Raja e8 dan Benteng a5 — menang Benteng penuh!",
  wrongMoveMessage: "Cari kotak Skak Menteri di lajur-e yang juga menatap Benteng a5 (kotak e1).",
};
