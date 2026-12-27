const BLOCKED_TAGS = new Set(["SELECT", "BUTTON", "INPUT", "TEXTAREA"]);

export function shouldHandleGameReviewArrow(opts: {
  active: boolean;
  key: string;
  targetTag: string | null | undefined;
  dialogOpen: boolean;
}): boolean {
  if (!opts.active || opts.dialogOpen) return false;
  if (opts.key !== "ArrowLeft" && opts.key !== "ArrowRight") return false;
  const tag = (opts.targetTag ?? "").toUpperCase();
  if (BLOCKED_TAGS.has(tag)) return false;
  return true;
}
