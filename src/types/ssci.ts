export type UserRole = "student" | "admin";

export type BoardTheme = "wood" | "green" | "blue";

export type PipoMood = "happy" | "thinking" | "alert" | "celebrate";

export interface BoardArrow {
  from: string;
  to: string;
  color?: "green" | "orange" | "red" | "blue" | "yellow";
}

export interface BoardHighlight {
  square: string;
  color: "green" | "yellow" | "red" | "blue";
}

export type LessonStepType = "explain" | "video" | "challenge";

export interface LessonStep {
  id: string;
  type: LessonStepType;
  title: string;
  instruction: string;
  fen: string;
  orientation?: "white" | "black";
  /** For challenge steps: sequence of UCI moves [playerMove1, opponentReply1, playerMove2, ...] */
  solutionMoves?: string[];
  /** Optional demo move shown automatically on explain step */
  demoMove?: string;
  arrows?: BoardArrow[];
  highlights?: BoardHighlight[];
  hintText?: string;
  successMessage?: string;
  wrongMoveMessage?: string;
  videoUrl?: string;
  /** Optional goal mode for automated FIDE/tactic auditor */
  goalType?: "win" | "equality" | "positional";
}

export type LessonTrack = "Pra-Pemula" | "Pemula" | "Taktik Dasar";

export interface Lesson {
  id: string;
  track: LessonTrack;
  unit: string;
  title: string;
  description: string;
  durationMinutes: number;
  xpReward: number;
  source: "ssci_seed" | "coach_custom";
  prerequisites?: string[];
  tags?: string[];
  steps: LessonStep[];
}

export type PuzzleTheme =
  | "mateIn1"
  | "mateIn2"
  | "fork"
  | "pin"
  | "skewer"
  | "hangingPiece"
  | "discoveredAttack"
  | "promotion"
  | "deflection"
  | "trappedPiece"
  | "doubleCheck"
  | "smotheredMate"
  | "zwischenzug"
  | "defensiveMove";

export const PUZZLE_THEME_LABELS: Record<PuzzleTheme, { id: string; en: string }> = {
  mateIn1: { id: "Skakmat 1 Langkah", en: "Mate in 1" },
  mateIn2: { id: "Skakmat 2 Langkah", en: "Mate in 2" },
  fork: { id: "Garpu", en: "Fork" },
  pin: { id: "Paku", en: "Pin" },
  skewer: { id: "Tusuk Sate", en: "Skewer" },
  hangingPiece: { id: "Buah Gantung", en: "Hanging Piece" },
  discoveredAttack: { id: "Serangan Terbuka", en: "Discovered Attack" },
  promotion: { id: "Promosi Pion", en: "Pawn Promotion" },
  deflection: { id: "Pengalihan & Beban Ganda", en: "Deflection / Overloading" },
  trappedPiece: { id: "Jebakan Buah", en: "Trapped Piece" },
  doubleCheck: { id: "Skak Ganda", en: "Double Check" },
  smotheredMate: { id: "Skakmat Klasik & Tercekik", en: "Classic / Smothered Mate" },
  zwischenzug: { id: "Langkah Antara", en: "Zwischenzug" },
  defensiveMove: { id: "Bertahan & Trik Pat", en: "Defense / Stalemate Save" },
};

export function createEmptyThemeStats(): Record<
  PuzzleTheme,
  { attempts: number; solved: number }
> {
  return {
    mateIn1: { attempts: 0, solved: 0 },
    mateIn2: { attempts: 0, solved: 0 },
    fork: { attempts: 0, solved: 0 },
    pin: { attempts: 0, solved: 0 },
    skewer: { attempts: 0, solved: 0 },
    hangingPiece: { attempts: 0, solved: 0 },
    discoveredAttack: { attempts: 0, solved: 0 },
    promotion: { attempts: 0, solved: 0 },
    deflection: { attempts: 0, solved: 0 },
    trappedPiece: { attempts: 0, solved: 0 },
    doubleCheck: { attempts: 0, solved: 0 },
    smotheredMate: { attempts: 0, solved: 0 },
    zwischenzug: { attempts: 0, solved: 0 },
    defensiveMove: { attempts: 0, solved: 0 },
  };
}

