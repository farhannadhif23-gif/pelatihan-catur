export function landingCanvasDpr(
  devicePixelRatio: number,
  isMobile: boolean,
  reducedMotion: boolean
): number {
  if (reducedMotion) return 1;
  const cap = isMobile ? 1.25 : 1.5;
  const raw = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(raw, cap);
}

export function landingLoopTailMs(reducedMotion: boolean): number {
  return reducedMotion ? 0 : 400;
}

export function shouldDeferLanding3d(opts: {
  saveData: boolean;
  stageNearViewport: boolean;
}): boolean {
  if (opts.stageNearViewport) return false;
  return true;
}
