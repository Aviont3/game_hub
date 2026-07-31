"use client";

/**
 * vocabScheduler — the learning layer for Sector Breach.
 *
 * Isolated, engine-agnostic spaced-repetition scheduler. Tracks per-word
 * mastery in localStorage (Leitner-lite), decides which word to surface next
 * (prioritising due → lapsed → unseen), records results, supports in-session
 * re-queue of missed words, and produces an end-of-run recap.
 *
 * Design notes (from the design debate):
 * - "Keep the tension, remove the timer": this module never imposes time
 *   pressure — it only decides *which* word appears and tracks mastery.
 * - Mercy cap: a word missed this session won't be surfaced again immediately;
 *   it re-enters the queue but behind at least one other item.
 * - localStorage-only by design (stopgap; no accounts/backend yet). All access
 *   is guarded so it is a no-op on the server.
 */

import type { VocabPair } from "@/types/notes";

const STORAGE_KEY = "sectorBreach.vocabMastery.v1";
const DAY_MS = 24 * 60 * 60 * 1000;

/** Leitner box → interval before a word is "due" again (ms). */
const BOX_INTERVALS = [0, 1 * DAY_MS, 2 * DAY_MS, 4 * DAY_MS, 8 * DAY_MS, 16 * DAY_MS];
const MAX_BOX = BOX_INTERVALS.length - 1;

export interface WordStat {
  word: string;
  definition: string;
  seen: number;
  correct: number;
  lapses: number;
  correctStreak: number;
  box: number;        // Leitner box index (0 = new/lapsed, higher = better known)
  nextDue: number;    // epoch ms when this word is due again
  lastSeen: number;   // epoch ms of last exposure
}

export interface RecapEntry {
  word: string;
  definition: string;
  box: number;
  correctStreak: number;
  lapses: number;
  mastered: boolean;
  dueTomorrow: boolean;
}

export interface Recap {
  mastered: RecapEntry[];
  shaky: RecapEntry[];
  dueTomorrow: RecapEntry[];
  totalTracked: number;
  sessionSeen: number;
  sessionCorrect: number;
}

type Store = Record<string, WordStat>;

function now(): number {
  return Date.now();
}

function canStore(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage;
  } catch {
    return false;
  }
}

function loadStore(): Store {
  if (!canStore()) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    return {};
  }
}

function saveStore(store: Store): void {
  if (!canStore()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* quota / private mode — ignore, in-memory session still works */
  }
}

/** A word is "mastered" once it reaches the top boxes with a live streak. */
function isMastered(s: WordStat): boolean {
  return s.box >= MAX_BOX - 1 && s.correctStreak >= 3;
}

export class VocabScheduler {
  private store: Store;
  private pairs: VocabPair[];
  /** Words missed this session, queued to reappear (word keys, FIFO). */
  private requeue: string[] = [];
  /** Words surfaced this session, to avoid immediate repeats (mercy cap). */
  private recentlyServed: string[] = [];
  private sessionSeen = 0;
  private sessionCorrect = 0;

  constructor(pairs: VocabPair[]) {
    this.pairs = pairs.filter((p) => p.word && p.definition);
    this.store = loadStore();
    // Ensure every pair has a stat entry.
    for (const p of this.pairs) {
      if (!this.store[p.word]) {
        this.store[p.word] = {
          word: p.word,
          definition: p.definition,
          seen: 0,
          correct: 0,
          lapses: 0,
          correctStreak: 0,
          box: 0,
          nextDue: 0,
          lastSeen: 0,
        };
      } else {
        // Keep definition fresh in case the note set changed.
        this.store[p.word].definition = p.definition;
      }
    }
  }

  /** Pick the next word to quiz on. Priority: re-queued misses → due → lapsed → unseen → soonest-due. */
  pickNext(): VocabPair | null {
    if (this.pairs.length === 0) return null;
    const t = now();

    // 1) Re-queued misses (respect mercy cap: not the most recently served).
    while (this.requeue.length > 0) {
      const w = this.requeue.shift()!;
      if (w !== this.recentlyServed[this.recentlyServed.length - 1]) {
        return this.toPair(w);
      }
      // If it's the most recent, push it back once and fall through.
      if (!this.requeue.length) break;
      this.requeue.push(w);
      break;
    }

    const stats = this.pairs.map((p) => this.store[p.word]);
    const notRecent = (s: WordStat) =>
      s.word !== this.recentlyServed[this.recentlyServed.length - 1];

    // 2) Unseen words first (introduce new material).
    const unseen = stats.filter((s) => s.seen === 0 && notRecent(s));
    if (unseen.length > 0) return this.toPair(unseen[0].word);

    // 3) Due or lapsed words (box 0 = lapsed/new), soonest-due first.
    const due = stats
      .filter((s) => s.nextDue <= t && notRecent(s))
      .sort((a, b) => a.box - b.box || a.nextDue - b.nextDue);
    if (due.length > 0) return this.toPair(due[0].word);

    // 4) Nothing strictly due — surface the soonest-due word for extra practice.
    const soonest = [...stats].sort((a, b) => a.nextDue - b.nextDue)[0];
    return soonest ? this.toPair(soonest.word) : this.pairs[0];
  }

