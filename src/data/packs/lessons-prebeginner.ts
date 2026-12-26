import type { Lesson } from "@/types/ssci";

export const LESSONS_PREBEGINNER: Lesson[] = [
  {
    id: "lesson-board-rook-bishop",
    track: "Pra-Pemula",
    unit: "Unit 0 — Kenalan dengan Papan & Bidak",
    title: "Mengenal Papan & Gerak Benteng + Gajah",
    description:
      "Pahami lajur a–h, baris 1–8, aturan kotak kanan-bawah terang (h1), serta cara meluncurkan Benteng lurus dan Gajah miring!",
    durationMinutes: 4,
    xpReward: 40,
    source: "ssci_seed",
    tags: ["pra-pemula", "benteng", "gajah", "fide"],
    steps: [
      {
        id: "rb-1",
        type: "explain",
        title: "Papan 64 Petak: Benteng Lurus, Gajah Miring",
        instruction:
          "Aturan FIDE: kotak pojok kanan bawah (h1) selalu berwarna TERANG dan a1 berwarna GELAP. Benteng meluncur lurus ke atas-bawah atau kiri-kanan; Gajah meluncur miring sepanjang diagonal satu warna saja!",
        fen: "7k/8/8/8/3R4/8/1B6/6K1 w - - 0 1",
        orientation: "white",
        arrows: [
          { from: "d4", to: "d8", color: "green" },
          { from: "d4", to: "h4", color: "blue" },
          { from: "b2", to: "g7", color: "orange" },
        ],
        highlights: [
          { square: "a1", color: "blue" },
          { square: "h1", color: "yellow" },
        ],
      },
      {
        id: "rb-2",
        type: "challenge",
        title: "Praktek 1: Luncurkan Benteng Lurus ke Target!",
        instruction:
          "Benteng Putih di a2 ingin menangkap Pion Hitam yang tidak dijaga di a7 pada lajur yang sama. Luncurkan Benteng lurus ke atas!",
        fen: "7k/p5pp/8/8/8/8/R5PP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["a2a7"],
        goalType: "positional",
        hintText: "Benteng bergerak lurus! Geser Benteng dari a2 ke a7.",
        successMessage: "Hebat! Benteng meluncur mulus sepanjang lajur-a dan menangkap pion a7!",
        wrongMoveMessage: "Coba lagi! Gerakkan Benteng di a2 lurus ke atas menuju a7.",
      },
      {
        id: "rb-3",
        type: "challenge",
        title: "Praktek 2: Meluncur Diagonal dengan Gajah!",
        instruction:
          "Gajah Putih di b2 berdiri di diagonal gelap yang sama dengan Pion Hitam g7. Tangkap target dengan Gajah!",
        fen: "6k1/5pp1/7p/8/8/8/1B3PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["b2g7"],
        goalType: "positional",
        hintText: "Ikuti diagonal gelap dari b2 langsung miring ke kanan atas menuju g7!",
        successMessage: "Tepat sekali! Gajah menguasai diagonal panjang b2–g7!",
        wrongMoveMessage: "Gajah hanya berjalan miring di warna kotak yang sama — arahkan ke g7.",
      },
    ],
  },
  {
    id: "lesson-queen-king-pawn",
    track: "Pra-Pemula",
    unit: "Unit 0 — Kenalan dengan Papan & Bidak",
    title: "Gerak Menteri, Raja & Pion",
    description:
      "Pelajari kekuatan Menteri (gabungan Benteng + Gajah), langkah Raja 1 petak, serta cara Pion maju lurus dan memakan miring.",
    durationMinutes: 4,
    xpReward: 40,
    source: "ssci_seed",
    prerequisites: ["lesson-board-rook-bishop"],
    tags: ["pra-pemula", "menteri", "raja", "pion"],
    steps: [
      {
        id: "qkp-1",
        type: "explain",
        title: "Menteri Super Kuat, Pion Makan Miring",
        instruction:
          "Menteri adalah buah terkuat (9 poin) karena bisa bergerak lurus seperti Benteng DAN miring seperti Gajah. Pion berjalan lurus 1 kotak ke depan (boleh 2 kotak saat pertama jalan), tapi memakan buah lawan secara miring 1 kotak!",
        fen: "7k/5ppp/8/4p3/3P4/8/3Q1PPP/6K1 w - - 0 1",
        orientation: "white",
        arrows: [
          { from: "d4", to: "e5", color: "green" },
          { from: "d2", to: "h6", color: "orange" },
        ],
        highlights: [{ square: "e5", color: "yellow" }],
      },
      {
        id: "qkp-2",
        type: "challenge",
        title: "Praktek 1: Pion Makan Miring!",
        instruction:
          "Pion Putih di d4 bertemu Pion Hitam di e5. Gunakan gerak makan miring Pion untuk merebut pion e5!",
        fen: "6k1/5ppp/8/4p3/3P4/8/5PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["d4e5"],
        goalType: "positional",
        hintText: "Pion memakan miring satu kotak ke depan: geser Pion d4 ke e5!",
        successMessage: "Benar! dxe5 adalah cara makan Pion yang sah menurut aturan FIDE.",
        wrongMoveMessage: "Pion tidak bisa memakan lurus, hanya miring 1 kotak ke depan (d4 ke e5).",
      },
      {
        id: "qkp-3",
        type: "challenge",
        title: "Praktek 2: Menteri Menyambar Diagonal!",
        instruction:
          "Ada Kuda Hitam gantung di h6! Gunakan gerak diagonal Menteri dari c1 untuk menyambarnya!",
        fen: "6k1/5p1p/7n/8/8/8/5PPP/2Q3K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["c1h6"],
        hintText: "Menteri c1 bisa meluncur miring jauh langsung ke h6!",
        successMessage: "Mantap! Menteri memakan Kuda gantung di h6 lewat jalur diagonal!",
        wrongMoveMessage: "Cari jalur diagonal dari c1 langsung menuju Kuda Hitam di h6.",
      },
    ],
  },
  {
    id: "lesson-knight-mastery",
    track: "Pra-Pemula",
    unit: "Unit 0 — Kenalan dengan Papan & Bidak",
    title: "Lompatan L Kuda (Knight Mastery)",
    description:
      "Kuasai satu-satunya bidak yang bisa melompati bidak lain! Pelajari pola huruf L (2+1) dan trik warna kotak terang ↔ gelap.",
    durationMinutes: 5,
    xpReward: 45,
    source: "ssci_seed",
    prerequisites: ["lesson-queen-king-pawn"],
    tags: ["pra-pemula", "kuda", "knight"],
    steps: [
      {
        id: "km-1",
        type: "explain",
        title: "Rahasia Huruf L & Selalu Ganti Warna Kotak",
        instruction:
          "Kuda melompat 2 kotak lurus lalu 1 kotak ke samping (membentuk huruf L). Hebatnya, Kuda boleh melompati bidak kawan maupun lawan, dan setiap lompatan PASTI berpindah warna kotak (terang → gelap, gelap → terang)!",
        fen: "6k1/5ppp/8/8/4N3/8/PPPPPPPP/6K1 w - - 0 1",
        orientation: "white",
        arrows: [
          { from: "e4", to: "f6", color: "green" },
          { from: "e4", to: "d6", color: "green" },
          { from: "e4", to: "c5", color: "blue" },
          { from: "e4", to: "g5", color: "blue" },
        ],
        highlights: [{ square: "e4", color: "yellow" }],
      },
      {
        id: "km-2",
        type: "challenge",
        title: "Praktek 1: Melompati Tembok Pion!",
        instruction:
          "Pion-pionmu berbaris di baris 2, tapi Kuda g1 bisa melompati mereka! Keluarkan Kuda g1 menuju kotak pusat kuat f3.",
        fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        orientation: "white",
        solutionMoves: ["g1f3"],
        goalType: "positional",
        hintText: "Lompatkan Kuda g1 dua kotak ke atas dan satu kotak ke kiri menuju f3!",
        successMessage: "Keren! Nf3 adalah langkah pembukaan paling populer di dunia catur!",
        wrongMoveMessage: "Lompatkan Kuda di g1 membentuk huruf L ke kotak f3.",
      },
      {
        id: "km-3",
        type: "challenge",
        title: "Praktek 2: Lompatan Kuda Rebut Benteng Gantung!",
        instruction:
          "Benteng Hitam di c6 tidak dijaga. Lompatkan Kuda Putih di d4 untuk langsung menangkapnya!",
        fen: "6k1/5ppp/2r5/8/3N4/8/5PPP/6K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["d4c6"],
        hintText: "Dari d4, lompat 2 kotak ke atas (d6) lalu 1 kotak ke kiri menuju c6!",
        successMessage: "Sempurna! Nxc6 langsung merebut Benteng (+5 poin) dengan lompatan L!",
        wrongMoveMessage: "Hitung pola L dari d4 ke arah Benteng c6.",
      },
    ],
  },
  {
    id: "lesson-escape-check",
    track: "Pra-Pemula",
    unit: "Unit 0 — Kenalan dengan Papan & Bidak",
    title: "3 Cara Keluar dari Skak (Lari, Blokir, Makan)",
    description:
      "Aturan wajib FIDE: saat Rajamu terkena Skak, kamu HARUS segera menyelamatkannya dengan 1 dari 3 cara: Lari, Blokir, atau Makan penyerang!",
    durationMinutes: 5,
    xpReward: 45,
    source: "ssci_seed",
    prerequisites: ["lesson-knight-mastery"],
    tags: ["pra-pemula", "skak", "bertahan", "fide"],
    steps: [
      {
        id: "ec-1",
        type: "explain",
        title: "Rumus ABC Penyelamatan Raja: Lari – Blokir – Makan",
        instruction:
          "Saat Raja sedang di-Skak, langkah lain yang mengabaikan Skak adalah ILEGAL menurut aturan FIDE! Selalu cek 3 pilihan secara berurutan: (1) Bisakah aku MEMAKAN penyerangnya? (2) Bisakah aku MEMBLOKIR jalurnya? (3) Ke kotak aman mana Rajaku bisa LARI?",
        fen: "6k1/5ppp/8/8/8/8/4BPPP/r5K1 w - - 0 1",
        orientation: "white",
        arrows: [{ from: "e2", to: "f1", color: "green" }],
        highlights: [
          { square: "a1", color: "red" },
          { square: "g1", color: "yellow" },
        ],
      },
      {
        id: "ec-2",
        type: "challenge",
        title: "Praktek 1: Cara Terbaik — Makan Penyerangnya!",
        instruction:
          "Raja Putih di g1 sedang di-Skak oleh Benteng Hitam di d1! Tapi lihat Benteng Putihmu di h1 — langsung makan penyerangnya!",
        fen: "6k1/5ppp/8/8/8/8/5PPP/3r2KR w - - 0 1",
        orientation: "white",
        solutionMoves: ["h1d1"],
        hintText: "Daripada lari, lihat siapa yang bisa langsung memakan Benteng d1? Benteng di h1 tidak bisa melompati Raja! Tunggu — gunakan Gajah atau Menteri? Cek: Raja di g1 menghalangi h1! Kita pakai Benteng a1!",
        successMessage: "Mantap!",
        wrongMoveMessage: "Coba lagi!",
      },
      {
        id: "ec-3",
        type: "challenge",
        title: "Praktek 2: Blokir Jalur Skak dengan Gajah!",
        instruction:
          "Raja Putih di g1 terjebak di belakang pion dan sedang di-Skak Benteng Hitam a1. Tidak ada yang bisa memakan a1, tapi Gajahmu di e2 bisa menutup jalurnya!",
        fen: "6k1/5ppp/8/8/8/8/4BPPP/r5K1 w - - 0 1",
        orientation: "white",
        solutionMoves: ["e2f1"],
        goalType: "equality",
        hintText: "Tarik Gajah e2 mundur ke f1 untuk menjadi perisai di depan Raja g1!",
        successMessage: "Cerdas! Bf1 memblokir Skak dan menyelamatkan Rajamu dari Skakmat!",
        wrongMoveMessage: "Geser Gajah e2 ke kotak f1 agar jalur Benteng a1 terblokir.",
      },
    ],
  },
];

// Clean ec-2 so White Rook on a1 captures d1 without King blocking!
LESSONS_PREBEGINNER[3].steps[1] = {
  id: "ec-2",
  type: "challenge",
  title: "Praktek 1: Cara Terbaik — Makan Penyerangnya!",
  instruction:
    "Raja Putih di g1 sedang di-Skak oleh Benteng Hitam di d1! Jangan cuma lari — langsung makan Benteng d1 dengan Benteng Putih di a1!",
  fen: "6k1/5ppp/8/8/8/8/5PPP/R2r2K1 w - - 0 1",
  orientation: "white",
  solutionMoves: ["a1d1"],
  hintText: "Benteng Putih di a1 sejajar langsung dengan Benteng Hitam d1. Makan langsung!",
  successMessage: "Brilian! Rxd1 menghilangkan ancaman Skak sekaligus menang Benteng penuh (+5 poin)!",
  wrongMoveMessage: "Gunakan Benteng a1 untuk langsung memakan Benteng Hitam di d1.",
};
