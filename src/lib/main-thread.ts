/**
 * Primitives that keep long or periodic work from blocking the main thread:
 * cooperative yielding, a clock that pauses on hidden pages, and cancellable timeouts.
 * No React and no DOM at import time, so they run under node-env tests.
 */

const nowMs = (): number =>
  typeof performance !== "undefined" ? performance.now() : Date.now();

/** Resolves on a fresh macrotask, letting a pending render or input event run first. */
export function yieldToMacrotask(): Promise<void> {
  return new Promise((resolve) => {
    // MessageChannel is neither clamped to 4 ms like nested timers nor throttled in background tabs.
    if (typeof MessageChannel === "undefined") {
      setTimeout(resolve, 0);
      return;
    }
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });
}

export interface SliceOptions {
  /** Main-thread time allowed per slice before the next yield. */
  budgetMs?: number;
  /** Aborting stops before the next step and resolves `null` instead of a value. */
  signal?: AbortSignal;
  now?: () => number;
  yieldFn?: () => Promise<void>;
}

/**
 * Runs a stepping generator in bounded slices. A slice ends once `budgetMs` is used, so
 * one task never costs more than the budget plus a single step of the generator.
 * Resolves `null` (and stops stepping) when `signal` is already or later aborted.
 */
export async function drainInSlices<T>(
  steps: Generator<void, T>,
  opts: SliceOptions = {}
): Promise<T | null> {
  if (opts.signal?.aborted) return null;
  const budgetMs = opts.budgetMs ?? 8;
  const now = opts.now ?? nowMs;
  const yieldFn = opts.yieldFn ?? yieldToMacrotask;

  // Give the UI a chance to paint its pending state before any work starts.
  await yieldFn();
  let deadline = now() + budgetMs;
  while (true) {
    if (opts.signal?.aborted) return null;
    const step = steps.next();
    if (step.done) return step.value;
    if (now() >= deadline) {
      await yieldFn();
      deadline = now() + budgetMs;
    }
  }
}

export interface PausableClock {
  /** Starts (or restarts) ticking; while the page is hidden the start is deferred. */
  start(): void;
  stop(): void;
  /** Call from a `visibilitychange` listener: pauses while hidden, resumes when visible. */
  syncVisibility(): void;
}

/**
 * A fixed-interval clock whose handle is always tracked. It pauses while the page is
 * hidden because background tabs throttle intervals anyway, which would drift the clock.
 */
export function createPausableClock(
  onTick: () => void,
  opts: { intervalMs?: number; isHidden?: () => boolean } = {}
): PausableClock {
  const intervalMs = opts.intervalMs ?? 1000;
  const isHidden =
    opts.isHidden ??
    (() => typeof document !== "undefined" && document.hidden);
  let handle: ReturnType<typeof setInterval> | null = null;
  let wanted = false;

  const clear = () => {
    if (handle !== null) {
      clearInterval(handle);
      handle = null;
    }
  };
  const begin = () => {
    clear();
    handle = setInterval(() => onTick(), intervalMs);
  };

  return {
    start() {
      wanted = true;
      if (!isHidden()) begin();
    },
    stop() {
      wanted = false;
      clear();
    },
    syncVisibility() {
      if (wanted && !isHidden()) {
        if (handle === null) begin();
      } else {
        clear();
      }
    },
  };
}

export interface TimeoutTracker {
  /** setTimeout whose handle is tracked until it fires, so unmount can cancel it. */
  set(callback: () => void, delayMs: number): void;
  /** Cancels every pending callback; call on unmount. */
  clearAll(): void;
  readonly pendingCount: number;
}

export function createTimeoutTracker(): TimeoutTracker {
  const pending = new Set<ReturnType<typeof setTimeout>>();
  return {
    set(callback, delayMs) {
      const id = setTimeout(() => {
        pending.delete(id);
        callback();
      }, delayMs);
      pending.add(id);
    },
    clearAll() {
      for (const id of pending) clearTimeout(id);
      pending.clear();
    },
    get pendingCount() {
      return pending.size;
    },
  };
}
