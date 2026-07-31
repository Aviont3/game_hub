# game_hub

Gaming through your notes — paste your study material, get AI-generated quiz questions, and learn them by playing arcade games built around them.

The app lives in [`studyrun/`](studyrun/) (**Vocab Arcade**): a Next.js app with auth, note management, LLM question generation, and canvas games where answering vocab questions is the core mechanic:

- 🔫 **Sector Breach** — raycast pseudo-3D corridor shooter with Campaign, Team Deathmatch, and Zombies modes; reloads, weapon upgrades, and revives are all gated behind vocab questions from your own notes.
- 🚗 **Vice Vocab** — top-down open-city game (early scaffold).

A built-in spaced-repetition scheduler tracks which words you know and resurfaces the ones you miss.

## Quick start

```bash
cd studyrun
npm install
npx prisma migrate dev
npm run dev
```

Then open http://localhost:3000. See [`studyrun/README.md`](studyrun/README.md) for full setup (env vars, database, LLM API key), project layout, and how to add a new game.
