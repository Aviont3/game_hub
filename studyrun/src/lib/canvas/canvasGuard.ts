/**
 * Defensive check that the canvas actually mounted and sized correctly.
 * Guards against a genuinely possible zero-size-at-mount race or a
 * context-blocked browser — not a stub for a missing external SDK.
 */
export function isCanvasUsable(canvas: HTMLCanvasElement | null): canvas is HTMLCanvasElement {
  if (!canvas) return false;

  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;

  try {
    return canvas.getContext("2d") !== null;
  } catch {
    return false;
  }
}

/** Sizes the canvas backing store to match its CSS size at the current devicePixelRatio. */
export function sizeCanvasToDisplay(canvas: HTMLCanvasElement): { width: number; height: number } {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  return { width, height };
}
