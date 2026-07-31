"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { NoteSetDetail } from "@/types/notes";
import { vocabFromQuestions, trueFalseFromQuestions } from "@/types/notes";

export function FlashcardBrowser({ noteSetId }: { noteSetId: string }) {
  const [noteSet, setNoteSet] = useState<NoteSetDetail | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    fetch(`/api/notesets/${noteSetId}`)
      .then((res) => res.json())
      .then((data) => setNoteSet(data.noteSet));
  }, [noteSetId]);

  if (!noteSet) {
    return <p className="p-10 text-slate-400">Loading...</p>;
  }

  const vocab = vocabFromQuestions(noteSet.questions);
  const truefalse = trueFalseFromQuestions(noteSet.questions);
  const card = vocab[index];

  function next() {
    setFlipped(false);
    setIndex((i) => (i + 1) % vocab.length);
  }
  function prev() {
    setFlipped(false);
    setIndex((i) => (i - 1 + vocab.length) % vocab.length);
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-10">
      <div>
        <Link href="/notes" className="text-sm text-indigo-400 hover:underline">
          ← Back to My Notes
        </Link>
        <h1 className="mt-2 text-3xl font-bold">{noteSet.title}</h1>
      </div>

      {vocab.length > 0 && card && (
        <section>
          <h2 className="mb-3 text-xl font-semibold">Vocab Flashcards</h2>
          <button
            onClick={() => setFlipped((f) => !f)}
            className="flex min-h-40 w-full items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-lg hover:border-indigo-600"
          >
            {flipped ? card.definition : card.word}
          </button>
          <div className="mt-3 flex items-center justify-between text-sm text-slate-400">
            <button onClick={prev} className="hover:text-slate-200">
              ← Prev
            </button>
            <span>
              {index + 1} / {vocab.length} — tap card to flip
            </span>
            <button onClick={next} className="hover:text-slate-200">
              Next →
            </button>
          </div>
        </section>
      )}

      {truefalse.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-semibold">True / False Facts</h2>
          <ul className="flex flex-col gap-2">
            {truefalse.map((tf, i) => (
              <li
                key={i}
                className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm"
              >
                <p>{tf.statement}</p>
                <p className="mt-1 text-slate-500">
                  {tf.isTrue ? "True" : "False"} — {tf.explanation}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
