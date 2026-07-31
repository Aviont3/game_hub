# Vocab Arcade

Paste your notes, get quiz content, play arcade games made from your own study material. Built with Next.js (App Router), NextAuth, Prisma/Postgres, and Groq (free-tier LLM) for question generation.

## What this is

- Sign up / sign in (email + password).
- **My Notes**: paste raw notes; an LLM (Groq, OpenAI-compatible API, free tier) turns them into ~15-20 true/false statements and ~15-20 term/definition pairs, saved to your account.
- Four canvas arcade games driven by your own generated questions:
  - 🚗 **Road Runner** — steer into TRUE/FALSE lanes to answer checkpoint questions.
  - 💻 **MediSkate** / 🎵 **ScaleRunner** — dodge cones, steer into the signpost matching the current definition. Same engine, two visual skins — pick whichever note set you want to play against.
  - 🎮 **NoteClimb** — Doodle-Jump-style vertical climber; platforms are labeled with your vocab words.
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
5. Open http://localhost:3000, sign up, then visit **My Notes** to paste in some text before the games unlock.

## Project layout

```
src/
├── auth.ts                  NextAuth config (Credentials provider)
├── proxy.ts                 Route protection (this Next.js version renames middleware.ts -> proxy.ts)
├── app/
│   ├── page.tsx             Home (game cards)
│   ├── sign-in/, sign-up/
│   ├── notes/               My Notes: create note sets, browse flashcards
│   ├── games/<game-id>/     One thin page per game
│   └── api/
│       ├── auth/            NextAuth + signup
│       ├── notesets/        CRUD + Groq-based question generation
│       ├── highscores/      Leaderboard + best-score upsert
│       └── game-sessions/   Per-play session logging
├── lib/
│   ├── prisma.ts            Prisma client (driver-adapter based, see note below)
│   ├── aiClient.ts, questionGen.ts
│   ├── canvas/               drawCloud, drawMountainRange, drawCar, drawRoadScene, canvasGuard
│   └── engine/                useRoadGameEngine (shared by the 3 road games), useNoteClimbEngine
├── hooks/                    useAnimationFrameLoop, useSteerInput (keyboard + touch/drag)
├── components/
│   ├── home/, notes/, shared/ (GameHeader, GameOverScreen, CanvasFallback, HeartIcons)
│   └── games/                RoadGameScreen (shared by Road Runner/MediSkate/ScaleRunner), NoteClimbScreen
└── types/                     game.ts, notes.ts, noteClimb.ts
```

## Adding a new game

1. Add its id to the `GameId` union in `src/types/game.ts`.
2. If it's another "steer and hit things" game, add a route at `src/app/games/<your-game>/page.tsx` that renders `<RoadGameScreen gameId="..." title="..." mode="lane-checkpoint" | "signpost-match" theme="..." requireType="truefalse" | "vocab" />` — no new engine code needed. If it's a genuinely different play style (like NoteClimb), write a new `useYourGameEngine` hook under `src/lib/engine/` following the same pattern: a `useRef` for fast-changing physics state, `useState` only for the small HUD projection, driven by `useAnimationFrameLoop`.
3. Add a `GameCard` entry in `src/components/home/Home.tsx`.
4. High scores and sessions work automatically — `GameOverScreen` posts to `/api/highscores/[gameMode]` and `/api/game-sessions` using whatever `gameMode` string you pick; no new backend code required as long as it's a unique string.

## Notable implementation details

- **Prisma 7 driver adapters**: this Prisma version no longer accepts a `datasource.url` in `schema.prisma` — the client is constructed with a `@prisma/adapter-pg` driver adapter in `src/lib/prisma.ts`, and the CLI reads the connection string from `prisma.config.ts`.
- **`proxy.ts` not `middleware.ts`**: this Next.js version renamed the middleware file convention to Proxy. Route protection lives in `src/proxy.ts`.
- **Vocab source**: there are no hardcoded/default vocab lists — every question comes from a user's own pasted notes via the LLM. A note set needs at least 4 questions of the required type before it shows up as playable for a given game.
- **AI provider**: `src/lib/aiClient.ts` uses Groq's free-tier API, which is OpenAI-compatible (same `openai` npm SDK, just a different `baseURL`, API key, and model). Swapping providers again only means changing that one file.
- **Analytics**: `GameSession` rows are logged per play (see `prisma/schema.prisma`); per-question `GameAnswer`/`QuestionStat` tracking is modeled in the schema but not wired up yet — a good next step for spaced-repetition-style features.

## Known placeholders

- `public/icons/icon-*.png` are flat solid-color placeholders — swap in real artwork before shipping.