export interface TacticalPuzzle {
  id: string;
  title: string;
  source: "lichess_cc0" | "chesscom" | "ssci_custom";
  sourceId?: string;
  theme: PuzzleTheme;
  difficulty?: "Pemula" | "Dasar" | "Menengah" | "Mahir";
  rating: number;
  fen: string;
  /** UCI move sequence starting with player's move (e.g. ["d1h5", "g7g6", "h5e5"]) */
  moves: string[];
  /** Optional equally winning first-move UCI alternatives (e.g. ["c3b5"] for pzl-25) */
  acceptedAltMoves?: string[];
  /** Optional goal type: "equality" for defensive/stalemate saves */
  goalType?: "win" | "equality";
  orientation: "white" | "black";
  hint: string;
  explanation: string;
  status?: "draft" | "published" | "needs_review";
  editedByAdmin?: boolean;
  engineEvalCp?: number;
  isEngineVerified?: boolean;
}

export type BotAvatarKey =
  | "pipo"
  | "andrea"
  | "enigma"
  | "alexandra"
  | "anna"
  | "agadmator"
  | "gotham"
  | "irene"
  | "hikaru"
  | "magnus";

export type BotTier = "streamer" | "master" | "supergm";

export interface BotPersona {
  id: string;
  name: string;
  titleBadge: string;
  tier: BotTier;
  avatarKey: BotAvatarKey;
  countryCode?: string;
  playStyle: string;
  elo: number;
  tagline: string;
  levelLabel: string;
  accentColor: string;
  skillLevel: number;
  depth: number;
  blunderRate: number;
  greeting: string;
  winQuote?: string;
}

export type AttendanceStatus = "present" | "excused" | "absent" | "holiday";

export const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { label: string; sppDelta: 0 | -1; badgeText: string }
> = {
  present: { label: "Hadir", sppDelta: -1, badgeText: "Hadir (-1 SPP)" },
  excused: { label: "Izin", sppDelta: 0, badgeText: "Izin (0 SPP)" },
  absent: { label: "Alpa", sppDelta: -1, badgeText: "Alpa (-1 SPP)" },
  holiday: { label: "Libur", sppDelta: 0, badgeText: "Diliburkan (SPP Utuh)" },
};

/** Versi aman untuk Siswa & Rapor Orang Tua (TANPA instructorName / recordedBy) */
export interface PublicAttendanceRecord {
  id: string;
  classId: string;
  studentId: string;
  sessionDate: string;
  status: AttendanceStatus;
  sppDeducted: 0 | 1;
  note: string;
  updatedAt: string;
  voidedAt?: string | null;
  voidedBy?: string | null;
}

/** Versi lengkap khusus Admin & Owner (memuat siapa pengajar hari itu) */
export interface AttendanceRecord extends PublicAttendanceRecord {
  instructorName: string;
  recordedBy: string;
}

export interface SppLedgerEntry {
  id: string;
  studentId: string;
  deltaSessions: number;
  amountIdr?: number | null;
  paymentDate: string;
  note: string;
  recordedBy?: string;
  createdAt: string;
  voidedAt?: string | null;
  voidedBy?: string | null;
}

export interface StudentSppSummary {
  studentId: string;
  totalPurchasedSessions: number;
  usedPresentSessions: number;
  usedAbsentSessions: number;
  excusedSessions: number;
  holidaySessions: number;
  totalDeductedSessions: number;
  remainingSessions: number;
  quotaState: "ok" | "low" | "empty" | "arrears";
  lastAttendanceDate: string | null;
  lastAttendanceStatus: AttendanceStatus | null;
  lastTopUpDate: string | null;
}

