"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { GameId } from "@/types/game";

interface LeaderboardEntry {
  name: string;
  score: number;
}

export function GameOverScreen({
  gameMode,
  title,
  score,
  accuracy,
  message,
  noteSetId,
  onPlayAgain,
}: {
  gameMode: GameId;
  title: string;
  score: number;
  accuracy?: number;
  message?: string;
  noteSetId?: string;
  onPlayAgain: () => void;
}) {
  const [best, setBest] = useState<number | null>(null);
  const [isNewHighScore, setIsNewHighScore] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const hasRecordedRef = useRef(false);

  useEffect(() => {
    if (hasRecordedRef.current) return;
    hasRecordedRef.current = true;

    fetch(`/api/highscores/${gameMode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ score, accuracy: accuracy ?? 0 }),
    })
      .then((res) => res.json())
      .then((data) => {
        setBest(data.best);
        setIsNewHighScore(data.isNewHighScore);
      });

    fetch(`/api/highscores/${gameMode}`)
      .then((res) => res.json())
      .then((data) => setLeaderboard(data.leaderboard ?? []));

    if (noteSetId) {
      fetch("/api/game-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noteSetId, gameMode, score }),
      });
    }
  }, [gameMode, score, accuracy, noteSetId]);

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
      <h1 className="text-3xl font-bold">{message ?? "Game Over"}</h1>
      <div>
        <p className="text-5xl font-black">{score}</p>
        <p className="text-slate-400">final score</p>
      </div>
      {best !== null && (
        <p className="text-sm text-slate-400">
          Best: {best} {isNewHighScore && <span className="text-emerald-400">— new high score!</span>}
        </p>
      )}

      {leaderboard.length > 0 && (
        <div className="text-left">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
            {title} Leaderboard
          </h2>
          <ol className="flex flex-col gap-1 text-sm">
            {leaderboard.map((entry, i) => (
              <li key={i} className="flex justify-between rounded bg-slate-800 px-3 py-1">
                <span>
                  {i + 1}. {entry.name}
                </span>
                <span>{entry.score}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="flex gap-3">
        <button
          onClick={onPlayAgain}
          className="flex-1 rounded-lg bg-indigo-600 py-2 font-semibold hover:bg-indigo-500"
        >
          Play Again
        </button>
        <Link
          href="/"
          className="flex-1 rounded-lg border border-slate-700 py-2 font-semibold hover:bg-slate-800"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}
