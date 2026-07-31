"use client";

import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { GameCard } from "./GameCard";
import type { NoteSetSummary } from "@/types/notes";

const MIN_QUESTIONS = 4;

export function Home({ userLabel }: { userLabel: string }) {
  const [noteSets, setNoteSets] = useState<NoteSetSummary[] | null>(null);

  useEffect(() => {
    fetch("/api/notesets")
      .then((res) => res.json())
      .then((data) => setNoteSets(data.noteSets));
  }, []);

  const hasTrueFalse = (noteSets ?? []).some((ns) => ns.truefalseCount >= MIN_QUESTIONS);
  const hasVocab = (noteSets ?? []).some((ns) => ns.vocabCount >= MIN_QUESTIONS);
  const ready = noteSets !== null;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Vocab Arcade</h1>
          <p className="text-slate-400">Welcome back, {userLabel}.</p>
        </div>
        <button
          onClick={() => signOut({ callbackUrl: "/sign-in" })}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800"
        >
          Sign out
        </button>
      </div>

      {ready && !hasTrueFalse && !hasVocab && (
        <div className="rounded-xl border border-indigo-800 bg-indigo-950/40 px-4 py-3 text-sm">
          You haven&apos;t added any notes yet — visit <strong>My Notes</strong> to paste in some
          text and unlock the games.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <GameCard
          href="/games/sector-breach"
          emoji="🔫"
          title="Sector Breach"
          description="Raycast corridor shooter — answer vocab to unlock guns, reload, and revive"
          enabled={!ready || hasVocab}
        />
        <GameCard
          href="/games/vice-vocab"
          emoji="🚗"
          title="Vice Vocab"
          description="Top-down crime city — answer vocab to hot-wire cars, run deals, and dodge the law"
          enabled={!ready || hasVocab}
        />
        <GameCard
          href="/notes"
          emoji="📝"
          title="My Notes"
          description="Browse your flashcards and manage your note sets"
          enabled
        />
      </div>
    </div>
  );
}