export interface InstructorSessionSummary {
  instructorName: string;
  totalSessions: number;
  holidaySessions: number;
  activeSessions: number;
  dates: string[];
  classIds: string[];
}

export interface PracticeDrill {
  id: string;
  title: string;
  category: "Skakmat Dasar" | "Endgame" | "Pembukaan" | "Taktik";
  description: string;
  fen: string;
  orientation: "white" | "black";
  goalText: string;
  recommendedBotId: string;
  xpReward: number;
}

export type MoveClassification =
  | "Langkah Terbaik"
  | "Langkah Bagus"
  | "Kurang Tepat"
  | "Kesalahan"
  | "Blunder";

export interface MoveAnalysis {
  moveSan: string;
  moveUci: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  deltaCp: number;
  classification: MoveClassification;
  bestMoveSan: string;
  bestMoveUci: string;
  pvSan: string[];
  facts: string[];
}

export interface Assignment {
  id: string;
  classId: string;
  title: string;
  coachName: string;
  dueDate: string;
  lessonId?: string;
  puzzleTheme?: PuzzleTheme;
  puzzleTargetCount: number;
  drillId?: string;
  /** PRD v3 Smart Assignment targets */
  srsTargetCount?: number;
  retryBlunderTarget?: number;
  visionMinScore?: number;
  xpBonus: number;
  createdAt: string;
}

export type GameMoveClassification =
  | "brilliant"
  | "best"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "blunder";

export const GAME_MOVE_CLASS_META: Record<
  GameMoveClassification,
  { label: string; short: string; color: string; bg: string }
> = {
  brilliant: {
    label: "Brilian",
    short: "!!",
    color: "#0e7490",
    bg: "#ecfeff",
  },
  best: {
    label: "Terbaik",
    short: "★",
    color: "#15803d",
    bg: "#f0fdf4",
  },
  good: {
    label: "Bagus",
    short: "✓",
    color: "#4d7c0f",
    bg: "#f7fee7",
  },
  inaccuracy: {
    label: "Kurang Tepat",
    short: "?!",
    color: "#a16207",
    bg: "#fefce8",
  },
  mistake: {
    label: "Kesalahan",
    short: "?",
    color: "#c2410c",
    bg: "#fff7ed",
  },
  blunder: {
    label: "Blunder",
    short: "??",
    color: "#be123c",
    bg: "#fff1f2",
  },
};

export interface GameReviewPly {
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  fenBefore: string;
  fenAfter: string;
  movePlayedUci: string;
  movePlayedSan: string;
  bestMoveUci: string;
  bestMoveSan: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  cpl: number;
  classification: GameMoveClassification;
  retrySolved?: boolean;
  aiNote?: string;
}

export interface AnalyzedGameRecord {
  id: string;
  studentId: string;
  source: "bot" | "pgn_import";
  opponentName: string;
  botLevel?: number;
  playerColor: "white" | "black";
  result: "win" | "loss" | "draw";
  pgn: string;
  accuracyWhite: number;
  accuracyBlack: number;
  playerAccuracy: number;
  blunderCount: number;
  mistakeCount: number;
  inaccuracyCount: number;
  brilliantCount: number;
  bestCount: number;
  plies: GameReviewPly[];
  createdAt: string;
}

export interface SrsCard {
  id: string;
  studentId: string;
  sourceType: "curriculum_puzzle" | "game_blunder";
  sourceId?: string;
  sourceLabel: string;
  theme: PuzzleTheme | "blunder";
  fen: string;
  solutionMoves: string[];
  orientation: "white" | "black";
  hint: string;
  explanation: string;
  stage: 1 | 2 | 3 | 4;
  cleanStreak: number;
  status: "learning" | "mastered";
  nextReviewAt: string;
  lastReviewedAt?: string;
  createdAt: string;
}

export type VisionMode = "coord_sprint" | "fide_san" | "piece_vision";

