import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";
import { Chess } from "chess.js";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");

let passed = 0;
let failed = 0;
const failures = [];

function assert(cond, label, detail = "") {
  if (cond) {
    passed++;
  } else {
    failed++;
    failures.push(detail ? `${label}: ${detail}` : label);
    console.error(`  FAIL: ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function loadTsModule(relPath, customMocks = {}) {
  const fullPath = path.join(ROOT, relPath);
  const src = fs.readFileSync(fullPath, "utf8");
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const localRequire = (id) => {
    if (id in customMocks) return customMocks[id];
    if (id === "chess.js") return { Chess };
    return require(id);
  };
  const fn = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`,
    { filename: fullPath }
  ).runInThisContext();
  fn(mod.exports, localRequire, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

function walkFiles(dir, exts = [".ts", ".tsx"]) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      out.push(full);
    }
  }
  return out;
}

console.log("=== SSCI Learn v4 Verification Suite ===\n");

// 1. Unit tests on actual src/lib/security.ts
console.log("1. Testing src/lib/security.ts...");
const sec = loadTsModule("src/lib/security.ts");

assert(sec.sanitizeCsvCell("=CMD|' /C calc'!A0").startsWith("\"'="), "CSV formula '=' neutralized");
assert(sec.sanitizeCsvCell("+1+1").startsWith("\"'+"), "CSV formula '+' neutralized");
assert(sec.sanitizeCsvCell("-2+3").startsWith("\"'-"), "CSV formula '-' neutralized");
assert(sec.sanitizeCsvCell("@SUM(A1:A2)").startsWith("\"'@"), "CSV formula '@' neutralized");
assert(sec.sanitizeCsvCell('Aira "Queen"').includes('""Queen""'), "CSV quotes escaped");

assert(
  sec.normalizeSafeVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ") ===
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
  "YouTube watch URL converted to youtube-nocookie embed"
);
assert(
  sec.normalizeSafeVideoUrl("https://youtu.be/dQw4w9WgXcQ") ===
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
  "youtu.be short URL converted to youtube-nocookie embed"
);
assert(
  sec.normalizeSafeVideoUrl("https://vimeo.com/123456789") ===
    "https://player.vimeo.com/video/123456789",
  "Vimeo URL converted to player embed"
);
assert(
  sec.normalizeSafeVideoUrl("javascript:alert(1)") === null,
  "javascript: URL rejected"
);
assert(
  sec.normalizeSafeVideoUrl("https://evil.example.com/embed/abc") === null,
  "Untrusted video domain rejected"
);

assert(sec.isValidLichessPuzzleId("00sHx") === true, "Valid Lichess ID accepted");
assert(sec.isValidLichessPuzzleId("../etc/passwd") === false, "Path traversal Lichess ID rejected");

// Streak transitions
const sSame = sec.computeUpdatedStreak({
  currentStreak: 5,
  streakFreezeLeft: 2,
  lastActiveDate: "2026-12-07",
  todayIso: "2026-12-07",
});
assert(sSame.streak === 5 && sSame.streakFreezeLeft === 2 && sSame.freezeUsed === false, "Same-day streak unchanged");

const sNext = sec.computeUpdatedStreak({
  currentStreak: 5,
  streakFreezeLeft: 2,
  lastActiveDate: "2026-12-06",
  todayIso: "2026-12-07",
});
assert(sNext.streak === 6 && sNext.freezeUsed === false, "Consecutive-day streak increments");

const sFreeze = sec.computeUpdatedStreak({
  currentStreak: 5,
  streakFreezeLeft: 2,
  lastActiveDate: "2026-12-05",
  todayIso: "2026-12-07",
});
assert(
  sFreeze.streak === 6 && sFreeze.streakFreezeLeft === 1 && sFreeze.freezeUsed === true,
  "2-day gap consumes 1 streak freeze and preserves streak"
);

