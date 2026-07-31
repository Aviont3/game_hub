export type SBScreenMode = "playing" | "gameover" | "complete";
export type SBQuizContext = "kiosk" | "reload" | "revive";

/** Which game mode is active. */
export type SBMode = "campaign" | "tdm" | "zombies";

/** Enemy archetypes — each demands a different tactic. */
export type SBEnemyKind = "grunt" | "charger" | "sniper" | "shielded" | "zombie";

export interface SBEnemy {
  x: number;
  y: number;
  sector: number;
  kind: SBEnemyKind;
  hp: number;
  maxHp: number;
  dmg: number;
  fireInterval: number;
  sightRange: number;
  alerted: boolean;
  fireAccum: number;
  alive: boolean;
  hitFlash: number;
  /** Charger lunge cooldown / telegraph timer. */
  special: number;
  /** TDM respawn: home spawn point + seconds until respawn (0 when alive). */
  spawnX?: number;
  spawnY?: number;
  respawnTimer?: number;
  /** Zombies: per-enemy shamble speed (tiles/sec). */
  speed?: number;
  /** Zombies: which sprite variant to draw (0-3). */
  variant?: number;
}

export interface SBKiosk {
  x: number;
  y: number;
  used: boolean;
}

export interface SBQuizView {
  context: SBQuizContext;
  text: string;
  options: string[];
  duration: number;
  elapsed: number;
  resolved: boolean;
  lastCorrect: boolean | null;
}

/** A single blip for the minimap, in grid coordinates. */
export interface SBBlip {
  x: number;
  y: number;
  kind: "enemy" | "ally" | "kiosk" | "extraction";
}

/** Transient banner shown on sector transitions / key events. */
export interface SBBanner {
  text: string;
  tone: "success" | "alert";
}

/** One word in the end-of-run learning recap. */
export interface SBRecapEntry {
  word: string;
  definition: string;
  mastered: boolean;
}

/** End-of-run learning summary shown on the game-over / complete screen. */
export interface SBRecap {
  mastered: SBRecapEntry[];
  shaky: SBRecapEntry[];
  dueTomorrow: SBRecapEntry[];
  sessionSeen: number;
  sessionCorrect: number;
}

export interface SBHud {
  screenMode: SBScreenMode;
  level: number;
  levelName: string;
  totalLevels: number;
  hp: number;
  maxHp: number;
  ammo: number;
  clip: number;
  weaponName: string;
  objective: string;
  downed: boolean;
  quiz: SBQuizView | null;
  kills: number;
  elapsed: number;
  success: boolean;
  /** Non-zero briefly when the player lands a hit — drives the hit marker. */
  hitMarker: number;
  /** Increments on each kill so the UI can pulse a confirmation. */
  killPulse: number;
  /** Minimap blips + player pose. */
  blips: SBBlip[];
  player: { x: number; y: number; angle: number };
  /** Explored grid cells for minimap fog (row-major flattened booleans). */
  banner: SBBanner | null;
  canReload: boolean;
  /** Current correct-answer streak (learning-layer reward). */
  streak: number;
  /** Seconds of "overcharge" buff remaining after a correct answer. */
  overcharge: number;
  /** Available grenade charges. */
  grenades: number;
  /** True when the dash ability is off cooldown. */
  dashReady: boolean;
  /** Active mode. */
  mode: SBMode;
  /** Team deathmatch score line (only meaningful when mode === "tdm"). */
  blueScore: number;
  redScore: number;
  scoreLimit: number;
  /** Current wave number (only meaningful when mode === "zombies"). */
  wave: number;
  /** Transient correct/wrong feedback with the right pairing (shown after answering). */
  quizFeedback: { correct: boolean; word: string; definition: string } | null;
  /** End-of-run learning recap (only populated on game over / complete). */
  recap: SBRecap | null;
}
