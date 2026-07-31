"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NoteSetPicker } from "@/components/notes/NoteSetPicker";
import { GameOverScreen } from "@/components/shared/GameOverScreen";
import { CanvasFallback } from "@/components/shared/CanvasFallback";
import { useSectorBreachEngine } from "@/lib/engine/useSectorBreachEngine";
import { vocabFromQuestions, type NoteSetDetail } from "@/types/notes";

export function SectorBreachScreen() {
  const [noteSetId, setNoteSetId] = useState<string | null>(null);
  const [detail, setDetail] = useState<NoteSetDetail | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<"campaign" | "tdm" | "zombies" | null>(null);
  const [tdmWeapon, setTdmWeapon] = useState<number | null>(null);
  const [tdmCutsceneDone, setTdmCutsceneDone] = useState(false);

  if (!noteSetId || !detail) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="mb-6 text-center text-3xl font-bold">Sector Breach</h1>
        <NoteSetPicker
          requireType="vocab"
          onSelect={(id) => {
            setNoteSetId(id);
            fetch(`/api/notesets/${id}`)
              .then((res) => res.json())
              .then((data) => setDetail(data.noteSet));
          }}
        />
        <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <ControlsPanel />
        </div>
      </div>
    );
  }

  // Mode selection — pick Campaign or Team Deathmatch after choosing notes.
  if (!mode) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <h1 className="mb-1 text-center text-3xl font-bold">Sector Breach</h1>
        <p className="mb-8 text-center text-sm text-slate-400">Choose a mode</p>
        <div className="flex flex-col gap-4">
          <button
            onClick={() => setMode("campaign")}
            className="rounded-2xl border border-amber-600 bg-amber-950/40 px-5 py-4 text-left hover:border-amber-400"
          >
            <div className="text-lg font-bold text-amber-300">🎯 Campaign</div>
            <div className="text-sm text-slate-400">Clear 3 levels of sectors, hot vocab-gated combat, reach extraction.</div>
          </button>
          <button
            onClick={() => setMode("tdm")}
            className="rounded-2xl border border-sky-600 bg-sky-950/40 px-5 py-4 text-left hover:border-sky-400"
          >
            <div className="text-lg font-bold text-sky-300">⚔️ Team Deathmatch</div>
            <div className="text-sm text-slate-400">You + your squad vs. a respawning red team. First to 30 frags. Answers fuel your team.</div>
          </button>
          <button
            onClick={() => setMode("zombies")}
            className="rounded-2xl border border-emerald-700 bg-emerald-950/40 px-5 py-4 text-left hover:border-emerald-400"
          >
            <div className="text-lg font-bold text-emerald-300">🧟 Zombies</div>
            <div className="text-sm text-slate-400">Endless waves of the undead. Each wave hits harder — answer vocab to reload, upgrade, and get revived.</div>
          </button>
        </div>
        <button onClick={() => { setNoteSetId(null); setDetail(null); }} className="mt-6 w-full text-center text-xs text-indigo-400 hover:underline">
          ← Pick different notes
        </button>
      </div>
    );
  }

  // Pre-match loadout — pick a starting weapon for Team Deathmatch.
  if (mode === "tdm" && tdmWeapon === null) {
    const weapons = [
      { tier: 0, name: "Pistol", emoji: "🔫", desc: "Reliable sidearm — balanced, small clip." },
      { tier: 1, name: "SMG", emoji: "💨", desc: "Fast fire, big clip, lower per-shot damage." },
      { tier: 2, name: "Rifle", emoji: "🎯", desc: "Strong all-rounder, solid range." },
      { tier: 3, name: "Sniper", emoji: "🔭", desc: "Huge damage at range, tiny clip. Aim to scope." },
      { tier: 4, name: "Shotgun", emoji: "💥", desc: "Wide spread, devastating up close, weak at range." },
    ];
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <h1 className="mb-1 text-center text-3xl font-bold">Loadout</h1>
        <p className="mb-8 text-center text-sm text-slate-400">Choose your starting weapon</p>
        <div className="flex flex-col gap-3">
          {weapons.map((w) => (
            <button
              key={w.tier}
              onClick={() => setTdmWeapon(w.tier)}
              className="flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-left hover:border-sky-400"
            >
              <span className="text-2xl" aria-hidden>{w.emoji}</span>
              <span>
                <span className="block font-bold text-sky-300">{w.name}</span>
                <span className="block text-xs text-slate-400">{w.desc}</span>
              </span>
            </button>
          ))}
        </div>
        <button onClick={() => setMode(null)} className="mt-6 w-full text-center text-xs text-indigo-400 hover:underline">
          ← Back to mode select
        </button>
      </div>
    );
  }

  // TDM intro cutscene — plays once after loadout, before the match. Skippable,
  // and self-dismisses if the video can't load so it never blocks the game.
  if (mode === "tdm" && !tdmCutsceneDone) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-black">
          <video
            src="/assets/sector-breach/cutscene_tdm.mp4"
            autoPlay
            muted
            playsInline
            className="w-full"
            onEnded={() => setTdmCutsceneDone(true)}
            onError={() => setTdmCutsceneDone(true)}
          />
          <button
            onClick={() => setTdmCutsceneDone(true)}
            className="absolute bottom-3 right-3 rounded-full border border-slate-500 bg-slate-950/80 px-4 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400 hover:text-amber-300"
          >
            Skip ▸
          </button>
        </div>
        <p className="mt-3 text-center text-xs text-slate-500">Deploying to the arena...</p>
      </div>
    );
  }

  return (
    <SectorBreachPlay
      key={attempt}
      detail={detail}
      mode={mode}
      tdmWeapon={tdmWeapon ?? 0}
      onPlayAgain={() => setAttempt((a) => a + 1)}
      onChangeNotes={() => {
        setNoteSetId(null);
        setDetail(null);
        setMode(null);
        setTdmWeapon(null);
        setTdmCutsceneDone(false);
      }}
    />
  );
}

