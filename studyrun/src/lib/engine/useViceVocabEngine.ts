"use client";

import { useRef, useState, useCallback, useMemo, useEffect, type RefObject } from "react";
import { useAnimationFrameLoop } from "@/hooks/useAnimationFrameLoop";
import { isCanvasUsable, sizeCanvasToDisplay } from "@/lib/canvas/canvasGuard";
import type { VocabPair } from "@/types/notes";
import { VocabScheduler } from "@/lib/engine/vocabScheduler";
import type { VVHud, VVScreenMode } from "@/types/viceVocab";

// ---------------------------------------------------------------------------
// Vice Vocab — top-down open-city crime game (Stage 0 scaffold).
// This stage establishes: a tile city, a camera that follows the player,
// on-foot movement, and the HUD/controls plumbing. Later stages layer in
// cars + hot-wiring, the drug economy, and police.
// ---------------------------------------------------------------------------

// --- Art assets (graceful: renderer falls back to drawn shapes until loaded) ---
const VV_ASSET_BASE = "/assets/vice-vocab";
type VVAssetKey = "player" | "carBlue" | "carPolice" | "road" | "building";
const VV_ASSET_SRC: Record<VVAssetKey, string> = {
  player: `${VV_ASSET_BASE}/player.png`,
  carBlue: `${VV_ASSET_BASE}/car_blue.png`,
  carPolice: `${VV_ASSET_BASE}/car_police.png`,
  road: `${VV_ASSET_BASE}/road.png`,
  building: `${VV_ASSET_BASE}/building.png`,
};
interface VVLoaded { img: HTMLImageElement; ready: boolean; }
let vvAssets: Record<VVAssetKey, VVLoaded> | null = null;
function loadVVAssets(): void {
  if (typeof window === "undefined" || typeof Image === "undefined") return;
  if (vvAssets) return;
  const rec = {} as Record<VVAssetKey, VVLoaded>;
  (Object.entries(VV_ASSET_SRC) as [VVAssetKey, string][]).forEach(([key, src]) => {
    const img = new Image();
    const slot: VVLoaded = { img, ready: false };
    img.onload = () => { slot.ready = true; };
    img.onerror = () => { slot.ready = false; };
    img.src = src;
    rec[key] = slot;
  });
  vvAssets = rec;
}
function vvGet(key: VVAssetKey): HTMLImageElement | null {
  const a = vvAssets?.[key];
  return a && a.ready && a.img.naturalWidth > 0 ? a.img : null;
}
/** Draw a top-down sprite centered at (cx,cy), rotated so its "up" aligns with `angle`. */
function drawRotated(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cx: number, cy: number, size: number, angle: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle + Math.PI / 2); // sprites face "up"; angle 0 = east
  const aspect = img.naturalHeight / (img.naturalWidth || 1);
  ctx.drawImage(img, -size / 2, -(size * aspect) / 2, size, size * aspect);
  ctx.restore();
}

const TILE = 48;              // world pixels per tile
const GRID_W = 40;
const GRID_H = 40;
const WALK_SPEED = 150;       // px/sec on foot
const PLAYER_RADIUS = 10;
const CAR_ACCEL = 320;        // px/sec^2
const CAR_MAX_SPEED = 340;    // px/sec
const CAR_FRICTION = 2.2;     // velocity damping per sec
const CAR_TURN = 2.6;         // rad/sec at speed
const HOTWIRE_RADIUS = 42;    // how close (px) to hot-wire a car

// Tile codes: 0 = road, 1 = building/block, 2 = sidewalk.
function buildCity(): number[][] {
  const g = Array.from({ length: GRID_H }, () => Array(GRID_W).fill(1));
  // Carve a road grid every 5 tiles; blocks between become buildings with a
  // sidewalk ring. Roads = 0, sidewalk = 2, building interior stays 1.
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const onRoad = x % 5 === 0 || y % 5 === 0;
      if (onRoad) g[y][x] = 0;
    }
  }
  // Sidewalks: any building tile adjacent to a road becomes sidewalk.
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      if (g[y][x] !== 1) continue;
      const nbrs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      if (nbrs.some(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        return nx >= 0 && ny >= 0 && nx < GRID_W && ny < GRID_H && g[ny][nx] === 0;
      })) g[y][x] = 2;
    }
  }
  return g;
}

