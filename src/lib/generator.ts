import { v4 as uuid } from "uuid";
import type { Question, SectionConfig, Difficulty, QuestionType } from "@/types";

const STOP_WORDS = new Set([
  "the","a","an","is","are","was","were","be","been","have","has","had",
  "do","does","did","will","would","could","should","may","might","can",
  "of","in","on","at","to","for","with","by","from","as","and","or","but",
  "not","no","its","it","this","that","these","those","what","which","who",
  "how","why","when","where","all","any","each","every","some","such","than",
  "then","into","through","both","either","neither","nor","so","yet","few",
]);

function extractTerms(topic: string): string[] {
  const words = topic.split(/\s+/).map(w => w.replace(/[^a-zA-Z]/g, "")).filter(Boolean);
  const core = words.filter(w => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()));
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const derived: string[] = [];
  core.forEach(t => {
    derived.push(cap(t), `${cap(t)} theory`, `${cap(t)} principle`, `${cap(t)} process`, `${cap(t)} method`);
  });
  return [...new Set(derived)];
}

const SHORT_TMPL: Record<Difficulty, string[]> = {
  Easy: [
    "Define {term} as used in {topic}.",
    "What is meant by {term} in the context of {topic}?",
    "List three key characteristics of {term}.",
    "State the main purpose of {term}.",
    "Name two practical applications of {term} in {topic}.",
    "What are the fundamental components of {term}?",
  ],
  Medium: [
    "Explain how {term} functions within {topic}.",
    "Compare and contrast {term1} and {term2} in the context of {topic}.",
    "Describe the relationship between {term} and {topic}.",
    "How does {term} contribute to the understanding of {topic}?",
    "Illustrate the concept of {term} with a suitable example.",
    "Outline the key steps involved in the process of {term}.",
  ],
  Hard: [
    "Critically evaluate the role of {term} in {topic}.",
    "Analyze how {term} has influenced the development of {topic}.",
    "Design a scenario where principles of {term} solve a real-world problem.",
    "Assess the impact of {term} on modern approaches to {topic}.",
    "Synthesize the key principles of {term} and justify their significance.",
    "Construct an argument for the importance of {term} in advancing {topic}.",
  ],
};

const MCQ_TMPL: Record<Difficulty, string[]> = {
  Easy:   ["Which of the following best defines {term}?", "What is the primary function of {term} in {topic}?", "Which statement about {term} is correct?"],
  Medium: ["How does {term} relate to {topic}?", "Which best describes the role of {term}?", "What is the main limitation of {term}?"],
  Hard:   ["Which critical analysis of {term} is most accurate?", "In a scenario involving {term}, which outcome is most likely?", "Which statement correctly evaluates {term} in {topic}?"],
};

const TF_TMPL: Record<Difficulty, string[]> = {
  Easy:   ["{term} is a fundamental concept in {topic}.", "{term} is primarily used to simplify problems in {topic}."],
  Medium: ["{term} directly influences the outcome of processes in {topic}.", "The relationship between {term} and {topic} is always linear."],
  Hard:   ["{term} is universally accepted as the most effective approach in {topic}.", "{term1} and {term2} are functionally equivalent in all contexts."],
};

const FILL_TMPL: Record<Difficulty, string[]> = {
  Easy:   ["In {topic}, _______ is used to describe {term}.", "The primary role of {term} in {topic} is _______."],
  Medium: ["{term} is applied in {topic} to achieve _______ by means of _______.", "The relationship between {term} and _______ is defined as _______ in {topic}."],
  Hard:   ["The theoretical basis for {term} in {topic} is grounded in _______ and _______.", "The key limitation of {term}, particularly regarding _______, manifests as _______."],
};

function pickTemplate(type: QuestionType, diff: Difficulty): string {
  const map: Partial<Record<QuestionType, Record<Difficulty, string[]>>> = {
    mcq: MCQ_TMPL, truefalse: TF_TMPL, fill: FILL_TMPL,
  };
  const pool = map[type]?.[diff] ?? SHORT_TMPL[diff];
  return pool[Math.floor(Math.random() * pool.length)];
}

function fill(tpl: string, terms: string[], topic: string): string {
  const t1 = terms[Math.floor(Math.random() * terms.length)] || topic;
  const t2pool = terms.filter(t => t !== t1);
  const t2 = t2pool[Math.floor(Math.random() * t2pool.length)] || topic;
  return tpl.replace(/{term1}/g, t1).replace(/{term2}/g, t2).replace(/{term}/g, t1).replace(/{topic}/g, topic);
}

function makeMCQOptions(term: string, terms: string[]): { label: string; text: string; correct?: boolean }[] {
  const others = terms.filter(t => t !== term).slice(0, 3);
  while (others.length < 3) others.push(`An unrelated concept`);
  const raw = [
    { text: `The systematic study and application of ${term}`, correct: true },
    { text: `A process unrelated to ${others[0]}` },
    { text: `The opposite of ${others[1]}` },
    { text: `A subset of ${others[2]}` },
  ];
  // shuffle
  for (let i = raw.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [raw[i], raw[j]] = [raw[j], raw[i]];
  }
  return raw.map((o, i) => ({ ...o, label: ["A", "B", "C", "D"][i] }));
}

const ANSWER_TEMPLATE: Record<Difficulty, (topic: string) => string> = {
  Easy:   (t) => `The answer involves understanding the basic definition and core role of this concept in ${t}. Students should identify the key terms and state them clearly.`,
  Medium: (t) => `A good answer explains the mechanism, describes the relationship to other concepts in ${t}, and provides at least one concrete example.`,
  Hard:   (t) => `A full-marks answer should critically analyze the concept, evaluate multiple perspectives, and synthesize relevant principles from ${t} with supporting evidence.`,
};

export function generateQuestionsFromTemplate(topic: string, config: SectionConfig): Question[] {
  const terms = extractTerms(topic);
  if (terms.length === 0) terms.push(topic);
  const qs: Question[] = [];

  for (let i = 0; i < config.questionCount; i++) {
    const term = terms[i % terms.length];
    const tpl  = pickTemplate(config.questionType, config.difficulty);
    const text = fill(tpl, terms, topic);

    const q: Question = {
      id: uuid(), text,
      difficulty: config.difficulty,
      marks: config.marksPerQuestion,
      type: config.questionType,
    };

    if (config.questionType === "mcq") {
      q.options = makeMCQOptions(term, terms);
      q.answer  = q.options.find(o => o.correct)?.label ?? "A";
    } else if (config.questionType === "truefalse") {
      q.answer = Math.random() > 0.5 ? "True" : "False";
    } else if (config.questionType === "fill") {
      q.answer = `${term} (the concept being tested)`;
    } else {
      q.answer = ANSWER_TEMPLATE[config.difficulty](topic);
    }

    qs.push(q);
  }
  return qs;
}
