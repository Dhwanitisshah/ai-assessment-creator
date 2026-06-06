"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import type { SectionConfig, Difficulty, QuestionType, AssignmentInput, UploadedFile } from "@/types";

const DIFFICULTIES: Difficulty[] = ["Easy", "Medium", "Hard"];
const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: "short",     label: "Short Answer" },
  { value: "long",      label: "Long Answer"  },
  { value: "mcq",       label: "MCQ"          },
  { value: "truefalse", label: "True / False" },
  { value: "fill",      label: "Fill in Blank"},
];
const DEFAULT_SECTION: SectionConfig = {
  name: "Section A", difficulty: "Easy", questionCount: 5,
  marksPerQuestion: 2, instruction: "Attempt all questions.", questionType: "short",
};

const FILE_ICONS: Record<string, string> = { pdf: "📄", docx: "📝", pptx: "📊", ppt: "📊", txt: "📋", md: "📋" };
const ACCEPTED = ".pdf,.docx,.pptx,.ppt,.txt,.md";

// ─── File parsers ───────────────────────────────────────────────
async function extractText(file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "txt";

  if (ext === "txt" || ext === "md") {
    return file.text();
  }

  if (ext === "docx") {
    try {
      const mammoth = await import("mammoth");
      const buf = await file.arrayBuffer();
      const { value } = await mammoth.extractRawText({ arrayBuffer: buf });
      return value.trim() || "[DOCX: no extractable text]";
    } catch { return "[DOCX: extraction failed — ensure mammoth is installed]"; }
  }

  if (ext === "pptx" || ext === "ppt") {
    try {
      const JSZip = (await import("jszip")).default;
      const buf = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(buf);
      const slideKeys = Object.keys(zip.files)
        .filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k))
        .sort((a, b) => {
          const n = (s: string) => parseInt(s.match(/\d+/)?.[0] ?? "0");
          return n(a) - n(b);
        });
      const texts: string[] = [];
      for (const key of slideKeys) {
        const xml = await zip.files[key].async("string");
        const matches = xml.match(/<a:t[^>]*>([^<]+)<\/a:t>/g) ?? [];
        const slideText = matches.map(m => m.replace(/<[^>]+>/g, "")).join(" ").trim();
        if (slideText) texts.push(slideText);
      }
      return texts.length ? `[Slide Deck — ${texts.length} slides]\n\n` + texts.join("\n\n") : "[PPTX: no text found in slides]";
    } catch { return "[PPTX: extraction failed — ensure jszip is installed]"; }
  }

  if (ext === "pdf") {
    try {
      const pdfjs = await import("pdfjs-dist");
      // Use CDN worker matching installed version
      (pdfjs as any).GlobalWorkerOptions.workerSrc =
        `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js`;
      const buf = await file.arrayBuffer();
      const doc = await pdfjs.getDocument({ data: buf }).promise;
      const pages: string[] = [];
      for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
        const page = await doc.getPage(i);
        const tc   = await page.getTextContent();
        pages.push(tc.items.map((item: any) => item.str ?? "").join(" "));
      }
      return pages.join("\n").trim() || "[PDF: no extractable text — may be a scanned image]";
    } catch {
      return "[PDF: text extraction failed — paste text manually in the notes box]";
    }
  }

  // Fallback: read as plain text
  return file.text().catch(() => "[File: could not read]");
}

