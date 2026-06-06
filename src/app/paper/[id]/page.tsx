"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import type { Assignment, Question, Section } from "@/types";

// ─── Sub-components ─────────────────────────────────────────────

function DiffBadge({ d }: { d: string }) {
  return (
    <span className={clsx("text-xs px-2 py-0.5 rounded-full font-semibold shrink-0",
      d === "Easy" ? "badge-easy" : d === "Medium" ? "badge-medium" : "badge-hard")}>
      {d}
    </span>
  );
}

function QuestionBlock({ q, num, showAnswer }: { q: Question; num: number; showAnswer: boolean }) {
  const correctLabel = q.options?.find(o => o.correct)?.label;
  return (
    <div className="py-3 border-b border-slate-100 last:border-0">
      <div className="flex gap-3">
        <span className="font-bold text-slate-400 text-sm w-7 shrink-0 mt-0.5">{num}.</span>
        <div className="flex-1">
          <p className="text-slate-800 text-sm leading-relaxed">{q.text}</p>

          {/* MCQ options */}
          {q.options && q.options.length > 0 && (
            <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-1.5">
              {q.options.map(opt => (
                <div key={opt.label} className={clsx(
                  "flex gap-2 text-sm px-2 py-1 rounded",
                  showAnswer && opt.correct ? "bg-emerald-100 border border-emerald-300" : ""
                )}>
                  <span className="font-semibold text-slate-500 w-5 shrink-0">({opt.label})</span>
                  <span className={showAnswer && opt.correct ? "text-emerald-800 font-medium" : "text-slate-600"}>{opt.text}</span>
                  {showAnswer && opt.correct && <span className="ml-auto text-emerald-600 font-bold">✓</span>}
                </div>
              ))}
            </div>
          )}

          {/* Answer lines for non-MCQ */}
          {!q.options && !showAnswer && (
            <div className={clsx("border-b border-dashed border-slate-300", q.type === "long" ? "mt-12" : "mt-6")} />
          )}

          {/* Answer key */}
          {showAnswer && q.answer && (
            <div className="mt-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
              <p className="text-xs font-bold text-emerald-700 mb-1">✓ Model Answer:</p>
              <p className="text-sm text-emerald-800 whitespace-pre-line">{q.answer}</p>
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
          <DiffBadge d={q.difficulty} />
          <span className="text-xs text-slate-500 font-medium">[{q.marks}m]</span>
        </div>
      </div>
    </div>
  );
}

// ─── Main page ───────────────────────────────────────────────────
export default function PaperPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [assignment,  setAssignment]  = useState<Assignment | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState("");
  const [studentName, setStudentName] = useState("");
  const [rollNo,      setRollNo]      = useState("");
  const [stuSection,  setStuSection]  = useState("");
  const [showAnswers, setShowAnswers] = useState(false);
  const [downloading, setDownloading] = useState<false | "paper" | "answers">(false);
  const [regenerating, setRegenerating] = useState(false);
  const [regenMsg,    setRegenMsg]    = useState("");
  const paperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch(`/api/assignments/${params.id}`)
      .then(r => r.json())
      .then((d: Assignment) => { setAssignment(d); setLoading(false); })
      .catch(() => { setError("Failed to load exam paper."); setLoading(false); });
  }, [params.id]);

  // ── PDF Download ──────────────────────────────────────────────
  async function downloadPDF(withAnswers: boolean) {
    if (!paperRef.current) return;
    setDownloading(withAnswers ? "answers" : "paper");
    const prevShow = showAnswers;

    try {
      // Show/hide answers as needed before capture
      if (withAnswers !== showAnswers) setShowAnswers(withAnswers);
      await new Promise(r => setTimeout(r, 150)); // let React re-render

      const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([
        import("jspdf"),
        import("html2canvas"),
      ]);

      const canvas = await html2canvas(paperRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        onclone: (clonedDoc) => {
          // Hide action bar and other no-print elements in the clone
          clonedDoc.querySelectorAll(".no-print").forEach(el => {
            (el as HTMLElement).style.display = "none";
          });
          // Hide editable student inputs, replace with text
          clonedDoc.querySelectorAll("input.student-field").forEach(el => {
            const input = el as HTMLInputElement;
            const span = clonedDoc.createElement("span");
            span.textContent = input.value || "_______________";
            span.style.borderBottom = "1px solid #666";
            span.style.paddingBottom = "1px";
            input.replaceWith(span);
          });
        },
      });

      const pdf     = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pdfW    = pdf.internal.pageSize.getWidth();   // 210mm
      const pdfH    = pdf.internal.pageSize.getHeight();  // 297mm
      const imgW    = canvas.width;
      const imgH    = canvas.height;
      const ratio   = pdfW / imgW;
      const scaledH = imgH * ratio;

      const imgData = canvas.toDataURL("image/png");
      let remaining = scaledH;
      let offset    = 0;

      pdf.addImage(imgData, "PNG", 0, 0, pdfW, scaledH);
      remaining -= pdfH;

      while (remaining > 0) {
        offset -= pdfH;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, offset, pdfW, scaledH);
        remaining -= pdfH;
      }

      const safeName = (assignment?.input.topic ?? "exam").replace(/[^a-z0-9]/gi, "_");
      pdf.save(withAnswers ? `${safeName}_answer_key.pdf` : `${safeName}_exam.pdf`);
    } catch (err) {
      console.error("PDF error:", err);
      alert("PDF generation failed. Try using Ctrl+P → Save as PDF instead.");
    } finally {
      setShowAnswers(prevShow);
      setDownloading(false);
    }
  }

  // ── Regenerate ────────────────────────────────────────────────
  async function handleRegenerate() {
    if (!assignment) return;
    setRegenerating(true); setRegenMsg("Queuing regeneration…");
    try {
      const res = await fetch("/api/assignments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(assignment.input),
      });
      const { id } = await res.json();
      const es = new EventSource(`/api/stream/${id}`);
      es.onmessage = (ev) => {
        const evt = JSON.parse(ev.data);
        setRegenMsg(`${evt.message} (${evt.progress}%)`);
        if (evt.type === "completed") { es.close(); setRegenerating(false); router.push(`/paper/${id}`); }
        if (evt.type === "failed")    { es.close(); setRegenerating(false); setRegenMsg(`Failed: ${evt.error}`); }
      };
    } catch { setRegenerating(false); setRegenMsg("Error"); }
  }

  // ── Loading / error states ────────────────────────────────────
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: "linear-gradient(135deg,#0F2A4A,#163A5F)" }}>
      <div className="text-center text-white">
        <div className="text-4xl mb-4 animate-pulse-slow">🤖</div>
        <p className="text-teal-300">Loading exam paper…</p>
      </div>
    </div>
  );
  if (error || !assignment?.result) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: "linear-gradient(135deg,#0F2A4A,#163A5F)" }}>
      <div className="text-center text-white space-y-4">
        <p className="text-red-400">{error || "No exam data found."}</p>
        <button onClick={() => router.push("/")} className="px-6 py-2 bg-teal-600 rounded-lg text-sm font-semibold">← Back to Form</button>
      </div>
    </div>
  );

  const { result, input } = assignment;
  const totalMarks = result.sections.reduce((s, sec) => s + sec.questions.reduce((q, qu) => q + qu.marks, 0), 0);
  const totalQs    = result.sections.reduce((s, sec) => s + sec.questions.length, 0);

  return (
    <div className="min-h-screen bg-slate-100">
      {/* ── Sticky action bar ── */}
      <div className="no-print sticky top-0 z-50 bg-white border-b border-slate-200 shadow-sm px-4 py-2.5 flex flex-wrap items-center gap-2">
        <button onClick={() => router.push("/")}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100 transition-colors">
          ← New Exam
        </button>
        <div className="flex-1" />

        {assignment.aiProvider && (
          <span className="text-xs bg-teal-50 text-teal-700 border border-teal-200 px-2.5 py-1 rounded-full font-medium">
            {assignment.aiProvider}
          </span>
        )}

        {/* Answer key toggle */}
        <button onClick={() => setShowAnswers(v => !v)}
          className={clsx("flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold border transition-colors",
            showAnswers ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50")}>
          {showAnswers ? "🔑 Hide Answers" : "🔑 Show Answer Key"}
        </button>

        {/* Regenerate */}
        <button onClick={handleRegenerate} disabled={regenerating}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-60"
          style={{ background: "#163A5F" }}>
          {regenerating ? "↻ …" : "↺ Regenerate"}
        </button>

        {/* Download exam PDF */}
        <button onClick={() => downloadPDF(false)} disabled={downloading !== false}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-60"
          style={{ background: "#0D9488" }}>
          {downloading === "paper" ? (
            <><svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25"/>
              <path d="M4 12a8 8 0 018-8" fill="currentColor"/>
            </svg> Generating…</>
          ) : "⬇ Download PDF"}
        </button>

        {/* Download answer key PDF */}
        <button onClick={() => downloadPDF(true)} disabled={downloading !== false}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-60"
          style={{ background: "#059669" }}>
          {downloading === "answers" ? (
            <><svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25"/>
              <path d="M4 12a8 8 0 018-8" fill="currentColor"/>
            </svg> Generating…</>
          ) : "🔑 Download Answer Key"}
        </button>
      </div>

      {regenerating && (
        <div className="no-print bg-teal-50 border-b border-teal-200 px-4 py-2 text-sm text-teal-700 text-center">{regenMsg}</div>
      )}
      {showAnswers && (
        <div className="no-print bg-emerald-50 border-b border-emerald-200 px-4 py-2 text-sm text-emerald-700 text-center font-medium">
          🔑 Answer Key Mode — model answers shown below each question
        </div>
      )}

      {/* ── Paper ── */}
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div ref={paperRef} className="print-paper bg-white rounded-2xl shadow-lg overflow-hidden animate-slide-up">
          {/* Paper header */}
          <div className="px-10 py-7 border-b-4 border-slate-800 text-center">
            <h1 className="text-2xl font-extrabold text-slate-900 uppercase tracking-wide">
              {input.examTitle || `${input.topic} — Examination`}
            </h1>
            <p className="text-slate-600 text-sm mt-1 font-medium">
              Subject: {input.topic}
              {input.dueDate && ` · Date: ${new Date(input.dueDate).toLocaleDateString("en-GB", { day:"2-digit", month:"long", year:"numeric" })}`}
            </p>
            <div className="mt-2 flex justify-center gap-6 text-sm text-slate-500 flex-wrap">
              <span>Questions: <strong>{totalQs}</strong></span>
              <span>Total Marks: <strong>{totalMarks}</strong></span>
              <span>Suggested Time: <strong>{Math.ceil(totalMarks * 1.5)} min</strong></span>
            </div>
          </div>

          {/* Student info */}
          <div className="px-10 py-4 bg-slate-50 border-b border-slate-200">
            <div className="grid grid-cols-3 gap-4 text-sm">
              {([["Name", studentName, setStudentName],
                 ["Roll No.", rollNo, setRollNo],
                 ["Section", stuSection, setStuSection]] as const).map(([label, val, setter]) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="font-semibold text-slate-600 shrink-0">{label}:</span>
                  <input value={val as string} onChange={e => (setter as (v: string) => void)(e.target.value)}
                    className="student-field flex-1 border-b border-slate-400 bg-transparent text-slate-800 outline-none text-sm pb-0.5"
                    placeholder="___________" />
                </div>
              ))}
            </div>
            <p className="no-print text-xs text-slate-400 mt-2">↑ Fill in student details (appears in PDF)</p>
          </div>

          {/* General instructions */}
          <div className="px-10 py-3 bg-amber-50 border-b border-amber-200">
            <p className="text-xs text-amber-800">
              <strong>General Instructions:</strong> Read each question carefully. Attempt all questions unless instructed otherwise. Write answers in the space provided.
            </p>
          </div>

          {/* Sections */}
          <div className="px-10 py-6 space-y-8">
            {result.sections.map((section: Section, si: number) => {
              const secMarks = section.questions.reduce((s, q) => s + q.marks, 0);
              const startNum = result.sections.slice(0, si).reduce((s, prev) => s + prev.questions.length, 0) + 1;
              return (
                <div key={si}>
                  <div className="flex items-baseline justify-between border-b-2 border-slate-800 pb-2 mb-3">
                    <h2 className="text-lg font-extrabold text-slate-900 uppercase">{section.title}</h2>
                    <span className="text-sm text-slate-500 font-medium">[{secMarks} marks]</span>
                  </div>
                  <p className="text-sm text-slate-500 italic mb-3">{section.instruction}</p>
                  <div>
                    {section.questions.map((q: Question, qi: number) => (
                      <QuestionBlock key={q.id} q={q} num={startNum + qi} showAnswer={showAnswers} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className="px-10 py-4 border-t border-slate-200 bg-slate-50 text-center">
            <p className="text-xs text-slate-400">— End of Examination — Generated by AI Assessment Creator</p>
          </div>
        </div>

        {/* Legend */}
        <div className="no-print mt-4 bg-white rounded-xl shadow p-4 flex gap-6 justify-center text-xs text-slate-600 flex-wrap">
          <div className="flex items-center gap-1.5"><span className="badge-easy px-2 py-0.5 rounded-full text-xs font-semibold">Easy</span> Lower-order</div>
          <div className="flex items-center gap-1.5"><span className="badge-medium px-2 py-0.5 rounded-full text-xs font-semibold">Medium</span> Application</div>
          <div className="flex items-center gap-1.5"><span className="badge-hard px-2 py-0.5 rounded-full text-xs font-semibold">Hard</span> Higher-order</div>
          <div className="text-slate-400">|</div>
          <div>Click <strong>🔑 Show Answer Key</strong> to reveal model answers</div>
          <div>Click <strong>⬇ Download PDF</strong> for the clean exam PDF</div>
        </div>
      </div>
    </div>
  );
}
