import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Chess } from "chess.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_ROOT = path.resolve(__dirname, "../src");

module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.join(SRC_ROOT, specifier.slice(2));
      const file = fs.existsSync(`${target}.ts`)
        ? `${target}.ts`
        : fs.existsSync(`${target}.tsx`)
        ? `${target}.tsx`
        : target;
      return { shortCircuit: true, url: pathToFileURL(file).href };
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return { shortCircuit: true, url: pathToFileURL(candidate).href };
      }
    }
    return nextResolve(specifier, context);
  },
});

const { SEED_DRILLS, SEED_LESSONS, SEED_PUZZLES } = await import(
  "../src/data/curriculum.ts"
);

const PIECE_VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const SQ_RE = /^[a-h][1-8]$/;

function evalMaterial(chess, perspective) {
  if (chess.isCheckmate()) {
    return chess.turn() === perspective ? -99999 : 99999;
  }
  if (chess.isStalemate() || chess.isDraw()) {
    return 0;
  }
  let score = 0;
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p) continue;
      score += p.color === perspective ? PIECE_VAL[p.type] : -PIECE_VAL[p.type];
    }
  }
  return score;
}

function orderMoves(moves) {
  return moves.sort((a, b) => {
    const sa =
      (a.san.includes("#") ? 50000 : 0) +
      (a.captured ? PIECE_VAL[a.captured] * 10 - PIECE_VAL[a.piece] : 0) +
      (a.promotion ? 8000 : 0) +
      (a.san.includes("+") ? 500 : 0);
    const sb =
      (b.san.includes("#") ? 50000 : 0) +
      (b.captured ? PIECE_VAL[b.captured] * 10 - PIECE_VAL[b.piece] : 0) +
      (b.promotion ? 8000 : 0) +
      (b.san.includes("+") ? 500 : 0);
    return sb - sa;
  });
}

function quiesce(chess, alpha, beta, qDepth) {
  const turn = chess.turn();
  if (chess.isCheckmate()) return -99999;
  if (chess.isDraw()) return 0;
  const standPat = evalMaterial(chess, turn);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0) return alpha;
  const caps = orderMoves(
    chess
      .moves({ verbose: true })
      .filter((m) => m.captured || m.promotion || m.san.includes("#"))
  );
  for (const m of caps) {
    chess.move(m);
    const sc = -quiesce(chess, -beta, -alpha, qDepth - 1);
    chess.undo();
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

function negamax(chess, depth, alpha, beta) {
  if (chess.isCheckmate()) return -99999 - depth;
  if (chess.isDraw()) return 0;
  if (depth <= 0) return quiesce(chess, alpha, beta, 2);
  let best = -Infinity;
  for (const m of orderMoves(chess.moves({ verbose: true }))) {
    chess.move(m);
    const val = -negamax(chess, depth - 1, -beta, -alpha);
    chess.undo();
    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }
  return best;
}

function evalMoveAB(fen, uci, oppDepth = 1) {
  const c = new Chess(fen);
  const m = c.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci[4],
  });
  if (!m) return -999999;
  if (c.isCheckmate()) return 99999;
  if (c.isDraw()) return 0;
  return -negamax(c, oppDepth, -1000000, 1000000);
}

/** Exact recursive forced-mate checker (prioritizes checks for fast Mate-in-2/3 verification) */
function isForcedMateIn(chess, solverMovesLeft) {
  if (chess.isCheckmate()) return true;
  if (solverMovesLeft <= 0 || chess.isDraw()) return false;
  const moves = chess.moves({ verbose: true });
  moves.sort(
    (a, b) =>
      (b.san.includes("+") || b.san.includes("#") ? 1 : 0) -
      (a.san.includes("+") || a.san.includes("#") ? 1 : 0)
  );
  for (const sm of moves) {
    chess.move(sm);
    if (chess.isCheckmate()) {
      chess.undo();
      return true;
    }
    if (solverMovesLeft > 1 && !chess.isDraw()) {
      const oppReplies = chess.moves({ verbose: true });
      if (oppReplies.length > 0 && oppReplies.length <= 12) {
        let allDefensesMated = true;
        for (const om of oppReplies) {
          chess.move(om);
          if (!isForcedMateIn(chess, solverMovesLeft - 1)) {
            allDefensesMated = false;
            chess.undo();
            break;
          }
          chess.undo();
        }
        if (allDefensesMated) {
          chess.undo();
          return true;
        }
      }
    }
    chess.undo();
  }
  return false;
}

