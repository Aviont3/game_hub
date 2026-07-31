# Vocab Arcade

Paste your notes, get quiz content, play arcade games made from your own study material. Built with Next.js (App Router), NextAuth, Prisma/Postgres, and Groq (free-tier LLM) for question generation.

## What this is

- Sign up / sign in (email + password).
- **My Notes**: paste raw notes; an LLM (Groq, OpenAI-compatible API, free tier) turns them into ~15-20 true/false statements and ~15-20 term/definition pairs, saved to your account.
- Canvas arcade games driven by your own generated questions:
  - 🔫 **Sector Breach** — a raycast pseudo-3D corridor shooter (Wolfenstein-style) where vocab answers power everything: reloads, weapon-terminal upgrades, and squadmate revives all ask a question from your notes. Three modes:
    - 🎯 **Campaign** — clear 3 levels of sectors (grunt/charger/sniper/shielded enemy archetypes), open blast doors, reach extraction.
    - ⚔️ **Team Deathmatch** — you + an AI squadmate vs. a respawning red team, first to 30 frags. Pick a starting loadout (Pistol → Shotgun), watch the intro cutscene, and go. Correct answers heal your squadmate and overcharge the whole team's fire rate.
    - 🧟 **Zombies** — endless wave survival against a shambling melee horde that grows bigger, tougher, and faster each wave; clearing a wave heals you.
  - 🚗 **Vice Vocab** — top-down open-city game (early scaffold): tile city, camera follow, on-foot movement; cars, economy, and police are planned next stages.
- A spaced-repetition learning layer (`vocabScheduler.ts`, Leitner-lite in localStorage): the games prioritize due → lapsed → unseen words, re-queue in-session misses, and show an end-of-run study report ("mastered / still shaky / due tomorrow").
- Per-game high scores and a global leaderboard, stored in Postgres.

Every canvas game is driven by first-party `useRef` + `useEffect` + `requestAnimationFrame` code in this repo — there is no external game-engine package or injected canvas SDK anywhere in the render loop (see `src/hooks/useAnimationFrameLoop.ts`).

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Make sure `.env` has a real `GROQ_API_KEY` — get a free one at [console.groq.com/keys](https://console.groq.com/keys) (no credit card required). Without it, note generation will fail with a clear "Failed to generate questions" error rather than silently producing empty games. `DATABASE_URL` should point at a reachable Postgres instance.
3. Apply the database schema:
   ```bash
   npx prisma migrate dev
   ```
4. Run the dev server:
   ```bash
   npm run dev
   ```
5. Open http://localhost:3000, sign up, then visit **My Notes** to paste in some text before the games unlock (a note set needs at least 4 vocab questions to be playable).

## Project layout

```
src/
├── auth.ts                  NextAuth config (Credentials provider)
├── proxy.ts                 Route protection (this Next.js version renames middleware.ts -> proxy.ts)
├── app/
│   ├── page.tsx             Home (game cards)
│   ├── sign-in/, sign-up/
│   ├── notes/               My Notes: create note sets, browse flashcards
│   ├── games/<game-id>/     One thin page per game (sector-breach, vice-vocab)
│   └── api/
│       ├── auth/            NextAuth + signup
│       ├── notesets/        CRUD + Groq-based question generation
│       ├── highscores/      Leaderboard + best-score upsert
│       └── game-sessions/   Per-play session logging
├── lib/
│   ├── prisma.ts            Prisma client (driver-adapter based, see note below)
│   ├── aiClient.ts, questionGen.ts
│   ├── canvas/              canvasGuard (mount/size safety for game canvases)
│   └── engine/
│       ├── useSectorBreachEngine.ts   Raycaster, enemy AI, weapons, modes, quiz gating
│       ├── useViceVocabEngine.ts      Top-down city engine (Stage 0)
│       └── vocabScheduler.ts          Spaced-repetition learning layer (shared)
├── hooks/                   useAnimationFrameLoop
├── components/
│   ├── home/, notes/, shared/ (GameOverScreen, CanvasFallback)
│   └── games/               SectorBreachScreen, ViceVocabScreen
└── types/                   game.ts, notes.ts, sectorBreach.ts, viceVocab.ts
```

## Game assets

`public/assets/sector-breach/` holds sprites, wall textures, the TDM intro cutscene, and CC0 sound effects; `public/assets/vice-vocab/` holds the city/car sprites. Sources and licenses (AI-generated pixel art, Kenney.nl SFX, OpenGameArt CC0 zombie sprites) are documented in `public/assets/sector-breach/README.md`. All loading is graceful — every renderer falls back to drawn shapes if an image is missing, so the games never break on absent art.

## Adding a new game

1. Add its id to the `GameId` union in `src/types/game.ts`.
2. Write a `useYourGameEngine` hook under `src/lib/engine/` following the existing pattern: a `useRef` for fast-changing physics state, `useState` only for the small HUD projection, driven by `useAnimationFrameLoop`. Feed quiz words through `VocabScheduler` so the learning layer keeps working.
3. Add a screen component under `src/components/games/`, a thin route at `src/app/games/<your-game>/page.tsx`, and a `GameCard` entry in `src/components/home/Home.tsx`.
4. High scores and sessions work automatically — `GameOverScreen` posts to `/api/highscores/[gameMode]` and `/api/game-sessions` using whatever `gameMode` string you pick; no new backend code required as long as it's a unique string.

## Notable implementation details

- **Prisma 7 driver adapters**: this Prisma version no longer accepts a `datasource.url` in `schema.prisma` — the client is constructed with a `@prisma/adapter-pg` driver adapter in `src/lib/prisma.ts`, and the CLI reads the connection string from `prisma.config.ts`.
- **`proxy.ts` not `middleware.ts`**: this Next.js version renamed the middleware file convention to Proxy. Route protection lives in `src/proxy.ts`.
- **Vocab source**: there are no hardcoded/default vocab lists — every question comes from a user's own pasted notes via the LLM. A note set needs at least 4 questions of the required type before it shows up as playable for a given game.
- **AI provider**: `src/lib/aiClient.ts` uses Groq's free-tier API, which is OpenAI-compatible (same `openai` npm SDK, just a different `baseURL`, API key, and model). Swapping providers again only means changing that one file.
- **Spaced repetition**: `vocabScheduler.ts` is engine-agnostic and localStorage-only for now (no backend); per-question `GameAnswer`/`QuestionStat` tracking is modeled in `prisma/schema.prisma` but not wired up yet — persisting mastery server-side is a good next step.
- **Analytics**: `GameSession` rows are logged per play (see `prisma/schema.prisma`).

## Known placeholders

- `public/icons/icon-*.png` are flat solid-color placeholders — swap in real artwork before shipping.
- Vice Vocab is a Stage 0 scaffold: the city renders and you can walk around, but cars/economy/police are not implemented yet.
