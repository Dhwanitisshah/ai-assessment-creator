# 🤖 AI Assessment Creator

Generate structured, formatted exam papers in seconds using AI — completely free.

## ✨ Features

- **Smart form** — topic, sections, difficulty, question types, marks
- **Multiple AI providers** — Groq, Gemini, Ollama, or built-in template generator
- **Real-time progress** — live SSE updates while generating
- **Formatted exam paper** — sections, questions, difficulty badges, marks
- **Student info fields** — Name, Roll No., Section (editable)
- **Print / PDF** — browser print with clean print stylesheet
- **Regenerate** — one-click re-generation with same parameters

---

## 🚀 Quick Start (No API key needed!)

```bash
git clone <repo>
cd ai-assessment-creator
npm install
npm run dev
```

Open http://localhost:3000 — the app works immediately using the **built-in template generator**.

---

## 🔑 Free AI Providers (Optional — better quality)

### Option 1: Groq ⚡ (Recommended — fastest, best quality)
1. Sign up free at https://console.groq.com
2. Create an API key (no credit card needed)
3. Add to `.env.local`:
   ```
   GROQ_API_KEY=gsk_xxxxxxxxxxxx
   ```

### Option 2: Google Gemini
1. Get a free key at https://aistudio.google.com/app/apikey
2. Add to `.env.local`:
   ```
   GEMINI_API_KEY=AIzaxxxxxxxxxx
   ```

### Option 3: Ollama (100% local, no internet)
1. Install from https://ollama.ai
2. Run: `ollama pull llama3`
3. Add to `.env.local`:
   ```
   OLLAMA_BASE_URL=http://localhost:11434
   ```

### Option 4: No key (built-in generator)
Works out of the box — generates template-based questions. Great for testing the UI.

---

## 🛠 Setup

```bash
# 1. Copy env file
cp .env.example .env.local

# 2. Add your free API key (optional)
nano .env.local

# 3. Install & run
npm install
npm run dev
```

---

## 🏗 Architecture

```
Browser (Next.js)
    │
    ├── POST /api/assignments    → Create job, fire background processing
    ├── GET  /api/stream/[id]   → SSE real-time progress
    └── GET  /api/assignments/[id] → Fetch result

Background processor
    ├── Groq (llama-3.3-70b)   — if GROQ_API_KEY set
    ├── Gemini (gemini-1.5-flash) — if GEMINI_API_KEY set
    ├── Ollama (local llama3)  — if OLLAMA_BASE_URL set
    └── Template Generator     — always available fallback
```

## 📁 Project Structure

```
src/
├── app/
│   ├── page.tsx              # Assignment creation form
│   ├── paper/[id]/page.tsx   # Generated exam paper
│   └── api/
│       ├── assignments/      # REST endpoints
│       └── stream/[id]/      # SSE endpoint
├── lib/
│   ├── ai.ts                 # AI provider abstraction
│   ├── generator.ts          # Template-based fallback
│   ├── processor.ts          # Background job processor
│   └── store.ts              # In-memory store + EventEmitter
└── types/index.ts            # TypeScript types
```

## 📝 Notes

- Data is stored in-memory and resets on server restart (by design for this demo)
- For production: replace `store.ts` with MongoDB + Redis + BullMQ as per the full architecture
- The template generator creates academically structured questions from topic keywords
