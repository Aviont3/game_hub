import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const noteSetId = typeof body?.noteSetId === "string" ? body.noteSetId : null;
  const gameMode = typeof body?.gameMode === "string" ? body.gameMode : null;
  const score = typeof body?.score === "number" ? Math.max(0, Math.floor(body.score)) : 0;

  if (!noteSetId || !gameMode) {
    return Response.json({ error: "noteSetId and gameMode are required" }, { status: 400 });
  }

  const noteSet = await prisma.noteSet.findUnique({ where: { id: noteSetId } });
  if (!noteSet || noteSet.userId !== session.user.id) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const gameSession = await prisma.gameSession.create({
    data: {
      userId: session.user.id,
      noteSetId,
      gameMode,
      score,
      completed: true,
    },
  });

  return Response.json({ gameSession }, { status: 201 });
}