function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** Control + mechanic reference, shared by the start screen and the in-game help overlay. */
const CONTROL_ROWS: { keys: string; action: string }[] = [
  { keys: "W A S D  /  Arrows", action: "Move and turn" },
  { keys: "Space  /  FIRE", action: "Shoot" },
  { keys: "Shift  /  AIM", action: "Aim down sights — zoom in, steadier & longer-range shots" },
  { keys: "G  /  💣", action: "Throw a grenade — area blast, ignores shields (earn charges via answer streaks)" },
  { keys: "Q  /  DASH", action: "Dash — quick forward burst to escape chargers (short cooldown)" },
  { keys: "R  /  RELOAD", action: "Reload (answer a vocab prompt)" },
  { keys: "E  /  USE", action: "Use a weapon terminal to upgrade your gun" },
  { keys: "🔊", action: "Toggle sound" },
];

const MECHANIC_ROWS: { title: string; body: string }[] = [
  { title: "Clear the sectors", body: "Eliminate every hostile in a sector to open the blast doors to the next. The final sector's goal is to reach the extraction point." },
  { title: "Vocab = power", body: "Weapon terminals, reloads, and revives ask a vocab question. Combat pauses while you answer — no timer pressure, so take your time and recall." },
  { title: "Streak & Overcharge", body: "Correct answers build a 🔥 streak and grant a brief ⚡ Overcharge (faster fire). Wrong answers never cost HP — you just lose the streak and the word comes back later." },
  { title: "Spaced repetition", body: "The game tracks which words you know and resurfaces the ones you miss or haven't seen. Check the end-of-run report for words 'due tomorrow' and come back to review." },
  { title: "Enemy types", body: "🔴 Grunt — standard. 🟠 Charger (C) — rushes you, low HP; kite or kill fast. 🟣 Sniper (S) — deadly at range, rush it down / break line-of-sight. 🔵 Shielded (▮) — soaks frontal fire until its shield breaks; keep firing or grenade it." },
  { title: "Abilities", body: "💣 Grenade (G) — area blast that ignores shields; earn charges by answer streaks. Dash (Q) — quick burst to dodge chargers, short cooldown." },
  { title: "Weapons", body: "Pistol → SMG → Rifle → Sniper as you clear terminals. The Sniper hits hardest and pairs with Aim (Shift) for a full scope." },
  { title: "Your squadmate", body: "An ally follows you, helps shoot, and revives you when you're downed (answer to stabilize)." },
  { title: "Zombies mode", body: "🧟 Endless waves of melee undead — each wave is bigger, tougher, and faster. Clearing a wave heals you. Kite the horde around the pillars and keep your clip full." },
];

