# BriefReady AI Module (`@briefready/ai`)

Isolated requirement intelligence and structured project brief engine for **BriefReady**, powered by the Google Gemini API (`@google/genai`).

## Ownership & Architecture Rules

- **Scope**: Owned by Honnushree (AI/ML & Requirement Intelligence Lead).
- **Isolation**: Completely separate from `backend/` (Express routes) and `frontend/` (UI).
- **Security**: All Gemini API calls execute strictly server-side. Credentials are supplied by Aishwarya's backend via environment variables (`GEMINI_API_KEY`), never hardcoded or exposed to the frontend.
- **Verification**: Every model output is validated with **Zod**, quotations are checked against the original client text via exact/normalized substring matching (`evidenceVerifier.ts`), and `clarityScore` is computed deterministically in TypeScript (`clarityScorer.ts`).

---

## Installation & Build (Inside `ai/`)

```bash
cd ai
npm install
npm run typecheck
npm test
npm run build
```

---

## Backend Integration Guide (For Aishwarya)

### 1. Environment Variables (Backend `.env`)

Copy [ai/.env.example](file:///C:/Users/Macurex%20Admin/BriefReady/ai/.env.example) values into `backend/.env` (never commit `.env` to Git):

```env
GEMINI_API_KEY=your_actual_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

*(Default model is `gemini-3.5-flash-lite` for low cost and high throughput; override `GEMINI_MODEL` anytime via environment variables.)*

### 2. Import & Initialize Reusable Service

Import from `ai/src/index.ts` (or compiled `ai/dist/index.js`):

```ts
import express from "express";
import {
  createBriefAnalysisService,
  type AnalyzeBriefInput,
} from "../../ai/src";

const router = express.Router();

// Initialize once at server startup with backend credentials
const briefAnalyzer = createBriefAnalysisService({
  apiKey: process.env.GEMINI_API_KEY!,
  model: process.env.GEMINI_MODEL,
  timeoutMs: 45_000,
  maxRetries: 2,
});

router.post("/analyze", async (req, res) => {
  const input: AnalyzeBriefInput = {
    rawRequest: req.body.rawRequest,
    projectContext: req.body.projectContext,
    clarificationAnswers: req.body.clarificationAnswers,
  };

  const result = await briefAnalyzer.analyze(input);

  if (!result.success) {
    return res.status(result.error.statusCodeHint).json(result);
  }

  return res.status(200).json(result);
});

export default router;
```

### 3. Input Payload (`AnalyzeBriefInput`)

- `rawRequest` (`string`, required): 10 to 15,000 characters of raw client text.
- `projectContext` (optional): `{ domain?, clientName?, requesterRole? }`.
- `clarificationAnswers` (optional): `Array<{ questionId, question, answer }>` for re-running analysis after the client answers clarification questions.

### 4. Output & Error Handling (`AnalyzeBriefResponse`)

- **Success (`{ success: true, data: BriefAnalysis }`)**:
  - `meta` (includes `modelUsed`, `verifiedQuoteRate`, and optional `tokenUsage` metrics)
  - `requirements.confirmed` & `requirements.unclear`
  - `missingInformation`
  - `vaguenessFlags`
  - `contradictions` (`conflictType`: `"logical_contradiction"` | `"potential_conflict"`)
  - `clarificationQuestions`
  - `projectBrief` (separates `confirmedFacts` from `aiAssumptionsAndSuggestions`)
  - `deliverablesChecklist` (`basis`: `"confirmed_requirement"` | `"ai_suggestion_pending_confirmation"`)
  - `toolkitRecommendations` (marked with `suggestionNotice`)
  - `evidenceHighlights` (verified quotes only, with `startIndex` & `endIndex` for UI highlighting)
  - `unverifiedClaimWarnings` (audit trail if any quote failed verification)
  - `clarityScore` (supporting deterministic `0–100` score + 5 dimension sub-scores)
- **Failure (`{ success: false, error: SerializedAIError }`)**:
  - `error.code`: `"INVALID_INPUT"` | `"MISSING_CONFIG"` | `"UNSAFE_ENVIRONMENT"` | `"RATE_LIMITED"` | `"TIMEOUT"` | `"SCHEMA_VALIDATION_FAILED"` | `"PROVIDER_ERROR"`
  - `error.statusCodeHint`: `400`, `429`, `500`, `502`, or `504`
  - `error.retryable`: boolean

---

## Round 3 Workflows

### 1. Project Version Comparison (`createBriefVersionComparisonService`)

Compares two saved `BriefVersionSnapshot` objects (`previousVersion`, `currentVersion`) and returns `BriefComparison`:
- Identifies `newRequirements`, `removedRequirements`, `modifiedRequirements`, `deadlineChanges`, `deliverableChanges`, `constraintChanges`, `contradictions`, `unchangedRequirements`, and `changeSummary`.
- Includes `snapshotFromBriefAnalysis(analysis, { versionLabel })` to convert Round 2 `BriefAnalysis` payloads into comparison snapshots.
- Short-circuits deterministically (`shortCircuitedNoDiff: true`) without calling Gemini when both snapshots are identical.

### 2. Messy Chat Cleaner (`createMessyChatCleanerService`)

Extracts structured requirements from WhatsApp threads, emails, Slack chats, and unstructured messages (`rawConversation` or `messages[]`):
- Classifies into `projectRequirements` (`confirmed` | `reasonable_interpretation` | `unclear`), `deliverables`, `deadlines` (`active` | `superseded` | `tentative`), `clientExpectations`, `technicalRequirements`, `budgetInformation`, `constraints`, `missingInformation`, `contradictoryRequirements`, `irrelevantMessages`, and `clarificationQuestions`.
- Verifies all supporting quotes deterministically (`verifyChatExtractionEvidence`) and demotes unverified `confirmed` items to `unclear`.
- Defends against embedded prompt-injection text (`promptInjectionDetected`).
- Includes `buildBriefInputFromChatExtraction(extraction)` to optionally feed cleaned output into `BriefAnalysisService.analyze()`.

### 3. Voice-Based Requirement Input (Reuses `BriefAnalysisService.analyze`)

Pass reviewed speech-to-text transcripts directly to `briefAnalyzer.analyze()` with `inputSource: "voice_transcript"` and optional `voiceMetadata` (`{ wasTranscriptEdited, language, durationSeconds }`). No separate brief-analysis pipeline is required.