export interface VisionSessionRecord {
  id: string;
  studentId: string;
  mode: VisionMode;
  durationSec: number;
  orientation: "white" | "black" | "random";
  hideLabels: boolean;
  score: number;
  attempts: number;
  accuracyPct: number;
  createdAt: string;
}

export interface CoachRadarStudentSummary {
  studentId: string;
  name: string;
  classId: string;
  avgGameAccuracy: number | null;
  gamesAnalyzed: number;
  totalBlunders: number;
  retriesSolved: number;
  srsDueCount: number;
  srsMasteredCount: number;
  srsTotalCount: number;
  visionCoordBest: number;
  visionSanAccuracy: number | null;
  visionPieceBest: number;
  weakestTheme: { theme: PuzzleTheme; acc: number } | null;
  recentGames: Pick<
    AnalyzedGameRecord,
    "id" | "opponentName" | "playerColor" | "result" | "playerAccuracy" | "blunderCount" | "createdAt"
  >[];
}

export interface AiCacheStats {
  storageMode: "postgresql" | "local-server-json";
  totalEntries: number;
  totalHits: number;
  estimatedSavedCalls: number;
  recentEntries: {
    cacheKey: string;
    contextType: string;
    fen: string;
    moveUci: string;
    hitCount: number;
    lastUsedAt: string;
  }[];
}

export interface BadgeDef {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export interface StudentRecord {
  id: string;
  username: string;
  name: string;
  age: number;
  classId: string;
  xp: number;
  weeklyXp: number;
  streak: number;
  longestStreak?: number;
  streakFreezeLeft: number;
  puzzleRating: number;
  lastActive: string;
  /** Real ISO date in Asia/Jakarta (YYYY-MM-DD) for deterministic streak calculation */
  lastActiveDate?: string;
  completedLessons: Record<string, { stars: number; completedAt: string }>;
  solvedPuzzleIds: string[];
  puzzleStars?: Record<string, number>;
  completedDrillIds: string[];
  /** Separate free sparring win counts per botId so completedDrillIds isn't inflated */
  sparringWins?: Record<string, number>;
  placementDone?: boolean;
  puzzleRushBest?: number;
  themeStats: Record<PuzzleTheme, { attempts: number; solved: number }>;
  assignmentProgress: Record<
    string,
    {
      lessonDone: boolean;
      puzzlesDone: number;
      /** Track unique puzzle IDs counted toward this assignment */
      solvedPuzzleIds?: string[];
      drillDone: boolean;
      srsDone?: number;
      retryBlundersDone?: number;
      visionBestScore?: number;
      completed: boolean;
    }
  >;
  earnedBadgeIds: string[];
  aiCoachQuotaUsedToday: number;
  aiCoachDailyLimit: number;
}

export interface ClassRoom {
  id: string;
  name: string;
  schedule: string;
  level: string;
  coachName: string;
}

export interface CoachProfile {
  id: string;
  name: string;
  title?: string;
  specialty?: string;
  phone?: string;
}

export interface SsciTitle {
  name: string;
  minXp: number;
  nextXp: number | null;
}

export const SSCI_TITLES: SsciTitle[] = [
  { name: "Pion Muda", minXp: 0, nextXp: 250 },
  { name: "Kuda Lincah", minXp: 250, nextXp: 600 },
  { name: "Gajah Cerdik", minXp: 600, nextXp: 1100 },
  { name: "Benteng Tangguh", minXp: 1100, nextXp: 1800 },
  { name: "Menteri Handal", minXp: 1800, nextXp: 2800 },
  { name: "Master SSCI", minXp: 2800, nextXp: null },
];

export function getSsciTitle(xp: number): SsciTitle {
  for (let i = SSCI_TITLES.length - 1; i >= 0; i--) {
    if (xp >= SSCI_TITLES[i].minXp) return SSCI_TITLES[i];
  }
  return SSCI_TITLES[0];
}