function countKingAttackers(chess, defenderColor) {
  const board = chess.board();
  let kr = -1;
  let kf = -1;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (p && p.type === "k" && p.color === defenderColor) {
        kr = r;
        kf = f;
      }
    }
  }
  if (kr < 0) return 0;
  const attColor = defenderColor === "w" ? "b" : "w";
  let count = 0;
  const nD = [
    [-2, -1],
    [-2, 1],
    [-1, -2],
    [-1, 2],
    [1, -2],
    [1, 2],
    [2, -1],
    [2, 1],
  ];
  for (const [dr, df] of nD) {
    const r = kr + dr;
    const f = kf + df;
    if (r >= 0 && r < 8 && f >= 0 && f < 8) {
      const p = board[r][f];
      if (p && p.color === attColor && p.type === "n") count++;
    }
  }
  const pDr = attColor === "w" ? 1 : -1;
  for (const df of [-1, 1]) {
    const r = kr + pDr;
    const f = kf + df;
    if (r >= 0 && r < 8 && f >= 0 && f < 8) {
      const p = board[r][f];
      if (p && p.color === attColor && p.type === "p") count++;
    }
  }
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];
  for (let i = 0; i < dirs.length; i++) {
    const [dr, df] = dirs[i];
    const isOrtho = i < 4;
    let r = kr + dr;
    let f = kf + df;
    while (r >= 0 && r < 8 && f >= 0 && f < 8) {
      const p = board[r][f];
      if (p) {
        if (
          p.color === attColor &&
          (p.type === "q" || (isOrtho ? p.type === "r" : p.type === "b"))
        ) {
          count++;
        }
        break;
      }
      r += dr;
      f += df;
    }
  }
  return count;
}

/**
 * Check ALL legal opponent replies after solver's FIRST move (`moves[0]`),
 * ensuring NO defensive refutation neutralizes the tactic.
 */
function evalMove1WorstCase(fen, firstMoveUci, solver, isForcedMate5Ply = false) {
  const c = new Chess(fen);
  c.move({
    from: firstMoveUci.slice(0, 2),
    to: firstMoveUci.slice(2, 4),
    promotion: firstMoveUci[4],
  });
  if (c.isCheckmate()) return { worstScore: 99999, bestDefense: null };

  const oppMoves = c.moves({ verbose: true });
  if (oppMoves.length === 0) return { worstScore: 0, bestDefense: "stalemate" };

  if (isForcedMate5Ply) {
    for (const reply of oppMoves) {
      c.move(reply);
      const mated = isForcedMateIn(c, 2);
      c.undo();
      if (!mated) {
        return { worstScore: -999, bestDefense: reply.san };
      }
    }
    return { worstScore: 99999, bestDefense: null };
  }

  let worstScore = Infinity;
  let bestDefense = null;
  for (const reply of oppMoves) {
    c.move(reply);
    let bestBack = evalMaterial(c, solver);
    if (c.isCheckmate()) {
      bestBack = -99999;
    } else {
      for (const s2 of c.moves({ verbose: true })) {
        c.move(s2);
        let afterOpp2 = evalMaterial(c, solver);
        if (c.isCheckmate()) {
          afterOpp2 = 99999;
        } else {
          for (const o2 of c.moves({ verbose: true })) {
            if (!o2.captured && !o2.promotion) continue;
            c.move(o2);
            const sc = evalMaterial(c, solver);
            if (sc < afterOpp2) afterOpp2 = sc;
            c.undo();
          }
        }
        if (afterOpp2 > bestBack) bestBack = afterOpp2;
        c.undo();
      }
    }
    if (bestBack < worstScore) {
      worstScore = bestBack;
      bestDefense = reply.san;
    }
    c.undo();
  }
  return { worstScore, bestDefense };
}