  private toPair(word: string): VocabPair {
    const s = this.store[word];
    this.recentlyServed.push(word);
    if (this.recentlyServed.length > 3) this.recentlyServed.shift();
    return { word: s.word, definition: s.definition };
  }

  /** Build a multiple-choice question for a word using near-neighbour distractors. */
  buildQuestion(pair: VocabPair, optionCount = 4): { text: string; options: string[]; correctIndex: number } {
    const distractors = this.nearNeighbours(pair.word, optionCount - 1);
    const options = shuffleArr([pair.word, ...distractors]);
    return { text: pair.definition, options, correctIndex: options.indexOf(pair.word) };
  }

  /**
   * Near-neighbour distractors: prefer words of similar length / shared letters
   * so options force real discrimination rather than trivial elimination.
   */
  private nearNeighbours(word: string, count: number): string[] {
    const others = this.pairs.map((p) => p.word).filter((w) => w !== word);
    if (others.length <= count) return shuffleArr(others).slice(0, count);
    const scored = others
      .map((w) => ({ w, score: similarity(word, w) }))
      .sort((a, b) => b.score - a.score);
    // Take from the top similarity band, then shuffle so it isn't deterministic.
    const band = scored.slice(0, Math.max(count + 2, Math.ceil(scored.length * 0.5)));
    return shuffleArr(band.map((x) => x.w)).slice(0, count);
  }

  /** Record a quiz result and update mastery + scheduling. */
  recordResult(word: string, correct: boolean): void {
    const s = this.store[word];
    if (!s) return;
    const t = now();
    s.seen += 1;
    s.lastSeen = t;
    this.sessionSeen += 1;
    if (correct) {
      s.correct += 1;
      s.correctStreak += 1;
      s.box = Math.min(MAX_BOX, s.box + 1);
      s.nextDue = t + BOX_INTERVALS[s.box];
      this.sessionCorrect += 1;
    } else {
      s.lapses += 1;
      s.correctStreak = 0;
      s.box = 0; // demote to lapsed
      s.nextDue = t; // due again immediately (across sessions)
      // Re-queue within this session so the miss reappears before the run ends.
      if (!this.requeue.includes(word)) this.requeue.push(word);
    }
    saveStore(this.store);
  }

  /** Whether any missed words are still waiting to be re-quizzed this session. */
  hasRequeued(): boolean {
    return this.requeue.length > 0;
  }

  /** End-of-run recap for the game-over / complete screen. */
  getRecap(): Recap {
    const t = now();
    const tomorrow = t + DAY_MS;
    const mastered: RecapEntry[] = [];
    const shaky: RecapEntry[] = [];
    const dueTomorrow: RecapEntry[] = [];
    for (const p of this.pairs) {
      const s = this.store[p.word];
      if (!s || s.seen === 0) continue;
      const entry: RecapEntry = {
        word: s.word,
        definition: s.definition,
        box: s.box,
        correctStreak: s.correctStreak,
        lapses: s.lapses,
        mastered: isMastered(s),
        dueTomorrow: s.nextDue <= tomorrow,
      };
      if (entry.mastered) mastered.push(entry);
      else shaky.push(entry);
      if (entry.dueTomorrow && !entry.mastered) dueTomorrow.push(entry);
    }
    shaky.sort((a, b) => b.lapses - a.lapses || a.box - b.box);
    return {
      mastered,
      shaky,
      dueTomorrow,
      totalTracked: this.pairs.length,
      sessionSeen: this.sessionSeen,
      sessionCorrect: this.sessionCorrect,
    };
  }

  /** Count of words due right now (for a "due today" badge). */
  dueCount(): number {
    const t = now();
    return this.pairs.filter((p) => {
      const s = this.store[p.word];
      return s && s.seen > 0 && s.nextDue <= t;
    }).length;
  }
}

// --- small local helpers (kept internal so the module has no deps) ----------

function shuffleArr<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Cheap orthographic similarity: shared-letter overlap + length closeness (0..1). */
function similarity(a: string, b: string): number {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  const setA = new Set(la.split(""));
  const setB = new Set(lb.split(""));
  let shared = 0;
  for (const ch of setA) if (setB.has(ch)) shared += 1;
  const union = new Set([...setA, ...setB]).size || 1;
  const jaccard = shared / union;
  const lenClose = 1 - Math.abs(la.length - lb.length) / Math.max(la.length, lb.length, 1);
  return jaccard * 0.7 + lenClose * 0.3;
}
