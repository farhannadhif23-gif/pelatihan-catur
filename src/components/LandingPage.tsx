import React from "react";
import {
  LandingPage3DClient,
  type LandingBotPreview,
} from "@/components/LandingPage3DClient";
import { BOT_PERSONAS, SEED_LESSONS, SEED_PUZZLES } from "@/data/curriculum";

export function LandingPage() {
  const featuredBots: LandingBotPreview[] = BOT_PERSONAS.filter((b) =>
    [
      "bot-pemula",
      "bot-taktikus",
      "bot-gotham",
      "bot-irene",
      "bot-hikaru",
      "bot-grandmaster",
    ].includes(b.id)
  ).map((b) => ({
    id: b.id,
    name: b.name,
    elo: b.elo,
    avatarKey: b.avatarKey,
    accentColor: b.accentColor,
  }));

  return (
    <LandingPage3DClient
      lessonCount={SEED_LESSONS.length}
      puzzleCount={SEED_PUZZLES.length}
      botCount={BOT_PERSONAS.length}
      featuredBots={featuredBots}
    />
  );
}
