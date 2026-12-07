"use client";

type SoundKind = "move" | "capture" | "check" | "correct" | "wrong" | "victory";

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioContextCtor) {
      audioCtx = new AudioContextCtor();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  endFreq?: number
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playChessSound(kind: SoundKind, muted = false) {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;

  switch (kind) {
    case "move":
      playTone(ctx, 210, 0, 0.07, "triangle", 0.18, 120);
      break;
    case "capture":
      playTone(ctx, 320, 0, 0.09, "sawtooth", 0.14, 95);
      playTone(ctx, 180, 0.02, 0.07, "triangle", 0.15, 80);
      break;
    case "check":
      playTone(ctx, 520, 0, 0.12, "sine", 0.16, 440);
      playTone(ctx, 680, 0.08, 0.14, "sine", 0.14);
      break;
    case "correct":
      playTone(ctx, 523.25, 0, 0.11, "sine", 0.15);
      playTone(ctx, 659.25, 0.09, 0.14, "sine", 0.16);
      playTone(ctx, 783.99, 0.18, 0.18, "sine", 0.16);
      break;
    case "wrong":
      playTone(ctx, 210, 0, 0.14, "sawtooth", 0.1, 140);
      break;
    case "victory":
      playTone(ctx, 523.25, 0, 0.12, "triangle", 0.17);
      playTone(ctx, 659.25, 0.1, 0.12, "triangle", 0.17);
      playTone(ctx, 783.99, 0.2, 0.14, "triangle", 0.18);
      playTone(ctx, 1046.5, 0.32, 0.3, "triangle", 0.2);
      break;
  }
}
