import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, { params }: { params: Promise<{ gameMode: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { gameMode } = await params;

  const [top, mine] = await Promise.all([
    prisma.highScore.findMany({
      where: { gameMode },
      orderBy: { score: "desc" },
      take: 10,
      include: { user: { select: { name: true, email: true } } },
    }),
    prisma.highScore.findUnique({
      where: { userId_gameMode: { userId: session.user.id, gameMode } },
    }),
  ]);

  return Response.json({
    leaderboard: top.map((entry) => ({
      name: entry.user.name ?? entry.user.email.split("@")[0],
      score: entry.score,
    })),
    best: mine?.score ?? 0,
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ gameMode: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { gameMode } = await params;
  const body = await request.json().catch(() => null);
  const score = typeof body?.score === "number" ? Math.max(0, Math.floor(body.score)) : null;
  const accuracy = typeof body?.accuracy === "number" ? body.accuracy : 0;

  if (score === null) {
    return Response.json({ error: "score is required" }, { status: 400 });
  }

  const existing = await prisma.highScore.findUnique({
    where: { userId_gameMode: { userId: session.user.id, gameMode } },
  });

  const isNewHighScore = !existing || score > existing.score;

  if (isNewHighScore) {
    await prisma.highScore.upsert({
      where: { userId_gameMode: { userId: session.user.id, gameMode } },
      create: { userId: session.user.id, gameMode, score, accuracy },
      update: { score, accuracy },
    });
  }

  return Response.json({ isNewHighScore, best: Math.max(score, existing?.score ?? 0) });
}
