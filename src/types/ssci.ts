export type UserRole = "student" | "coach";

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
}

export interface Lesson {
  id: string;
  track: "Pemula" | "Taktik Dasar" | "Endgame & Strategi";
  unit: string;
  title: string;
  description: string;
  durationMinutes: number;
  xpReward: number;
  source: "ssci_seed" | "coach_custom";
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
  | "promotion";

export const PUZZLE_THEME_LABELS: Record<PuzzleTheme, { id: string; en: string }> = {
  mateIn1: { id: "Skakmat 1 Langkah", en: "Mate in 1" },
  mateIn2: { id: "Skakmat 2 Langkah", en: "Mate in 2" },
  fork: { id: "Garpu", en: "Fork" },
  pin: { id: "Paku", en: "Pin" },
  skewer: { id: "Tusuk Sate", en: "Skewer" },
  hangingPiece: { id: "Buah Gantung", en: "Hanging Piece" },
  discoveredAttack: { id: "Serangan Terbuka", en: "Discovered Attack" },
  promotion: { id: "Promosi Pion", en: "Pawn Promotion" },
};

export interface TacticalPuzzle {
  id: string;
  title: string;
  source: "lichess_cc0" | "ssci_custom";
  theme: PuzzleTheme;
  rating: number;
  fen: string;
  /** UCI move sequence starting with player's move (e.g. ["d1h5", "g7g6", "h5e5"]) */
  moves: string[];
  orientation: "white" | "black";
  hint: string;
  explanation: string;
}

export interface BotPersona {
  id: string;
  name: string;
  elo: number;
  tagline: string;
  levelLabel: string;
  accentColor: string;
  depth: number;
  blunderRate: number;
  greeting: string;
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
  xpBonus: number;
  createdAt: string;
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
  streakFreezeLeft: number;
  puzzleRating: number;
  lastActive: string;
  completedLessons: Record<string, { stars: number; completedAt: string }>;
  solvedPuzzleIds: string[];
  completedDrillIds: string[];
  themeStats: Record<PuzzleTheme, { attempts: number; solved: number }>;
  assignmentProgress: Record<
    string,
    {
      lessonDone: boolean;
      puzzlesDone: number;
      drillDone: boolean;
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
