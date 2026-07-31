"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import type { NoteSetSummary } from "@/types/notes";

export function NoteSetManager() {
  const [noteSets, setNoteSets] = useState<NoteSetSummary[] | null>(null);
  const [title, setTitle] = useState("");
  const [rawNotes, setRawNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/notesets");
    if (res.ok) {
      const data = await res.json();
      setNoteSets(data.noteSets);
    }
  }, []);

  useEffect(() => {
    fetch("/api/notesets")
      .then((res) => res.json())
      .then((data) => setNoteSets(data.noteSets));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);

    const res = await fetch("/api/notesets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, rawNotes }),
    });

    setGenerating(false);

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Something went wrong generating questions.");
      return;
    }

    setTitle("");
    setRawNotes("");
    refresh();
  }

  async function handleDelete(id: string) {
    await fetch(`/api/notesets/${id}`, { method: "DELETE" });
    refresh();
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-10">
      <div>
        <Link href="/" className="text-sm text-indigo-400 hover:underline">
          ← Back to Home
        </Link>
        <h1 className="mt-2 text-3xl font-bold">My Notes</h1>
        <p className="mt-1 text-slate-400">
          Paste notes below to generate flashcards and quiz content for the games.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-5"
      >
        <label className="text-sm text-slate-300" htmlFor="title">
          Title
        </label>
        <input
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          placeholder="e.g. Cell Biology Chapter 3"
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />

        <label className="text-sm text-slate-300" htmlFor="rawNotes">
          Notes
        </label>
        <textarea
          id="rawNotes"
          value={rawNotes}
          onChange={(e) => setRawNotes(e.target.value)}
          required
          rows={8}
          placeholder="Paste or type your notes here..."
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />

        {error && <p className="text-sm text-red-400">{error}</p>}

        <button
          type="submit"
          disabled={generating}
          className="rounded-lg bg-indigo-600 py-2 font-semibold hover:bg-indigo-500 disabled:opacity-60"
        >
          {generating ? "Generating questions..." : "Generate Games From Notes"}
        </button>
      </form>

      <div>
        <h2 className="mb-3 text-xl font-semibold">Your Note Sets</h2>
        {noteSets === null && <p className="text-slate-400">Loading...</p>}
        {noteSets?.length === 0 && (
          <p className="text-slate-400">
            No note sets yet. Add one above to unlock the games.
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {noteSets?.map((ns) => (
            <li
              key={ns.id}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-3"
            >
              <Link href={`/notes/${ns.id}`} className="flex-1">
                <span className="font-medium">{ns.title}</span>
                <span className="ml-2 text-sm text-slate-500">
                  {ns._count.questions} questions
                </span>
              </Link>
              <button
                onClick={() => handleDelete(ns.id)}
                className="ml-4 text-sm text-red-400 hover:underline"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