// ─── Component ──────────────────────────────────────────────────
export default function Home() {
  const router = useRouter();

  const [topic,     setTopic]     = useState("");
  const [examTitle, setExamTitle] = useState("");
  const [dueDate,   setDueDate]   = useState("");
  const [sections,  setSections]  = useState<SectionConfig[]>([{ ...DEFAULT_SECTION }]);
  const [notes,     setNotes]     = useState("");
  const [files,     setFiles]     = useState<UploadedFile[]>([]);
  const [fileLoading, setFileLoading] = useState(false);

  const [errors,     setErrors]     = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const [progress,   setProgress]   = useState<{ msg: string; pct: number; provider?: string } | null>(null);
  const [genError,   setGenError]   = useState("");

  // ── Section helpers ──
  const addSection = () => {
    const letter = String.fromCharCode(65 + sections.length);
    setSections(p => [...p, { ...DEFAULT_SECTION, name: `Section ${letter}`, difficulty: "Medium" }]);
  };
  const removeSection = (i: number) => setSections(p => p.filter((_, x) => x !== i));
  const updateSection = (i: number, patch: Partial<SectionConfig>) =>
    setSections(p => p.map((s, x) => x === i ? { ...s, ...patch } : s));

  // ── File upload ──
  const handleFiles = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    if (!selected.length) return;
    setFileLoading(true);
    const newFiles: UploadedFile[] = [];
    for (const f of selected) {
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "txt";
      const text = await extractText(f);
      newFiles.push({ name: f.name, text, size: f.size, type: ext });
    }
    setFiles(p => {
      const all = [...p, ...newFiles];
      return all.slice(0, 8); // max 8 files
    });
    setFileLoading(false);
    e.target.value = "";
  }, []);

  const removeFile = (i: number) => setFiles(p => p.filter((_, x) => x !== i));

  // ── Validation ──
  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!topic.trim()) errs.topic = "Topic is required";
    sections.forEach((s, i) => {
      if (!s.name.trim())                                   errs[`s${i}name`]  = "Section name required";
      if (s.questionCount < 1 || s.questionCount > 30)     errs[`s${i}count`] = "1–30 questions";
      if (s.marksPerQuestion < 1 || s.marksPerQuestion > 100) errs[`s${i}marks`] = "1–100 marks";
    });
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  // ── Submit ──
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setGenError("");
    setGenerating(true);
    setProgress({ msg: "Submitting…", pct: 0 });

    const uploadedText = files.length
      ? files.map(f => `[File: ${f.name}]\n${f.text}`).join("\n\n---\n\n")
      : undefined;

    const input: AssignmentInput = {
      topic: topic.trim(),
      examTitle: examTitle.trim() || undefined,
      dueDate: dueDate || undefined,
      sections,
      additionalNotes: notes.trim() || undefined,
      uploadedText,
    };

    try {
      const res = await fetch("/api/assignments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Request failed");
      const { id } = await res.json();

      const es = new EventSource(`/api/stream/${id}`);
      es.onmessage = (ev) => {
        const evt = JSON.parse(ev.data);
        setProgress({ msg: evt.message, pct: evt.progress, provider: evt.aiProvider });
        if (evt.type === "completed") { es.close(); setGenerating(false); router.push(`/paper/${id}`); }
        if (evt.type === "failed")    { es.close(); setGenerating(false); setGenError(evt.error ?? "Generation failed"); setProgress(null); }
      };
      es.onerror = () => { es.close(); setGenerating(false); setGenError("Connection lost. Try again."); setProgress(null); };
    } catch (err: unknown) {
      setGenerating(false); setProgress(null);
      setGenError(err instanceof Error ? err.message : "Unknown error");
    }
  }

  const totalQs    = sections.reduce((s, c) => s + c.questionCount, 0);
  const totalMarks = sections.reduce((s, c) => s + c.questionCount * c.marksPerQuestion, 0);
  const totalChars = files.reduce((s, f) => s + f.text.length, 0);

  return (
    <div className="min-h-screen" style={{ background: "linear-gradient(135deg,#0F2A4A 0%,#163A5F 50%,#0D9488 100%)" }}>
      {/* Header */}
      <header className="px-6 py-5 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center text-xl" style={{ background: "#0D9488" }}>🤖</div>
        <div>
          <h1 className="text-white font-bold text-xl leading-none">AI Assessment Creator</h1>
          <p className="text-teal-300 text-xs mt-0.5">Groq · Gemini · Ollama · Built-in Generator</p>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pb-16">
        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden animate-slide-up">
          <div className="px-8 py-6 border-b border-slate-100">
            <h2 className="text-2xl font-bold text-slate-800">Create Exam Paper</h2>
            <p className="text-slate-500 text-sm mt-1">Fill in the details and let AI do the rest.</p>
          </div>

          <form onSubmit={handleSubmit} className="px-8 py-6 space-y-7">
            {/* ── Basic Info ── */}
            <section>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Basic Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Topic / Subject <span className="text-red-500">*</span></label>
                  <input value={topic} onChange={e => setTopic(e.target.value)}
                    placeholder="e.g. Electric Circuits, World War II, Organic Chemistry"
                    className={clsx("w-full px-4 py-2.5 rounded-lg border text-sm outline-none transition-colors",
                      errors.topic ? "border-red-300 bg-red-50" : "border-slate-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100")} />
                  {errors.topic && <p className="text-red-500 text-xs mt-1">{errors.topic}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Exam Title <span className="text-slate-400 text-xs">(optional)</span></label>
                  <input value={examTitle} onChange={e => setExamTitle(e.target.value)}
                    placeholder="e.g. Mid-Term 2025"
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-200 text-sm focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Due Date <span className="text-slate-400 text-xs">(optional)</span></label>
                  <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-200 text-sm focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none" />
                </div>
              </div>
            </section>

            {/* ── Sections ── */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Exam Sections</h3>
                <button type="button" onClick={addSection} disabled={sections.length >= 6}
                  className="text-xs font-semibold text-teal-600 hover:text-teal-700 disabled:opacity-40 flex items-center gap-1">
                  <span className="text-base">+</span> Add Section
                </button>
              </div>
              <div className="space-y-4">
                {sections.map((sec, i) => (
                  <div key={i} className="border border-slate-200 rounded-xl p-5 bg-slate-50 relative">
                    <div className="absolute -top-3 left-4 px-3 py-0.5 rounded-full text-xs font-bold text-white" style={{ background: "#0D9488" }}>
                      Section {i + 1}
                    </div>
                    {sections.length > 1 && (
                      <button type="button" onClick={() => removeSection(i)}
                        className="absolute top-3 right-3 text-slate-400 hover:text-red-500 text-lg leading-none">×</button>
                    )}
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-1">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Section Name</label>
                        <input value={sec.name} onChange={e => updateSection(i, { name: e.target.value })}
                          className={clsx("w-full px-3 py-2 rounded-lg border text-sm outline-none focus:border-teal-400",
                            errors[`s${i}name`] ? "border-red-300" : "border-slate-200")} />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Difficulty</label>
                        <select value={sec.difficulty} onChange={e => updateSection(i, { difficulty: e.target.value as Difficulty })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm outline-none focus:border-teal-400 bg-white">
                          {DIFFICULTIES.map(d => <option key={d}>{d}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Question Type</label>
                        <select value={sec.questionType} onChange={e => updateSection(i, { questionType: e.target.value as QuestionType })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm outline-none focus:border-teal-400 bg-white">
                          {QUESTION_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">No. of Questions</label>
                        <input type="number" min={1} max={30} value={sec.questionCount}
                          onChange={e => updateSection(i, { questionCount: Math.max(1, parseInt(e.target.value) || 1) })}
                          className={clsx("w-full px-3 py-2 rounded-lg border text-sm outline-none focus:border-teal-400",
                            errors[`s${i}count`] ? "border-red-300" : "border-slate-200")} />
                        {errors[`s${i}count`] && <p className="text-red-500 text-xs mt-0.5">{errors[`s${i}count`]}</p>}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Marks / Question</label>
                        <input type="number" min={1} max={100} value={sec.marksPerQuestion}
                          onChange={e => updateSection(i, { marksPerQuestion: Math.max(1, parseInt(e.target.value) || 1) })}
                          className={clsx("w-full px-3 py-2 rounded-lg border text-sm outline-none focus:border-teal-400",
                            errors[`s${i}marks`] ? "border-red-300" : "border-slate-200")} />
                        {errors[`s${i}marks`] && <p className="text-red-500 text-xs mt-0.5">{errors[`s${i}marks`]}</p>}
                      </div>
                      <div className="col-span-2 md:col-span-1">
                        <label className="block text-xs font-medium text-slate-600 mb-1">Section Instruction</label>
                        <input value={sec.instruction} onChange={e => updateSection(i, { instruction: e.target.value })}
                          placeholder="e.g. Attempt all questions."
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm outline-none focus:border-teal-400" />
                      </div>
                    </div>
                    <div className="mt-3 flex gap-3 flex-wrap">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                        {sec.questionCount} × {sec.marksPerQuestion}m = <strong>{sec.questionCount * sec.marksPerQuestion} marks</strong>
                      </span>
                      <span className={clsx("text-xs px-2 py-0.5 rounded-full font-medium",
                        sec.difficulty === "Easy" ? "badge-easy" : sec.difficulty === "Medium" ? "badge-medium" : "badge-hard")}>
                        {sec.difficulty}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 capitalize">
                        {QUESTION_TYPES.find(t => t.value === sec.questionType)?.label}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-4 justify-end text-sm text-slate-500">
                <span>Total: <strong className="text-slate-700">{totalQs} questions</strong></span>
                <span>Max marks: <strong className="text-slate-700">{totalMarks}</strong></span>
              </div>
            </section>

            {/* ── Files ── */}
            <section>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Upload Reference Materials</h3>
              <p className="text-xs text-slate-500 mb-3">Supports PDF, DOCX, PPTX, TXT, Markdown — up to 8 files. AI will use these to generate relevant questions.</p>

              {/* Upload area */}
              <label className={clsx(
                "flex items-center justify-center gap-3 w-full py-5 rounded-xl border-2 border-dashed cursor-pointer transition-colors",
                fileLoading ? "border-teal-300 bg-teal-50" : "border-slate-300 hover:border-teal-400 hover:bg-teal-50"
              )}>
                {fileLoading ? (
                  <><svg className="animate-spin h-4 w-4 text-teal-500" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25"/>
                    <path d="M4 12a8 8 0 018-8" fill="currentColor"/>
                  </svg><span className="text-sm text-teal-600 font-medium">Extracting text…</span></>
                ) : (
                  <><span className="text-2xl">📎</span>
                  <div className="text-center">
                    <p className="text-sm font-semibold text-slate-700">Click to upload files</p>
                    <p className="text-xs text-slate-400 mt-0.5">PDF · DOCX · PPTX · TXT · MD (max 8 files)</p>
                  </div></>
                )}
                <input type="file" accept={ACCEPTED} multiple onChange={handleFiles} className="hidden" disabled={fileLoading || files.length >= 8} />
              </label>

              {/* File list */}
              {files.length > 0 && (
                <div className="mt-3 space-y-2">
                  {files.map((f, i) => (
                    <div key={i} className="flex items-center gap-3 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                      <span className="text-lg">{FILE_ICONS[f.type] ?? "📁"}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-700 truncate">{f.name}</p>
                        <p className="text-xs text-slate-400">
                          {f.text.startsWith("[") && f.text.endsWith("]")
                            ? <span className="text-amber-600">{f.text}</span>
                            : <span className="text-emerald-600">✓ {f.text.length.toLocaleString()} characters extracted</span>}
                        </p>
                      </div>
                      <button type="button" onClick={() => removeFile(i)}
                        className="text-slate-400 hover:text-red-500 text-lg leading-none shrink-0">×</button>
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                    <span>{files.length}/8 files · {totalChars.toLocaleString()} total chars</span>
                    <button type="button" onClick={() => setFiles([])} className="text-red-400 hover:text-red-600">Clear all</button>
                  </div>
                </div>
              )}
            </section>

            {/* ── Notes ── */}
            <section>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3">Additional Instructions</h3>
              <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3}
                placeholder="e.g. Focus on chapters 3-5, include numerical problems, avoid repeated concepts…"
                className="w-full px-4 py-2.5 rounded-lg border border-slate-200 text-sm focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none resize-none" />
            </section>

            {/* ── Error ── */}
            {genError && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700 flex items-start gap-2">
                <span>⚠️</span><span>{genError}</span>
              </div>
            )}

            {/* ── Submit ── */}
            <button type="submit" disabled={generating}
              className="w-full py-3.5 rounded-xl font-bold text-white text-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              style={{ background: generating ? "#64748b" : "linear-gradient(135deg,#0D9488,#163A5F)" }}>
              {generating ? (
                <><svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25"/>
                  <path d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" fill="currentColor" className="opacity-75"/>
                </svg>Generating Exam…</>
              ) : <><span>⚡</span> Generate Exam Paper</>}
            </button>
          </form>
        </div>

        {/* Progress bar */}
        {generating && progress && (
          <div className="mt-6 bg-white rounded-2xl shadow-xl px-8 py-6 animate-fade-in">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-slate-700">{progress.msg}</span>
              <span className="text-sm font-bold text-teal-600">{progress.pct}%</span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
              <div className="h-full rounded-full transition-all duration-700"
                style={{ width: `${progress.pct}%`, background: "linear-gradient(90deg,#0D9488,#14B8A6)" }} />
            </div>
            {progress.provider && (
              <p className="text-xs text-slate-400 mt-2">Provider: <strong className="text-teal-600">{progress.provider}</strong></p>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
