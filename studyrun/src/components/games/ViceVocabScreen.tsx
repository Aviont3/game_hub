"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { NoteSetPicker } from "@/components/notes/NoteSetPicker";
import { CanvasFallback } from "@/components/shared/CanvasFallback";
import { useViceVocabEngine } from "@/lib/engine/useViceVocabEngine";
import { vocabFromQuestions, type NoteSetDetail } from "@/types/notes";

export function ViceVocabScreen() {
  const [noteSetId, setNoteSetId] = useState<string | null>(null);
  const [detail, setDetail] = useState<NoteSetDetail | null>(null);
  const [attempt, setAttempt] = useState(0);

  if (!noteSetId || !detail) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="mb-1 text-center text-3xl font-bold">Vice Vocab</h1>
        <p className="mb-6 text-center text-sm text-slate-400">
          Top-down crime city — answer vocab to hot-wire cars, run deals, and stay ahead of the law.
        </p>
        <NoteSetPicker
          requireType="vocab"
          onSelect={(id) => {
            setNoteSetId(id);
            fetch(`/api/notesets/${id}`)
              .then((res) => res.json())
              .then((data) => setDetail(data.noteSet));
          }}
        />
      </div>
    );
  }

  return <ViceVocabPlay key={attempt} detail={detail} onChangeNotes={() => { setNoteSetId(null); setDetail(null); }} onRestart={() => setAttempt((a) => a + 1)} />;
}

function ViceVocabPlay({
  detail,
  onChangeNotes,
}: {
  detail: NoteSetDetail;
  onChangeNotes: () => void;
  onRestart: () => void;
}) {
  const vocabPairs = vocabFromQuestions(detail.questions);
  const { canvasRef, containerRef, hud, canvasError, controls } = useViceVocabEngine(vocabPairs);

  const joyElRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const JOY_R = 55;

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

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3 px-4 py-6">
      {/* Top bar */}
      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-sm">
        <Link href="/" className="text-indigo-400 hover:underline">← Home</Link>
        <span className="font-semibold">Vice Vocab</span>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-emerald-800 bg-emerald-950/60 px-2 py-0.5 font-semibold text-emerald-300">
            ${hud.cash}
          </span>
          {hud.streak > 1 && (
            <span className="rounded-full border border-orange-700 bg-orange-950/60 px-2 py-0.5 font-semibold text-orange-300">
              🔥 {hud.streak}
            </span>
          )}
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-semibold text-amber-300">
            {"★".repeat(hud.wanted)}{"☆".repeat(Math.max(0, 5 - hud.wanted))}
          </span>
        </div>
      </div>

      <div className="rounded-full border border-slate-800 bg-slate-900 px-4 py-1.5 text-center text-xs font-semibold text-amber-300">
        {hud.inCar ? `🚗 ${hud.carName} · ${hud.district}` : hud.district}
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

        {/* Interact button */}
        <button
          className="absolute bottom-7 right-5 flex h-[76px] w-[76px] items-center justify-center rounded-full border-2 border-amber-400 bg-slate-950/85 text-xs font-bold text-amber-300 active:bg-amber-400 active:text-slate-950"
          onPointerDown={(e) => { e.preventDefault(); controls.interact(); }}
        >
          USE
        </button>

        {hud.prompt && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/90 px-4 py-1.5 text-xs font-semibold text-amber-300">
            {hud.prompt}
          </div>
        )}

        {/* Event banner (hot-wire success / fail) */}
        {hud.banner && !hud.quiz && (
          <div
            className={`pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 max-w-[90%] rounded-lg px-4 py-2 text-center text-sm font-bold shadow-lg ${
              hud.banner.tone === "good" ? "bg-emerald-600/90 text-white" : "bg-red-700/90 text-white"
            }`}
          >
            {hud.banner.text}
          </div>
        )}

        {/* Hot-wire vocab prompt (freeze-frame retrieval) */}
        {hud.quiz && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-emerald-500 bg-slate-900 p-5 text-center">
              <h2 className="mb-3 text-lg font-bold text-emerald-300">Hot-wire — name the term</h2>
              <p className="mb-4 rounded-lg border border-slate-700 bg-black px-3 py-3 text-sm font-semibold text-white">
                {hud.quiz.text}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {hud.quiz.options.map((opt, i) => (
                  <button
                    key={i}
                    onClick={() => controls.answerQuiz(i)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-semibold hover:border-emerald-500 hover:bg-slate-700"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="text-center text-xs text-slate-500">
        WASD/arrows to move & drive · E or USE to hot-wire a car / exit · answer to steal it · (deals & heat coming)
      </p>
      <button onClick={onChangeNotes} className="text-center text-xs text-indigo-400 hover:underline">
        Play with different notes
      </button>
    </div>
  );
}
