"use client";

import { useRef, useState, useCallback, useMemo, useEffect, type RefObject } from "react";
import { useAnimationFrameLoop } from "@/hooks/useAnimationFrameLoop";
import { isCanvasUsable, sizeCanvasToDisplay } from "@/lib/canvas/canvasGuard";
import type { VocabPair } from "@/types/notes";
import { VocabScheduler } from "@/lib/engine/vocabScheduler";
import type { SBRecap } from "@/types/sectorBreach";
import type { SBEnemy, SBEnemyKind, SBHud, SBKiosk, SBQuizContext, SBScreenMode } from "@/types/sectorBreach";

// ---------------------------------------------------------------------------
// Art assets. Loaded once in the browser; rendering falls back to drawn
// shapes/flat fills until (and unless) an image is ready, so the game never
// blocks or breaks if an asset is missing.
// ---------------------------------------------------------------------------
const ASSET_BASE = "/assets/sector-breach";
type SBAssetKey = "enemy" | "ally" | "ammo" | "terminal" | "wallMetal" | "wallDoor" | "gunPistol" | "gunSmg" | "gunRifle" | "gunSniper" | "gunShotgun" | "enemyCharger" | "enemySniper" | "enemyShielded" | "extraction" | "grenade" | "explosion" | "zombieA" | "zombieB" | "zombieC" | "zombieD";
const ASSET_SRC: Record<SBAssetKey, string> = {
  enemy: `${ASSET_BASE}/enemy.png`,
  ally: `${ASSET_BASE}/ally.png`,
  ammo: `${ASSET_BASE}/ammo.png`,
  terminal: `${ASSET_BASE}/terminal.png`,
  wallMetal: `${ASSET_BASE}/wall_metal.png`,
  wallDoor: `${ASSET_BASE}/wall_door.png`,
  gunPistol: `${ASSET_BASE}/gun_pistol.png`,
  gunSmg: `${ASSET_BASE}/gun_smg.png`,
  gunRifle: `${ASSET_BASE}/gun_rifle.png`,
  gunSniper: `${ASSET_BASE}/gun_sniper.png`,
  gunShotgun: `${ASSET_BASE}/gun_shotgun.png`,
  enemyCharger: `${ASSET_BASE}/enemy_charger.png`,
  enemySniper: `${ASSET_BASE}/enemy_sniper.png`,
  enemyShielded: `${ASSET_BASE}/enemy_shielded.png`,
  extraction: `${ASSET_BASE}/extraction.png`,
  grenade: `${ASSET_BASE}/grenade.png`,
  explosion: `${ASSET_BASE}/explosion.png`,
  // Zombie horde variants — CC0 pixel art from OpenGameArt "Zombie RPG sprites"
  // (https://opengameart.org/content/zombie-rpg-sprites), front-facing frames.
  zombieA: `${ASSET_BASE}/zombie_a.png`,
  zombieB: `${ASSET_BASE}/zombie_b.png`,
  zombieC: `${ASSET_BASE}/zombie_c.png`,
  zombieD: `${ASSET_BASE}/zombie_d.png`,
};
const ZOMBIE_ASSET_KEYS = ["zombieA", "zombieB", "zombieC", "zombieD"] as const;
// Note: "extraction", "grenade" and "explosion" were already declared/loaded
// here but never actually looked up in the sprite-draw switch below — they
// silently fell back to flat drawBillboard() placeholders forever.

interface LoadedAsset { img: HTMLImageElement; ready: boolean; }
let sbAssets: Record<SBAssetKey, LoadedAsset> | null = null;

// Weapon viewmodel sprites (from generation) are inconsistently composed —
// some fill the frame edge-to-edge, others sit as a small centered graphic
// with huge transparent margins. Anchoring/scaling every gun the same way
// only looks right once each is trimmed to its own actual content first.
const GUN_KEYS: SBAssetKey[] = ["gunPistol", "gunSmg", "gunRifle", "gunSniper", "gunShotgun"];
interface ContentBox { x: number; y: number; w: number; h: number; }
const gunContentBox: Partial<Record<SBAssetKey, ContentBox>> = {};