function checkThemeAndText(p, chessAfterLine, sanSeq, startMat, solver, hasDoubleCheck, hasPromo) {
  const errs = [];
  const endsMate = chessAfterLine.isCheckmate();

  if (!endsMate && p.goalType !== "equality") {
    const finalEval = -quiesce(new Chess(chessAfterLine.fen()), -1000000, 1000000, 2);
    if (finalEval - startMat < 150) {
      errs.push(`FINAL_LINE_WEAK(gain=${finalEval - startMat})`);
    }
  }

  if (p.theme === "mateIn1") {
    if (p.moves.length !== 1) errs.push(`THEME_MATE1_PLY_${p.moves.length}`);
    if (!endsMate) errs.push("THEME_MATE1_NOT_MATE");
    const alts = new Set([p.moves[0], ...(p.acceptedAltMoves || [])]);
    const extra = new Chess(p.fen)
      .moves({ verbose: true })
      .filter((m) => m.san.includes("#") && !alts.has(m.from + m.to + (m.promotion || "")));
    if (extra.length > 0) {
      errs.push(`EXTRA_MATE1_UNLISTED:${extra.map((m) => m.san).join(",")}`);
    }
  } else {
    // Non-mateIn1 puzzles must not have unintended Mate-in-1 cooks
    const alts = new Set([p.moves[0], ...(p.acceptedAltMoves || [])]);
    const m1s = new Chess(p.fen)
      .moves({ verbose: true })
      .filter((m) => m.san.includes("#") && !alts.has(m.from + m.to + (m.promotion || "")));
    if (m1s.length > 0) errs.push(`UNINTENDED_MATE1_COOK:${m1s.map((m) => m.san).join(",")}`);
  }

  if (p.theme === "mateIn2") {
    if (p.moves.length !== 3) errs.push(`THEME_MATE2_PLY_${p.moves.length}`);
    if (!endsMate) errs.push("THEME_MATE2_NOT_MATE");
  }
  if (p.theme === "smotheredMate" && !endsMate) {
    errs.push("THEME_SMOTHERED_NOT_MATE");
  }
  if (p.theme === "doubleCheck" && !hasDoubleCheck) {
    errs.push("THEME_DOUBLECHECK_NEVER_DELIVERS_DOUBLE_CHECK");
  }
  if (p.theme === "promotion") {
    if (!hasPromo) errs.push("THEME_PROMOTION_NO_PROMO_MOVE");
    const u0 = p.moves[0];
    if (u0.length === 5 && u0[4] !== "q") {
      const sN = evalMoveAB(p.fen, u0, 1);
      const sQ = evalMoveAB(p.fen, `${u0.slice(0, 4)}q`, 1);
      if (sQ >= sN - 50) errs.push(`UNDERPROMO_NOT_NEEDED(${sN} vs =q:${sQ})`);
    }
  }
  if (p.theme === "hangingPiece") {
    const c0 = new Chess(p.fen);
    const m0 = c0.move({
      from: p.moves[0].slice(0, 2),
      to: p.moves[0].slice(2, 4),
      promotion: p.moves[0][4],
    });
    if (!m0?.captured) errs.push(`THEME_HANGING_NOT_CAPTURE(${sanSeq[0]})`);
  }
  if (p.theme === "fork") {
    const c1 = new Chess(p.fen);
    const m0 = c1.move({
      from: p.moves[0].slice(0, 2),
      to: p.moves[0].slice(2, 4),
      promotion: p.moves[0][4],
    });
    const opp = solver === "w" ? "b" : "w";
    const board = c1.board();
    const tf = m0.to.charCodeAt(0) - 97;
    const tr = 8 - Number(m0.to[1]);
    const pt = m0.promotion || m0.piece;
    const targets = [];
    const addTarget = (r, f) => {
      if (r < 0 || r > 7 || f < 0 || f > 7) return;
      const t = board[r][f];
      if (t && t.color === opp && t.type !== "p") targets.push(t.type);
    };
    if (pt === "n") {
      for (const [dr, df] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) addTarget(tr+dr, tf+df);
    } else if (pt === "p") {
      const dr = solver === "w" ? -1 : 1;
      addTarget(tr + dr, tf - 1);
      addTarget(tr + dr, tf + 1);
    } else if (pt === "k") {
      for (const [dr, df] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) addTarget(tr+dr, tf+df);
    } else {
      const dirs =
        pt === "r"
          ? [[-1,0],[1,0],[0,-1],[0,1]]
          : pt === "b"
          ? [[-1,-1],[-1,1],[1,-1],[1,1]]
          : [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
      for (const [dr, df] of dirs) {
        let r = tr + dr;
        let f = tf + df;
        while (r >= 0 && r < 8 && f >= 0 && f < 8) {
          if (board[r][f]) {
            addTarget(r, f);
            break;
          }
          r += dr;
          f += df;
        }
      }
    }
    if (targets.length < 2) errs.push(`THEME_FORK_LT2_TARGETS(${sanSeq[0]})`);
  }
  if (p.theme === "skewer") {
    const c1 = new Chess(p.fen);
    const m0 = c1.move({
      from: p.moves[0].slice(0, 2),
      to: p.moves[0].slice(2, 4),
      promotion: p.moves[0][4],
    });
    const pt = m0.promotion || m0.piece;
    const opp = solver === "w" ? "b" : "w";
    const tr = 8 - Number(m0.to[1]);
    const tf = m0.to.charCodeAt(0) - 97;
    const board = c1.board();
    const vals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
    let ok = false;
    if (["b", "r", "q"].includes(pt)) {
      const dirs =
        pt === "r"
          ? [[-1,0],[1,0],[0,-1],[0,1]]
          : pt === "b"
          ? [[-1,-1],[-1,1],[1,-1],[1,1]]
          : [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
      for (const [dr, df] of dirs) {
        let r = tr + dr;
        let f = tf + df;
        const hit = [];
        while (r >= 0 && r < 8 && f >= 0 && f < 8 && hit.length < 2) {
          if (board[r][f]) hit.push(board[r][f]);
          r += dr;
          f += df;
        }
        if (hit.length === 2 && hit[0].color === opp && hit[1].color === opp && vals[hit[0].type] >= vals[hit[1].type]) {
          ok = true;
        }
      }
    }
    if (!ok) errs.push(`THEME_SKEWER_NO_RAY(${sanSeq[0]})`);
  }
  if (p.theme === "discoveredAttack") {
    const c1 = new Chess(p.fen);
    const opp = solver === "w" ? "b" : "w";
    const fromSq = p.moves[0].slice(0, 2);
    const fr = 8 - Number(fromSq[1]);
    const ff = fromSq.charCodeAt(0) - 97;
    c1.move({ from: fromSq, to: p.moves[0].slice(2, 4), promotion: p.moves[0][4] });
    const board = c1.board();
    let uncovered = false;
    const dirs = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
    for (let i = 0; i < dirs.length; i++) {
      const [dr, df] = dirs[i];
      const isOrtho = i < 4;
      let r = fr - dr;
      let f = ff - df;
      let hasSlider = false;
      while (r >= 0 && r < 8 && f >= 0 && f < 8) {
        if (board[r][f]) {
          const pc = board[r][f];
          if (pc.color === solver && (pc.type === "q" || (isOrtho ? pc.type === "r" : pc.type === "b"))) {
            hasSlider = true;
          }
          break;
        }
        r -= dr;
        f -= df;
      }
      if (!hasSlider) continue;
      r = fr + dr;
      f = ff + df;
      while (r >= 0 && r < 8 && f >= 0 && f < 8) {
        if (board[r][f]) {
          if (board[r][f].color === opp) uncovered = true;
          break;
        }
        r += dr;
        f += df;
      }
    }
    if (!uncovered) errs.push(`THEME_DISCOVERED_NO_RAY(${sanSeq[0]})`);
  }

  // Fast cook check for strictly stronger unlisted capture/check/promotion on multi-move non-mate puzzles
  if (!endsMate && p.goalType !== "equality") {
    const mainScore = evalMoveAB(p.fen, p.moves[0], 1);
    const altSet = new Set([p.moves[0], ...(p.acceptedAltMoves || [])]);
    const startC = new Chess(p.fen);
    for (const cand of startC.moves({ verbose: true })) {
      const cu = cand.from + cand.to + (cand.promotion || "");
      if (altSet.has(cu)) continue;
      if (!cand.captured && !cand.san.includes("+") && !cand.promotion) continue;
      const sc = evalMoveAB(p.fen, cu, 1);
      if (sc >= mainScore + 150 && sc >= startMat + 300) {
        errs.push(`STRONGER_COOK:${cand.san}(${sc} vs main ${mainScore})`);
      }
    }
  }

  // Title square & SAN consistency checks
  const startBoard = new Chess(p.fen);
  for (const m of (p.title || "").matchAll(/\b([a-h][1-8])\b/g)) {
    const sq = m[1];
    if (!p.moves.some((u) => u.includes(sq)) && !startBoard.get(sq)) {
      errs.push(`TITLE_MISSING_SQUARE(${sq})`);
    }
  }
  const exp = p.explanation || "";
  const fullText = `${p.title || ""} | ${p.hint || ""} | ${exp}`;
  if (p.orientation === "white" && /giliran hitam|hitam jalan/i.test(fullText)) {
    errs.push("TEXT_WRONG_SIDE_BLACK");
  }
  if (p.orientation === "black" && /giliran putih|putih jalan/i.test(fullText)) {
    errs.push("TEXT_WRONG_SIDE_WHITE");
  }
  const m1Match = exp.match(/\b1\.(?:\.\.)?\s*([KQRBNO][a-h1-8x\-+#=]*|[a-h](?:x[a-h])?[1-8](?:=[QRBN])?[+#]?)/);
  if (m1Match) {
    const claimed = m1Match[1].replace(/[!?]+$/g, "");
    if (claimed !== sanSeq[0]) {
      errs.push(`EXP_MOVE1_MISMATCH(${claimed}!=${sanSeq[0]})`);
    }
  }
  return errs;
}

function checkItem(label, fen, moves = [], opts = {}) {
  const errors = [];
  const parts = fen.trim().split(/\s+/);
  if (parts.length !== 6) errors.push(`FEN_FIELDS_${parts.length}`);
  const placement = parts[0] || "";
  const turn = parts[1];
  const castling = parts[2] || "-";
  const ep = parts[3] || "-";
  const half = parts[4];
  const full = parts[5];
  if (!/^\d+$/.test(half || "") || Number(half) >= 100) errors.push(`BAD_HALFMOVE_${half}`);
  if (!/^\d+$/.test(full || "") || Number(full) < 1) errors.push(`BAD_FULLMOVE_${full}`);
  const ranks = placement.split("/");

  if (ranks.length !== 8) errors.push("BAD_RANKS");
  const wK = (placement.match(/K/g) || []).length;
  const bK = (placement.match(/k/g) || []).length;
  if (wK !== 1 || bK !== 1) errors.push(`KINGS_${wK}_${bK}`);
  if (/[Pp]/.test((ranks[0] || "") + (ranks[7] || ""))) errors.push("EDGE_PAWN");

  let chess;
  try {
    chess = new Chess(fen);
  } catch (e) {
    errors.push(`INVALID_FEN:${e.message}`);
    return { ok: false, errors };
  }

  // Strict FIDE piece counts & promotion reachability
  const cnt = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0, total: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0, total: 0 },
  };
  for (const row of chess.board()) {
    for (const pc of row) {
      if (!pc) continue;
      cnt[pc.color][pc.type]++;
      cnt[pc.color].total++;
    }
  }
  for (const col of ["w", "b"]) {
    const x = cnt[col];
    if (x.p > 8) errors.push(`TOO_MANY_PAWNS_${col}_${x.p}`);
    if (x.total > 16) errors.push(`TOO_MANY_PIECES_${col}_${x.total}`);
    const excess =
      Math.max(0, x.q - 1) +
      Math.max(0, x.r - 2) +
      Math.max(0, x.b - 2) +
      Math.max(0, x.n - 2);
    if (excess > 8 - x.p) errors.push(`IMPOSSIBLE_PROMO_${col}`);
  }

  if (castling !== "-") {
    const checkCastle = (flag, kSq, rSq, col) => {
      if (!castling.includes(flag)) return;
      const kp = chess.get(kSq);
      const rp = chess.get(rSq);
      if (!kp || kp.type !== "k" || kp.color !== col || !rp || rp.type !== "r" || rp.color !== col) {
        errors.push(`BAD_CASTLE_${flag}`);
      }
    };
    checkCastle("K", "e1", "h1", "w");
    checkCastle("Q", "e1", "a1", "w");
    checkCastle("k", "e8", "h8", "b");
    checkCastle("q", "e8", "a8", "b");
  }

  if (ep !== "-") {
    const file = ep[0];
    const rank = ep[1];
    if (turn === "w") {
      if (
        rank !== "6" ||
        chess.get(`${file}5`)?.type !== "p" ||
        chess.get(`${file}5`)?.color !== "b" ||
        chess.get(`${file}6`) ||
        chess.get(`${file}7`)
      ) {
        errors.push(`ILLEGAL_EP_${ep}`);
      }
    } else if (
      rank !== "3" ||
      chess.get(`${file}4`)?.type !== "p" ||
      chess.get(`${file}4`)?.color !== "w" ||
      chess.get(`${file}3`) ||
      chess.get(`${file}2`)
    ) {
      errors.push(`ILLEGAL_EP_${ep}`);
    }
  }

  const oppParts = chess.fen().split(" ");
  oppParts[1] = turn === "w" ? "b" : "w";
  oppParts[3] = "-";
  try {
    if (new Chess(oppParts.join(" ")).inCheck()) errors.push("NON_MOVER_IN_CHECK");
  } catch (e) {
    errors.push(`OPP_CHECK_FAIL:${e.message}`);
  }

  const kPos = {};
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = chess.board()[r][f];
      if (p && p.type === "k") kPos[p.color] = [r, f];
    }
  }
  if (
    kPos.w &&
    kPos.b &&
    Math.abs(kPos.w[0] - kPos.b[0]) <= 1 &&
    Math.abs(kPos.w[1] - kPos.b[1]) <= 1
  ) {
    errors.push("ADJACENT_KINGS");
  }
  if (chess.isGameOver()) errors.push("START_ALREADY_GAME_OVER");

  if (opts.orientation) {
    const expectedSide = turn === "w" ? "white" : "black";
    if (opts.orientation !== expectedSide) errors.push(`ORIENT_MISMATCH(${opts.orientation}!=${expectedSide})`);
  }
  if (moves.length > 0 && moves.length % 2 === 0) {
    errors.push(`EVEN_PLY_COUNT(${moves.length})`);
  }

  for (const a of opts.arrows || []) {
    if (!SQ_RE.test(a.from) || !SQ_RE.test(a.to)) errors.push(`BAD_ARROW_${a.from}_${a.to}`);
  }
  for (const h of opts.highlights || []) {
    if (!SQ_RE.test(h.square)) errors.push(`BAD_HL_${h.square}`);
  }

  const solver = chess.turn();
  const startMat = evalMaterial(chess, solver);
  const sanSeq = [];
  let hasDoubleCheck = false;
  let hasPromo = false;

  for (let i = 0; i < moves.length; i++) {
    const uci = moves[i];
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (!m) errors.push(`ILLEGAL_MOVE_${uci}`);
      else {
        sanSeq.push(m.san);
        if (i % 2 === 0) {
          if (m.promotion) hasPromo = true;
          if (countKingAttackers(chess, solver === "w" ? "b" : "w") >= 2) {
            hasDoubleCheck = true;
          }
        }
      }
    } catch {
      errors.push(`THROW_MOVE_${uci}`);
    }
  }

  if (moves.length > 0 && chess.isDraw() && opts.goalType !== "equality") {
    errors.push("ENDS_IN_DRAW");
  }
  if (opts.expectMate && !chess.isCheckmate()) {
    errors.push("EXPECTED_CHECKMATE_NOT_MET");
  }

  if (opts.expectForcedMateIn2 && errors.length === 0 && moves.length === 3) {
    const mc = new Chess(fen);
    mc.move({ from: moves[0].slice(0, 2), to: moves[0].slice(2, 4), promotion: moves[0][4] });
    for (const om of mc.moves({ verbose: true })) {
      mc.move(om);
      const hasMate = mc.moves({ verbose: true }).some((m2) => {
        mc.move(m2);
        const ok = mc.isCheckmate();
        mc.undo();
        return ok;
      });
      if (!hasMate) errors.push(`MATE2_ESCAPE_BY_${om.san}`);
      mc.undo();
    }
  }

  let netGain = null;
  if (opts.checkRefutation && errors.length === 0 && moves.length > 0) {
    const isForcedMate5Ply = moves.length === 5 && chess.isCheckmate();
    const { worstScore, bestDefense } = evalMove1WorstCase(
      fen,
      moves[0],
      solver,
      isForcedMate5Ply
    );
    netGain = worstScore - startMat;
    if (opts.goalType === "equality") {
      if (worstScore <= -90000) {
        errors.push(`DEFENSE_MATED(opp=${bestDefense})`);
      } else if (netGain < -50 && !chess.isStalemate() && !chess.isDraw()) {
        errors.push(`DEFENSE_LOSES_MAT(opp=${bestDefense},start=${startMat},worst=${worstScore},gain=${netGain})`);
      }
    } else if (worstScore < 90000 && netGain < 180) {
      errors.push(`MOVE1_REFUTABLE(opp=${bestDefense},start=${startMat},worst=${worstScore},gain=${netGain})`);
    }
  }

  for (const alt of opts.acceptedAltMoves || []) {
    try {
      const ac = new Chess(fen);
      const am = ac.move({ from: alt.slice(0, 2), to: alt.slice(2, 4), promotion: alt[4] });
      if (!am) errors.push(`ILLEGAL_ALT_${alt}`);
    } catch {
      errors.push(`THROW_ALT_${alt}`);
    }
  }

  if (opts.puzzleObj && errors.length === 0) {
    const extraErrs = checkThemeAndText(
      opts.puzzleObj,
      chess,
      sanSeq,
      startMat,
      solver,
      hasDoubleCheck,
      hasPromo
    );
    errors.push(...extraErrs);
  }

  return { ok: errors.length === 0, errors, mate: chess.isCheckmate(), netGain };
}

