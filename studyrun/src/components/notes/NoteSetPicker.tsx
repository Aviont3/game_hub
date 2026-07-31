"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { NoteSetSummary } from "@/types/notes";

const MIN_QUESTIONS = 4;

export function NoteSetPicker({
  requireType,
  onSelect,
}: {
  requireType: "truefalse" | "vocab";
  onSelect: (noteSetId: string) => void;
}) {
  const [noteSets, setNoteSets] = useState<NoteSetSummary[] | null>(null);

  useEffect(() => {
    fetch("/api/notesets")
      .then((res) => res.json())
      .then((data) => setNoteSets(data.noteSets));
  }, []);

  if (noteSets === null) {
    return <p className="text-center text-slate-400">Loading your note sets...</p>;
  }

  const playable = noteSets.filter(
    (ns) => (requireType === "truefalse" ? ns.truefalseCount : ns.vocabCount) >= MIN_QUESTIONS
  );

  if (playable.length === 0) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
        <p className="text-lg font-semibold">No note sets ready to play yet.</p>
        <p className="text-sm text-slate-400">
          Add some notes and we&apos;ll generate enough questions to play this game.
        </p>
        <Link
          href="/notes"
          className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold hover:bg-indigo-500"
        >
          Go to My Notes
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-3">
      <p className="text-center text-slate-400">Choose which notes to play against:</p>
      {playable.map((ns) => (
        <button
          key={ns.id}
          onClick={() => onSelect(ns.id)}
          className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-left hover:border-indigo-600"
        >
          <span className="font-medium">{ns.title}</span>
          <span className="ml-2 text-sm text-slate-500">
            {requireType === "truefalse" ? ns.truefalseCount : ns.vocabCount} questions
          </span>
        </button>
      ))}
    </div>
  );
}