function isBlocked(city: number[][], px: number, py: number): boolean {
  const gx = Math.floor(px / TILE), gy = Math.floor(py / TILE);
  if (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H) return true;
  return city[gy][gx] === 1; // only building interiors block; roads & sidewalks are walkable
}

interface District { name: string; x0: number; y0: number; x1: number; y1: number; }
const DISTRICTS: District[] = [
  { name: "Docklands", x0: 0, y0: 0, x1: 19, y1: 19 },
  { name: "Downtown", x0: 20, y0: 0, x1: 39, y1: 19 },
  { name: "Little Habana", x0: 0, y0: 20, x1: 19, y1: 39 },
  { name: "Sunset Strip", x0: 20, y0: 20, x1: 39, y1: 39 },
];

function districtAt(px: number, py: number): string {
  const gx = px / TILE, gy = py / TILE;
  const d = DISTRICTS.find((z) => gx >= z.x0 && gx <= z.x1 + 1 && gy >= z.y0 && gy <= z.y1 + 1);
  return d ? d.name : "Vice City";
}

interface Car {
  x: number; y: number; angle: number; speed: number;
  color: "blue" | "police";
  name: string;
  stolen: boolean;
}

interface ActiveQuiz {
  context: "hotwire";
  word: string;
  text: string;
  options: string[];
  correctIndex: number;
  carIndex: number; // which car this hot-wire targets
}

interface InternalState {
  city: number[][];
  player: { x: number; y: number; angle: number };
  cars: Car[];
  drivingCar: number | null;   // index into cars, or null when on foot
  cash: number;
  wanted: number;
  streak: number;
  quiz: ActiveQuiz | null;
  banner: { text: string; tone: "good" | "bad"; ttl: number } | null;
  elapsed: number;
  over: boolean;
  screenMode: VVScreenMode;
}

function createInitialState(): InternalState {
  const city = buildCity();
  const cars = spawnCars(city);
  return {
    city,
    // Spawn on a road intersection near the middle.
    player: { x: 10 * TILE + TILE / 2, y: 10 * TILE + TILE / 2, angle: 0 },
    cars,
    drivingCar: null,
    cash: 0,
    wanted: 0,
    streak: 0,
    quiz: null,
    banner: null,
    elapsed: 0,
    over: false,
    screenMode: "playing",
  };
}

const CAR_NAMES = ["Rustbucket", "Sedan", "Cruiser", "Roadster", "Hatchback", "Coupe"];

/** Place a handful of parked cars on road tiles, spread across the map. */
function spawnCars(city: number[][]): Car[] {
  const cars: Car[] = [];
  const spots: [number, number][] = [];
  for (let gy = 1; gy < GRID_H - 1; gy++) {
    for (let gx = 1; gx < GRID_W - 1; gx++) {
      // Road tile next to a sidewalk = a plausible parking spot.
      if (city[gy][gx] !== 0) continue;
      const nearWalk = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => city[gy + dy]?.[gx + dx] === 2);
      if (nearWalk) spots.push([gx, gy]);
    }
  }
  // Deterministic-ish spread: take every Nth spot.
  const want = 14;
  const stepN = Math.max(1, Math.floor(spots.length / want));
  for (let i = 0; i < spots.length && cars.length < want; i += stepN) {
    const [gx, gy] = spots[i];
    const horiz = city[gy]?.[gx - 1] === 0 && city[gy]?.[gx + 1] === 0;
    cars.push({
      x: gx * TILE + TILE / 2, y: gy * TILE + TILE / 2,
      angle: horiz ? 0 : Math.PI / 2, speed: 0,
      color: "blue", name: CAR_NAMES[cars.length % CAR_NAMES.length], stolen: false,
    });
  }
  return cars;
}

