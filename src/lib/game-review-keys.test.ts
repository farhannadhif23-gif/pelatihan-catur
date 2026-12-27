import { describe, expect, it } from "vitest";
import { shouldHandleGameReviewArrow } from "./game-review-keys";

describe("shouldHandleGameReviewArrow", () => {
  it("handles arrows when the review view is active and focus is on the page", () => {
    expect(
      shouldHandleGameReviewArrow({
        active: true,
        key: "ArrowLeft",
        targetTag: "DIV",
        dialogOpen: false,
      })
    ).toBe(true);
  });

  it("ignores arrows when the review view is hidden", () => {
    expect(
      shouldHandleGameReviewArrow({
        active: false,
        key: "ArrowRight",
        targetTag: "DIV",
        dialogOpen: false,
      })
    ).toBe(false);
  });

  it("ignores arrows when focus is on a select, button, input, or textarea", () => {
    for (const targetTag of ["SELECT", "BUTTON", "INPUT", "TEXTAREA"]) {
      expect(
        shouldHandleGameReviewArrow({
          active: true,
          key: "ArrowLeft",
          targetTag,
          dialogOpen: false,
        })
      ).toBe(false);
    }
  });

  it("ignores arrows while a dialog is open", () => {
    expect(
      shouldHandleGameReviewArrow({
        active: true,
        key: "ArrowRight",
        targetTag: "DIV",
        dialogOpen: true,
      })
    ).toBe(false);
  });

  it("ignores keys that are not left or right arrows", () => {
    expect(
      shouldHandleGameReviewArrow({
        active: true,
        key: "Enter",
        targetTag: "DIV",
        dialogOpen: false,
      })
    ).toBe(false);
  });
});