let totalFailed = 0;
const seenPuzzleFens = new Map();
const seenLessonFens = new Map();

console.log("=== 1. AUDITING LESSONS (STRICT FIDE + MOVE-1 REFUTATION) ===");
for (const l of SEED_LESSONS) {
  for (const s of l.steps) {
    const norm = s.fen.split(" ").slice(0, 2).join(" ");
    seenLessonFens.set(norm, `${l.id}/${s.id}`);
    const isPositionalRuleStep =
      ["lesson-opening-principles", "lesson-pawn-endgame"].includes(l.id) ||
      s.id === "sf-2" ||
      s.goalType === "positional";
    const res = checkItem(`${l.id}/${s.id}`, s.fen, s.solutionMoves || [], {
      arrows: s.arrows,
      highlights: s.highlights,
      orientation: s.type === "challenge" ? s.orientation : undefined,
      goalType: s.goalType,
      checkRefutation: s.type === "challenge" && !isPositionalRuleStep,
      expectForcedMateIn2: s.id === "rm-3",
    });
    if (!res.ok) {
      totalFailed++;
      console.error(`FAIL LESSON ${l.id}/${s.id}: ${res.errors.join(", ")}`);
    }
  }
}

console.log("\n=== 2. AUDITING PUZZLES (STRICT FIDE + COOKS + THEME + TEXT) ===");
for (const p of SEED_PUZZLES) {
  const res = checkItem(p.id, p.fen, p.moves, {
    orientation: p.orientation,
    goalType: p.goalType,
    expectMate: p.theme === "mateIn1" || p.theme === "mateIn2" || p.theme === "smotheredMate",
    expectForcedMateIn2: p.theme === "mateIn2",
    checkRefutation: true,
    acceptedAltMoves: p.acceptedAltMoves,
    puzzleObj: p,
  });
  const norm = p.fen.split(" ").slice(0, 2).join(" ");
  if (seenPuzzleFens.has(norm)) {
    res.ok = false;
    res.errors.push(`DUP_PUZZLE_WITH_${seenPuzzleFens.get(norm)}`);
  } else {
    seenPuzzleFens.set(norm, p.id);
  }
  if (seenLessonFens.has(norm)) {
    res.ok = false;
    res.errors.push(`DUP_LESSON_${seenLessonFens.get(norm)}`);
  }

  if (!res.ok) {
    totalFailed++;
    console.error(`FAIL PUZZLE ${p.id} (${p.theme}): ${res.errors.join(", ")}`);
  } else {
    console.log(`OK   PUZZLE ${p.id.padEnd(7)} ${p.theme.padEnd(17)} mate=${String(res.mate).padEnd(5)} minGain=${res.netGain}`);
  }
}

