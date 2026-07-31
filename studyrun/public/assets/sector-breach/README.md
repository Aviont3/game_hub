# Sector Breach — Game Assets

AI-generated visual assets for the Sector Breach raycasting FPS vocab-shooter.
All images generated in-house (no third-party license required). Serve from
`/assets/sector-breach/<file>` (Next.js `public/` root).

## Sprites (transparent PNG, ~1024×1024)
| File | Use | Notes |
|------|-----|-------|
| `enemy.png` | Hostile trooper billboard sprite | Red armor, glowing visor. Transparent bg. |
| `ally.png` | Friendly squadmate billboard sprite | Blue/cyan armor. Transparent bg. |
| `ammo.png` | Ammo/energy-cell pickup | Cyan glow. Transparent bg. |
| `terminal.png` | Weapon-upgrade kiosk | Amber holo screen. Transparent bg. |

## First-person weapon viewmodels (transparent PNG)
| File | Tier | Notes |
|------|------|-------|
| `gun_pistol.png` | Pistol (tier 0) | Compact gunmetal sidearm. |
| `gun_smg.png` | SMG (tier 1) | Cyan-accent SMG. |
| `gun_rifle.png` | Rifle (tier 2) | Amber-accent heavy rifle. |
| `gun_sniper.png` | Sniper (tier 3) | Green-accent scoped rifle. Aim (Shift/AIM) for zoom + scope reticle. |

Drawn bottom-center in `drawWeapon()` with recoil kick; overcharge adds a cyan glow. Falls back to drawn vector shapes if a sprite isn't loaded.

## Wall textures (opaque PNG, 1024×1024, tileable-ish)
| File | Use | Notes |
|------|-----|-------|
| `wall_metal.png` | Standard sector wall | Dark gunmetal riveted panels. |
| `wall_door.png`  | Sector blast door | Amber/red hazard stripes; use for gated doors. |

## Integration notes
The engine currently draws flat colored rectangles. To use these:
- **Sprites**: load as `HTMLImageElement`, draw as billboards in the raycaster
  sprite pass (scale by distance, z-sort). Transparent PNGs composite directly.
- **Wall textures**: sample per-column in the wall-casting loop instead of a
  flat fill; map `wall_door.png` to door tiles, `wall_metal.png` to solid walls.

## Sound effects (`sfx/`)
CC0 audio from the **Kenney.nl "Digital SFX" set** (public domain; credit
optional). Wired into the engine via a pooled audio manager — each event plays
the matching clip, with a HUD mute toggle (🔊/🔇). Playback is best-effort and
degrades silently if a file is missing or blocked by autoplay policy.

| File | Event | Source clip |
|------|-------|-------------|
| `sfx/shoot.mp3`    | Weapon fire            | laser1 |
| `sfx/hit.mp3`      | Enemy takes a hit      | zap1 |
| `sfx/kill.mp3`     | Enemy killed           | lowDown |
| `sfx/hurt.mp3`     | Player takes damage    | zapThreeToneDown |
| `sfx/reload.mp3`   | Reload (correct quiz)  | powerUp1 |
| `sfx/upgrade.mp3`  | Weapon upgrade (kiosk) | powerUp3 |
| `sfx/door.mp3`     | Sector cleared / doors open | phaserUp3 |
| `sfx/pickup.mp3`   | Ammo pickup collected  | pepSound1 |
| `sfx/revive.mp3`   | Revived by squadmate   | powerUp7 |
| `sfx/gameover.mp3` | Player death           | lowRandom |

To swap any sound, just replace the file at the same path — no code changes
needed. Volumes are tuned per-clip in `SFX_VOL` in `useSectorBreachEngine.ts`.
Original pack: https://opengameart.org/content/63-digital-sound-effects-lasers-phasers-space-etc

## Zombie sprites (`zombie_a.png` … `zombie_d.png`)
Front-facing frames cropped from **"Zombie RPG sprites"** by Curt
(https://opengameart.org/content/zombie-rpg-sprites), **CC0 public domain** —
no attribution required. Upscaled 8× with nearest-neighbor to stay crisp as
raycaster billboards. Used by the 🧟 Zombies wave-survival mode (variants are
picked per-spawn for horde variety).
