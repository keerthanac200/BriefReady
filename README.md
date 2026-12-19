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
- Manage deliverables and checklist progress directly within the analysis workspace.

> **Status of Project Persistence:** Project persistence, saved project history, and revision tracking remain pending final database migration and integration verification.

---

## 🚀 Round 3 Features & Implementation Status

The core analysis, intake, export, and authentication features below are implemented and working, while database-backed project saving, history, and version-comparison workflows remain pending database migration and end-to-end verification:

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

- [x] **5. Deliverables & Task Checklist Management (Completed — Workspace Interactive; DB Sync Pending Migration)**
  - Generates an interactive deliverables and task checklist with phase context, descriptions, and priority badges.
  - Supports checking/unchecking items, adding new deliverables, removing items, and tracking completion percentage in the workspace.
  - Frontend integration for persisting task (`PATCH /api/projects/tasks/:taskId`) and checklist item (`PATCH /api/projects/checklist/:itemId`) completion states with per-item locking and **Retry Sync** recovery is implemented, while end-to-end saved-project persistence depends on the pending database migrations.

- [x] **6. Clarification Questions & Technology Recommendations (Completed)**
  - Generates prioritized **Clarification Questions** (`High`, `Medium`, `Low`) that freelancers can mark as resolved as client answers come in.
  - Recommends suitable **Technologies & Tools** with reasoning and practical alternatives tailored to the project scope.

- [x] **7. Editable Project Brief & Downloadable PDF Export (Completed)**
  - Produces an editable structured **Project Brief** (summary, scope, deliverables, timeline & budget, assumptions & risks) with edit/preview/reset controls.
  - Provides one-click **Copy** buttons for individual sections and the complete brief.
  - Exports formatted, shareable **PDF project briefs** client-side using **jsPDF** (`Copy Brief PDF`).

- [ ] **8. Project Saving, Reopening, Editing & History (Pending Database Migration & End-to-End Verification)**
  - **Implemented Code:** Frontend UI and API client/store logic for saving analyzed briefs (`Save Project` dialog), browsing **Project History** (search, status/type filters, sorting, pagination, archiving, deletion), and reopening/editing saved projects are implemented.
  - **Pending Verification & Blocker:** End-to-end project saving and analysis history could not be completed and verified because the backend RPC function `public.save_project_with_brief` was unavailable due to a database migration/signature mismatch (the backend reported that the required RPC signature was unavailable).
  - **Required Next Step:** The pending database migrations must be applied in the correct order before completing the backend phase and verifying project saving and history functionality:
    1. Migration 006
    2. Migration 007

- [ ] **9. Brief Version History & Version Comparison (Pending Database Migration & End-to-End Verification)**
  - **Implemented Code:** Frontend **Version History** modal, snapshot restoration with read-only historical viewing protection (**Return to Latest Version**), and side-by-side **Version Comparison** UI (`VersionComparisonPanel`)—along with corresponding backend API routes and comparison logic—are implemented in code.
  - **Pending Verification:** Because full saved-project and brief persistence depends on resolving the database RPC/migration mismatch (Migrations `006` and `007`), the complete version history and comparison workflow is **not** production-ready and could not be verified end-to-end against live database state.

- [x] **10. Idempotency & Version-Conflict Handling (Frontend Handling Completed; DB Persistence Pending Migration)**
  - Implements frontend HTTP `409` error classification and recovery flows distinguishing optimistic-locking version conflicts (`VERSION_CONFLICT` with **Reload Latest**), duplicate saves (`DUPLICATE_RESOURCE` with **Save Anyway** / `allowDuplicate`), and `IDEMPOTENCY_CONFLICT` refresh guidance.
  - Live end-to-end conflict persistence behavior remains subject to applying pending database Migrations `006` and `007`.

- [x] **11. User Authentication & Password Recovery (Completed)**
  - Full email/password **Sign Up**, **Sign In**, and **Sign Out** powered by **Supabase Auth**.
  - Password visibility toggle and **Forgot Password** email recovery flow with a dedicated `/reset-password` update screen.
  - Clears user-specific project history and session state cleanly upon sign-out.

### Development Note

The team completed the remaining Round 3 features (AI requirement analysis, structured extraction and evidence highlighting, Messy Chat Cleaner, Voice Input with editable transcription and Speech Recognition fallback, interactive deliverables checklists, clarification questions, tech stack recommendations, editable brief with PDF export, frontend conflict handling, and Supabase authentication/password recovery) within the Round 3 development period. Project saving, analysis history, and end-to-end version history persistence could not be finalized and verified due to the unavailable `public.save_project_with_brief` database RPC signature/migration issue (pending Migrations `006` and `007`) and the limited remaining development time during the examination period.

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
4. **Manage Deliverables & Checklist (Interactive; Persistence Pending)** – Review and check off deliverables directly in the analysis workspace. Project saving to **Project History**, reopening/editing saved projects, and brief version history & comparison remain **pending** application of database Migrations `006` and `007` and end-to-end verification.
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