function ControlsPanel() {
  return (
    <div className="text-left">
      <h3 className="mb-2 text-sm font-bold text-amber-300">Controls</h3>
      <div className="mb-4 overflow-hidden rounded-lg border border-slate-800">
        {CONTROL_ROWS.map((r, i) => (
          <div
            key={r.keys}
            className={`flex items-start gap-3 px-3 py-2 text-xs ${i % 2 ? "bg-slate-900" : "bg-slate-900/50"}`}
          >
            <span className="w-40 shrink-0 font-mono font-semibold text-slate-200">{r.keys}</span>
            <span className="text-slate-400">{r.action}</span>
          </div>
        ))}
      </div>
      <h3 className="mb-2 text-sm font-bold text-amber-300">How it works</h3>
      <ul className="space-y-2">
        {MECHANIC_ROWS.map((m) => (
          <li key={m.title} className="text-xs">
            <span className="font-semibold text-slate-100">{m.title}. </span>
            <span className="text-slate-400">{m.body}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectorBreachPlay({
  detail,
  mode,
  tdmWeapon,
  onPlayAgain,
  onChangeNotes,
}: {
  detail: NoteSetDetail;
  mode: "campaign" | "tdm" | "zombies";
  tdmWeapon: number;
  onPlayAgain: () => void;
  onChangeNotes: () => void;
}) {
  const vocabPairs = vocabFromQuestions(detail.questions);
  const { canvasRef, containerRef, hud, canvasError, controls, muted } = useSectorBreachEngine(vocabPairs, mode, tdmWeapon);

  const joyElRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const JOY_R = 55;

  // Kill-confirmation pulse: flash a marker briefly whenever killPulse increments.
  const [killFlash, setKillFlash] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const lastKillPulse = useRef(hud.killPulse);
  useEffect(() => {
    if (hud.killPulse !== lastKillPulse.current) {
      lastKillPulse.current = hud.killPulse;
      setKillFlash(true);
      const t = setTimeout(() => setKillFlash(false), 220);
      return () => clearTimeout(t);
    }
  }, [hud.killPulse]);

  function handleJoyMove(clientX: number, clientY: number) {
    const el = joyElRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const x = Math.max(-1, Math.min(1, (clientX - cx) / JOY_R));
    const y = Math.max(-1, Math.min(1, (clientY - cy) / JOY_R));
    setJoyKnob({ x: x * JOY_R * 0.6, y: y * JOY_R * 0.6 });
    controls.joystickMove(x, y);
  }
  function handleJoyRelease() {
    setJoyKnob({ x: 0, y: 0 });
    controls.joystickRelease();
  }

  if (hud.screenMode === "gameover" || hud.screenMode === "complete") {
    const score = hud.kills * 20 + (hud.success ? Math.max(0, 1000 - Math.floor(hud.elapsed)) : 0);
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 px-4 py-10">
        <GameOverScreen
          gameMode="sector-breach"
          title="Sector Breach"
          score={score}
          message={
            hud.mode === "tdm"
              ? (hud.success ? `Victory! Blue ${hud.blueScore} — ${hud.redScore} Red` : `Defeat — Blue ${hud.blueScore} — ${hud.redScore} Red`)
              : hud.mode === "zombies"
                ? `Overrun — you survived to Wave ${hud.wave}`
                : (hud.success ? "Campaign Complete — all sectors breached!" : `Mission Failed — Level ${hud.level + 1}: ${hud.levelName}`)
          }
          noteSetId={detail.id}
          onPlayAgain={onPlayAgain}
        />
        <div className="flex justify-center gap-6 text-sm text-slate-400">
          <span>Kills: <span className="font-semibold text-slate-200">{hud.kills}</span></span>
          <span>Time: <span className="font-semibold text-slate-200">{formatTime(hud.elapsed)}</span></span>
        </div>

        {/* Learning recap — what you studied this run */}
        {hud.recap && hud.recap.sessionSeen > 0 && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-left">
            <h3 className="mb-1 text-center text-sm font-bold text-amber-300">Study Report</h3>
            <p className="mb-3 text-center text-xs text-slate-400">
              {hud.recap.sessionCorrect}/{hud.recap.sessionSeen} correct this run
            </p>
            {hud.recap.mastered.length > 0 && (
              <div className="mb-2">
                <p className="text-xs font-semibold text-emerald-400">✓ Mastered ({hud.recap.mastered.length})</p>
                <p className="text-xs text-slate-400">
                  {hud.recap.mastered.map((e) => e.word).join(", ")}
                </p>
              </div>
            )}
            {hud.recap.shaky.length > 0 && (
              <div className="mb-2">
                <p className="text-xs font-semibold text-amber-400">◐ Still shaky ({hud.recap.shaky.length})</p>
                <ul className="mt-1 space-y-0.5">
                  {hud.recap.shaky.slice(0, 5).map((e) => (
                    <li key={e.word} className="text-xs text-slate-300">
                      <span className="font-semibold text-slate-100">{e.word}</span>
                      <span className="text-slate-500"> — {e.definition}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {hud.recap.dueTomorrow.length > 0 && (
              <p className="mt-2 rounded-lg bg-indigo-950/60 px-3 py-1.5 text-center text-xs font-semibold text-indigo-300">
                🔁 {hud.recap.dueTomorrow.length} word{hud.recap.dueTomorrow.length === 1 ? "" : "s"} due for review tomorrow — come back!
              </p>
            )}
          </div>
        )}

        <button onClick={onChangeNotes} className="text-center text-sm text-indigo-400 hover:underline">
          Play with different notes
        </button>
      </div>
    );
  }

  const hpFrac = Math.max(0, Math.min(1, hud.hp / hud.maxHp));
  const hpColor = hpFrac > 0.5 ? "bg-emerald-500" : hpFrac > 0.25 ? "bg-amber-500" : "bg-red-500";
  const quizTimeFrac =
    hud.quiz && hud.quiz.duration > 0
      ? Math.max(0, Math.min(1, 1 - hud.quiz.elapsed / hud.quiz.duration))
      : null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3 px-4 py-6">
      {/* Top bar */}
      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-2">
        <Link href="/" className="text-sm text-indigo-400 hover:underline">
          ← Home
        </Link>
        <span className="font-semibold">Sector Breach</span>
        <div className="flex items-center gap-2 text-sm">
          {hud.mode === "tdm" ? (
            <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-bold">
              <span className="text-sky-300">{hud.blueScore}</span>
              <span className="text-slate-500"> — </span>
              <span className="text-red-300">{hud.redScore}</span>
              <span className="text-slate-500"> /{hud.scoreLimit}</span>
            </span>
          ) : hud.mode === "zombies" ? (
            <span className="rounded-full border border-emerald-800 bg-emerald-950/60 px-2 py-0.5 font-semibold text-emerald-300">
              🧟 Wave {hud.wave}
            </span>
          ) : (
            <span className="rounded-full border border-indigo-800 bg-indigo-950/60 px-2 py-0.5 font-semibold text-indigo-300">
              L{hud.level + 1}/{hud.totalLevels}
            </span>
          )}
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-semibold text-slate-200">
            ⚔ {hud.kills}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono font-semibold text-slate-300">
            {formatTime(hud.elapsed)}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-semibold text-amber-300">
            {hud.ammo}/{hud.clip} {hud.weaponName}
          </span>
          {hud.streak > 1 && (
            <span className="rounded-full border border-orange-700 bg-orange-950/60 px-2 py-0.5 font-semibold text-orange-300">
              🔥 {hud.streak}
            </span>
          )}
          {hud.overcharge > 0 && (
            <span className="rounded-full border border-cyan-600 bg-cyan-950/60 px-2 py-0.5 font-semibold text-cyan-300">
              ⚡ OVERCHARGE
            </span>
          )}
          <button
            onClick={() => controls.toggleMute()}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            title={muted ? "Unmute" : "Mute"}
            className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-semibold text-slate-300 hover:border-amber-500 hover:text-amber-300"
          >
            {muted ? "🔇" : "🔊"}
          </button>
          <button
            onClick={() => setShowHelp(true)}
            aria-label="How to play"
            title="How to play"
            className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-semibold text-slate-300 hover:border-amber-500 hover:text-amber-300"
          >
            ?
          </button>
        </div>
      </div>

      {/* HP bar */}
      <div className="flex items-center gap-2">
        <span className="w-8 text-xs font-bold text-red-300">HP</span>
        <div className="h-3 flex-1 overflow-hidden rounded-full border border-slate-700 bg-slate-950">
          <div
            className={`h-full rounded-full transition-all duration-200 ${hpColor}`}
            style={{ width: `${hpFrac * 100}%` }}
          />
        </div>
        <span className="w-8 text-right text-xs font-semibold text-slate-300">{hud.hp}</span>
      </div>

      <div className="rounded-full border border-slate-800 bg-slate-900 px-4 py-1.5 text-center text-xs font-semibold text-amber-300">
        {hud.objective}
      </div>

      <div
        ref={containerRef}
        className="relative touch-none select-none overflow-hidden rounded-2xl border border-slate-800"
        style={{ touchAction: "none" }}
      >
        {canvasError ? (
          <CanvasFallback />
        ) : (
          <canvas ref={canvasRef} className="h-[460px] w-full bg-black" />
        )}

        {/* Crosshair with hit marker */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2">
          <div className="absolute left-1/2 top-0 h-4 w-0.5 -translate-x-1/2 bg-amber-300" />
          <div className="absolute left-0 top-1/2 h-0.5 w-4 -translate-y-1/2 bg-amber-300" />
          {hud.hitMarker > 0 && (
            <div className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rotate-45">
              <div className="absolute left-1/2 top-0 h-5 w-[2px] -translate-x-1/2 bg-red-400" />
              <div className="absolute left-0 top-1/2 h-[2px] w-5 -translate-y-1/2 bg-red-400" />
            </div>
          )}
        </div>

        {/* Kill confirmation pulse */}
        {killFlash && (
          <div className="pointer-events-none absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 animate-pulse text-2xl font-black text-red-400 drop-shadow-[0_0_6px_rgba(0,0,0,0.9)]">
            ✕
          </div>
        )}

        {/* Sector-transition / event banner */}
        {hud.banner && !hud.quiz && (
          <div
            className={`pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 rounded-lg px-5 py-2 text-center text-sm font-bold shadow-lg ${
              hud.banner.tone === "success"
                ? "bg-emerald-600/90 text-white"
                : "bg-red-700/90 text-white"
            }`}
          >
            {hud.banner.text}
          </div>
        )}

        {hud.downed && !hud.quiz && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full bg-red-900/85 px-4 py-1.5 text-xs font-semibold text-white">
            You&apos;re down. Your squadmate is on the way...
          </div>
        )}

        {/* Post-answer feedback — shows the correct pairing (lingers longer on a miss) */}
        {hud.quizFeedback && !hud.quiz && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 px-4">
            <div
              className={`rounded-2xl border p-4 text-center shadow-lg ${
                hud.quizFeedback.correct
                  ? "border-emerald-500 bg-emerald-950/90"
                  : "border-red-500 bg-red-950/90"
              }`}
            >
              <p className={`text-sm font-bold ${hud.quizFeedback.correct ? "text-emerald-300" : "text-red-300"}`}>
                {hud.quizFeedback.correct ? "✓ Correct" : "✗ Not quite"}
              </p>
              {!hud.quizFeedback.correct && (
                <p className="mt-1 text-sm text-white">
                  <span className="font-bold">{hud.quizFeedback.word}</span>
                  <span className="text-slate-300"> — {hud.quizFeedback.definition}</span>
                </p>
              )}
            </div>
          </div>
        )}

        {/* How-to-play overlay */}
        {showHelp && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/95 p-4">
            <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-bold text-amber-300">How to Play</h2>
                <button
                  onClick={() => setShowHelp(false)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-sm font-semibold text-slate-200 hover:border-amber-500 hover:text-amber-300"
                >
                  Close
                </button>
              </div>
              <ControlsPanel />
            </div>
          </div>
        )}

        {/* Quiz overlay with countdown timer bar */}
        {hud.quiz && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-amber-500 bg-slate-900 p-5 text-center">
              <h2 className="mb-3 text-lg font-bold text-amber-300">
                {hud.quiz.context === "kiosk" ? "Weapon Terminal" : hud.quiz.context === "reload" ? "Reload" : "Stabilize — Ally Down"}
              </h2>
              {quizTimeFrac !== null && (
                <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-700">
                  <div
                    className={`h-full rounded-full ${quizTimeFrac > 0.35 ? "bg-amber-400" : "bg-red-500"}`}
                    style={{ width: `${quizTimeFrac * 100}%` }}
                  />
                </div>
              )}
              <p className="mb-4 rounded-lg border border-slate-700 bg-black px-3 py-3 text-sm font-semibold text-white">
                {hud.quiz.text}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {hud.quiz.options.map((opt, i) => (
                  <button
                    key={i}
                    onClick={() => controls.answerQuiz(i)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-semibold hover:border-amber-500 hover:bg-slate-700"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Movement joystick */}
        <div
          ref={joyElRef}
          className="absolute bottom-6 left-4 h-[110px] w-[110px] rounded-full border-2 border-amber-400/40 bg-amber-400/10"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); handleJoyMove(e.clientX, e.clientY); }}
          onPointerMove={(e) => { if (e.buttons > 0) handleJoyMove(e.clientX, e.clientY); }}
          onPointerUp={handleJoyRelease}
          onPointerCancel={handleJoyRelease}
        >
          <div
            className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400/60"
            style={{ transform: `translate(calc(-50% + ${joyKnob.x}px), calc(-50% + ${joyKnob.y}px))` }}
          />
        </div>

        {/* Aim-down-sights button (left side, above joystick) */}
        <button
          className="absolute bottom-[130px] left-6 flex h-[60px] w-[60px] items-center justify-center rounded-full border-2 border-emerald-400 bg-slate-950/85 text-[11px] font-bold text-emerald-300 active:bg-emerald-400 active:text-slate-950"
          onPointerDown={(e) => { e.preventDefault(); controls.setAimHeld(true); }}
          onPointerUp={() => controls.setAimHeld(false)}
          onPointerCancel={() => controls.setAimHeld(false)}
          onPointerLeave={() => controls.setAimHeld(false)}
        >
          AIM
        </button>

        {/* Action buttons */}
        <div className="absolute bottom-7 right-5 flex flex-col gap-3">
          <button
            className="flex h-[76px] w-[76px] items-center justify-center rounded-full border-2 border-amber-400 bg-slate-950/85 text-xs font-bold text-amber-300 active:bg-amber-400 active:text-slate-950"
            onPointerDown={(e) => { e.preventDefault(); controls.setShootHeld(true); }}
            onPointerUp={() => controls.setShootHeld(false)}
            onPointerCancel={() => controls.setShootHeld(false)}
            onPointerLeave={() => controls.setShootHeld(false)}
          >
            FIRE
          </button>
          <div className="flex gap-3">
            <button
              disabled={!hud.canReload}
              className={`flex h-[60px] w-[60px] items-center justify-center rounded-full border-2 text-[11px] font-bold ${
                hud.canReload
                  ? "border-sky-400 bg-slate-950/85 text-sky-300 active:bg-sky-400 active:text-slate-950"
                  : "border-slate-700 bg-slate-950/50 text-slate-600"
              }`}
              onPointerDown={(e) => { e.preventDefault(); if (hud.canReload) controls.triggerReload(); }}
            >
              RELOAD
            </button>
            <button
              className="flex h-[60px] w-[60px] items-center justify-center rounded-full border-2 border-amber-400 bg-slate-950/85 text-[11px] font-bold text-amber-300 active:bg-amber-400 active:text-slate-950"
              onPointerDown={(e) => { e.preventDefault(); controls.setInteractHeld(true); }}
              onPointerUp={() => controls.setInteractHeld(false)}
              onPointerCancel={() => controls.setInteractHeld(false)}
              onPointerLeave={() => controls.setInteractHeld(false)}
            >
              USE
            </button>
          </div>
          <div className="flex gap-3">
            <button
              disabled={hud.grenades <= 0}
              className={`flex h-[60px] w-[60px] items-center justify-center rounded-full border-2 text-[11px] font-bold ${
                hud.grenades > 0
                  ? "border-orange-400 bg-slate-950/85 text-orange-300 active:bg-orange-400 active:text-slate-950"
                  : "border-slate-700 bg-slate-950/50 text-slate-600"
              }`}
              onPointerDown={(e) => { e.preventDefault(); if (hud.grenades > 0) controls.triggerGrenade(); }}
            >
              💣{hud.grenades}
            </button>
            <button
              disabled={!hud.dashReady}
              className={`flex h-[60px] w-[60px] items-center justify-center rounded-full border-2 text-[11px] font-bold ${
                hud.dashReady
                  ? "border-cyan-400 bg-slate-950/85 text-cyan-300 active:bg-cyan-400 active:text-slate-950"
                  : "border-slate-700 bg-slate-950/50 text-slate-600"
              }`}
              onPointerDown={(e) => { e.preventDefault(); if (hud.dashReady) controls.triggerDash(); }}
            >
              DASH
            </button>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-slate-500">
        WASD move · Space/FIRE shoot · Shift/AIM scope · G grenade · Q dash · R reload · E use
      </p>
    </div>
  );
}
