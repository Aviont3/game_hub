import Link from "next/link";

export function GameCard({
  href,
  emoji,
  title,
  description,
  enabled,
}: {
  href: string;
  emoji: string;
  title: string;
  description: string;
  enabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <span className="text-4xl" aria-hidden>
        {emoji}
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="flex-1 text-sm text-slate-400">{description}</p>
      {enabled ? (
        <Link
          href={href}
          className="mt-2 rounded-lg bg-indigo-600 py-2 text-center font-semibold hover:bg-indigo-500"
        >
          Play
        </Link>
      ) : (
        <Link
          href="/notes"
          className="mt-2 rounded-lg border border-slate-700 py-2 text-center text-sm text-slate-400 hover:bg-slate-800"
        >
          Add notes to unlock
        </Link>
      )}
    </div>
  );
}
