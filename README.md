# BriefReady

### Understand Better. Plan Smarter. Build with Clarity.

**BriefReady** is an AI-powered requirement intelligence and project planning platform built for **freelancers** and solo developers. It turns messy client messages, voice notes, Slack/WhatsApp/email threads, and vague project briefs into crystal-clear requirements, actionable deliverables, clarification questions, and shareable project plans before development begins.

---

## 🌐 Live Application

**Try BriefReady here:**

https://briefready-nextorbit.netlify.app

No installation is required to use the deployed application.

---

## 🎯 Project Overview & Objective for Freelancers

Freelancers regularly receive unstructured project inquiries across scattered channels—voice notes, long WhatsApp threads, forwarded emails, and informal Slack messages—often missing budgets, timelines, edge cases, or acceptance criteria.

**BriefReady** bridges the gap between a rough client inquiry and an agreed scope of work by helping freelancers:
- Clean noisy chat exports into structured requirements, constraints, and deadlines.
- Capture and edit spoken client notes into analyzable text.
- Separate what is **confirmed** from what is **unclear**, **vague**, **contradictory**, or **missing**.
- Send prioritized clarification questions back to clients before quoting or coding.
- Track deliverables, checklist progress, saved projects, and brief revisions over time.

---

## ✅ Completed Round 3 Features

All 11 Round 3 feature groups below are completed and implemented in the current application:

- [x] **1. Gemini AI-Powered Requirement Analysis (Completed)**
  - Analyzes raw client requests (plus optional additional context) using **Google Gemini AI** via `/api/briefs/analyze`.
  - Enforces the `15,000`-character combined limit (`rawRequest` + `additionalContext`) before submission.
  - Supports source metadata tracking (`text`, `cleaned_chat`, and `voice_transcript`).

- [x] **2. Structured Requirement Extraction & Evidence Clarity (Completed)**
  - Categorizes extracted scope into **Confirmed Requirements**, **Unclear Requirements**, and **Missing Information** with summary count cards.
  - Highlights supporting quotations directly inside the **Original Request Viewer** with category filters (`Confirmed`, `Unclear`, `Vagueness`, `Contradiction`).
  - Surfaces **Vagueness & Contradiction Indicators** explaining why specific client statements need follow-up.

- [x] **3. Messy Chat Cleaner for WhatsApp, Email & Slack (Completed)**
  - Cleans unstructured conversation logs from **WhatsApp**, **Email**, **Slack**, general chats, and other text sources via `/api/chat/clean` (up to `40,000` characters).
  - Filters irrelevant small talk and extracts structured project requirements, deliverables, deadlines, client expectations, constraints, missing info, clarification questions, and contradictions (with source quotes where available).
  - Includes sample conversations and lets freelancers edit and send the cleaned brief directly to the Request Editor or straight into Brief Analysis.

- [x] **4. Voice Input & Editable Transcription (Completed)**
  - Records live microphone audio (`MediaRecorder`) with a real-time waveform visualizer, duration timer, and language/mode selection (`Smart Clean` or `Verbatim`) for server transcription.
  - Includes automatic **browser Speech Recognition (`Web Speech API`) fallback** when live microphone transcription falls back to browser speech capture.
  - Allows reviewing and editing the transcript inline before submitting for AI analysis, forwarding `voiceMetadata` (`wasTranscriptEdited`, `language`, `durationSeconds`).

- [x] **5. Deliverables & Task Checklist Management (Completed)**
  - Generates an interactive deliverables and task checklist with phase context, descriptions, and priority badges.
  - Supports checking/unchecking items, adding new deliverables, removing items, and tracking completion percentage.
  - Persists task (`PATCH /api/projects/tasks/:taskId`) and checklist item (`PATCH /api/projects/checklist/:itemId`) completion states for saved projects with per-item in-flight locking and **Retry Sync** recovery on partial failure.

- [x] **6. Clarification Questions & Technology Recommendations (Completed)**
  - Generates prioritized **Clarification Questions** (`High`, `Medium`, `Low`) that freelancers can mark as resolved as client answers come in.
  - Recommends suitable **Technologies & Tools** with reasoning and practical alternatives tailored to the project scope.

- [x] **7. Editable Project Brief & Downloadable PDF Export (Completed)**
  - Produces an editable structured **Project Brief** (summary, scope, deliverables, timeline & budget, assumptions & risks) with edit/preview/reset controls.
  - Provides one-click **Copy** buttons for individual sections and the complete brief.
  - Exports formatted, shareable **PDF project briefs** client-side using **jsPDF** (`Copy Brief PDF`).

- [x] **8. Project Saving, Reopening, Editing & History (Completed)**
  - Authenticated users can save analyzed briefs as projects (`Save Project` dialog with project name, client name, project type, and status).
  - Browse saved projects in **Project History** with search, status filtering, project type filtering, sorting, pagination, archiving, and deletion.
  - Reopen saved projects into the Analysis Workspace with preserved requirements, evidence, deliverables, checklist states, and brief details, and edit saved project metadata or brief content.

- [x] **9. Brief Version History & Version Comparison (Completed)**
  - View revision snapshots across a project's briefs in the **Version History** modal and restore snapshots for read-only inspection.
  - Protects historical snapshots from accidental overwrites with a read-only banner and **Return to Latest Version** action.
  - Compare any two versions of a brief side by side (**Version Comparison**) to inspect added, removed, and modified requirements, deliverables, deadlines, constraints, and conflicts.