function computeContentBox(img: HTMLImageElement): ContentBox | null {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (iw <= 0 || ih <= 0) return null;
  const off = document.createElement("canvas");
  off.width = iw; off.height = ih;
  const octx = off.getContext("2d", { willReadFrequently: true });
  if (!octx) return null;
  octx.drawImage(img, 0, 0);
  let data: Uint8ClampedArray;
  try { data = octx.getImageData(0, 0, iw, ih).data; } catch { return null; }
  const ALPHA_THRESHOLD = 10;
  let minX = iw, minY = ih, maxX = -1, maxY = -1;
  // Coarse scan (every 2px) is plenty for a bounding box on a 1024px sprite.
  for (let y = 0; y < ih; y += 2) {
    for (let x = 0; x < iw; x += 2) {
      const a = data[(y * iw + x) * 4 + 3];
      if (a > ALPHA_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function loadSBAssets(): Record<SBAssetKey, LoadedAsset> | null {
  if (typeof window === "undefined" || typeof Image === "undefined") return null;
  if (sbAssets) return sbAssets;
  const entries = Object.entries(ASSET_SRC) as [SBAssetKey, string][];
  const rec = {} as Record<SBAssetKey, LoadedAsset>;
  for (const [key, src] of entries) {
    const img = new Image();
    const slot: LoadedAsset = { img, ready: false };
    img.onload = () => {
      slot.ready = true;
      if (GUN_KEYS.includes(key)) {
        const box = computeContentBox(img);
        if (box) gunContentBox[key] = box;
      }
    };
    img.onerror = () => { slot.ready = false; };
    img.src = src;
    rec[key] = slot;
  }
  sbAssets = rec;
  return sbAssets;
}

/** The gun's actual art content, trimmed of dead transparent margin (falls back to the full image). */
function getGunBox(key: SBAssetKey, img: HTMLImageElement): ContentBox {
  return gunContentBox[key] ?? { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
}

function getAsset(key: SBAssetKey): HTMLImageElement | null {
  const a = sbAssets?.[key];
  return a && a.ready && a.img.naturalWidth > 0 ? a.img : null;
}

// ---------------------------------------------------------------------------
// Sound effects. CC0 clips (Kenney.nl "Digital SFX" set) served from
// /assets/sector-breach/sfx/. Each sound keeps a small pool of preloaded
// <audio> elements so rapid repeats (e.g. firing) can overlap. All playback
// is best-effort: failures (autoplay policy, missing file) are swallowed so
// gameplay never breaks.
// ---------------------------------------------------------------------------
const SFX_BASE = "/assets/sector-breach/sfx";
type SBSound =
  | "shoot" | "hit" | "kill" | "hurt" | "reload"
  | "upgrade" | "door" | "pickup" | "revive" | "gameover";
const SFX_SRC: Record<SBSound, string> = {
  shoot: `${SFX_BASE}/shoot.mp3`,
  hit: `${SFX_BASE}/hit.mp3`,
  kill: `${SFX_BASE}/kill.mp3`,
  hurt: `${SFX_BASE}/hurt.mp3`,
  reload: `${SFX_BASE}/reload.mp3`,
  upgrade: `${SFX_BASE}/upgrade.mp3`,
  door: `${SFX_BASE}/door.mp3`,
  pickup: `${SFX_BASE}/pickup.mp3`,
  revive: `${SFX_BASE}/revive.mp3`,
  gameover: `${SFX_BASE}/gameover.mp3`,
};
const SFX_VOL: Partial<Record<SBSound, number>> = {
  shoot: 0.35, hit: 0.4, kill: 0.5, hurt: 0.55, reload: 0.5,
  upgrade: 0.6, door: 0.45, pickup: 0.5, revive: 0.6, gameover: 0.7,
};
const SFX_POOL = 4;

interface SoundSlot { pool: HTMLAudioElement[]; idx: number; }
let sbSounds: Record<SBSound, SoundSlot> | null = null;
let sbMuted = false;

function loadSBSounds(): void {
  if (typeof window === "undefined" || typeof Audio === "undefined") return;
  if (sbSounds) return;
  const rec = {} as Record<SBSound, SoundSlot>;
  (Object.entries(SFX_SRC) as [SBSound, string][]).forEach(([key, src]) => {
    const pool: HTMLAudioElement[] = [];
    for (let i = 0; i < SFX_POOL; i++) {
      const a = new Audio();
      a.preload = "auto";
      a.src = src;
      a.volume = SFX_VOL[key] ?? 0.5;
      pool.push(a);
    }
    rec[key] = { pool, idx: 0 };
  });
  sbSounds = rec;
}

function playSound(key: SBSound): void {
  if (sbMuted || !sbSounds) return;
  const slot = sbSounds[key];
  if (!slot) return;
  const a = slot.pool[slot.idx];
  slot.idx = (slot.idx + 1) % slot.pool.length;
  try {
    a.currentTime = 0;
    const pr = a.play();
    if (pr && typeof pr.catch === "function") pr.catch(() => {});
  } catch {
    /* ignore playback errors (autoplay policy, decode, etc.) */
  }
}

function setSBMuted(m: boolean): void { sbMuted = m; }

const FOV_FACTOR = 0.66;
/** Effective FOV for the current frame — shrinks toward FOV_FACTOR*0.5 when aiming (zoom). */
let activeFov = FOV_FACTOR;
const AIM_SPEED = 6; // how fast aim eases in/out per second
const MOVE_SPEED = 2.6;
const TURN_SPEED = 2.7;
const PLAYER_RADIUS = 0.24;
const MAX_FOG_DIST = 15;
const MAX_HP = 100;
const ALLY_MAX_HP = 80; // squadmate HP — only drainable in TDM (campaign ally is story-invulnerable)
const SHOOT_RANGE = 11;
const SHOOT_TOLERANCE = 0.13;
const AMMO_DROP_CHANCE = 0.35;
// --- Abilities (Stage B) ---
const DASH_SPEED = 14;          // burst speed during a dash
const DASH_DURATION = 0.18;     // seconds of dash movement
const DASH_COOLDOWN = 2.2;      // seconds between dashes
const GRENADE_SPEED = 7;        // tiles/sec thrown speed
const GRENADE_FUSE = 1.1;       // seconds before detonation
const GRENADE_RADIUS = 2.6;     // blast radius in tiles
const STREAK_PER_GRENADE = 3;   // correct-answer streak milestone that grants a grenade
const MAX_GRENADES = 5;

const WEAPON_TIERS = [
  { name: "Pistol", damage: 24, clip: 6, cooldown: 0.42 },
  { name: "SMG", damage: 15, clip: 22, cooldown: 0.11 },
  { name: "Rifle", damage: 40, clip: 12, cooldown: 0.26 },
  { name: "Sniper", damage: 90, clip: 5, cooldown: 0.85 },
  { name: "Shotgun", damage: 20, clip: 8, cooldown: 0.7 },
];
// Shotgun fires a spread of pellets (per-pellet damage above); tuned in tryShoot.
const SHOTGUN_PELLETS = 7;
const SHOTGUN_SPREAD = 0.32; // radians half-cone

// Per-tier viewmodel styling for the first-person gun render.
const WEAPON_STYLE = [
  { body: "#2b2f36", accent: "#8a9098", barrelLen: 0.10, barrelW: 0.045, gripW: 0.075, recoil: 12 },
  { body: "#26303a", accent: "#5fb0c8", barrelLen: 0.16, barrelW: 0.040, gripW: 0.085, recoil: 8 },
  { body: "#332a22", accent: "#e0a94a", barrelLen: 0.22, barrelW: 0.050, gripW: 0.095, recoil: 16 },
  { body: "#232c26", accent: "#5fd08a", barrelLen: 0.30, barrelW: 0.045, gripW: 0.10, recoil: 22 },
  { body: "#2e2626", accent: "#e05a5a", barrelLen: 0.14, barrelW: 0.075, gripW: 0.11, recoil: 26 },
];

const GRID_W = 31;
const GRID_H = 16;

function carveRect(g: number[][], x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = 0;
}

// ---------------------------------------------------------------------------
// Level system. All levels share a fixed GRID_W x GRID_H grid so the
// raycaster and bounds checks never change; only the carved layout, enemies,
// kiosks, extraction, spawn and sector count vary per level.
// ---------------------------------------------------------------------------

interface LevelEnemyDef {
  x: number; y: number; sector: number;
  kind?: SBEnemyKind;
  hp: number; dmg: number; fireInterval: number; sightRange: number;
}
interface LevelSectorDef {
  id: number;
  doors: [number, number][];
  label: string;
}
interface LevelDef {
  name: string;
  build: () => number[][];
  spawn: { x: number; y: number; angle: number };
  ally: { x: number; y: number };
  kiosks: { x: number; y: number }[];
  extraction: { x: number; y: number };
  sectors: LevelSectorDef[];
  enemies: LevelEnemyDef[];
}

function blankGrid(): number[][] {
  return Array.from({ length: GRID_H }, () => Array(GRID_W).fill(1));
}

const LEVELS: LevelDef[] = [
  // ----- Level 1: "Boarding Party" — the original 3-room layout, 3 sectors.
  {
    name: "Boarding Party",
    build: () => {
      const g = blankGrid();
      carveRect(g, 1, 1, 8, 8);
      carveRect(g, 8, 4, 12, 5);
      carveRect(g, 12, 1, 20, 10);
      carveRect(g, 20, 5, 24, 6);
      carveRect(g, 24, 3, 29, 9);
      return g;
    },
    spawn: { x: 2.5, y: 2.5, angle: 0.3 },
    ally: { x: 3.2, y: 3.2 },
    kiosks: [{ x: 15, y: 5 }],
    extraction: { x: 28, y: 6 },
    sectors: [
      { id: 1, doors: [[10, 4], [10, 5]], label: "Sector 1: Eliminate hostiles" },
      { id: 2, doors: [[22, 5], [22, 6]], label: "Sector 2: Eliminate hostiles" },
      { id: 3, doors: [], label: "Sector 3: Reach extraction" },
    ],
    enemies: [
      { x: 6, y: 3.5, sector: 1, hp: 30, dmg: 4, fireInterval: 1.7, sightRange: 5.5 },
      { x: 7, y: 7, sector: 1, kind: "charger", hp: 22, dmg: 10, fireInterval: 1.7, sightRange: 6.5 },
      { x: 3.5, y: 7.5, sector: 1, hp: 30, dmg: 4, fireInterval: 1.7, sightRange: 5.5 },
      { x: 14, y: 3, sector: 2, hp: 48, dmg: 9, fireInterval: 0.95, sightRange: 8 },
      { x: 17.5, y: 3.5, sector: 2, kind: "shielded", hp: 60, dmg: 9, fireInterval: 0.95, sightRange: 8 },
      { x: 14, y: 8.5, sector: 2, hp: 48, dmg: 9, fireInterval: 0.95, sightRange: 8 },
      { x: 18.5, y: 8.5, sector: 2, hp: 48, dmg: 9, fireInterval: 0.95, sightRange: 8 },
      { x: 25.5, y: 4, sector: 3, kind: "sniper", hp: 40, dmg: 26, fireInterval: 2.2, sightRange: 14 },
      { x: 28, y: 4, sector: 3, hp: 65, dmg: 14, fireInterval: 0.72, sightRange: 9 },
      { x: 25.5, y: 8, sector: 3, kind: "charger", hp: 30, dmg: 14, fireInterval: 0.72, sightRange: 9 },
      { x: 28, y: 8, sector: 3, hp: 65, dmg: 14, fireInterval: 0.72, sightRange: 9 },
    ],
  },
  // ----- Level 2: "Maintenance Warren" — three walled chambers, single-door gating, tougher.
  {
    name: "Maintenance Warren",
    build: () => {
      const g = blankGrid();
      carveRect(g, 1, 1, 9, 14);    // Sector 1 chamber (left)
      carveRect(g, 11, 1, 19, 14);  // Sector 2 chamber (middle)
      carveRect(g, 21, 1, 29, 14);  // Sector 3 chamber (right)
      return g;
    },
    spawn: { x: 2.5, y: 2.5, angle: 0.4 },
    ally: { x: 2.4, y: 3.4 },
    kiosks: [{ x: 2, y: 13 }, { x: 15, y: 2 }],
    extraction: { x: 27, y: 7 },
    sectors: [
      { id: 1, doors: [[10, 7], [10, 8]], label: "Sector 1: Clear the west bay" },
      { id: 2, doors: [[20, 7], [20, 8]], label: "Sector 2: Clear the central bay" },
      { id: 3, doors: [], label: "Sector 3: Reach extraction" },
    ],
    enemies: [
      { x: 4, y: 3, sector: 1, hp: 38, dmg: 6, fireInterval: 1.4, sightRange: 6 },
      { x: 3, y: 10, sector: 1, kind: "charger", hp: 26, dmg: 12, fireInterval: 1.4, sightRange: 7 },
      { x: 7, y: 12, sector: 1, hp: 38, dmg: 6, fireInterval: 1.4, sightRange: 6 },
      { x: 5, y: 6, sector: 1, hp: 38, dmg: 6, fireInterval: 1.4, sightRange: 6 },
      { x: 15, y: 3, sector: 2, hp: 55, dmg: 11, fireInterval: 0.85, sightRange: 8.5 },
      { x: 13, y: 7, sector: 2, kind: "sniper", hp: 45, dmg: 30, fireInterval: 2.2, sightRange: 15 },
      { x: 17, y: 10, sector: 2, hp: 55, dmg: 11, fireInterval: 0.85, sightRange: 8.5 },
      { x: 15, y: 13, sector: 2, kind: "shielded", hp: 70, dmg: 11, fireInterval: 0.85, sightRange: 8.5 },
      { x: 24, y: 3, sector: 3, hp: 75, dmg: 16, fireInterval: 0.66, sightRange: 9.5 },
      { x: 27, y: 4, sector: 3, kind: "charger", hp: 34, dmg: 16, fireInterval: 0.66, sightRange: 9.5 },
      { x: 24, y: 10, sector: 3, hp: 75, dmg: 16, fireInterval: 0.66, sightRange: 9.5 },
      { x: 27, y: 11, sector: 3, kind: "sniper", hp: 45, dmg: 32, fireInterval: 2.0, sightRange: 16 },
      { x: 25, y: 13, sector: 3, hp: 75, dmg: 16, fireInterval: 0.66, sightRange: 9.5 },
    ],
  },
  // ----- Level 3: "The Reactor" — entry hall, two wings, and a gated core. 4 sectors, deadliest.
  {
    name: "The Reactor",
    build: () => {
      const g = blankGrid();
      carveRect(g, 1, 5, 8, 10);    // Sector 1: entry hall (left)
      carveRect(g, 10, 1, 16, 6);   // Sector 2: upper wing
      carveRect(g, 10, 9, 16, 14);  // Sector 3: lower wing
      carveRect(g, 18, 3, 29, 12);  // Sector 4: reactor core (right)
      return g;
    },
    spawn: { x: 2.5, y: 7.5, angle: 0 },
    ally: { x: 2.5, y: 6.4 },
    kiosks: [{ x: 12, y: 3 }, { x: 12, y: 12 }],
    extraction: { x: 26, y: 7 },
    sectors: [
      { id: 1, doors: [[9, 5], [9, 6], [9, 9], [9, 10]], label: "Sector 1: Breach the entry hall" },
      { id: 2, doors: [[17, 4], [17, 5]], label: "Sector 2: Clear the upper wing" },
      { id: 3, doors: [[17, 10], [17, 11]], label: "Sector 3: Clear the lower wing" },
      { id: 4, doors: [], label: "Sector 4: Reach the reactor core" },
    ],
    enemies: [
      { x: 3, y: 6, sector: 1, hp: 45, dmg: 7, fireInterval: 1.3, sightRange: 6.5 },
      { x: 5, y: 9, sector: 1, kind: "charger", hp: 30, dmg: 14, fireInterval: 1.3, sightRange: 7.5 },
      { x: 7, y: 7, sector: 1, hp: 45, dmg: 7, fireInterval: 1.3, sightRange: 6.5 },
      { x: 11, y: 2, sector: 2, kind: "sniper", hp: 50, dmg: 34, fireInterval: 2.0, sightRange: 16 },
      { x: 14, y: 4, sector: 2, hp: 60, dmg: 12, fireInterval: 0.8, sightRange: 8.5 },
      { x: 15, y: 2, sector: 2, kind: "shielded", hp: 85, dmg: 12, fireInterval: 0.8, sightRange: 8.5 },
      { x: 11, y: 13, sector: 3, hp: 60, dmg: 12, fireInterval: 0.8, sightRange: 8.5 },
      { x: 14, y: 11, sector: 3, kind: "charger", hp: 32, dmg: 16, fireInterval: 0.8, sightRange: 8.5 },
      { x: 15, y: 13, sector: 3, hp: 60, dmg: 12, fireInterval: 0.8, sightRange: 8.5 },
      { x: 20, y: 4, sector: 4, hp: 85, dmg: 18, fireInterval: 0.6, sightRange: 10 },
      { x: 28, y: 4, sector: 4, kind: "sniper", hp: 55, dmg: 38, fireInterval: 1.9, sightRange: 18 },
      { x: 20, y: 11, sector: 4, hp: 85, dmg: 18, fireInterval: 0.6, sightRange: 10 },
      { x: 28, y: 11, sector: 4, kind: "shielded", hp: 120, dmg: 18, fireInterval: 0.6, sightRange: 10 },
      { x: 24, y: 7, sector: 4, hp: 85, dmg: 18, fireInterval: 0.6, sightRange: 10 },
    ],
  },
];
function isSolid(grid: number[][], x: number, y: number) {
  const gx = Math.floor(x), gy = Math.floor(y);
  if (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H) return true;
  return grid[gy][gx] !== 0;
}
function hasLOS(grid: number[][], x0: number, y0: number, x1: number, y1: number) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / 0.2));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isSolid(grid, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
  }
  return true;
}

function randInt(a: number, b: number) { return Math.floor(Math.random() * (b - a + 1)) + a; }

/** The final ("reach extraction") sector is the one with no doors to open. */
function isFinalSector(sec: { doors: [number, number][] }): boolean {
  return sec.doors.length === 0;
}
function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(0, i); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

interface InternalQuiz {
  context: SBQuizContext;
  word: string;
  text: string;
  options: string[];
  correctIndex: number;
  duration: number;
  elapsed: number;
  resolved: boolean;
}

function makeEnemy(x: number, y: number, sector: number, hp: number, dmg: number, fireInterval: number, sightRange: number, kind: SBEnemyKind = "grunt"): SBEnemy {
  return { x, y, sector, kind, hp, maxHp: hp, dmg, fireInterval, sightRange, alerted: false, fireAccum: Math.random(), alive: true, hitFlash: 0, special: 0, spawnX: x, spawnY: y, respawnTimer: 0 };
}

interface InternalState {
  level: number;
  totalKills: number;
  pendingAdvance: boolean;
  // Mode + TDM scoring
  mode: "campaign" | "tdm" | "zombies";
  blueScore: number;
  redScore: number;
  scoreLimit: number;
  // Zombies survival: current wave + seconds until the next wave spawns.
  wave: number;
  intermission: number;
  grid: number[][];
  player: { x: number; y: number; angle: number; hp: number; downed: boolean };
  ally: { x: number; y: number; supportAccum: number; hp: number; maxHp: number; downed: boolean; respawnTimer: number };
  weaponTier: number;
  ammo: number;
  fireCooldown: number;
  muzzleFlash: number;
  /** Bullet tracer: time-to-live + screen-space endpoints, set on fire. */
  tracer: { ttl: number; hit: boolean } | null;
  /** Aim-down-sights: 0 = hip, 1 = fully scoped (eased each frame). */
  aim: number;
  streak: number;
  overcharge: number;
  // Abilities (Stage B)
  grenades: number;             // available grenade charges
  grenadeProgress: number;      // correct answers toward the next grenade
  dashCooldown: number;         // seconds until dash is ready again
  dashTime: number;             // remaining dash burst time (>0 = dashing)
  grenadeProjectiles: { x: number; y: number; vx: number; vy: number; fuse: number }[];
  explosions: { x: number; y: number; ttl: number }[];
  hitMarker: number;
  killPulse: number;
  quizFlash: { correct: boolean; ttl: number; word: string; definition: string } | null;
  damageVignette: number;
  screenShake: number;
  explored: boolean[][];
  banner: { text: string; tone: "success" | "alert"; ttl: number } | null;
  ammoPickups: { x: number; y: number }[];
  enemies: SBEnemy[];
  kiosks: SBKiosk[];
  extraction: { x: number; y: number };
  sectors: { id: number; doors: [number, number][]; cleared: boolean; label: string }[];
  kills: number;
  elapsed: number;
  over: boolean;
  screenMode: SBScreenMode;
  quiz: InternalQuiz | null;
}

function makeQuestion(vocab: VocabPair[]): { text: string; options: string[]; correctIndex: number } {
  const pool = vocab.length >= 4 ? vocab : [
    ...vocab,
    { word: "Concept", definition: "A general idea or principle" },
    { word: "Term", definition: "A word with a specific meaning" },
    { word: "Idea", definition: "A thought or notion" },
    { word: "Detail", definition: "A small individual fact" },
  ];
  const idx = randInt(0, pool.length - 1);
  const correct = pool[idx];
  const distractors = shuffle(pool.filter((_, i) => i !== idx)).slice(0, 3).map((v) => v.word);
  const options = shuffle([correct.word, ...distractors]);
  return { text: correct.definition, options, correctIndex: options.indexOf(correct.word) };
}

/** State carried forward between levels (progression rewards). */
interface CarryOver {
  weaponTier: number;
  hp: number;
  totalKills: number;
  elapsed: number;
}

function createInitialState(vocab: VocabPair[], levelIndex = 0, carry?: CarryOver): InternalState {
  void vocab;
  const def = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelIndex))];
  const grid = def.build();
  // Doors start solid (value 2 = door) until their sector is cleared.
  for (const sec of def.sectors) for (const [dx, dy] of sec.doors) grid[dy][dx] = 2;
  const enemies = def.enemies.map((e) => makeEnemy(e.x, e.y, e.sector, e.hp, e.dmg, e.fireInterval, e.sightRange, e.kind ?? "grunt"));
  const weaponTier = carry ? carry.weaponTier : 0;
  return {
    level: levelIndex,
    totalKills: carry ? carry.totalKills : 0,
    pendingAdvance: false,
    mode: "campaign",
    blueScore: 0,
    redScore: 0,
    scoreLimit: 0,
    wave: 0,
    intermission: 0,
    grid,
    player: { x: def.spawn.x, y: def.spawn.y, angle: def.spawn.angle, hp: carry ? carry.hp : MAX_HP, downed: false },
    ally: { x: def.ally.x, y: def.ally.y, supportAccum: 0, hp: ALLY_MAX_HP, maxHp: ALLY_MAX_HP, downed: false, respawnTimer: 0 },
    weaponTier,
    ammo: WEAPON_TIERS[weaponTier].clip,
    fireCooldown: 0,
    muzzleFlash: 0,
    tracer: null,
    aim: 0,
    streak: 0,
    overcharge: 0,
    grenades: 1,
    grenadeProgress: 0,
    dashCooldown: 0,
    dashTime: 0,
    grenadeProjectiles: [],
    explosions: [],
    hitMarker: 0,
    killPulse: 0,
    quizFlash: null,
    damageVignette: 0,
    screenShake: 0,
    explored: Array.from({ length: GRID_H }, () => Array(GRID_W).fill(false)),
    banner: { text: `Level ${levelIndex + 1}: ${def.name}`, tone: "success", ttl: 3 },
    ammoPickups: [],
    enemies,
    kiosks: def.kiosks.map((k) => ({ x: k.x, y: k.y, used: false })),
    extraction: { x: def.extraction.x, y: def.extraction.y },
    sectors: def.sectors.map((sec) => ({ id: sec.id, doors: sec.doors, cleared: false, label: sec.label })),
    kills: carry ? carry.totalKills : 0,
    elapsed: carry ? carry.elapsed : 0,
    over: false,
    screenMode: "playing",
    quiz: null,
  };
}

