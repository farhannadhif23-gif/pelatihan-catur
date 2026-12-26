"use client";

/**
 * Thin compatibility wrapper unified onto `@/lib/audio-manager`
 * so the entire app shares ONE Web AudioContext and consistent SFX palette.
 */
import { playChessSfx, type SfxKind } from "@/lib/audio-manager";

type SoundKind = "move" | "capture" | "check" | "correct" | "wrong" | "victory";

const MAP: Record<SoundKind, SfxKind> = {
  move: "move",
  capture: "capture",
  check: "check",
  correct: "success",
  wrong: "error",
  victory: "brilliant",
};

export function playChessSound(kind: SoundKind, muted = false) {
  playChessSfx(MAP[kind], muted);
}
