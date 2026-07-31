import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { generateQuestionsFromNotes } from "@/lib/questionGen";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "Not authenticated" }, { status: 401 });
  }

  const noteSets = await prisma.noteSet.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: { questions: { select: { type: true } } },
  });

  const withCounts = noteSets.map((ns) => {
    const truefalseCount = ns.questions.filter((q) => q.type === "truefalse").length;
    const vocabCount = ns.questions.filter((q) => q.type === "vocab").length;
    return {
      id: ns.id,
      title: ns.title,
      createdAt: ns.createdAt,
      _count: { questions: ns.questions.length },
      truefalseCount,
      vocabCount,
    };
  });

  return Response.json({ noteSets: withCounts });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const rawNotes = typeof body?.rawNotes === "string" ? body.rawNotes.trim() : "";

  if (!title || !rawNotes) {
    return Response.json({ error: "Title and notes text are required." }, { status: 400 });
  }
  if (rawNotes.length < 50) {
    return Response.json(
      { error: "Notes are too short to generate good questions from — add more detail." },
      { status: 400 }
    );
  }

  let generated;
  try {
    generated = await generateQuestionsFromNotes(rawNotes);
  } catch (err) {
    console.error("Question generation failed:", err);
    return Response.json(
      { error: "Failed to generate questions from your notes. Please try again." },
      { status: 502 }
    );
  }

  if (generated.truefalse.length < 4 || generated.vocab.length < 4) {
    return Response.json(
      {
        error:
          "Not enough content could be generated from these notes — add more detail and try again.",
      },
      { status: 422 }
    );
  }

  const noteSet = await prisma.$transaction(async (tx) => {
    const created = await tx.noteSet.create({
      data: {
        userId: session.user.id,
        title,
        rawNotes,
        sourceType: "paste",
      },
    });

    await tx.question.createMany({
      data: [
        ...generated.truefalse.map((q) => ({
          noteSetId: created.id,
          type: "truefalse",
          question: q.statement,
          answer: q.isTrue ? "true" : "false",
          explanation: q.explanation,
        })),
        ...generated.vocab.map((v) => ({
          noteSetId: created.id,
          type: "vocab",
          question: v.definition,
          answer: v.word,
          explanation: "",
        })),
      ],
    });

    return created;
  });

  return Response.json({ noteSet }, { status: 201 });
}
