export interface NoteSetSummary {
  id: string;
  title: string;
  createdAt: string;
  _count: { questions: number };
  truefalseCount: number;
  vocabCount: number;
}

export interface QuestionRecord {
  id: string;
  noteSetId: string;
  type: "truefalse" | "vocab" | "mcq" | string;
  question: string;
  answer: string;
  options: string | null;
  explanation: string;
}

export interface NoteSetDetail {
  id: string;
  title: string;
  rawNotes: string;
  createdAt: string;
  questions: QuestionRecord[];
}

export interface VocabPair {
  word: string;
  definition: string;
}

export function vocabFromQuestions(questions: QuestionRecord[]): VocabPair[] {
  return questions
    .filter((q) => q.type === "vocab")
    .map((q) => ({ word: q.answer, definition: q.question }));
}

export interface TrueFalseItem {
  statement: string;
  isTrue: boolean;
  explanation: string;
}

export function trueFalseFromQuestions(questions: QuestionRecord[]): TrueFalseItem[] {
  return questions
    .filter((q) => q.type === "truefalse")
    .map((q) => ({
      statement: q.question,
      isTrue: q.answer === "true",
      explanation: q.explanation,
    }));
}