const sResetNoFreeze = sec.computeUpdatedStreak({
  currentStreak: 5,
  streakFreezeLeft: 0,
  lastActiveDate: "2026-12-05",
  todayIso: "2026-12-07",
});
assert(
  sResetNoFreeze.streak === 1 && sResetNoFreeze.freezeUsed === false,
  "2-day gap without freeze resets streak to 1"
);

const sReset3Days = sec.computeUpdatedStreak({
  currentStreak: 5,
  streakFreezeLeft: 2,
  lastActiveDate: "2026-12-04",
  todayIso: "2026-12-07",
});
assert(
  sReset3Days.streak === 1 && sReset3Days.streakFreezeLeft === 2 && sReset3Days.freezeUsed === false,
  "3-day gap resets streak to 1 without wasting freeze"
);

// 2. Unit test Brilliant Sacrifice classification in src/lib/game-analyzer.ts
console.log("2. Testing src/lib/game-analyzer.ts brilliant sacrifice detection...");
const analyzer = loadTsModule("src/lib/game-analyzer.ts", {
  "@/lib/stockfish-client": { evaluateBatchWithStockfish: async () => [] },
  "@/types/ssci": {},
});

// Position from df-3 / classic sacrifice: White plays 1.Bxf7+! (Bishop on c4 takes f7, defended by Ke8)
// Wait: let's test an offered Queen sacrifice: White plays Qxf7+ where King can recapture, or Rook sac Rxe8+
const sacFenBefore = "r3k2r/ppp2ppp/8/8/2B5/8/PPP2PPP/4R1K1 w kq - 0 1";
const cSac = new Chess(sacFenBefore);
cSac.move({ from: "c4", to: "f7" }); // Bxf7+ (White takes pawn +100, exposes Bishop 300 on f7 attacked by Ke8 -> net offered >= 200cp!)
const offeredCp = analyzer.computeOfferedSacrificeCp(sacFenBefore, cSac.fen(), "w");
assert(
  offeredCp >= 200,
  `computeOfferedSacrificeCp detects Bishop sacrifice on f7 (got ${offeredCp}cp)`
);

const brilliantClass = analyzer.classifyPly({
  cpl: 0,
  isEngineBest: true,
  evalBeforeForMover: 150,
  evalAfterForMover: 420,
  offeredSacrificeCp: offeredCp,
});
assert(
  brilliantClass === "brilliant",
  `classifyPly returns 'brilliant' for winning sacrifice (got ${brilliantClass})`
);

const pgnWithFen = analyzer.validateAndParsePgn(
  `[SetUp "1"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"]\n\n1. Re8# 1-0`
);
assert(
  pgnWithFen.valid && pgnWithFen.startFen.startsWith("6k1/5ppp/"),
  "validateAndParsePgn preserves custom [FEN] header"
);

// 3. Static UI, Unslop, Accessibility & Security Hygiene Scan across all src/ files
console.log("3. Running static UI / Unslop / A11y / Security scans...");
const allFiles = walkFiles(SRC_DIR);

let sparklesCount = 0;
let uppercaseTrackingCount = 0;
let transitionAllCount = 0;
let lowContrastRoseCount = 0;
let focusOutlineNoneCount = 0;
let unlabeledLabelCount = 0;
let illegalMicroTextCount = 0;

