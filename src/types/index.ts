export type Difficulty = "Easy" | "Medium" | "Hard";
export type QuestionType = "short" | "long" | "mcq" | "truefalse" | "fill";
export type Status = "pending" | "processing" | "completed" | "failed";

export interface MCQOption { label: string; text: string; correct?: boolean }

export interface Question {
  id: string;
  text: string;
  difficulty: Difficulty;
  marks: number;
  type: QuestionType;
  options?: MCQOption[];
  answer?: string;          // model answer / answer key
}

export interface Section {
  title: string;
  instruction: string;
  questions: Question[];
}

export interface SectionConfig {
  name: string;
  difficulty: Difficulty;
  questionCount: number;
  marksPerQuestion: number;
  instruction: string;
  questionType: QuestionType;
}

export interface UploadedFile {
  name: string;
  text: string;
  size: number;
  type: string;   // "pdf" | "docx" | "pptx" | "txt" | "other"
}

export interface AssignmentInput {
  topic: string;
  examTitle?: string;
  dueDate?: string;
  sections: SectionConfig[];
  additionalNotes?: string;
  uploadedText?: string;   // combined text from all uploaded files
}

export interface Assignment {
  id: string;
  input: AssignmentInput;
  status: Status;
  progress: number;
  progressMessage: string;
  result?: { sections: Section[] };
  aiProvider?: string;
  createdAt: string;
  error?: string;
}

export interface ProgressEvent {
  type: "progress" | "completed" | "failed";
  progress: number;
  message: string;
  result?: { sections: Section[] };
  error?: string;
  aiProvider?: string;
}