console.log("\n=== 3. AUDITING DRILLS ===");
for (const d of SEED_DRILLS) {
  const res = checkItem(d.id, d.fen, [], { orientation: d.orientation });
  if (!res.ok) {
    totalFailed++;
    console.error(`FAIL DRILL ${d.id}: ${res.errors.join(", ")}`);
  }
}

console.log("\n=== 4. AUDITING CURATED CATALOG, LANDING, PLACEMENT & BOARD VISION ===");
const importSrc = fs.readFileSync(path.join(ROOT, "src/app/api/puzzles/import/route.ts"), "utf8");
for (const m of importSrc.matchAll(/title:\s*"([^"]+)"[\s\S]*?theme:\s*"([^"]+)"[\s\S]*?fen:\s*"([^"]+)"[\s\S]*?moves:\s*\[([^\]]+)\]/g)) {
  const [, title, theme, fen, movesStr] = m;
  const moves = [...movesStr.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  const res = checkItem(`CURATED:${title}`, fen, moves, {
    expectMate: theme === "mateIn1" || theme === "mateIn2",
    expectForcedMateIn2: theme === "mateIn2",
    checkRefutation: true,
  });
  if (!res.ok) {
    totalFailed++;
    console.error(`FAIL CURATED "${title}": ${res.errors.join(", ")}`);
  }
}