/** Red-team spawn points for the TDM arena (grid coords). */
const TDM_RED_SPAWNS: { x: number; y: number; kind: SBEnemyKind }[] = [
  { x: 26, y: 3, kind: "grunt" }, { x: 28, y: 6, kind: "charger" },
  { x: 27, y: 9, kind: "grunt" }, { x: 25, y: 12, kind: "sniper" },
  { x: 22, y: 5, kind: "shielded" }, { x: 24, y: 8, kind: "grunt" },
];
const TDM_SCORE_LIMIT = 30;
const TDM_RESPAWN_DELAY = 3.5; // seconds

/** Build a TDM arena: one big open room, respawning red team, score race. */
function createTdmState(vocab: VocabPair[], startWeapon = 0): InternalState {
  // Start from the campaign shape, then override for arena play.
  const base = createInitialState(vocab, 0);
  const tier = Math.max(0, Math.min(WEAPON_TIERS.length - 1, startWeapon));
  // Carve a large open arena into the fixed grid.
  const grid = Array.from({ length: GRID_H }, () => Array(GRID_W).fill(1));
  carveRect(grid, 1, 1, GRID_W - 2, GRID_H - 2);
  // A few cover blocks so it isn't an empty box.
  const cover: [number, number][] = [[8, 4], [8, 11], [15, 7], [22, 4], [22, 11], [12, 12], [18, 3]];
  for (const [cx, cy] of cover) { grid[cy][cx] = 1; grid[cy][cx + 1] = 1; }

  const enemies = TDM_RED_SPAWNS.map((r) =>
    makeEnemy(r.x + 0.5, r.y + 0.5, 1, 45, 10, 1.1, 9, r.kind)
  );

  return {
    ...base,
    mode: "tdm",
    blueScore: 0,
    redScore: 0,
    scoreLimit: TDM_SCORE_LIMIT,
    grid,
    weaponTier: tier,
    ammo: WEAPON_TIERS[tier].clip,
    player: { x: 3.5, y: 7.5, angle: 0, hp: MAX_HP, downed: false },
    ally: { x: 3.5, y: 6.4, supportAccum: 0, hp: ALLY_MAX_HP, maxHp: ALLY_MAX_HP, downed: false, respawnTimer: 0 },
    enemies,
    kiosks: [{ x: 4, y: 12, used: false }], // a terminal so you can still upgrade via vocab
    // No sectors/extraction gating in TDM.
    sectors: [{ id: 1, doors: [], cleared: false, label: "Team Deathmatch" }],
    banner: { text: "Team Deathmatch — first to 30", tone: "success", ttl: 3 },
  };
}

// ---------------------------------------------------------------------------
// Zombies — endless wave survival. Shambling melee horde, scaling each wave;
// vocab still gates reloads/upgrades/revives. Survive as long as you can.
// ---------------------------------------------------------------------------
const ZOMBIE_SPAWNS: { x: number; y: number }[] = [
  { x: 28.5, y: 2.5 }, { x: 28.5, y: 13.5 }, { x: 15.5, y: 1.5 },
  { x: 15.5, y: 14.5 }, { x: 28.5, y: 7.5 }, { x: 22.5, y: 1.5 }, { x: 22.5, y: 14.5 },
];
const ZOMBIE_INTERMISSION = 4; // seconds between waves
const ZOMBIE_WAVE_HEAL = 20;   // HP restored when a wave is cleared

/** Spawn the next wave: more, tougher, faster zombies each round. */
function spawnZombieWave(state: InternalState) {
  state.wave += 1;
  const n = state.wave;
  const count = Math.min(24, 4 + 2 * n);
  const hp = 25 + 12 * (n - 1);
  const dmg = 8 + 2 * n;
  const baseSpeed = Math.min(1.8, 0.85 + 0.07 * n);
  for (let i = 0; i < count; i++) {
    const sp = ZOMBIE_SPAWNS[i % ZOMBIE_SPAWNS.length];
    // Jitter spawn position slightly so zombies don't stack in a single column.
    const z = makeEnemy(
      sp.x + (Math.random() - 0.5) * 0.8,
      sp.y + (Math.random() - 0.5) * 0.8,
      1, hp, dmg, 0, 99, "zombie"
    );
    z.alerted = true; // the horde never waits
    z.speed = baseSpeed * (0.8 + Math.random() * 0.4);
    z.variant = randInt(0, ZOMBIE_ASSET_KEYS.length - 1);
    state.enemies.push(z);
  }
  state.banner = { text: `Wave ${n} — ${count} undead`, tone: "alert", ttl: 2.5 };
  playSound("door");
}

/** Build the zombies arena: open ground with pillar cover, spawners at the far edges. */
function createZombiesState(vocab: VocabPair[]): InternalState {
  const base = createInitialState(vocab, 0);
  const grid = Array.from({ length: GRID_H }, () => Array(GRID_W).fill(1));
  carveRect(grid, 1, 1, GRID_W - 2, GRID_H - 2);
  // Pillar cover to kite the horde around.
  const cover: [number, number][] = [[7, 4], [7, 11], [13, 7], [19, 4], [19, 11], [25, 7], [11, 13], [16, 2]];
  for (const [cx, cy] of cover) { grid[cy][cx] = 1; grid[cy][cx + 1] = 1; }

  return {
    ...base,
    mode: "zombies",
    blueScore: 0,
    redScore: 0,
    scoreLimit: 0,
    wave: 0,
    intermission: 3, // short breather before wave 1
    grid,
    player: { x: 3.5, y: 7.5, angle: 0, hp: MAX_HP, downed: false },
    ally: { x: 3.5, y: 6.4, supportAccum: 0, hp: ALLY_MAX_HP, maxHp: ALLY_MAX_HP, downed: false, respawnTimer: 0 },
    enemies: [],
    kiosks: [{ x: 4, y: 12, used: false }],
    // No sector gating or extraction — the only objective is to survive.
    sectors: [{ id: 1, doors: [], cleared: false, label: "Survive the horde" }],
    banner: { text: "Zombies — survive as long as you can", tone: "alert", ttl: 3 },
  };
}

export interface SBControls {
  answerQuiz: (optionIndex: number) => void;
  joystickMove: (x: number, y: number) => void;
  joystickRelease: () => void;
  setShootHeld: (held: boolean) => void;
  setInteractHeld: (held: boolean) => void;
  triggerReload: () => void;
  setAimHeld: (held: boolean) => void;
  triggerDash: () => void;
  triggerGrenade: () => void;
  toggleMute: () => void;
}

function projectSprite(state: InternalState, sx: number, sy: number) {
  const p = state.player;
  const dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
  const planeX = -dirY * activeFov, planeY = dirX * activeFov;
  const relX = sx - p.x, relY = sy - p.y;
  const invDet = 1 / (planeX * dirY - dirX * planeY);
  const transformX = invDet * (dirY * relX - dirX * relY);
  const transformY = invDet * (-planeY * relX + planeX * relY);
  return { transformX, transformY };
}

