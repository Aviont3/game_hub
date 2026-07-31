"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

type FrameCallback = (deltaSeconds: number, elapsedSeconds: number) => void;

const MAX_DELTA_SECONDS = 0.05;

/**
 * First-party requestAnimationFrame loop. Every canvas game in this app drives
 * its frame updates through this hook — there is no external game-engine
 * package or injected global involved anywhere in the render loop.
 */
export function useAnimationFrameLoop(callback: FrameCallback, isRunning: boolean) {
  const callbackRef = useRef(callback);
  useLayoutEffect(() => {
    callbackRef.current = callback;
  });

  useEffect(() => {
    if (!isRunning) return;

    let rafId = 0;
    let last: number | null = null;
    let start: number | null = null;

    function frame(now: number) {
      if (start === null) start = now;
      if (last === null) last = now;
      const dt = Math.min((now - last) / 1000, MAX_DELTA_SECONDS);
      last = now;
      callbackRef.current(dt, (now - start) / 1000);
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning]);
}