const landingSrc = fs.readFileSync(path.join(ROOT, "src/components/LandingMiniPuzzle.tsx"), "utf8");
const miniFen = landingSrc.match(/MINI_FEN\s*=\s*"([^"]+)"/)?.[1];
if (!miniFen || !checkItem("LANDING_MINI", miniFen, ["e1e8"], { orientation: "white", expectMate: true }).ok) {
  totalFailed++;
  console.error("FAIL LANDING_MINI");
}

const pqSrc = fs.readFileSync(path.join(ROOT, "src/components/PlacementQuizModal.tsx"), "utf8");
for (const m of pqSrc.matchAll(/id:\s*"([^"]+)"[\s\S]*?fen:\s*"([^"]+)",\s*\r?\n\s*expectedUci:\s*"([^"]+)"/g)) {
  const [, id, fen, expectedUci] = m;
  const res = checkItem(`PLACEMENT:${id}`, fen, [expectedUci], { orientation: "white", checkRefutation: true });
  if (!res.ok) {
    totalFailed++;
    console.error(`FAIL PLACEMENT ${id}: ${res.errors.join(", ")}`);
  }
}

const bvSrc = fs.readFileSync(path.join(ROOT, "src/components/BoardVisionView.tsx"), "utf8");
for (const m of bvSrc.matchAll(/fen:\s*"([^"]+)",\s*\r?\n\s*targetSan:\s*"([^"]+)",\s*\r?\n\s*orientation:\s*"([^"]+)"/g)) {
  const [, fen, targetSan, orientation] = m;
  const res = checkItem(`BV_SAN:${targetSan}`, fen, [], { orientation });
  if (!res.ok || !new Chess(fen).moves().includes(targetSan)) {
    totalFailed++;
    console.error(`FAIL BV_SAN ${targetSan}: ${res.errors.join(", ")}`);
  }
}
for (const m of bvSrc.matchAll(/kind:\s*"(hanging|safe_square)",\s*\r?\n\s*fen:\s*"([^"]+)",\s*\r?\n\s*orientation:\s*"([^"]+)"/g)) {
  const [, kind, fen, orientation] = m;
  const res = checkItem(`BV_PV:${kind}`, fen, [], { orientation });
  if (!res.ok) {
    totalFailed++;
    console.error(`FAIL BV_PV (${kind}): ${res.errors.join(", ")}`);
  }
}

console.log(`\nTOTAL FAILURES: ${totalFailed}`);
if (totalFailed > 0) process.exit(1);