function drawBillboard(
  ctx: CanvasRenderingContext2D, state: InternalState, w: number, h: number,
  x: number, y: number, colorFill: string, colorOutline: string, scale: number, zBuffer: Float64Array,
  label?: string, opts?: { hitFlash?: number; hpFrac?: number }
) {
  const { transformX, transformY } = projectSprite(state, x, y);
  if (transformY <= 0.15) return;
  const screenX = Math.floor((w / 2) * (1 + transformX / transformY));
  const size = Math.abs(Math.floor((h / transformY) * scale));
  const centerCol = Math.max(0, Math.min(Math.floor(w) - 1, screenX));
  if (transformY > zBuffer[centerCol]) return;
  const top = h / 2 - size / 2;
  ctx.save();
  ctx.fillStyle = colorOutline;
  ctx.beginPath();
  ctx.roundRect(screenX - size * 0.32, top, size * 0.64, size, size * 0.12);
  ctx.fill();
  ctx.fillStyle = opts?.hitFlash && opts.hitFlash > 0 ? "#ffffff" : colorFill;
  ctx.beginPath();
  ctx.roundRect(screenX - size * 0.26, top + size * 0.06, size * 0.52, size * 0.88, size * 0.1);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(screenX, top - size * 0.06, size * 0.16, 0, Math.PI * 2);
  ctx.fill();
  if (label && size > 24) {
    ctx.fillStyle = "#111";
    ctx.font = `bold ${Math.max(9, size * 0.12)}px monospace`;
    ctx.textAlign = "center";
    ctx.fillText(label, screenX, top + size * 0.5);
  }
  if (opts && typeof opts.hpFrac === "number" && opts.hpFrac < 1 && opts.hpFrac > 0 && size > 20) {
    const barW = size * 0.6, barH = Math.max(3, size * 0.05);
    const barX = screenX - barW / 2, barY = top - size * 0.16;
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    ctx.fillStyle = opts.hpFrac > 0.5 ? "#4ade80" : opts.hpFrac > 0.25 ? "#facc15" : "#ef4444";
    ctx.fillRect(barX, barY, barW * opts.hpFrac, barH);
  }
  ctx.restore();
}

/**
 * Draw a textured billboard sprite (image), scaled by distance and z-tested
 * against the wall buffer. Preserves the hit-flash tint and enemy health bar.
 */
function drawSpriteImage(
  ctx: CanvasRenderingContext2D, state: InternalState, w: number, h: number,
  x: number, y: number, img: HTMLImageElement, scale: number, zBuffer: Float64Array,
  opts?: { hitFlash?: number; hpFrac?: number; alpha?: number }
) {
  const { transformX, transformY } = projectSprite(state, x, y);
  if (transformY <= 0.15) return;
  const screenX = Math.floor((w / 2) * (1 + transformX / transformY));
  const size = Math.abs(Math.floor((h / transformY) * scale));
  if (size <= 0) return;
  const centerCol = Math.max(0, Math.min(Math.floor(w) - 1, screenX));
  if (transformY > zBuffer[centerCol]) return;
  // Keep the sprite's aspect ratio; anchor bottom near mid-screen.
  const aspect = img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : 1;
  const drawW = size;
  const drawH = size * aspect;
  const left = screenX - drawW / 2;
  const top = h / 2 - drawH / 2;
  // Distance fog: darken far sprites to match wall shading.
  const fog = Math.max(0.35, 1 - transformY / MAX_FOG_DIST);
  ctx.save();
  ctx.globalAlpha = 1;
  if (fog < 1) {
    ctx.globalAlpha = Math.max(0.5, fog);
  }
  if (typeof opts?.alpha === "number") ctx.globalAlpha *= Math.max(0, Math.min(1, opts.alpha));
  ctx.drawImage(img, left, top, drawW, drawH);
  // Hit flash: white overlay clipped to the sprite silhouette.
  if (opts?.hitFlash && opts.hitFlash > 0) {
    ctx.globalCompositeOperation = "source-atop";
    ctx.globalAlpha = Math.min(0.8, opts.hitFlash * 4);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(left, top, drawW, drawH);
  }
  ctx.restore();
  // Health bar above damaged enemies.
  if (opts && typeof opts.hpFrac === "number" && opts.hpFrac < 1 && opts.hpFrac > 0 && size > 20) {
    const barW = size * 0.6, barH = Math.max(3, size * 0.05);
    const barX = screenX - barW / 2, barY = top - size * 0.1;
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    ctx.fillStyle = opts.hpFrac > 0.5 ? "#4ade80" : opts.hpFrac > 0.25 ? "#facc15" : "#ef4444";
    ctx.fillRect(barX, barY, barW * opts.hpFrac, barH);
  }
}

function drawMinimap(ctx: CanvasRenderingContext2D, w: number, h: number, state: InternalState) {
  const pad = 8;
  const cell = 4;
  const mw = GRID_W * cell, mh = GRID_H * cell;
  const ox = w - mw - pad, oy = pad;
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = "rgba(6,10,14,0.82)";
  ctx.fillRect(ox - 3, oy - 3, mw + 6, mh + 6);
  // Explored floor cells.
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      if (!state.explored[y][x]) continue;
      const solid = state.grid[y][x] !== 0;
      ctx.fillStyle = solid ? "#2b3440" : "#12303a";
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
  }
  const dot = (gx: number, gy: number, color: string, r = 2.2) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + gx * cell, oy + gy * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  // Only reveal enemies the player can currently see, or that are alerted.
  const p = state.player;
  for (const e of state.enemies) {
    if (!e.alive) continue;
    const visible = e.alerted || hasLOS(state.grid, p.x, p.y, e.x, e.y);
    if (visible) dot(e.x, e.y, "#ef4444");
  }
  dot(state.ally.x, state.ally.y, state.ally.downed ? "#64748b" : "#38bdf8");
  for (const k of state.kiosks) if (!k.used) dot(k.x, k.y, "#f5c542");
  for (const pk of state.ammoPickups) dot(pk.x, pk.y, "#7dd3fc", 1.6);
  const active = state.sectors.find((z) => !z.cleared);
  if (active && isFinalSector(active)) dot(state.extraction.x, state.extraction.y, "#22c55e", 2.6);
  // Player with facing wedge.
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  const px = ox + p.x * cell, py = oy + p.y * cell;
  ctx.arc(px, py, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px + Math.cos(p.angle) * 7, py + Math.sin(p.angle) * 7);
  ctx.stroke();
  ctx.restore();
}

