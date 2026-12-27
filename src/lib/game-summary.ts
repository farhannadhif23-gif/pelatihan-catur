import type { AnalyzedGameRecord } from "@/types/ssci";

export type AnalyzedGameSummary = Omit<AnalyzedGameRecord, "plies"> & {
  plyCount: number;
  retriesSolved: number;
};

export function summarizeGame(game: AnalyzedGameRecord): AnalyzedGameSummary {
  const { plies, ...rest } = game;
  return {
    ...rest,
    plyCount: plies.length,
    retriesSolved: plies.filter((ply) => ply.retrySolved).length,
  };
}
