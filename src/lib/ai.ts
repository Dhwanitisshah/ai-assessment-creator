import { v4 as uuid } from "uuid";
import type { AssignmentInput, Section, Question } from "@/types";
import { generateQuestionsFromTemplate } from "./generator";

function buildPrompt(input: AssignmentInput): { system: string; user: string } {
  const system = `You are an expert exam question generator. Create well-structured, academically rigorous exam papers.
Output ONLY valid JSON — no markdown, no code blocks, no extra text.
Schema:
{
  "sections": [
    {
      "title": "string",
      "instruction": "string",
      "questions": [
        {
          "id": "uuid string",
          "text": "full question text",
          "difficulty": "Easy" | "Medium" | "Hard",
          "marks": number,
          "type": "short" | "long" | "mcq" | "truefalse" | "fill",
          "options": [{"label":"A","text":"...","correct":true}],  // MCQ only — exactly 4 options, one correct
          "answer": "model answer string"
        }
      ]
    }
  ]
}
ANSWER FIELD RULES — always include:
- mcq: the label of the correct option (e.g. "B")
- truefalse: "True" or "False"
- fill: the word or phrase that fills the blank
- short: 1-2 sentence model answer
- long: 4-5 key bullet points as a single string separated by " | "`;

  const sectionDesc = input.sections.map(s =>
    `• "${s.name}": ${s.questionCount} ${s.difficulty} "${s.questionType}" questions, ${s.marksPerQuestion} marks each. Instruction: "${s.instruction}"`
  ).join("\n");

  const user = `Generate an exam paper with these exact parameters.

TOPIC: ${input.topic}
${input.examTitle ? `TITLE: ${input.examTitle}` : ""}

SECTIONS:
${sectionDesc}

${input.additionalNotes ? `ADDITIONAL INSTRUCTIONS:\n${input.additionalNotes}\n` : ""}${input.uploadedText ? `\nCONTEXT FROM UPLOADED FILES (use to inform questions):\n${input.uploadedText.slice(0, 4000)}` : ""}

Total questions: ${input.sections.reduce((s, c) => s + c.questionCount, 0)}
Vary question phrasing. Make questions specific and academically rigorous.
For MCQ: exactly 4 options, one marked correct:true, answer = that label.`;

  return { system, user };
}

function parseAIResponse(raw: string): { sections: Section[] } {
  let clean = raw.trim()
    .replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "");
  const parsed = JSON.parse(clean);
  if (parsed.sections) {
    parsed.sections.forEach((s: Section) => {
      s.questions = s.questions.map((q: Question) => ({ ...q, id: q.id || uuid() }));
    });
  }
  return parsed;
}

async function generateWithGroq(input: AssignmentInput) {
  const Groq = (await import("groq-sdk")).default;
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  const { system, user } = buildPrompt(input);
  const res = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    temperature: 0.7, max_tokens: 4096,
    response_format: { type: "json_object" },
  });
  return parseAIResponse(res.choices[0]?.message?.content ?? "");
}

async function generateWithGemini(input: AssignmentInput) {
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
    generationConfig: { responseMimeType: "application/json" },
  });
  const { system, user } = buildPrompt(input);
  const result = await model.generateContent(`${system}\n\n${user}`);
  return parseAIResponse(result.response.text());
}

async function generateWithOllama(input: AssignmentInput) {
  const base = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
  const { system, user } = buildPrompt(input);
  const res = await fetch(`${base}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "llama3", prompt: `${system}\n\n${user}`, stream: false, format: "json" }),
  });
  if (!res.ok) throw new Error(`Ollama: ${res.statusText}`);
  return parseAIResponse((await res.json()).response);
}

function generateWithTemplate(input: AssignmentInput) {
  return {
    sections: input.sections.map(cfg => ({
      title: cfg.name,
      instruction: cfg.instruction,
      questions: generateQuestionsFromTemplate(input.topic, cfg),
    })),
  };
}

export type Provider = "groq" | "gemini" | "ollama" | "template";

function detectProvider(): Provider {
  const pref = process.env.AI_PROVIDER as Provider | undefined;
  if (pref === "groq"     && process.env.GROQ_API_KEY)   return "groq";
  if (pref === "gemini"   && process.env.GEMINI_API_KEY)  return "gemini";
  if (pref === "ollama")                                   return "ollama";
  if (pref === "template")                                 return "template";
  if (process.env.GROQ_API_KEY)   return "groq";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "template";
}

export async function generateExam(input: AssignmentInput): Promise<{ result: { sections: Section[] }; provider: Provider }> {
  const provider = detectProvider();
  try {
    let result: { sections: Section[] };
    switch (provider) {
      case "groq":   result = await generateWithGroq(input);   break;
      case "gemini": result = await generateWithGemini(input); break;
      case "ollama": result = await generateWithOllama(input); break;
      default:       result = generateWithTemplate(input);     break;
    }
    return { result, provider };
  } catch (err) {
    console.error(`[ai] ${provider} failed:`, err);
    if (provider === "groq" && process.env.GEMINI_API_KEY) {
      try { return { result: await generateWithGemini(input), provider: "gemini" }; } catch {}
    }
    console.warn("[ai] Falling back to template generator");
    return { result: generateWithTemplate(input), provider: "template" };
  }
}