for (const file of allFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const content = fs.readFileSync(file, "utf8");
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const ln = idx + 1;
    if (/\bSparkles\b/.test(line)) {
      sparklesCount++;
      failures.push(`Sparkles found at ${rel}:${ln}`);
    }
    if (/uppercase/.test(line) && /tracking-/.test(line)) {
      uppercaseTrackingCount++;
      failures.push(`uppercase + tracking-* found at ${rel}:${ln}`);
    }
    if (/\btransition-all\b/.test(line)) {
      transitionAllCount++;
      failures.push(`transition-all found at ${rel}:${ln}`);
    }
    if (/#dc6b74/i.test(line) && !rel.endsWith("PipoMascot.tsx")) {
      lowContrastRoseCount++;
      failures.push(`#DC6B74 found outside PipoMascot at ${rel}:${ln}`);
    }
    if (/\bfocus:outline-none\b/.test(line)) {
      focusOutlineNoneCount++;
      failures.push(`focus:outline-none found at ${rel}:${ln}`);
    }
    if (/text-\[(9|10|11)px\]/.test(line)) {
      const allowedCoord =
        rel.endsWith("ChessBoard.tsx") ||
        (rel.endsWith("AdminPuzzleBuilder.tsx") &&
          /pointer-events-none/.test(line));
      if (!allowedCoord) {
        illegalMicroTextCount++;
        failures.push(`Sub-12px micro-text found at ${rel}:${ln}: ${line.trim()}`);
      }
    }
  });

  // Check multi-line <label ...> tags all have htmlFor
  const labelRegex = /<label\b([\s\S]*?)>/g;
  let m;
  while ((m = labelRegex.exec(content)) !== null) {
    if (!/\bhtmlFor\s*=/.test(m[1])) {
      const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
      unlabeledLabelCount++;
      failures.push(`Unlabeled <label> (missing htmlFor) at ${rel}:${lineNo}`);
    }
  }
}

assert(sparklesCount === 0, `Zero Sparkles icons across src/ (found ${sparklesCount})`);
assert(uppercaseTrackingCount === 0, `Zero uppercase tracking-* across src/ (found ${uppercaseTrackingCount})`);
assert(transitionAllCount === 0, `Zero transition-all across src/ (found ${transitionAllCount})`);
assert(lowContrastRoseCount === 0, `Zero #DC6B74 outside PipoMascot (found ${lowContrastRoseCount})`);
assert(focusOutlineNoneCount === 0, `Zero focus:outline-none across src/ (found ${focusOutlineNoneCount})`);
assert(unlabeledLabelCount === 0, `Zero <label> without htmlFor across src/ (found ${unlabeledLabelCount})`);
assert(illegalMicroTextCount === 0, `Zero sub-12px text outside board coords/eval bar (found ${illegalMicroTextCount})`);

// LoginForm plaintext password check
const loginFormSrc = fs.readFileSync(
  path.join(ROOT, "src/components/LoginForm.tsx"),
  "utf8"
);
assert(
  !/admin123|dimas123|ssci2026|catur123/.test(loginFormSrc),
  "LoginForm.tsx contains zero plaintext demo passwords"
);

// Next config security headers check
const nextConfigSrc = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
const middlewareSrc = fs.readFileSync(path.join(ROOT, "src/middleware.ts"), "utf8");
const cspSrc = fs.readFileSync(path.join(ROOT, "src/lib/csp.ts"), "utf8");
assert(
  middlewareSrc.includes("Content-Security-Policy") &&
    cspSrc.includes("nonce-") &&
    !/script-src[^\n]*unsafe-inline/.test(cspSrc) &&
    nextConfigSrc.includes("X-Frame-Options") &&
    nextConfigSrc.includes("X-Content-Type-Options"),
  "middleware sets nonce CSP; next.config.ts keeps X-Frame-Options and X-Content-Type-Options"
);

// Production fail-fast secret check
const authSrc = fs.readFileSync(path.join(ROOT, "src/lib/auth.ts"), "utf8");
assert(
  authSrc.includes('NODE_ENV === "production"') &&
    authSrc.includes("SESSION_SECRET"),
  "auth.ts enforces SESSION_SECRET in production"
);

// Eval bar orientation check
const boardSrc = fs.readFileSync(
  path.join(ROOT, "src/components/ChessBoard.tsx"),
  "utf8"
);
assert(
  boardSrc.includes('orientation === "black"') &&
    boardSrc.includes("topIsWhite") &&
    boardSrc.includes("topHeightPct"),
  "ChessBoard.tsx aligns Eval Bar with black/white orientation"
);

console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
if (failed > 0) {
  console.error("\nDetailed failures:");
  for (const f of failures) console.error(" -", f);
  process.exit(1);
}
process.exit(0);
