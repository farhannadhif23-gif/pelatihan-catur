import type { PracticeDrill } from "@/types/ssci";

export const DRILLS_EXT: PracticeDrill[] = [
  {
    id: "drill-anti-scholars",
    title: "Tahan Jebakan Skakmat 4 Langkah (Hitam)",
    category: "Pembukaan",
    description:
      "Putih mencoba jebakan Scholar's Mate (1.e4 e5 2.Qh5 Nc6 3.Bc4). Tangkal ancaman f7 dengan tenang (3...g6!) lalu hukum Menteri Putih!",
    fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
    orientation: "black",
    goalText: "Gagalkan ancaman Qxf7#, kembangkan perwira, dan menangkan partai sebagai Hitam.",
    recommendedBotId: "bot-pemula",
    xpReward: 40,
  },
  {
    id: "drill-extra-pawn-endgame",
    title: "Konversi Keunggulan 1 Pion Bebas",
    category: "Endgame",
    description:
      "Kamu unggul 1 pion bebas di sayap menteri. Aktifkan Rajamu di depan pion dan hindari jebakan Pat (Stalemate)!",
    fen: "8/5ppp/4k3/8/2P5/4K3/5PPP/8 w - - 0 1",
    orientation: "white",
    goalText: "Dorong pion bebas c4 hingga promosi dan tuntaskan Skakmat.",
    recommendedBotId: "bot-taktikus",
    xpReward: 50,
  },
  {
    id: "drill-defend-king-attack",
    title: "Bertahan dari Serangan Raja & Serangan Balik",
    category: "Taktik",
    description:
      "Lawan melancarkan serangan di sayap raja. Pertahankan petak lemah g7/h7 dengan rapi lalu tukar Menteri untuk menang endgame!",
    fen: "r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 b - - 2 7",
    orientation: "black",
    goalText: "Bertahan solid sebagai Hitam dan rebut kendali permainan.",
    recommendedBotId: "bot-penantang",
    xpReward: 45,
  },
  {
    id: "drill-fried-liver-defense",
    title: "Menangkal Serangan Fried Liver (Dua Kuda)",
    category: "Pembukaan",
    description:
      "Putih melompatkan Kuda ke g5 mengincar f7 (1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5). Jawab dengan 4...d5! untuk memutus jalur Gajah c4!",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4",
    orientation: "black",
    goalText: "Putus jalur Gajah c4 dengan d5 dan dapatkan permainan aktif.",
    recommendedBotId: "bot-taktikus",
    xpReward: 45,
  },
  {
    id: "drill-two-bishops-mate",
    title: "Keunggulan Sepasang Gajah di Endgame",
    category: "Endgame",
    description:
      "Latih kerja sama sepasang Gajah (terang + gelap) melawan Kuda untuk mendominasi diagonal panjang dan mempromosikan pion!",
    fen: "6k1/5ppp/4n3/8/8/2B2B2/5PPP/6K1 w - - 0 1",
    orientation: "white",
    goalText: "Manfaatkan keunggulan sepasang Gajah untuk menang bersih.",
    recommendedBotId: "bot-klub",
    xpReward: 50,
  },
  {
    id: "drill-rook-seventh-rank",
    title: "Dominasi Benteng di Baris ke-7",
    category: "Taktik",
    description:
      "Bentengmu siap menyusup ke baris ke-7 lawan ('Pig on the 7th'). Kuasai baris ke-7 dan sapu pion-pion lawan!",
    fen: "2r3k1/pp3ppp/8/8/8/8/PP3PPP/3RR1K1 w - - 0 1",
    orientation: "white",
    goalText: "Masuk ke baris ke-7 dengan Benteng dan ubah menjadi kemenangan.",
    recommendedBotId: "bot-taktikus",
    xpReward: 45,
  },
];
