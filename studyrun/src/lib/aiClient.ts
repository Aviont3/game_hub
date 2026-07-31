import OpenAI from "openai";

// Groq exposes an OpenAI-compatible chat completions API, so the same
// `openai` SDK works here — only the base URL, API key, and model differ.
export const aiClient = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

export const QUESTION_GEN_MODEL = process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile";