/** Index of the closest car within HOTWIRE_RADIUS of the player on foot, or null. */
function nearestCarIndex(state: InternalState): number | null {
  let best: number | null = null, bestD = HOTWIRE_RADIUS;
  for (let i = 0; i < state.cars.length; i++) {
    const c = state.cars[i];
    const d = Math.hypot(c.x - state.player.x, c.y - state.player.y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

export interface VVControls {
  joystickMove: (x: number, y: number) => void;
  joystickRelease: () => void;
  interact: () => void;
  answerQuiz: (optionIndex: number) => void;
}

// Stable pseudo-random in 0..1 from grid coords — keeps per-building variety fixed.
function hash01(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

// District index (0..3) for a tile, matching DISTRICTS quadrants.
function districtIndex(gx: number, gy: number): number {
  const right = gx >= 20 ? 1 : 0;
  const bottom = gy >= 20 ? 1 : 0;
  return bottom * 2 + right;
}

// Cartoon building palettes per district (roof, wall/side, edge).
const DISTRICT_BUILDINGS: { roof: string; side: string; edge: string; ground: string }[] = [
  { roof: "#6b8f9c", side: "#4d6b76", edge: "#35505a", ground: "#2a2f33" }, // Docklands — teal
  { roof: "#9c93b8", side: "#6f6690", edge: "#4c4468", ground: "#2b2b33" }, // Downtown — purple
  { roof: "#c8996b", side: "#9c6f47", edge: "#6f4c2e", ground: "#33291f" }, // Little Habana — warm
  { roof: "#d98fa8", side: "#a5637d", edge: "#743f52", ground: "#332329" }, // Sunset Strip — pink
];

function render(ctx: CanvasRenderingContext2D, w: number, h: number, state: InternalState) {
  const p = state.player;
  const mapW = GRID_W * TILE, mapH = GRID_H * TILE;
  let camX = p.x - w / 2, camY = p.y - h / 2;
  camX = Math.max(0, Math.min(mapW - w, camX));
  camY = Math.max(0, Math.min(mapH - h, camY));

  // Base ground.
  ctx.fillStyle = "#20242a";
  ctx.fillRect(0, 0, w, h);

  const x0 = Math.max(0, Math.floor(camX / TILE));
  const y0 = Math.max(0, Math.floor(camY / TILE));
  const x1 = Math.min(GRID_W - 1, Math.ceil((camX + w) / TILE));
  const y1 = Math.min(GRID_H - 1, Math.ceil((camY + h) / TILE));

  const cityGet = (gx: number, gy: number) =>
    gx >= 0 && gy >= 0 && gx < GRID_W && gy < GRID_H ? state.city[gy][gx] : 1;

  // --- Pass 1: roads + sidewalks ---
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const t = state.city[gy][gx];
      if (t === 1) continue; // buildings drawn in pass 2
      const sx = Math.floor(gx * TILE - camX), sy = Math.floor(gy * TILE - camY);
      if (t === 0) {
        // Asphalt with subtle noise.
        const roadImg = vvGet("road");
        if (roadImg) {
          ctx.drawImage(roadImg, sx, sy, TILE, TILE);
        } else {
          ctx.fillStyle = "#2c2f34";
          ctx.fillRect(sx, sy, TILE, TILE);
          const road = hash01(gx, gy);
          if (road > 0.85) { ctx.fillStyle = "rgba(255,255,255,0.03)"; ctx.fillRect(sx, sy, TILE, TILE); }
        }
        // Lane dashes only along road corridors (between two road tiles in a line).
        const horiz = cityGet(gx - 1, gy) === 0 && cityGet(gx + 1, gy) === 0;
        const vert = cityGet(gx, gy - 1) === 0 && cityGet(gx, gy + 1) === 0;
        ctx.fillStyle = "#d8b24a";
        if (horiz && !vert) ctx.fillRect(sx, sy + TILE / 2 - 1.5, TILE * 0.5, 3);
        else if (vert && !horiz) ctx.fillRect(sx + TILE / 2 - 1.5, sy, 3, TILE * 0.5);
        else if (horiz && vert) {
          // intersection: crosswalk stripes
          ctx.fillStyle = "rgba(230,230,230,0.5)";
          for (let i = 0; i < 4; i++) {
            ctx.fillRect(sx + 4 + i * 11, sy + 2, 6, 4);
            ctx.fillRect(sx + 4 + i * 11, sy + TILE - 6, 6, 4);
          }
        }
      } else {
        // Sidewalk with a curb line toward the road.
        ctx.fillStyle = "#565d66";
        ctx.fillRect(sx, sy, TILE, TILE);
        ctx.fillStyle = "rgba(0,0,0,0.10)";
        ctx.fillRect(sx, sy, TILE, 3);
        ctx.fillRect(sx, sy, 3, TILE);
      }
    }
  }

  // --- Pass 2: buildings with drop shadow + rooftop detail (pseudo-3D) ---
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      if (state.city[gy][gx] !== 1) continue;
      const sx = Math.floor(gx * TILE - camX), sy = Math.floor(gy * TILE - camY);
      const pal = DISTRICT_BUILDINGS[districtIndex(gx, gy)];
      // Only draw a raised block on the "top-left" cell of each contiguous building
      // is overkill; instead give every building tile a small extruded roof look.
      const rnd = hash01(gx, gy);
      const lift = 4 + Math.floor(rnd * 8); // fake height
      // Ground footprint shadow (down-right).
      ctx.fillStyle = "rgba(0,0,0,0.30)";
      ctx.fillRect(sx + 3, sy + 3, TILE, TILE);
      // Side (wall) block.
      ctx.fillStyle = pal.side;
      ctx.fillRect(sx, sy, TILE, TILE);
      // Roof, lifted up-left to fake perspective. Prefer the rooftop texture,
      // tinted per district via a color overlay; fall back to flat drawn roof.
      const roofImg = vvGet("building");
      const rx = sx - lift * 0.2, ry = sy - lift;
      if (roofImg) {
        ctx.drawImage(roofImg, rx, ry, TILE, TILE);
        ctx.globalAlpha = 0.30;
        ctx.fillStyle = pal.roof;
        ctx.fillRect(rx, ry, TILE, TILE);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = pal.edge;
        ctx.lineWidth = 1;
        ctx.strokeRect(rx + 0.5, ry + 0.5, TILE - 1, TILE - 1);
      } else {
        ctx.fillStyle = pal.roof;
        ctx.fillRect(rx, ry, TILE, TILE);
        ctx.strokeStyle = pal.edge;
        ctx.lineWidth = 1;
        ctx.strokeRect(rx + 0.5, ry + 0.5, TILE - 1, TILE - 1);
        if (rnd > 0.5) { ctx.fillStyle = pal.edge; const dw = 8 + rnd * 8; ctx.fillRect(sx + TILE * 0.3, ry + TILE * 0.3, dw, dw * 0.7); }
      }
    }
  }

  // --- Cars ---
  const carImgBlue = vvGet("carBlue");
  const carImgPolice = vvGet("carPolice");
  for (let i = 0; i < state.cars.length; i++) {
    const c = state.cars[i];
    const cxp = c.x - camX, cyp = c.y - camY;
    if (cxp < -TILE || cyp < -TILE || cxp > w + TILE || cyp > h + TILE) continue;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.30)";
    ctx.beginPath();
    ctx.ellipse(cxp + 3, cyp + 4, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    const img = c.color === "police" ? carImgPolice : carImgBlue;
    if (img) {
      drawRotated(ctx, img, cxp, cyp, 46, c.angle);
    } else {
      // Fallback drawn car.
      ctx.save();
      ctx.translate(cxp, cyp);
      ctx.rotate(c.angle);
      ctx.fillStyle = c.color === "police" ? "#e6e6e6" : "#3b7de2";
      ctx.fillRect(-22, -12, 44, 24);
      ctx.fillStyle = "#1c2530";
      ctx.fillRect(2, -9, 12, 18);
      ctx.restore();
    }
  }

  // --- Player: little cartoon person (shadow, body, head, facing) ---
  // Hidden while driving (the car represents the player).
  if (state.drivingCar === null) {
  const px = p.x - camX, py = p.y - camY;
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(px, py + PLAYER_RADIUS * 0.7, PLAYER_RADIUS * 0.9, PLAYER_RADIUS * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  const playerImg = vvGet("player");
  if (playerImg) {
    drawRotated(ctx, playerImg, px, py, PLAYER_RADIUS * 3.4, p.angle);
  } else {
    // Fallback drawn person.
    ctx.fillStyle = "#e23b3b";
    ctx.beginPath();
    ctx.arc(px, py, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#1c1c1c";
    ctx.stroke();
    ctx.fillStyle = "#f0c69b";
    ctx.beginPath();
    ctx.arc(px, py, PLAYER_RADIUS * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1c1c1c";
    ctx.beginPath();
    ctx.arc(px + Math.cos(p.angle) * PLAYER_RADIUS * 0.5, py + Math.sin(p.angle) * PLAYER_RADIUS * 0.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  }

  // --- Minimap (top-right, district-tinted, rounded frame) ---
  const mmS = 3, pad = 8;
  const mmW = GRID_W * mmS, mmH = GRID_H * mmS;
  const ox = w - mmW - pad, oy = pad;
  ctx.save();
  ctx.fillStyle = "rgba(6,10,14,0.82)";
  roundRect(ctx, ox - 4, oy - 4, mmW + 8, mmH + 8, 6);
  ctx.fill();
  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const t = state.city[gy][gx];
      if (t === 0) ctx.fillStyle = "#3a4048";
      else if (t === 2) ctx.fillStyle = "#4a515a";
      else ctx.fillStyle = DISTRICT_BUILDINGS[districtIndex(gx, gy)].roof;
      ctx.fillRect(ox + gx * mmS, oy + gy * mmS, mmS, mmS);
    }
  }
  // Player blip
  // Car blips (green = stealable, dimmed once stolen).
  for (const c of state.cars) {
    ctx.fillStyle = c.stolen ? "rgba(90,120,90,0.7)" : "#4ade80";
    ctx.beginPath();
    ctx.arc(ox + (c.x / TILE) * mmS, oy + (c.y / TILE) * mmS, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(ox + (p.x / TILE) * mmS, oy + (p.y / TILE) * mmS, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number, r: number) {
  const rr = Math.min(r, wd / 2, ht / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + wd, y, x + wd, y + ht, rr);
  ctx.arcTo(x + wd, y + ht, x, y + ht, rr);
  ctx.arcTo(x, y + ht, x, y, rr);
  ctx.arcTo(x, y, x + wd, y, rr);
  ctx.closePath();
}

export interface ViceVocabEngineResult {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  hud: VVHud;
  canvasError: boolean;
  controls: VVControls;
}

export function useViceVocabEngine(vocabPairs: VocabPair[]): ViceVocabEngineResult {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasError, setCanvasError] = useState(false);
  const startedRef = useRef(false);

  const vocabRef = useRef(vocabPairs);
  useEffect(() => { vocabRef.current = vocabPairs; }, [vocabPairs]);

  // Spaced-repetition scheduler (shared learning engine).
  const schedulerRef = useRef<VocabScheduler>(new VocabScheduler(vocabPairs));
  useEffect(() => { schedulerRef.current = new VocabScheduler(vocabPairs); }, [vocabPairs]);
  const interactRef = useRef(false);

  // Preload art assets once on mount (no-op on server / if already loaded).
  useEffect(() => { loadVVAssets(); }, []);

  const stateRef = useRef<InternalState | null>(null);
  const heldRef = useRef({ x: 0, y: 0 });
  const joyRef = useRef({ x: 0, y: 0, active: false });

  const lastHudRef = useRef<VVHud | null>(null);
  const [hud, setHud] = useState<VVHud>({
    screenMode: "playing", cash: 0, wanted: 0, weaponName: "Fists", district: "Docklands",
    inCar: false, carName: null, prompt: null, quiz: null, banner: null, streak: 0, elapsed: 0,
    player: { x: 0, y: 0, angle: 0 }, blips: [],
  });

  const publishHud = useCallback((state: InternalState) => {
    const driving = state.drivingCar !== null;
    const car = driving ? state.cars[state.drivingCar as number] : null;
    const nearIdx = !driving && !state.quiz ? nearestCarIndex(state) : null;
    const next: VVHud = {
      screenMode: state.screenMode,
      cash: state.cash,
      wanted: state.wanted,
      weaponName: "Fists",
      district: districtAt(state.player.x, state.player.y),
      inCar: driving,
      carName: car ? car.name : null,
      prompt: driving ? "Exit car (E)" : nearIdx !== null ? `Hot-wire ${state.cars[nearIdx].name} (E)` : null,
      quiz: state.quiz
        ? { context: state.quiz.context, text: state.quiz.text, options: state.quiz.options, duration: 0, elapsed: 0, resolved: false }
        : null,
      banner: state.banner ? { text: state.banner.text, tone: state.banner.tone } : null,
      streak: state.streak,
      elapsed: state.elapsed,
      player: { x: state.player.x, y: state.player.y, angle: state.player.angle },
      blips: [],
    };
    const prev = lastHudRef.current;
    const changed = !prev
      || prev.screenMode !== next.screenMode || prev.cash !== next.cash
      || prev.wanted !== next.wanted || prev.district !== next.district
      || prev.inCar !== next.inCar || prev.prompt !== next.prompt
      || prev.streak !== next.streak
      || JSON.stringify(prev.quiz) !== JSON.stringify(next.quiz)
      || JSON.stringify(prev.banner) !== JSON.stringify(next.banner)
      || Math.floor(prev.elapsed) !== Math.floor(next.elapsed);
    if (changed) { lastHudRef.current = next; setHud(next); }
  }, []);

  const frame = useCallback((dt: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!startedRef.current) {
      startedRef.current = true;
      if (!isCanvasUsable(canvas)) { setCanvasError(true); return; }
    }
    const { width, height } = sizeCanvasToDisplay(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) { setCanvasError(true); return; }
    if (!stateRef.current) stateRef.current = createInitialState();
    const state = stateRef.current;
    if (state.over) { publishHud(state); return; }

    // --- movement ---
    state.elapsed += dt;
    if (state.banner) { state.banner.ttl -= dt; if (state.banner.ttl <= 0) state.banner = null; }

    // While a quiz is open, the world is frozen (freeze-frame retrieval).
    if (state.quiz) { render(ctx, width, height, state); publishHud(state); return; }

    let mx = 0, my = 0;
    if (joyRef.current.active) { mx = joyRef.current.x; my = joyRef.current.y; }
    else { mx = heldRef.current.x; my = heldRef.current.y; }
    const len = Math.hypot(mx, my);

    if (state.drivingCar !== null) {
      // --- driving ---
      const car = state.cars[state.drivingCar];
      // Throttle from vertical input (up = forward); steer from horizontal input.
      const throttle = -my; // up is negative
      const steer = mx;
      car.speed += throttle * CAR_ACCEL * dt;
      car.speed *= Math.max(0, 1 - CAR_FRICTION * dt);
      car.speed = Math.max(-CAR_MAX_SPEED * 0.4, Math.min(CAR_MAX_SPEED, car.speed));
      if (Math.abs(car.speed) > 4) {
        car.angle += steer * CAR_TURN * dt * Math.sign(car.speed) * Math.min(1, Math.abs(car.speed) / 120);
      }
      const cx = Math.cos(car.angle), cy = Math.sin(car.angle);
      const nx2 = car.x + cx * car.speed * dt;
      const ny2 = car.y + cy * car.speed * dt;
      if (!isBlocked(state.city, nx2, car.y)) car.x = nx2; else car.speed *= -0.3;
      if (!isBlocked(state.city, car.x, ny2)) car.y = ny2; else car.speed *= -0.3;
      // Keep player riding with the car.
      state.player.x = car.x; state.player.y = car.y; state.player.angle = car.angle;
      // Exit on interact.
      if (interactRef.current) {
        interactRef.current = false;
        car.speed = 0;
        state.drivingCar = null;
        // Step out beside the car.
        state.player.x = car.x - Math.sin(car.angle) * 22;
        state.player.y = car.y + Math.cos(car.angle) * 22;
        state.banner = { text: "Left the car", tone: "good", ttl: 1.2 };
      }
    } else {
      // --- on foot ---
      if (len > 0.01) {
        const nx = mx / len, ny = my / len;
        state.player.angle = Math.atan2(ny, nx);
        const step = WALK_SPEED * dt;
        const tryX = state.player.x + nx * step;
        const tryY = state.player.y + ny * step;
        if (!isBlocked(state.city, tryX, state.player.y)) state.player.x = tryX;
        if (!isBlocked(state.city, state.player.x, tryY)) state.player.y = tryY;
      }
      // Interact: hot-wire the nearest car in range.
      if (interactRef.current) {
        interactRef.current = false;
        const idx = nearestCarIndex(state);
        if (idx !== null) {
          const pair = schedulerRef.current.pickNext();
          if (pair) {
            const q = schedulerRef.current.buildQuestion(pair);
            state.quiz = { context: "hotwire", word: pair.word, text: q.text, options: q.options, correctIndex: q.correctIndex, carIndex: idx };
          } else {
            // No vocab available — just enter.
            state.drivingCar = idx; state.cars[idx].stolen = true;
          }
        }
      }
    }

    render(ctx, width, height, state);
    publishHud(state);
  }, [publishHud]);

  useAnimationFrameLoop(frame, true);

  useEffect(() => {
    const KEY: Record<string, [number, number]> = {
      KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
      KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
    };
    const pressed = new Set<string>();
    function recompute() {
      let x = 0, y = 0;
      for (const code of pressed) { const v = KEY[code]; if (v) { x += v[0]; y += v[1]; } }
      heldRef.current = { x, y };
    }
    function onKeyDown(e: KeyboardEvent) {
      if (KEY[e.code]) { pressed.add(e.code); recompute(); e.preventDefault(); }
      if (e.code === "KeyE") { interactRef.current = true; e.preventDefault(); }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (KEY[e.code]) { pressed.delete(e.code); recompute(); }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const controls = useMemo<VVControls>(() => ({
    joystickMove: (x: number, y: number) => { joyRef.current = { x, y, active: true }; },
    joystickRelease: () => { joyRef.current = { x: 0, y: 0, active: false }; },
    interact: () => { interactRef.current = true; },
    answerQuiz: (optionIndex: number) => {
      const state = stateRef.current;
      if (!state || !state.quiz) return;
      const q = state.quiz;
      const correct = optionIndex === q.correctIndex;
      schedulerRef.current.recordResult(q.word, correct);
      if (correct) {
        // Reward-forward: hot-wire succeeds, streak up, drive away.
        state.streak += 1;
        state.cars[q.carIndex].stolen = true;
        state.drivingCar = q.carIndex;
        state.banner = { text: state.streak > 1 ? `Hot-wired! 🔥${state.streak} streak` : "Hot-wired! Drive!", tone: "good", ttl: 1.6 };
      } else {
        // No penalty — the attempt just fails and the word re-queues.
        state.streak = 0;
        state.banner = { text: `Wrong — ${q.word}: ${q.text}`, tone: "bad", ttl: 2.2 };
      }
      state.quiz = null;
    },
  }), []);

  return { canvasRef, containerRef, hud, canvasError, controls };
}
