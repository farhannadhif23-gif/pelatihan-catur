#!/usr/bin/env node
/**
 * Lichess Open Puzzle Database (CC0 Public Domain) Curation Pipeline for SSCI Learn
 * Usage:
 *   node scripts/curate-lichess-pack.mjs <path-to-lichess_db_puzzle.csv> [--limit 100] [--out data/curated-lichess.json]
 *
 * Filters:
 *   - Popularity >= 85
 *   - NbPlays >= 500
 *   - Rating 550..1600
 *   - Solution ply length 1..5 (odd after opponent setup move)
 *   - Maps Lichess theme tags to SSCI's 14 PuzzleTheme categories
 *   - Validates 100% FIDE legality via chess.js and outputs honest CC0 attribution
 */

import fs from "node:fs";
import readline from "node:readline";
import { Chess } from "chess.js";

const THEME_MAP = new Map([
  ["mateIn1", "mateIn1"],
  ["mateIn2", "mateIn2"],
  ["fork", "fork"],
  ["pin", "pin"],
  ["skewer", "skewer"],
  ["hangingPiece", "hangingPiece"],
  ["discoveredAttack", "discoveredAttack"],
  ["promotion", "promotion"],
  ["deflection", "deflection"],
  ["attraction", "deflection"],
  ["overloading", "deflection"],
  ["trappedPiece", "trappedPiece"],
  ["doubleCheck", "doubleCheck"],
  ["smotheredMate", "smotheredMate"],
  ["arabianMate", "smotheredMate"],
  ["anastasiaMate", "smotheredMate"],
  ["bodenMate", "smotheredMate"],
  ["hookMate", "smotheredMate"],
  ["intermezzo", "zwischenzug"],
  ["defensiveMove", "defensiveMove"],
]);

function difficultyFromRating(r) {
  if (r < 850) return "Pemula";
  if (r < 1150) return "Dasar";
  if (r < 1400) return "Menengah";
  return "Mahir";
}

async function main() {
  const csvPath = process.argv[2];
  if (!csvPath || !fs.existsSync(csvPath)) {
    console.log(
      "Usage: node scripts/curate-lichess-pack.mjs <lichess_db_puzzle.csv> [--limit 100] [--out out.json]"
    );
    process.exit(csvPath ? 1 : 0);
  }

  const limitIdx = process.argv.indexOf("--limit");
  const limit = limitIdx >= 0 ? Number(process.argv[limitIdx + 1]) || 100 : 100;
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx >= 0 ? process.argv[outIdx + 1] : null;

  const rl = readline.createInterface({
    input: fs.createReadStream(csvPath, "utf8"),
    crlfDelay: Infinity,
  });

  const results = [];
  const seenFens = new Set();
  let lineNum = 0;

  for await (const line of rl) {
    lineNum++;
    if (lineNum === 1 && line.startsWith("PuzzleId")) continue;
    const cols = line.split(",");
    if (cols.length < 8) continue;

    const [puzzleId, rawFen, rawMoves, rawRating, , rawPop, rawPlays, rawThemes] =
      cols;
    const rating = Number(rawRating);
    const popularity = Number(rawPop);
    const nbPlays = Number(rawPlays);

    if (popularity < 85 || nbPlays < 500 || rating < 550 || rating > 1600) {
      continue;
    }

    const uciMoves = rawMoves.trim().split(/\s+/);
    // In Lichess CSV, uciMoves[0] is opponent's setup move; remaining moves must be odd 1..5 ply
    if (uciMoves.length < 2 || uciMoves.length > 6) continue;
    const solutionMoves = uciMoves.slice(1);
    if (solutionMoves.length % 2 === 0) continue;

    const themes = rawThemes.trim().split(/\s+/);
    let mappedTheme = null;
    for (const t of themes) {
      if (THEME_MAP.has(t)) {
        mappedTheme = THEME_MAP.get(t);
        break;
      }
    }
    if (!mappedTheme) continue;

    try {
      const chess = new Chess(rawFen);
      const setup = chess.move({
        from: uciMoves[0].slice(0, 2),
        to: uciMoves[0].slice(2, 4),
        promotion: uciMoves[0][4],
      });
      if (!setup) continue;
      const startFen = chess.fen();
      const normKey = startFen.split(" ").slice(0, 2).join(" ");
      if (seenFens.has(normKey)) continue;

      const orientation = chess.turn() === "w" ? "white" : "black";
      let ok = true;
      for (const m of solutionMoves) {
        const applied = chess.move({
          from: m.slice(0, 2),
          to: m.slice(2, 4),
          promotion: m[4],
        });
        if (!applied) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      seenFens.add(normKey);
      results.push({
        id: `pzl-lc-${puzzleId}`,
        title: `Taktik Lichess #${puzzleId}`,
        source: "lichess_cc0",
        sourceId: `lichess:${puzzleId}`,
        theme: mappedTheme,
        difficulty: difficultyFromRating(rating),
        rating,
        fen: startFen,
        moves: solutionMoves,
        goalType: mappedTheme === "defensiveMove" ? "equality" : "win",
        orientation,
        hint: `Perhatikan motif ${mappedTheme} dan cari langkah terkuat!`,
        explanation: `Kombinasi terverifikasi Lichess CC0 (#${puzzleId}).`,
        status: "published",
        isEngineVerified: true,
      });

      if (results.length >= limit) break;
    } catch {
      continue;
    }
  }

  console.log(`Curated ${results.length} FIDE-verified Lichess CC0 puzzles.`);
  if (outPath) {
    fs.writeFileSync(outPath, JSON.stringify(results, null, 2), "utf8");
    console.log(`Saved to ${outPath}`);
  }
}

main();
