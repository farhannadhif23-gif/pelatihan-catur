import { Chess } from "chess.js";

/**
 * One Chess instance that stays in lock-step with a SAN history.
 * Extending the history plays only the new moves; undoing rebuilds from the start.
 */
export function createRollingChess(startFen: string) {
  let chess = new Chess(startFen);
  let applied: string[] = [];

  const rebuild = (sans: readonly string[]) => {
    chess = new Chess(startFen);
    applied = [];
    for (const san of sans) {
      try {
        chess.move(san);
        applied.push(san);
      } catch {
        break;
      }
    }
  };

  return {
    get chess() {
      return chess;
    },
    get appliedCount() {
      return applied.length;
    },
    sync(sans: readonly string[]) {
      const isPrefix =
        sans.length >= applied.length &&
        applied.every((san, index) => san === sans[index]);
      if (!isPrefix) {
        rebuild(sans);
        return chess;
      }
      for (let i = applied.length; i < sans.length; i++) {
        try {
          chess.move(sans[i]!);
          applied.push(sans[i]!);
        } catch {
          break;
        }
      }
      return chess;
    },
  };
}
