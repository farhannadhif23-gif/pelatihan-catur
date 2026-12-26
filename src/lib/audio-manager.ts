"use client";

/**
 * SSCI Learn v3 — Unified Web Audio SFX + Indonesian Speech Synthesis (TTS)
 * Zero external audio assets required; gracefully degrades if browser lacks id-ID voice.
 */

export type SfxKind =
  | "move"
  | "capture"
  | "check"
  | "brilliant"
  | "blunder"
  | "success"
  | "error"
  | "tick";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = "sine",
  gainPeak = 0.12,
  delayMs = 0
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + delayMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

export function playChessSfx(kind: SfxKind, muted = false) {
  if (muted || typeof window === "undefined") return;
  try {
    switch (kind) {
      case "move":
        playTone(320, 65, "triangle", 0.09);
        break;
      case "capture":
        playTone(220, 85, "sawtooth", 0.1);
        playTone(155, 65, "triangle", 0.08, 35);
        break;
      case "check":
        playTone(580, 90, "square", 0.08);
        playTone(760, 110, "square", 0.07, 70);
        break;
      case "brilliant":
      case "success":
        playTone(523.25, 110, "sine", 0.11, 0);
        playTone(659.25, 110, "sine", 0.11, 85);
        playTone(783.99, 180, "sine", 0.12, 170);
        break;
      case "blunder":
      case "error":
        playTone(260, 140, "sawtooth", 0.09, 0);
        playTone(185, 220, "sawtooth", 0.09, 110);
        break;
      case "tick":
        playTone(680, 35, "sine", 0.05);
        break;
    }
  } catch {
    // Ignore audio context errors on restricted devices
  }
}

const FILE_SPEECH_ID: Record<string, string> = {
  a: "a",
  b: "be",
  c: "ce",
  d: "de",
  e: "e",
  f: "ef",
  g: "ge",
  h: "ha",
};

const RANK_SPEECH_ID: Record<string, string> = {
  "1": "satu",
  "2": "dua",
  "3": "tiga",
  "4": "empat",
  "5": "lima",
  "6": "enam",
  "7": "tujuh",
  "8": "delapan",
};

export function formatSquareForSpeechId(square: string): string {
  const f = square[0]?.toLowerCase() ?? "";
  const r = square[1] ?? "";
  return `${FILE_SPEECH_ID[f] ?? f} ${RANK_SPEECH_ID[r] ?? r}`;
}

export function isTtsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function stopSpeaking() {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakIndonesian(
  text: string,
  options: { muted?: boolean; rate?: number; cancelPrevious?: boolean } = {}
) {
  if (options.muted || !text.trim() || !isTtsSupported()) return;
  try {
    if (options.cancelPrevious !== false) {
      window.speechSynthesis.cancel();
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "id-ID";
    utter.rate = options.rate ?? 1.02;
    utter.pitch = 1.05;

    const voices = window.speechSynthesis.getVoices();
    const idVoice = voices.find((v) =>
      v.lang.toLowerCase().startsWith("id")
    );
    if (idVoice) {
      utter.voice = idVoice;
    }

    window.speechSynthesis.speak(utter);
  } catch {
    // Graceful silent fallback when TTS unavailable
  }
}
