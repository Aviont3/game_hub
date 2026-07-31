export type VVScreenMode = "playing" | "busted" | "wasted";

/** A vocab prompt shown when the player attempts a gated crime. */
export interface VVQuizView {
  context: VVQuizContext;
  text: string;
  options: string[];
  /** Index the player must pick — only used internally; UI compares via answerQuiz. */
  duration: number;
  elapsed: number;
  resolved: boolean;
}

export type VVQuizContext = "hotwire" | "deal-buy" | "deal-sell" | "shop";

/** Minimap blip. */
export interface VVBlip {
  x: number;
  y: number;
  kind: "player" | "car" | "police" | "deal" | "shop";
}

/** Transient banner (e.g. "Grand Theft Auto!", "Busted!"). */
export interface VVBanner {
  text: string;
  tone: "good" | "bad";
}

export interface VVHud {
  screenMode: VVScreenMode;
  cash: number;
  wanted: number;        // 0..5 stars
  weaponName: string;
  district: string;
  inCar: boolean;
  carName: string | null;
  /** Contextual interaction prompt, e.g. "Hot-wire car (E)"; null when nothing nearby. */
  prompt: string | null;
  quiz: VVQuizView | null;
  banner: VVBanner | null;
  /** Current correct-answer streak (payout multiplier). */
  streak: number;
  elapsed: number;
  /** Player + world blips for the minimap. */
  player: { x: number; y: number; angle: number };
  blips: VVBlip[];
}