- [x] **10. Idempotency & Version-Conflict Handling (Completed)**
  - Handles optimistic locking (`expectedVersion`) on brief updates (`409 VERSION_CONFLICT`) with an explicit **Reload Latest** recovery flow.
  - Distinguishes duplicate saves (`409 DUPLICATE_RESOURCE`) with a **Save Anyway** (`allowDuplicate`) option.
  - Handles `409 IDEMPOTENCY_CONFLICT` distinctly with user-friendly refresh guidance instead of misclassifying it as a version conflict.

- [x] **11. User Authentication & Password Recovery (Completed)**
  - Full email/password **Sign Up**, **Sign In**, and **Sign Out** powered by **Supabase Auth**.
  - Password visibility toggle and **Forgot Password** email recovery flow with a dedicated `/reset-password` update screen.
  - Clears user-specific project history and session state cleanly upon sign-out.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React, TypeScript, Zustand |
| Build Tool | Vite |
| Styling & UI | Tailwind CSS, Radix UI primitives, Lucide React |
| Backend | FastAPI |
| Database & Authentication | Supabase (Auth & PostgreSQL) |
| AI Analysis | Google Gemini API |
| PDF Generation | jsPDF |
| Frontend Deployment | Netlify |
| Backend Deployment | Render |
| Version Control | Git, GitHub |

---

## 🏗️ Application Architecture & Workflow

BriefReady uses a decoupled client-server architecture:

- **Frontend (`frontend/`, React + TypeScript + Vite + Zustand):**
  - Hosts five primary workspaces: **Request Input**, **Chat Cleaner**, **Voice Input**, **Analysis Workspace**, and **Project History**.
  - Manages draft persistence, optimistic UI updates, conflict classification, and per-item sync states in Zustand (`useBriefStore`).
  - Communicates through a centralized `apiClient` that attaches Supabase Bearer JWTs, enforces configurable CRUD (`30s`) and AI (`120s`) timeouts, and normalizes API success/error envelopes.
  - Generates downloadable PDF briefs directly in the browser via `jsPDF`.
- **Backend API (Deployed on Render / FastAPI stack):**
  - Exposes REST endpoints under `/api/*` for brief analysis, messy chat cleaning, voice transcription, project persistence, version comparison, and task/checklist updates.
  - Integrates with **Google Gemini API** for structured extraction, chat cleaning, audio transcription, and brief diff comparison.
- **Supabase:**
  - Provides email/password authentication, session management, password recovery, and relational persistence for projects, briefs, versions, tasks, and checklists.

### End-to-End Freelancer Workflow

1. **Capture Client Input** – Paste a raw brief (`Request`), paste a noisy WhatsApp/Slack/Email thread (`Chat Cleaner`), or record/dictate client notes (`Voice Input`).
2. **Analyze with Gemini AI** – Run structured AI requirement analysis (up to `15,000` combined characters) to extract confirmed scope, ambiguities, missing details, and contradictions.
3. **Review Evidence & Clarify** – Inspect highlighted quotes in the original request, mark clarification questions resolved, and evaluate recommended tools/tech stacks.
4. **Save & Track Execution** – Save the project to **Project History**, manage deliverables and checklist items, update brief revisions with version-conflict and idempotency safety, and compare versions over time.
5. **Share & Export** – Edit the final project brief, copy individual sections or the full document, or download a client-ready PDF.

---

## 🌍 Deployment

**Live Frontend:**
https://briefready-nextorbit.netlify.app

**Backend API Deployment:**
https://briefready-f9pr.onrender.com

The frontend is hosted on Netlify, while the backend is deployed separately on Render.

---

## 💻 Development Setup

### Prerequisites
- Node.js (v18+ recommended)
- npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/keerthanac200/BriefReady.git
cd BriefReady
```

### 2. Install Frontend Dependencies

```bash
cd frontend
npm install
```

### 3. Configure Environment Variables

Create a `.env.local` file inside `frontend/`:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_or_publishable_key
# Optional: override backend origin (leave unset in local dev to use Vite's /api -> http://localhost:5000 proxy)
VITE_API_BASE_URL=http://localhost:5000
```

> Never commit `.env*` files or secret keys to version control.

### 4. Run Locally

```bash
npm run dev
```

In local development, `vite.config.ts` proxies `/api/*` requests to `http://localhost:5000` when `VITE_API_BASE_URL` is unset.

### 5. Type-Check & Production Build

```bash
npm run build
```

This runs `tsc -b && vite build` and outputs the production bundle to `frontend/dist`.

---

## 👥 Our Team

**Team Name: Next Orbit**

| Team Member |
|---|
| Keerthana C |
| Aishwarya C |
| Honnushree S |

---

## 🔮 Future Enhancements

- Real-time multi-user team collaboration and client review links.
- Automated client proposal, effort estimation, and milestone pricing generation.
- Direct integrations with Notion, Linear, Jira, and Google Docs exports.
- Deeper project analytics and historical scope-creep insights across client engagements.

---

## 📂 GitHub Repository

https://github.com/keerthanac200/BriefReady

---

**BriefReady – Understand Better. Plan Smarter. Build with Clarity.**
