export function CanvasFallback() {
  return (
    <div className="flex h-full min-h-64 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-red-900 bg-red-950/40 p-8 text-center">
      <p className="text-lg font-semibold text-red-300">Canvas failed to load, try reloading.</p>
      <p className="text-sm text-red-400/80">
        Your browser could not create a usable game canvas.
      </p>
    </div>
  );
}
