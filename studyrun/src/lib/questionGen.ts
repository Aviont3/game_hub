import { aiClient, QUESTION_GEN_MODEL } from "@/lib/aiClient";

export interface GeneratedTrueFalse {
  statement: string;
  isTrue: boolean;
  explanation: string;
}

export interface GeneratedVocab {
  word: string;
  definition: string;
}

export interface GeneratedQuestions {
  truefalse: GeneratedTrueFalse[];
  vocab: GeneratedVocab[];
}

const SYSTEM_PROMPT = `You turn a student's study notes into quiz content for arcade learning games. Given raw notes, produce two lists:

1. "truefalse": 15-20 standalone true/false statements that test understanding of facts in the notes. Mix true and false statements roughly evenly. Each needs a short one-sentence explanation of why it's true or false.
2. "vocab": 15-20 key term/definition pairs drawn from the notes. "word" is the short term (1-4 words), "definition" is a concise one-sentence definition a learner could match the term against.

Only use content grounded in the provided notes. Respond with strict JSON matching this shape:
{"truefalse": [{"statement": string, "isTrue": boolean, "explanation": string}], "vocab": [{"word": string, "definition": string}]}`;

export async function generateQuestionsFromNotes(rawNotes: string): Promise<GeneratedQuestions> {
  const completion = await aiClient.chat.completions.create({
    model: QUESTION_GEN_MODEL,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: rawNotes },
    ],
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) {
    throw new Error("The AI provider returned no content for question generation.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The AI provider returned malformed JSON.");
  }

  return sanitizeGenerated(parsed);
}

function sanitizeGenerated(parsed: unknown): GeneratedQuestions {
  const obj = parsed as Record<string, unknown>;

  const truefalse: GeneratedTrueFalse[] = Array.isArray(obj.truefalse)
    ? obj.truefalse
        .filter(
          (q): q is GeneratedTrueFalse =>
            !!q &&
            typeof q === "object" &&
            typeof (q as GeneratedTrueFalse).statement === "string" &&
            typeof (q as GeneratedTrueFalse).isTrue === "boolean"
        )
        .map((q) => ({
          statement: q.statement.trim(),
          isTrue: q.isTrue,
          explanation: typeof q.explanation === "string" ? q.explanation.trim() : "",
        }))
    : [];

  const vocab: GeneratedVocab[] = Array.isArray(obj.vocab)
    ? obj.vocab
        .filter(
          (v): v is GeneratedVocab =>
            !!v &&
            typeof v === "object" &&
            typeof (v as GeneratedVocab).word === "string" &&
            typeof (v as GeneratedVocab).definition === "string"
        )
        .map((v) => ({ word: v.word.trim(), definition: v.definition.trim() }))
    : [];

  return { truefalse, vocab };
}
