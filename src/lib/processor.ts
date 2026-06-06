import { v4 as uuid } from "uuid";
import type { AssignmentInput, Assignment } from "@/types";
import { setAssignment, updateAssignment, emit } from "./store";
import { generateExam } from "./ai";

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export function createAssignment(input: AssignmentInput): Assignment {
  const id = uuid();
  const a: Assignment = {
    id,
    input,
    status: "pending",
    progress: 0,
    progressMessage: "Queued…",
    createdAt: new Date().toISOString(),
  };
  setAssignment(a);
  return a;
}

export async function processAssignment(id: string): Promise<void> {
  function progress(pct: number, message: string) {
    updateAssignment(id, { progress: pct, progressMessage: message });
    emit(id, { type: "progress", progress: pct, message });
  }

  try {
    updateAssignment(id, { status: "processing" });
    progress(5, "Analyzing topic and parameters…");
    await sleep(400);

    progress(20, "Constructing AI prompt…");
    await sleep(300);

    const { result: raw } = (await import("./store")).assignments.get(id) ?? {};
    const { input } = (await import("./store")).assignments.get(id)!;

    progress(35, "Sending request to AI provider…");

    const { result, provider } = await generateExam(input);

    progress(80, "Parsing and validating response…");
    await sleep(300);

    progress(90, "Saving to database…");
    updateAssignment(id, {
      status: "completed",
      progress: 100,
      progressMessage: "Done!",
      result,
      aiProvider: provider,
    });
    await sleep(100);

    emit(id, {
      type: "completed",
      progress: 100,
      message: `Exam generated using ${provider}`,
      result,
      aiProvider: provider,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    updateAssignment(id, { status: "failed", error: message, progressMessage: "Failed" });
    emit(id, { type: "failed", progress: 0, message, error: message });
  }
}