function drawWeapon(ctx: CanvasRenderingContext2D, w: number, h: number, state: InternalState) {
  const tier = Math.max(0, Math.min(WEAPON_STYLE.length - 1, state.weaponTier));
  const style = WEAPON_STYLE[tier];
  const gunKey = (["gunPistol", "gunSmg", "gunRifle", "gunSniper", "gunShotgun"] as const)[tier];
  const gunImg = getAsset(gunKey);
  const oc = state.overcharge > 0;
  // Recoil: strongest right after firing, eases back. muzzleFlash starts ~0.08.
  const recoil = Math.max(0, state.muzzleFlash / 0.08) * style.recoil;
  const cx = w / 2;
  const baseY = h + recoil; // gun anchored at bottom-center, kicks DOWN out of view on fire
  const gunW = w * style.gripW;
  const barrelLen = h * style.barrelLen;
  const barrelW = w * style.barrelW;
  // Muzzle position (barrel tip). For the sprite viewmodel the barrel points up
  // toward the crosshair, so the muzzle sits just below screen center; for the
  // fallback vector gun it's the drawn barrel tip near the bottom.
  const muzzleY = gunImg ? h * (0.44 + 0.05 * recoil / (style.recoil || 1)) : baseY - h * 0.20 - barrelLen;

  ctx.save();

  // --- Bullet tracer: muzzle -> crosshair (center) ---
  if (state.tracer && state.tracer.ttl > 0) {
    const a = Math.max(0, Math.min(1, state.tracer.ttl / 0.09));
    ctx.strokeStyle = oc ? `rgba(120,230,255,${a})` : `rgba(255,230,140,${a})`;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = oc ? "rgba(120,230,255,0.9)" : "rgba(255,200,90,0.9)";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(cx, muzzleY);
    ctx.lineTo(cx, h * 0.5); // up to the crosshair (screen centre = aim point)
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // --- Muzzle flash burst at the barrel tip ---
  if (state.muzzleFlash > 0) {
    const f = state.muzzleFlash / 0.08;
    const r = (h * 0.05) * (0.6 + f);
    const grad = ctx.createRadialGradient(cx, muzzleY, 0, cx, muzzleY, r);
    const core = oc ? "rgba(180,240,255," : "rgba(255,240,180,";
    const edge = oc ? "rgba(80,200,255," : "rgba(255,170,40,";
    grad.addColorStop(0, `${core}${0.95 * f})`);
    grad.addColorStop(0.5, `${edge}${0.6 * f})`);
    grad.addColorStop(1, `${edge}0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, muzzleY, r, 0, Math.PI * 2);
    ctx.fill();
    // Cross spark
    ctx.strokeStyle = `${core}${0.9 * f})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - r, muzzleY); ctx.lineTo(cx + r, muzzleY);
    ctx.moveTo(cx, muzzleY - r * 0.7); ctx.lineTo(cx, muzzleY + r * 0.7);
    ctx.stroke();
  }

  // --- Gun body: prefer the sprite; fall back to drawn shapes ---
  if (gunImg) {
    // Source generations aren't consistently framed (some fill the canvas,
    // some are a small centered graphic) — trim to actual content so every
    // tier scales/anchors the same way instead of floating at random sizes.
    const box = getGunBox(gunKey, gunImg);
    // Compact viewmodel anchored bottom-right (classic FPS) — sized off the
    // trimmed content so it never dominates the view. Aiming pulls it toward
    // center and slightly smaller (weapon raised to the eye).
    const aspect = box.h / (box.w || 1);
    let drawW = w * (0.30 - 0.05 * state.aim);
    let drawH = drawW * aspect;
    // Height cap: never let the visible part cover more than ~38% of the view.
    const maxH = h * 0.55;
    if (drawH > maxH) { drawH = maxH; drawW = drawH / aspect; }
    // Anchor: bottom edge below the frame so only the upper gun shows; nudge right at hip, center when aiming.
    const rightBias = (1 - state.aim) * (w * 0.16);
    const gx = cx - drawW / 2 + rightBias;
    const gy = baseY - drawH * 0.70; // ~30% of the sprite runs off the bottom
    if (oc) {
      // Overcharge glow behind the sprite.
      ctx.shadowColor = "rgba(125,227,255,0.9)";
      ctx.shadowBlur = 24;
    }
    ctx.drawImage(gunImg, box.x, box.y, box.w, box.h, gx, gy, drawW, drawH);
    ctx.shadowBlur = 0;
  } else {
    // Fallback: drawn barrel + receiver + grip.
    ctx.fillStyle = style.body;
    ctx.strokeStyle = oc ? "#7de3ff" : style.accent;
    ctx.lineWidth = 2;
    const barrelX = cx - barrelW / 2;
    const barrelTop = baseY - h * 0.20 - barrelLen;
    roundRectPath(ctx, barrelX, barrelTop, barrelW, barrelLen + h * 0.06, 4);
    ctx.fill();
    ctx.stroke();

    const bodyW = gunW * 1.7;
    const bodyH = h * 0.16;
    const bodyX = cx - bodyW * 0.5;
    const bodyY = baseY - h * 0.20;
    roundRectPath(ctx, bodyX, bodyY, bodyW, bodyH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = oc ? "rgba(125,227,255,0.85)" : `${style.accent}`;
    ctx.fillRect(bodyX + bodyW * 0.12, bodyY + bodyH * 0.28, bodyW * 0.5, Math.max(2, bodyH * 0.10));

    ctx.fillStyle = style.body;
    ctx.beginPath();
    ctx.moveTo(cx + bodyW * 0.10, bodyY + bodyH);
    ctx.lineTo(cx + bodyW * 0.34, h + recoil);
    ctx.lineTo(cx + bodyW * 0.02, h + recoil);
    ctx.lineTo(cx - bodyW * 0.02, bodyY + bodyH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number, r: number) {
  const rr = Math.min(r, wd / 2, ht / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + wd, y, x + wd, y + ht, rr);
  ctx.arcTo(x + wd, y + ht, x, y + ht, rr);
  ctx.arcTo(x, y + ht, x, y, rr);
  ctx.arcTo(x, y, x + wd, y, rr);
  ctx.closePath();
}

function drawScope(ctx: CanvasRenderingContext2D, w: number, h: number, state: InternalState) {
  const a = Math.max(0, Math.min(1, state.aim));
  const cx = w / 2, cy = h / 2;
  const isSniper = state.weaponTier >= WEAPON_TIERS.length - 1;
  ctx.save();
  // Darkened surround (vignette) that irises in as you aim. Sniper = full black scope.
  const r = Math.min(w, h) * (isSniper ? (0.46 - 0.12 * a) : 0.5);
  const surround = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r * 1.25);
  surround.addColorStop(0, `rgba(0,0,0,0)`);
  surround.addColorStop(1, `rgba(0,0,0,${(isSniper ? 0.98 : 0.5) * a})`);
  ctx.fillStyle = surround;
  ctx.fillRect(0, 0, w, h);

  ctx.globalAlpha = a;
  const accent = isSniper ? "#5fd08a" : "#e0a94a";

  // Scope ring
  ctx.strokeStyle = `rgba(0,0,0,${a})`;
  ctx.lineWidth = isSniper ? 10 : 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Crosshair — thin lines with a small centre gap, plus range ticks (sniper).
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  const gap = 10;
  ctx.beginPath();
  ctx.moveTo(cx - r, cy); ctx.lineTo(cx - gap, cy);
  ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + r, cy);
  ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy - gap);
  ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + r);
  ctx.stroke();
  if (isSniper) {
    ctx.beginPath();
    for (let i = 1; i <= 4; i++) {
      const off = (r / 5) * i;
      const tick = 5;
      ctx.moveTo(cx - tick, cy + off); ctx.lineTo(cx + tick, cy + off);
    }
    ctx.stroke();
    // Centre dot
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function render(ctx: CanvasRenderingContext2D, w: number, h: number, state: InternalState) {
  const zBuffer = new Float64Array(Math.floor(w)).fill(1e9);
  const p = state.player;
  const dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
  // Aim zoom: narrow the FOV plane toward half-width at full aim.
  activeFov = FOV_FACTOR * (1 - 0.5 * state.aim);
  const planeX = -dirY * activeFov, planeY = dirX * activeFov;

  // Screen shake: jitter the world render (overlays reset below).
  const shake = state.screenShake > 0 ? state.screenShake : 0;
  const shakeX = shake > 0 ? (Math.random() - 0.5) * shake * 14 : 0;
  const shakeY = shake > 0 ? (Math.random() - 0.5) * shake * 14 : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);
  ctx.fillStyle = "#1c2024"; ctx.fillRect(0, 0, w, h / 2);
  ctx.fillStyle = "#0e1012"; ctx.fillRect(0, h / 2, w, h / 2);

  const columnStep = Math.max(1, Math.floor(w / 320));
  for (let x = 0; x < w; x += columnStep) {
    const cameraX = (2 * x) / w - 1;
    const rayDirX = dirX + planeX * cameraX;
    const rayDirY = dirY + planeY * cameraX;
    let mapX = Math.floor(p.x), mapY = Math.floor(p.y);
    const deltaDistX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX);
    const deltaDistY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY);
    let stepXi: number, stepYi: number, sideDistX: number, sideDistY: number;
    if (rayDirX < 0) { stepXi = -1; sideDistX = (p.x - mapX) * deltaDistX; }
    else { stepXi = 1; sideDistX = (mapX + 1 - p.x) * deltaDistX; }
    if (rayDirY < 0) { stepYi = -1; sideDistY = (p.y - mapY) * deltaDistY; }
    else { stepYi = 1; sideDistY = (mapY + 1 - p.y) * deltaDistY; }
    let side = 0, hit = false, iter = 0;
    while (!hit && iter < 64) {
      iter++;
      if (sideDistX < sideDistY) { sideDistX += deltaDistX; mapX += stepXi; side = 0; }
      else { sideDistY += deltaDistY; mapY += stepYi; side = 1; }
      if (mapX < 0 || mapY < 0 || mapX >= GRID_W || mapY >= GRID_H) hit = true;
      else if (state.grid[mapY][mapX] !== 0) hit = true;
    }
    const perpDist = side === 0 ? (sideDistX - deltaDistX) : (sideDistY - deltaDistY);
    const dist = Math.max(0.05, perpDist);
    for (let s = 0; s < columnStep && x + s < w; s++) zBuffer[x + s] = dist;
    const lineHeight = Math.floor(h / dist);
    const drawStart = Math.max(0, -lineHeight / 2 + h / 2);
    const drawEnd = Math.min(h, lineHeight / 2 + h / 2);
    const fog = Math.max(0.12, 1 - dist / MAX_FOG_DIST);
    const base = side === 1 ? [58, 66, 74] : [78, 86, 96];
    const cellVal = (mapX >= 0 && mapY >= 0 && mapX < GRID_W && mapY < GRID_H) ? state.grid[mapY][mapX] : 1;
    const isDoor = cellVal === 2;
    const tex = isDoor ? getAsset("wallDoor") : getAsset("wallMetal");
    if (tex && tex.naturalWidth > 0) {
      // Texture-mapped wall column. Find where the ray hit along the wall (wallX).
      let wallX = side === 0 ? p.y + dist * rayDirY : p.x + dist * rayDirX;
      wallX -= Math.floor(wallX);
      let texX = Math.floor(wallX * tex.naturalWidth);
      if ((side === 0 && rayDirX > 0) || (side === 1 && rayDirY < 0)) texX = tex.naturalWidth - texX - 1;
      texX = Math.max(0, Math.min(tex.naturalWidth - 1, texX));
      ctx.drawImage(
        tex,
        texX, 0, 1, tex.naturalHeight,
        x, drawStart, columnStep, Math.max(1, drawEnd - drawStart)
      );
      // Shade with fog + side darkening drawn on top.
      const shade = 1 - fog;
      if (shade > 0) {
        ctx.fillStyle = `rgba(6,8,10,${Math.min(0.88, shade)})`;
        ctx.fillRect(x, drawStart, columnStep, Math.max(1, drawEnd - drawStart));
      }
      if (side === 1) {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(x, drawStart, columnStep, Math.max(1, drawEnd - drawStart));
      }
    } else {
      const col = isDoor
        ? `rgb(${Math.floor(180 * fog)},${Math.floor(120 * fog)},${Math.floor(30 * fog)})`
        : `rgb(${Math.floor(base[0] * fog)},${Math.floor(base[1] * fog)},${Math.floor(base[2] * fog)})`;
      ctx.fillStyle = col;
      ctx.fillRect(x, drawStart, columnStep, drawEnd - drawStart);
    }
  }

  const sprites: { x: number; y: number; type: string; enemy?: SBEnemy; ttl?: number }[] = [];
  for (const e of state.enemies) if (e.alive) sprites.push({ x: e.x, y: e.y, type: "enemy", enemy: e });
  sprites.push({ x: state.ally.x, y: state.ally.y, type: "ally" });
  for (const k of state.kiosks) if (!k.used) sprites.push({ x: k.x, y: k.y, type: "kiosk" });
  for (const pk of state.ammoPickups) sprites.push({ x: pk.x, y: pk.y, type: "ammo" });
  for (const g of state.grenadeProjectiles) sprites.push({ x: g.x, y: g.y, type: "grenade" });
  for (const ex of state.explosions) sprites.push({ x: ex.x, y: ex.y, type: "explosion", ttl: ex.ttl });
  const activeSector = state.sectors.find((s) => !s.cleared);
  if (activeSector && isFinalSector(activeSector)) sprites.push({ x: state.extraction.x, y: state.extraction.y, type: "extraction" });

  sprites.sort((a, b) => {
    const da = (a.x - p.x) ** 2 + (a.y - p.y) ** 2;
    const db = (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
    return db - da;
  });
  for (const s of sprites) {
    if (s.type === "enemy" && s.enemy) {
      const opts = { hitFlash: s.enemy.hitFlash, hpFrac: s.enemy.hp / s.enemy.maxHp };
      // Per-kind color + letter so threats read at a glance.
      const kindColor = s.enemy.kind === "charger" ? "#ff7a2f"
        : s.enemy.kind === "sniper" ? "#c26bff"
        : s.enemy.kind === "shielded" ? "#4aa3ff"
        : s.enemy.kind === "zombie" ? "#6a8f5a"
        : "#c23b3b";
      const kindLabel = s.enemy.kind === "charger" ? "C"
        : s.enemy.kind === "sniper" ? "S"
        : s.enemy.kind === "shielded" ? "▮"
        : s.enemy.kind === "zombie" ? "Z"
        : "";
      const kindAsset: SBAssetKey = s.enemy.kind === "charger" ? "enemyCharger"
        : s.enemy.kind === "sniper" ? "enemySniper"
        : s.enemy.kind === "shielded" ? "enemyShielded"
        : s.enemy.kind === "zombie" ? ZOMBIE_ASSET_KEYS[(s.enemy.variant ?? 0) % ZOMBIE_ASSET_KEYS.length]
        : "enemy";
      const img = getAsset(kindAsset);
      const spriteScale = s.enemy.kind === "zombie" ? 0.58 : 0.72;
      if (img) drawSpriteImage(ctx, state, w, h, s.x, s.y, img, spriteScale, zBuffer, opts);
      else drawBillboard(ctx, state, w, h, s.x, s.y, kindColor, "#1a0d0d", 0.62, zBuffer, kindLabel || undefined, opts);
    } else if (s.type === "ally") {
      const img = getAsset("ally");
      const downed = state.ally.downed;
      const hpFrac = state.ally.hp / state.ally.maxHp;
      if (img) drawSpriteImage(ctx, state, w, h, s.x, s.y, img, 0.72, zBuffer, downed ? { alpha: 0.35 } : { hpFrac });
      else drawBillboard(ctx, state, w, h, s.x, s.y, downed ? "#5b6770" : "#3ba0c2", "#0d2b3a", 0.62, zBuffer);
    } else if (s.type === "kiosk") {
      const img = getAsset("terminal");
      if (img) drawSpriteImage(ctx, state, w, h, s.x, s.y, img, 0.62, zBuffer);
      else drawBillboard(ctx, state, w, h, s.x, s.y, "#f5c542", "#5a4406", 0.55, zBuffer, "?");
    } else if (s.type === "ammo") {
      const img = getAsset("ammo");
      if (img) drawSpriteImage(ctx, state, w, h, s.x, s.y, img, 0.34, zBuffer);
      else drawBillboard(ctx, state, w, h, s.x, s.y, "#7dd3fc", "#0c4a6e", 0.3, zBuffer, "+");
    } else if (s.type === "extraction") {
      const img = getAsset("extraction");
      if (img) drawSpriteImage(ctx, state, w, h, s.x, s.y, img, 0.8, zBuffer);
      else drawBillboard(ctx, state, w, h, s.x, s.y, "#f5c542", "#5a4406", 0.8, zBuffer, "EXIT");
    } else if (s.type === "grenade") {
      const img = getAsset("grenade");
      if (img) drawSpriteImage(ctx, state, w, h, s.x, s.y, img, 0.16, zBuffer);
      else drawBillboard(ctx, state, w, h, s.x, s.y, "#3a4a3a", "#111", 0.16, zBuffer);
    } else if (s.type === "explosion") {
      // Grows and fades over its 0.35s lifetime (ttl counts down from 0.35).
      const progress = 1 - Math.max(0, Math.min(1, (s.ttl ?? 0) / 0.35));
      const img = getAsset("explosion");
      if (img) drawSpriteImage(ctx, state, w, h, s.x, s.y, img, 0.5 + progress * 0.8, zBuffer, { alpha: 1 - progress * 0.7 });
      else drawBillboard(ctx, state, w, h, s.x, s.y, "#ffd36b", "#ff7a2f", 0.5 + progress * 0.8, zBuffer);
    }
  }

  ctx.restore(); // end shake transform — overlays draw un-shaken

  drawMinimap(ctx, w, h, state);

  // First-person weapon viewmodel + bullet tracer + barrel muzzle flash.
  drawWeapon(ctx, w, h, state);

  // Scope overlay when aiming down sights.
  if (state.aim > 0.01) drawScope(ctx, w, h, state);

  if (state.damageVignette > 0) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
    g.addColorStop(0, "rgba(180,0,0,0)");
    g.addColorStop(1, `rgba(180,0,0,${Math.min(0.55, state.damageVignette * 0.55)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  if (state.player.downed) {
    ctx.fillStyle = "rgba(80,0,0,0.35)";
    ctx.fillRect(0, 0, w, h);
  }
}

export interface SectorBreachEngineResult {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  hud: SBHud;
  canvasError: boolean;
  controls: SBControls;
  muted: boolean;
}

export function useSectorBreachEngine(vocabPairs: VocabPair[], mode: "campaign" | "tdm" | "zombies" = "campaign", tdmWeapon = 0): SectorBreachEngineResult {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasError, setCanvasError] = useState(false);
  const startedRef = useRef(false);
  const dimsRef = useRef({ width: 0, height: 0 });

  const [muted, setMuted] = useState(false);

  // Kick off art + sound asset loading once on mount (no-op on server / if already loaded).
  useEffect(() => { loadSBAssets(); loadSBSounds(); }, []);

  const vocabRef = useRef(vocabPairs);
  useEffect(() => { vocabRef.current = vocabPairs; }, [vocabPairs]);
  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  const tdmWeaponRef = useRef(tdmWeapon);
  useEffect(() => { tdmWeaponRef.current = tdmWeapon; }, [tdmWeapon]);

  // Spaced-repetition scheduler (the learning layer). Rebuilt if the note set changes.
  const schedulerRef = useRef<VocabScheduler>(new VocabScheduler(vocabPairs));
  useEffect(() => { schedulerRef.current = new VocabScheduler(vocabPairs); }, [vocabPairs]);

  const stateRef = useRef<InternalState | null>(null);
  const heldRef = useRef({ fwd: false, back: false, left: false, right: false });
  const joyRef = useRef({ x: 0, y: 0, active: false });
  const shootHeldRef = useRef(false);
  const interactHeldRef = useRef(false);
  const reloadRequestRef = useRef(false);
  const aimHeldRef = useRef(false);
  const dashRequestRef = useRef(false);
  const grenadeRequestRef = useRef(false);

  const lastHudRef = useRef<SBHud | null>(null);
  const [hud, setHud] = useState<SBHud>({
    screenMode: "playing", level: 0, levelName: LEVELS[0].name, totalLevels: LEVELS.length,
    hp: MAX_HP, maxHp: MAX_HP, ammo: WEAPON_TIERS[0].clip, clip: WEAPON_TIERS[0].clip,
    weaponName: WEAPON_TIERS[0].name, objective: "Sector 1: Eliminate hostiles (3 left)",
    downed: false, quiz: null, kills: 0, elapsed: 0, success: false,
    hitMarker: 0, killPulse: 0, blips: [], player: { x: 2.5, y: 2.5, angle: 0.3 },
    banner: null, canReload: false, streak: 0, overcharge: 0, grenades: 1, dashReady: true, quizFeedback: null, recap: null, mode: "campaign", blueScore: 0, redScore: 0, scoreLimit: 0, wave: 0,
  });

  const sectorEnemiesRemaining = useCallback((state: InternalState, id: number) => {
    return state.enemies.filter((e) => e.sector === id && e.alive).length;
  }, []);

  const objectiveLabel = useCallback((state: InternalState) => {
    const active = state.sectors.find((s) => !s.cleared);
    if (!active) return "Extraction reached";
    if (isFinalSector(active)) return active.label;
    return `${active.label} (${sectorEnemiesRemaining(state, active.id)} left)`;
  }, [sectorEnemiesRemaining]);

  const checkSectorClear = useCallback((state: InternalState) => {
    for (const s of state.sectors) {
      if (s.cleared || isFinalSector(s)) continue;
      if (sectorEnemiesRemaining(state, s.id) === 0) {
        s.cleared = true;
        for (const [dx, dy] of s.doors) state.grid[dy][dx] = 0;
        playSound("door");
        const next = state.sectors.find((z) => !z.cleared);
        state.banner = {
          text: next ? `Sector ${s.id} cleared — ${isFinalSector(next) ? "reach extraction" : "advance"}` : `Sector ${s.id} cleared`,
          tone: "success", ttl: 2.6,
        };
      }
    }
  }, [sectorEnemiesRemaining]);

  const openQuiz = useCallback((state: InternalState, context: SBQuizContext, duration = 0) => {
    // Spaced-repetition: let the scheduler pick which word to surface.
    const pair = schedulerRef.current.pickNext();
    const q = pair ? schedulerRef.current.buildQuestion(pair) : makeQuestion(vocabRef.current);
    const word = pair ? pair.word : q.options[q.correctIndex];
    state.quiz = { context, word, text: q.text, options: q.options, correctIndex: q.correctIndex, duration, elapsed: 0, resolved: false };
  }, []);

  const onQuizResult = useCallback((state: InternalState, context: SBQuizContext, correct: boolean) => {
    if (context === "kiosk") {
      if (correct) {
        state.weaponTier = Math.min(WEAPON_TIERS.length - 1, state.weaponTier + 1);
        state.ammo = WEAPON_TIERS[state.weaponTier].clip;
        if (state.kiosks[0]) state.kiosks[0].used = true;
        playSound("upgrade");
      }
    } else if (context === "reload") {
      if (correct) { state.ammo = WEAPON_TIERS[state.weaponTier].clip; playSound("reload"); }
    } else if (context === "revive") {
      if (correct) {
        state.player.downed = false;
        state.player.hp = Math.floor(MAX_HP * 0.4);
        playSound("revive");
      } else {
        state.over = true;
        state.screenMode = "gameover";
        playSound("gameover");
      }
    }
  }, []);

  const resolveQuizNow = useCallback((state: InternalState, correct: boolean) => {
    if (!state.quiz || state.quiz.resolved) return;
    state.quiz.resolved = true;
    const context = state.quiz.context;
    const word = state.quiz.word;
    // Correct → quick confirm; wrong → linger ~1.8s showing the right pairing.
    state.quizFlash = { correct, ttl: correct ? 0.6 : 1.8, word, definition: state.quiz.text };
    // Learning layer: record the result for spaced repetition.
    if (word) schedulerRef.current.recordResult(word, correct);
    // Reward-forward stakes: correct answers build a streak + grant overcharge.
    // Wrong answers only break the streak — never an HP/combat penalty.
    if (correct) {
      state.streak += 1;
      state.overcharge = Math.max(state.overcharge, 4); // 4s of faster fire
      // TDM: correct answers also patch up the squadmate.
      if (state.mode === "tdm" && !state.ally.downed) {
        state.ally.hp = Math.min(state.ally.maxHp, state.ally.hp + 15);
      }
      // Every STREAK_PER_GRENADE correct answers grants a grenade charge.
      state.grenadeProgress += 1;
      if (state.grenadeProgress >= STREAK_PER_GRENADE) {
        state.grenadeProgress = 0;
        if (state.grenades < MAX_GRENADES) {
          state.grenades += 1;
          state.banner = { text: "+1 Grenade (G)", tone: "success", ttl: 1.6 };
        }
      }
    } else {
      state.streak = 0;
    }
    onQuizResult(state, context, correct);
    state.quiz = null;
  }, [onQuizResult]);

  const tryShoot = useCallback((state: InternalState) => {
    if (state.player.downed || state.quiz) return;
    if (state.fireCooldown > 0) return;
    const tier = WEAPON_TIERS[state.weaponTier];
    if (state.ammo <= 0) { openQuiz(state, "reload"); return; }
    state.ammo--;
    // Overcharge (from a correct answer) fires ~40% faster.
    state.fireCooldown = state.overcharge > 0 ? tier.cooldown * 0.6 : tier.cooldown;
    state.muzzleFlash = 0.08;
    state.screenShake = Math.max(state.screenShake, 0.05);
    playSound("shoot");
    const p = state.player;

    // Apply a hit to one enemy (handles shielded soak + kill bookkeeping).
    const applyHit = (e: SBEnemy, rawDmg: number) => {
      let dmg = rawDmg;
      if (e.kind === "shielded" && e.special < 3) { e.special += 1; dmg = rawDmg * 0.2; }
      e.hp -= dmg;
      e.hitFlash = 0.18;
      e.alerted = true;
      if (e.hp <= 0 && e.alive) {
        e.alive = false;
        state.kills++;
        state.killPulse++;
        state.screenShake = Math.max(state.screenShake, 0.22);
        playSound("kill");
        if (Math.random() < AMMO_DROP_CHANCE) state.ammoPickups.push({ x: e.x, y: e.y });
        checkSectorClear(state);
      }
    };

    // --- Shotgun: wide multi-pellet spread, strong up close, falls off with range ---
    if (tier.name === "Shotgun") {
      state.screenShake = Math.max(state.screenShake, 0.28);
      let anyHit = false;
      const range = SHOOT_RANGE * 0.55; // short range
      for (const e of state.enemies) {
        if (!e.alive) continue;
        const dx = e.x - p.x, dy = e.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range) continue;
        let diff = Math.atan2(dy, dx) - p.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > SHOTGUN_SPREAD) continue;
        if (!hasLOS(state.grid, p.x, p.y, e.x, e.y)) continue;
        // Pellets that land scale with how centered + close the target is.
        const centerFrac = 1 - Math.abs(diff) / SHOTGUN_SPREAD;
        const rangeFrac = 1 - dist / range;
        const pellets = Math.max(1, Math.round(SHOTGUN_PELLETS * centerFrac * (0.4 + 0.6 * rangeFrac)));
        applyHit(e, tier.damage * pellets);
        anyHit = true;
      }
      if (anyHit) { state.hitMarker = 0.2; playSound("hit"); }
      state.tracer = { ttl: 0.09, hit: anyHit };
      return;
    }

    let best: SBEnemy | null = null, bestDist = Infinity;
    // Aiming extends effective range and tightens the aim cone (scoped precision).
    const aimRange = SHOOT_RANGE * (1 + 0.8 * state.aim);
    const aimCone = SHOOT_TOLERANCE * (1 - 0.4 * state.aim);
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > aimRange) continue;
      const angleTo = Math.atan2(dy, dx);
      let diff = angleTo - p.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > aimCone) continue;
      if (!hasLOS(state.grid, p.x, p.y, e.x, e.y)) continue;
      if (dist < bestDist) { bestDist = dist; best = e; }
    }
    if (best) {
      // Shielded enemies soak most frontal damage until their shield is worn down
      // (special acts as shield HP). Chip the shield first, then the body.
      let dmg = tier.damage;
      if (best.kind === "shielded" && best.special < 3) { best.special += 1; dmg = tier.damage * 0.2; }
      best.hp -= dmg;
      best.hitFlash = 0.18;
      best.alerted = true;
      state.hitMarker = 0.2;
      playSound("hit");
      if (best.hp <= 0) {
        best.alive = false;
        state.kills++;
        state.killPulse++;
        state.screenShake = Math.max(state.screenShake, 0.22);
        playSound("kill");
        if (Math.random() < AMMO_DROP_CHANCE) state.ammoPickups.push({ x: best.x, y: best.y });
        checkSectorClear(state);
      }
      state.tracer = { ttl: 0.09, hit: true };
    } else {
      state.tracer = { ttl: 0.09, hit: false };
    }
  }, [openQuiz, checkSectorClear]);

  const tryInteract = useCallback((state: InternalState) => {
    if (state.player.downed || state.quiz) return;
    const p = state.player;
    for (const k of state.kiosks) {
      if (k.used) continue;
      if (Math.hypot(k.x - p.x, k.y - p.y) < 1.1) { openQuiz(state, "kiosk"); return; }
    }
  }, [openQuiz]);

  const tryReload = useCallback((state: InternalState) => {
    if (state.player.downed || state.quiz) return;
    if (state.ammo >= WEAPON_TIERS[state.weaponTier].clip) return;
    openQuiz(state, "reload");
  }, [openQuiz]);

  const moveToward = useCallback((state: InternalState, entity: { x: number; y: number }, tx: number, ty: number, speed: number, dt: number) => {
    const dx = tx - entity.x, dy = ty - entity.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.05) return;
    const nx = dx / dist, ny = dy / dist;
    const stepX = nx * speed * dt, stepY = ny * speed * dt;
    if (!isSolid(state.grid, entity.x + stepX + Math.sign(stepX) * PLAYER_RADIUS, entity.y)) entity.x += stepX;
    if (!isSolid(state.grid, entity.x, entity.y + stepY + Math.sign(stepY) * PLAYER_RADIUS)) entity.y += stepY;
  }, []);

  const updateEnemies = useCallback((state: InternalState, dt: number) => {
    const p = state.player;
    const a = state.ally;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      // Target selection: campaign reds only ever hunt the player; TDM reds
      // hunt whichever blue (player or squadmate) is closest and standing.
      const targets: { x: number; y: number; isAlly: boolean }[] = [];
      if (!p.downed) targets.push({ x: p.x, y: p.y, isAlly: false });
      if (state.mode === "tdm" && !a.downed) targets.push({ x: a.x, y: a.y, isAlly: true });
      if (targets.length === 0) continue;
      let tgt = targets[0];
      let dist = Math.hypot(tgt.x - e.x, tgt.y - e.y);
      for (let i = 1; i < targets.length; i++) {
        const d = Math.hypot(targets[i].x - e.x, targets[i].y - e.y);
        if (d < dist) { tgt = targets[i]; dist = d; }
      }
      // TDM reds are hunters, not sentries — always in the fight. Campaign
      // reds hold their sector until a blue enters line of sight.
      if (state.mode === "tdm") e.alerted = true;
      if (!e.alerted && dist < e.sightRange && hasLOS(state.grid, e.x, e.y, tgt.x, tgt.y)) e.alerted = true;
      if (!e.alerted) continue;
      const dealDamage = (dmg: number) => {
        if (!tgt.isAlly) {
          p.hp -= dmg;
          state.damageVignette = Math.min(1, state.damageVignette + 0.5);
          state.screenShake = Math.max(state.screenShake, 0.18);
          playSound("hurt");
          if (p.hp <= 0 && !p.downed) { p.hp = 0; p.downed = true; }
        } else {
          a.hp -= dmg;
          if (a.hp <= 0 && !a.downed) {
            a.hp = 0;
            a.downed = true;
            a.respawnTimer = 0;
            state.redScore += 1; // squadmate frags count for red
            state.banner = { text: "Squadmate down — respawning", tone: "alert", ttl: 2 };
            playSound("hurt");
          }
        }
      };

      if (e.kind === "zombie") {
        // Relentless shamble straight at the target; bites on contact.
        moveToward(state, e, tgt.x, tgt.y, e.speed ?? 1.0, dt);
        if (e.special > 0) e.special -= dt;
        if (dist < 0.85 && e.special <= 0) { dealDamage(e.dmg); e.special = 1.0; }
      } else if (e.kind === "charger") {
        // Rushes fast, no ranged attack; damages on contact with a short cooldown.
        moveToward(state, e, tgt.x, tgt.y, 2.6, dt);
        if (e.special > 0) e.special -= dt;
        if (dist < 0.9 && e.special <= 0) { dealDamage(e.dmg); e.special = 0.8; }
      } else if (e.kind === "sniper") {
        // Holds position at range; slow, heavy, accurate shots. Backs off if you close.
        if (dist < 4) moveToward(state, e, e.x * 2 - tgt.x, e.y * 2 - tgt.y, 1.0, dt); // retreat
        e.fireAccum += dt;
        if (e.fireAccum >= e.fireInterval && hasLOS(state.grid, e.x, e.y, tgt.x, tgt.y)) {
          e.fireAccum = 0;
          // Snipers are accurate at long range (opposite of grunts).
          const missChance = Math.max(0.05, 0.35 - dist / 30);
          if (Math.random() > missChance) dealDamage(e.dmg);
        }
      } else {
        // grunt & shielded: approach, then fire at close-ish range.
        const closeAt = e.kind === "shielded" ? 1.6 : 2.4;
        const moveSpeed = e.kind === "shielded" ? 1.0 : 1.3;
        if (dist > closeAt) {
          moveToward(state, e, tgt.x, tgt.y, moveSpeed, dt);
        } else {
          e.fireAccum += dt;
          if (e.fireAccum >= e.fireInterval && hasLOS(state.grid, e.x, e.y, tgt.x, tgt.y)) {
            e.fireAccum = 0;
            const missChance = Math.min(0.5, dist / 14);
            if (Math.random() > missChance) dealDamage(e.dmg);
          }
        }
      }
    }
  }, [moveToward]);

  const updateAlly = useCallback((state: InternalState, dt: number) => {
    const a = state.ally, p = state.player;
    // TDM: the squadmate can be fragged — sit out the respawn timer, then re-enter at base.
    if (state.mode === "tdm" && a.downed) {
      a.respawnTimer += dt;
      if (a.respawnTimer >= TDM_RESPAWN_DELAY) {
        a.downed = false;
        a.hp = a.maxHp;
        a.respawnTimer = 0;
        a.x = 3.5;
        a.y = 6.4;
        state.banner = { text: "Squadmate back in the fight", tone: "success", ttl: 1.6 };
      }
      return;
    }
    if (p.downed) {
      moveToward(state, a, p.x, p.y, 2.0, dt);
      const dist = Math.hypot(a.x - p.x, a.y - p.y);
      // In TDM the player auto-respawns (handled in stepSim); campaign and
      // zombies both use the squadmate revive quiz.
      if (state.mode !== "tdm" && dist < 1.15 && !state.quiz) openQuiz(state, "revive", 8);
      return;
    }
    const behindX = p.x - Math.cos(p.angle) * 1.6, behindY = p.y - Math.sin(p.angle) * 1.6;
    const dist = Math.hypot(a.x - behindX, a.y - behindY);
    if (dist > 0.3) moveToward(state, a, behindX, behindY, 2.2, dt);

    // Squad fire support. In TDM and Zombies the squadmate is a real fragger:
    // quicker shots at the nearest visible hostile, and your Overcharge (earned
    // by correct answers) nearly doubles their rate of fire.
    const fireInterval = state.mode !== "campaign" ? (state.overcharge > 0 ? 0.7 : 1.2) : 1.5;
    const fireDamage = state.mode !== "campaign" ? 12 : 10;
    const fireRange = state.mode !== "campaign" ? 8 : 7;
    a.supportAccum += dt;
    if (a.supportAccum >= fireInterval) {
      a.supportAccum = 0;
      let best: SBEnemy | null = null, bestD = Infinity;
      for (const e of state.enemies) {
        if (!e.alive) continue;
        if (state.mode === "campaign" && !e.alerted) continue; // campaign ally never opens a fight
        const d = Math.hypot(e.x - a.x, e.y - a.y);
        if (d < fireRange && d < bestD && hasLOS(state.grid, a.x, a.y, e.x, e.y)) { best = e; bestD = d; }
      }
      if (best) {
        best.alerted = true;
        best.hp -= fireDamage;
        best.hitFlash = 0.18;
        if (best.hp <= 0) { best.alive = false; state.kills++; state.killPulse++; playSound("kill"); checkSectorClear(state); }
      }
    }
  }, [moveToward, openQuiz, checkSectorClear]);

  const stepSim = useCallback((state: InternalState, dt: number) => {
    state.elapsed += dt;
    if (state.fireCooldown > 0) state.fireCooldown -= dt;
    if (state.muzzleFlash > 0) state.muzzleFlash -= dt;
    if (state.tracer) { state.tracer.ttl -= dt; if (state.tracer.ttl <= 0) state.tracer = null; }
    // Ease aim-down-sights toward held state (can't aim while downed or quizzing).
    {
      const target = aimHeldRef.current && !state.player.downed && !state.quiz ? 1 : 0;
      state.aim += (target - state.aim) * Math.min(1, AIM_SPEED * dt);
      if (Math.abs(target - state.aim) < 0.01) state.aim = target;
    }
    if (state.overcharge > 0) state.overcharge = Math.max(0, state.overcharge - dt);
    if (state.hitMarker > 0) state.hitMarker -= dt;
    if (state.damageVignette > 0) state.damageVignette = Math.max(0, state.damageVignette - dt * 1.6);
    if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 1.4);
    if (state.quizFlash) { state.quizFlash.ttl -= dt; if (state.quizFlash.ttl <= 0) state.quizFlash = null; }
    if (state.banner) { state.banner.ttl -= dt; if (state.banner.ttl <= 0) state.banner = null; }
    for (const e of state.enemies) if (e.hitFlash > 0) e.hitFlash -= dt;

    // --- Abilities: cooldowns, grenade projectiles, explosions ---
    if (state.dashCooldown > 0) state.dashCooldown = Math.max(0, state.dashCooldown - dt);
    if (state.dashTime > 0) state.dashTime = Math.max(0, state.dashTime - dt);
    if (state.explosions.length) {
      for (const ex of state.explosions) ex.ttl -= dt;
      state.explosions = state.explosions.filter((ex) => ex.ttl > 0);
    }
    if (state.grenadeProjectiles.length) {
      const survivors: typeof state.grenadeProjectiles = [];
      for (const g of state.grenadeProjectiles) {
        g.fuse -= dt;
        const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt;
        if (isSolid(state.grid, nx, g.y)) g.vx *= -0.4; else g.x = nx;
        if (isSolid(state.grid, g.x, ny)) g.vy *= -0.4; else g.y = ny;
        if (g.fuse <= 0) {
          // Detonate: area damage to enemies (ignores shields), FX.
          state.explosions.push({ x: g.x, y: g.y, ttl: 0.35 });
          state.screenShake = Math.max(state.screenShake, 0.35);
          playSound("kill");
          for (const e of state.enemies) {
            if (!e.alive) continue;
            const d = Math.hypot(e.x - g.x, e.y - g.y);
            if (d <= GRENADE_RADIUS) {
              e.hp -= 70 * (1 - d / GRENADE_RADIUS) + 20;
              e.hitFlash = 0.2; e.alerted = true;
              if (e.hp <= 0) { e.alive = false; state.kills++; state.killPulse++; checkSectorClear(state); }
            }
          }
        } else survivors.push(g);
      }
      state.grenadeProjectiles = survivors;
    }

    // --- Team Deathmatch: scoring + respawns ---
    if (state.mode === "tdm") {
      // Blue scores one per enemy frag (kills is our frag counter).
      state.blueScore = state.kills;
      // Respawn dead red enemies at their home spawn after a delay.
      for (const e of state.enemies) {
        if (e.alive) continue;
        e.respawnTimer = (e.respawnTimer ?? 0) + dt;
        if (e.respawnTimer >= TDM_RESPAWN_DELAY) {
          e.alive = true;
          e.hp = e.maxHp;
          e.x = e.spawnX ?? e.x;
          e.y = e.spawnY ?? e.y;
          e.alerted = false;
          e.respawnTimer = 0;
          e.special = 0;
        }
      }
      // If the player goes down in TDM, Red scores and you respawn (no revive quiz).
      if (state.player.downed) {
        state.redScore += 1;
        state.player.downed = false;
        state.player.hp = MAX_HP;
        state.player.x = 3.5; state.player.y = 7.5;
        state.banner = { text: "You were fragged — respawned", tone: "alert", ttl: 1.6 };
      }
      // Win / lose at the score limit.
      if (state.blueScore >= state.scoreLimit) {
        state.over = true; state.screenMode = "complete";
        playSound("upgrade");
      } else if (state.redScore >= state.scoreLimit) {
        state.over = true; state.screenMode = "gameover";
        playSound("gameover");
      }
    }

    // --- Zombies: wave cycle. Clear the horde -> breather + heal -> next wave. ---
    if (state.mode === "zombies" && !state.over) {
      if (state.intermission > 0) {
        state.intermission -= dt;
        if (state.intermission <= 0) {
          state.intermission = 0;
          spawnZombieWave(state);
        }
      } else if (!state.enemies.some((e) => e.alive)) {
        state.intermission = ZOMBIE_INTERMISSION;
        if (state.wave > 0) {
          state.player.hp = Math.min(MAX_HP, state.player.hp + ZOMBIE_WAVE_HEAL);
          state.banner = { text: `Wave ${state.wave} cleared — +${ZOMBIE_WAVE_HEAL} HP`, tone: "success", ttl: 2.5 };
          playSound("upgrade");
        }
      }
    }

    // Track explored cells around the player for the minimap.
    {
      const gx = Math.floor(state.player.x), gy = Math.floor(state.player.y);
      for (let yy = gy - 1; yy <= gy + 1; yy++)
        for (let xx = gx - 1; xx <= gx + 1; xx++)
          if (xx >= 0 && yy >= 0 && xx < GRID_W && yy < GRID_H) state.explored[yy][xx] = true;
    }

    if (!state.quiz && !state.player.downed) {
      const p = state.player;
      let moveAxis = 0, turnAxis = 0;
      if (joyRef.current.active) { moveAxis = -joyRef.current.y; turnAxis = joyRef.current.x; }
      else {
        if (heldRef.current.fwd) moveAxis += 1;
        if (heldRef.current.back) moveAxis -= 1;
        if (heldRef.current.right) turnAxis += 1;
        if (heldRef.current.left) turnAxis -= 1;
      }
      // Aiming slows the turn for steadier shots (down to ~55% at full aim).
      p.angle += turnAxis * TURN_SPEED * (1 - 0.45 * state.aim) * dt;
      const dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
      // Dash overrides normal speed with a forward burst while active.
      const speed = state.dashTime > 0 ? DASH_SPEED : MOVE_SPEED;
      const dashAxis = state.dashTime > 0 ? 1 : moveAxis; // dash always goes forward
      const stepX = dirX * dashAxis * speed * dt;
      const stepY = dirY * dashAxis * speed * dt;
      if (!isSolid(state.grid, p.x + stepX + Math.sign(stepX) * PLAYER_RADIUS, p.y)) p.x += stepX;
      if (!isSolid(state.grid, p.x, p.y + stepY + Math.sign(stepY) * PLAYER_RADIUS)) p.y += stepY;

      if (shootHeldRef.current) tryShoot(state);
      if (interactHeldRef.current) tryInteract(state);
      if (reloadRequestRef.current) { reloadRequestRef.current = false; tryReload(state); }

      // Dash (Q / button): forward burst on a cooldown.
      if (dashRequestRef.current) {
        dashRequestRef.current = false;
        if (state.dashCooldown <= 0 && state.dashTime <= 0) {
          state.dashTime = DASH_DURATION;
          state.dashCooldown = DASH_COOLDOWN;
        }
      }
      // Grenade (G / button): throw forward if a charge is available.
      if (grenadeRequestRef.current) {
        grenadeRequestRef.current = false;
        if (state.grenades > 0) {
          state.grenades -= 1;
          state.grenadeProjectiles.push({
            x: p.x + dirX * 0.6, y: p.y + dirY * 0.6,
            vx: dirX * GRENADE_SPEED, vy: dirY * GRENADE_SPEED, fuse: GRENADE_FUSE,
          });
          playSound("shoot");
        }
      }

      // Auto-collect nearby ammo pickups.
      if (state.ammoPickups.length > 0) {
        const tier = WEAPON_TIERS[state.weaponTier];
        state.ammoPickups = state.ammoPickups.filter((pk) => {
          if (Math.hypot(pk.x - p.x, pk.y - p.y) < 0.7) {
            state.ammo = Math.min(tier.clip, state.ammo + Math.ceil(tier.clip * 0.4));
            playSound("pickup");
            return false;
          }
          return true;
        });
      }

      const active = state.sectors.find((s) => !s.cleared);
      if (state.mode === "campaign" && active && isFinalSector(active)) {
        if (Math.hypot(p.x - state.extraction.x, p.y - state.extraction.y) < 1.1) {
          active.cleared = true;
          if (state.level < LEVELS.length - 1) {
            // Advance to the next level (handled in frame()).
            state.pendingAdvance = true;
            state.over = true;
          } else {
            // Final level cleared — campaign complete.
            state.over = true;
            state.screenMode = "complete";
          }
        }
      }
    }

    if (!state.quiz) updateEnemies(state, dt);
    updateAlly(state, dt);

    if (state.quiz && state.quiz.duration > 0) {
      state.quiz.elapsed += dt;
      if (state.quiz.elapsed >= state.quiz.duration && !state.quiz.resolved) resolveQuizNow(state, false);
    }
  }, [tryShoot, tryInteract, tryReload, updateEnemies, updateAlly, resolveQuizNow, checkSectorClear]);

  const publishHud = useCallback((state: InternalState) => {
    const tier = WEAPON_TIERS[state.weaponTier];
    const next: SBHud = {
      screenMode: state.screenMode,
      level: state.level,
      levelName: LEVELS[state.level].name,
      totalLevels: LEVELS.length,
      hp: Math.max(0, Math.round(state.player.hp)),
      maxHp: MAX_HP,
      ammo: state.ammo,
      clip: tier.clip,
      weaponName: tier.name,
      objective:
        state.mode === "tdm" ? `Team Deathmatch — first to ${state.scoreLimit}`
        : state.mode === "zombies"
          ? (state.intermission > 0 || state.wave === 0
              ? `Wave ${state.wave + 1} incoming...`
              : `Wave ${state.wave} — ${state.enemies.filter((e) => e.alive).length} undead left`)
          : objectiveLabel(state),
      downed: state.player.downed,
      quiz: state.quiz
        ? { context: state.quiz.context, text: state.quiz.text, options: state.quiz.options, duration: state.quiz.duration, elapsed: state.quiz.elapsed, resolved: state.quiz.resolved, lastCorrect: null }
        : null,
      kills: state.kills,
      elapsed: state.elapsed,
      success: state.screenMode === "complete",
      hitMarker: state.hitMarker,
      killPulse: state.killPulse,
      blips: [],
      player: { x: state.player.x, y: state.player.y, angle: state.player.angle },
      banner: state.banner ? { text: state.banner.text, tone: state.banner.tone } : null,
      canReload: !state.player.downed && !state.quiz && state.ammo < tier.clip,
      streak: state.streak,
      overcharge: state.overcharge,
      grenades: state.grenades,
      dashReady: state.dashCooldown <= 0,
      mode: state.mode,
      blueScore: state.blueScore,
      redScore: state.redScore,
      scoreLimit: state.scoreLimit,
      wave: state.wave,
      quizFeedback: state.quizFlash
        ? { correct: state.quizFlash.correct, word: state.quizFlash.word, definition: state.quizFlash.definition }
        : null,
      recap:
        state.screenMode === "gameover" || state.screenMode === "complete"
          ? ((): SBRecap => {
              const r = schedulerRef.current.getRecap();
              return {
                mastered: r.mastered.map((e) => ({ word: e.word, definition: e.definition, mastered: true })),
                shaky: r.shaky.map((e) => ({ word: e.word, definition: e.definition, mastered: false })),
                dueTomorrow: r.dueTomorrow.map((e) => ({ word: e.word, definition: e.definition, mastered: false })),
                sessionSeen: r.sessionSeen,
                sessionCorrect: r.sessionCorrect,
              };
            })()
          : null,
    };
    const prev = lastHudRef.current;
    const changed = !prev
      || prev.screenMode !== next.screenMode || prev.hp !== next.hp || prev.ammo !== next.ammo
      || prev.weaponName !== next.weaponName || prev.objective !== next.objective || prev.downed !== next.downed
      || JSON.stringify(prev.quiz) !== JSON.stringify(next.quiz) || prev.kills !== next.kills
      || Math.floor(prev.elapsed * 5) !== Math.floor(next.elapsed * 5)
      || prev.killPulse !== next.killPulse || (prev.hitMarker > 0) !== (next.hitMarker > 0)
      || prev.canReload !== next.canReload || prev.level !== next.level
      || prev.streak !== next.streak || (prev.overcharge > 0) !== (next.overcharge > 0)
      || prev.grenades !== next.grenades || prev.dashReady !== next.dashReady
      || prev.blueScore !== next.blueScore || prev.redScore !== next.redScore || prev.mode !== next.mode
      || prev.wave !== next.wave
      || JSON.stringify(prev.quizFeedback) !== JSON.stringify(next.quizFeedback)
      || JSON.stringify(prev.banner) !== JSON.stringify(next.banner);
    if (changed) { lastHudRef.current = next; setHud(next); }
  }, [objectiveLabel]);

  const frame = useCallback((dt: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!startedRef.current) {
      startedRef.current = true;
      if (!isCanvasUsable(canvas)) { setCanvasError(true); return; }
    }

    const { width, height } = sizeCanvasToDisplay(canvas);
    dimsRef.current = { width, height };
    const ctx = canvas.getContext("2d");
    if (!ctx) { setCanvasError(true); return; }

    if (!stateRef.current) {
      stateRef.current =
        modeRef.current === "tdm" ? createTdmState(vocabRef.current, tdmWeaponRef.current)
        : modeRef.current === "zombies" ? createZombiesState(vocabRef.current)
        : createInitialState(vocabRef.current);
    }
    let state = stateRef.current;
    // Level advancement: rebuild state for the next level, carrying progress.
    if (state.pendingAdvance) {
      const carry: CarryOver = {
        weaponTier: state.weaponTier,
        hp: Math.min(MAX_HP, Math.max(40, Math.round(state.player.hp) + 30)),
        totalKills: state.kills,
        elapsed: state.elapsed,
      };
      state = createInitialState(vocabRef.current, state.level + 1, carry);
      stateRef.current = state;
      render(ctx, width, height, state);
      publishHud(state);
      return;
    }
    if (state.over) { publishHud(state); return; }

    stepSim(state, dt);
    render(ctx, width, height, state);
    publishHud(state);
  }, [stepSim, publishHud]);

  useAnimationFrameLoop(frame, true);

  useEffect(() => {
    const KEY_BIND: Record<string, "fwd" | "back" | "left" | "right"> = {
      KeyW: "fwd", ArrowUp: "fwd", KeyS: "back", ArrowDown: "back",
      KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
    };
    function onKeyDown(e: KeyboardEvent) {
      const b = KEY_BIND[e.code];
      if (b) { heldRef.current[b] = true; e.preventDefault(); return; }
      if (e.code === "Space") { shootHeldRef.current = true; e.preventDefault(); }
      if (e.code === "KeyE") { interactHeldRef.current = true; e.preventDefault(); }
      if (e.code === "KeyR") { reloadRequestRef.current = true; e.preventDefault(); }
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") { aimHeldRef.current = true; e.preventDefault(); }
      if (e.code === "KeyQ") { dashRequestRef.current = true; e.preventDefault(); }
      if (e.code === "KeyG") { grenadeRequestRef.current = true; e.preventDefault(); }
    }
    function onKeyUp(e: KeyboardEvent) {
      const b = KEY_BIND[e.code];
      if (b) { heldRef.current[b] = false; return; }
      if (e.code === "Space") shootHeldRef.current = false;
      if (e.code === "KeyE") interactHeldRef.current = false;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") aimHeldRef.current = false;
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const controls = useMemo<SBControls>(() => ({
    answerQuiz: (optionIndex: number) => {
      const state = stateRef.current;
      if (!state || !state.quiz || state.quiz.resolved) return;
      resolveQuizNow(state, optionIndex === state.quiz.correctIndex);
    },
    joystickMove: (x: number, y: number) => { joyRef.current = { x, y, active: true }; },
    joystickRelease: () => { joyRef.current = { x: 0, y: 0, active: false }; },
    setShootHeld: (held: boolean) => { shootHeldRef.current = held; },
    setInteractHeld: (held: boolean) => { interactHeldRef.current = held; },
    triggerReload: () => { reloadRequestRef.current = true; },
    setAimHeld: (held: boolean) => { aimHeldRef.current = held; },
    triggerDash: () => { dashRequestRef.current = true; },
    triggerGrenade: () => { grenadeRequestRef.current = true; },
    toggleMute: () => setMuted((m) => { const next = !m; setSBMuted(next); return next; }),
  }), [resolveQuizNow]);

  return { canvasRef, containerRef, hud, canvasError, controls, muted };
}
