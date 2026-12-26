import fs from "fs";
import { Chess } from "chess.js";

const bvSrc = fs.readFileSync("src/components/BoardVisionView.tsx", "utf8");

// 1. Verify all FIDE SAN Drills
const sanRegex = /fen:\s*"([^"]+)",\s*\r?\n\s*targetSan:\s*"([^"]+)"/g;
let sanCount = 0;
let fails = 0;

for (const match of bvSrc.matchAll(sanRegex)) {
  sanCount++;
  const [, fen, targetSan] = match;
  try {
    const c = new Chess(fen);
    const m = c.move(targetSan);
    if (!m) {
      console.error("FAIL SAN:", targetSan, fen);
      fails++;
    }
  } catch (err) {
    console.error("ERR SAN:", targetSan, fen, err.message);
    fails++;
  }
}

// 2. Verify all Piece Vision FENs & validSquares
const pvRegex =
  /kind:\s*"(hanging|safe_square)",\s*\r?\n\s*fen:\s*"([^"]+)",[\s\S]*?(?:focusSquare:\s*"([a-h][1-8])",[\s\S]*?)?validSquares:\s*\[([^\]]+)\]/g;
let pvCount = 0;

for (const match of bvSrc.matchAll(pvRegex)) {
  pvCount++;
  const [, kind, fen, focusSq, rawSquares] = match;
  const squares = [...rawSquares.matchAll(/"([a-h][1-8])"/g)].map((m) => m[1]);
  try {
    const c = new Chess(fen);
    if (kind === "hanging") {
      for (const sq of squares) {
        const piece = c.get(sq);
        if (!piece || piece.color !== "b") {
          console.error("FAIL HANGING no black piece at", sq, fen);
          fails++;
        }
        // Check black does NOT defend sq (if white captures on sq, black cannot recapture)
        const whiteCaptures = c
          .moves({ verbose: true })
          .filter((m) => m.to === sq && m.captured);
        if (whiteCaptures.length === 0) {
          console.error("FAIL HANGING not attackable by white:", sq, fen);
          fails++;
        } else {
          const sim = new Chess(fen);
          sim.move(whiteCaptures[0]);
          const blackRecaptures = sim
            .moves({ verbose: true })
            .filter((m) => m.to === sq && m.captured);
          if (blackRecaptures.length > 0) {
            console.error(
              "FAIL HANGING piece IS defended by black!",
              sq,
              blackRecaptures.map((r) => r.san),
              fen
            );
            fails++;
          }
        }
      }
    } else if (kind === "safe_square") {
      if (!focusSq) {
        console.error("FAIL SAFE_SQUARE missing focusSquare", fen);
        fails++;
      } else {
        const legal = new Set(
          c.moves({ square: focusSq, verbose: true }).map((m) => m.to)
        );
        for (const sq of squares) {
          if (!legal.has(sq)) {
            console.error("FAIL SAFE_SQUARE illegal move:", focusSq, "->", sq, fen);
            fails++;
            continue;
          }
          const sim = new Chess(fen);
          sim.move({ from: focusSq, to: sq, promotion: "q" });
          const attacked = sim
            .moves({ verbose: true })
            .some((m) => m.to === sq && m.captured);
          if (attacked) {
            console.error("FAIL SAFE_SQUARE square is attacked by black!", focusSq, "->", sq, fen);
            fails++;
          }
        }
      }
    }
  } catch (err) {
    console.error("ERR PIECE_VISION:", fen, err.message);
    fails++;
  }
}

console.log(`FIDE SAN drills checked: ${sanCount}`);
console.log(`Piece Vision items checked: ${pvCount}`);
console.log(`TOTAL V3 VERIFY FAILURES: ${fails}`);
process.exit(fails ? 1 : 0);
