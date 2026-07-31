# Changelog

All notable changes to the game_hub (StudyRun / Vocab Arcade) project.

## [Unreleased] — 2026-07-10

### Sector Breach
- **Gameplay depth**: 3-level sequential campaign (Boarding Party, Maintenance Warren, The Reactor) with distinct maps, escalating enemies, gated sectors, and 2→3→4 sector counts. Cross-level carry-over of weapon tier, partial HP, cumulative kills/time.
- **Juice & feedback**: hit markers, kill pulse, screen shake, damage vignette, enemy hit-flash + health bars.
- **HUD & controls**: HP bar, live kills/timer, level indicator, manual reload (R), quiz countdown timer bar, minimap, mute toggle, in-game "How to Play" overlay + start-screen controls card.
- **Learning layer** (`vocabScheduler.ts`): localStorage per-word mastery, Leitner-lite spaced repetition, wrong-answer re-queue, freeze-frame retrieval, reward-forward stakes (streak + overcharge, no penalty on miss), near-neighbour distractors, end-of-run study recap with "due tomorrow" hook.
- **Weapons & bullets**: first-person weapon viewmodel, muzzle flash, bullet tracers, overcharge glow, recoil; generated per-tier gun sprites (pistol/SMG/rifle) with graceful drawn fallback.
- **Sniper + scope**: Sniper weapon tier, aim-down-sights (Shift/AIM) with FOV zoom, scope reticle overlay, extended range + tighter cone while scoped; generated scoped sniper sprite.
- **Assets**: enemy/ally/ammo/terminal sprites, wall + door textures, 10 CC0 sound effects (Kenney "Digital SFX") wired to game events, mute toggle.
- **Tactical depth — enemy variety**: enemy archetypes (grunt, charger, sniper, shielded) with distinct AI and per-kind sprites/colors; level rosters seeded with a mix.
- **Tactical depth — abilities**: vocab-streak-powered grenade (area blast, ignores shields) + dash (cooldown burst); on-screen buttons + G/Q keys.
- **Shotgun tier**: wide multi-pellet spread weapon (strong up close, falls off at range), original generated viewmodel sprite.
- **New sprites**: charger/sniper/shielded enemies, extraction beacon, grenade, explosion (with graceful drawn fallbacks).
- **Team Deathmatch mode**: Blue (player + ally) vs. respawning Red team, first-to-30 score race, mode-gated flow, arena map, live scoreline HUD, Victory/Defeat end.
- **Zombies mode**: endless scaling wave survival.
- **TDM loadout**: pre-match starting-weapon selection screen (Pistol/SMG/Rifle/Sniper/Shotgun).

### Vice Vocab (new game)
- New top-down GTA-style vocab game registered in the hub (`/games/vice-vocab`).
- **Stage 0**: tile city (4 districts), walking player, camera follow, minimap.
- **Stage 1**: parked cars, hot-wire via vocab prompt (freeze-frame, reward-forward), car driving physics, exit, in-car HUD, car minimap blips.
- Cartoon visual overhaul + generated top-down sprites (player, cars, road/building tiles) with drawn fallbacks.
- Reuses the shared `vocabScheduler.ts` learning engine.

### Notes
- CHANGELOG.md added.
