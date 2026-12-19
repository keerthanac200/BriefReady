# BriefReady Backend API Contracts (Round 2 + Round 3)

Base URL: `/api`  
Content-Type: `application/json` (except `POST /api/voice/transcribe`, which accepts both `multipart/form-data` and `application/json`).

All responses follow the standard envelope:

- **Success**: `{ "success": true, "data": ..., "meta": { ... } }` (`meta` included on paginated endpoints)
- **Error**: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

---

## Authentication & Environment Configuration

- **Authentication**: Protected endpoints require `Authorization: Bearer <supabase_access_token>` (`requireAuth`), verified server-side via Supabase Auth. User identity (`owner_id`) is derived strictly from the verified JWT—client-supplied user IDs are never trusted. Optional-auth endpoints (`optionalAuth`) allow unauthenticated usage while rejecting malformed/expired Bearer tokens (`401 UNAUTHORIZED`).
- **Required/Supported Environment Variables (`backend/.env`)**:
  - `NODE_ENV` (`development` | `test` | `production`, default `development`)
  - `PORT` (default `5000`)
  - `CORS_ORIGIN` (comma-separated origins, default `http://localhost:5173`)
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never expose service role key)
  - `GEMINI_API_KEY` (server-side only; powers `@briefready/ai`, Messy Chat Cleaner, and Voice Transcription)
  - `GEMINI_MODEL` (default `gemini-3.5-flash-lite`)
  - `GEMINI_CLEANER_MODEL` (optional override for Messy Chat Cleaner, defaults to `GEMINI_MODEL`)
  - `GEMINI_TRANSCRIBE_MODEL` (default `gemini-3.5-transcribe`)
  - `AI_SERVICE_URL`, `AI_SERVICE_API_KEY`, `AI_ANALYZE_PATH` (default `/analyze`), `AI_TIMEOUT_MS` (default `45000`)
  - `VOICE_MAX_FILE_SIZE_BYTES` (default `15728640` / 15 MiB), `VOICE_MAX_DURATION_SECONDS` (default `600`)
  - `AI_RATE_LIMIT_WINDOW_MS` (default `60000`), `AI_RATE_LIMIT_MAX_REQUESTS` (default `30`)

---

## Health & Existing Round 2 Endpoints

### 0.1 Health Check
- **Method & Route**: `GET /api/health`
- **Authentication**: Public
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "status": "ok",
      "service": "briefready-backend",
      "environment": "development",
      "databaseConfigured": true,
      "aiConfigured": true,
      "geminiConfigured": true,
      "chatCleanerConfigured": true,
      "voiceTranscriptionConfigured": true,
      "uptimeSeconds": 12.34,
      "timestamp": "2026-12-17T06:00:00.000Z"
    }
  }
  ```

### 0.2 Analyze Client Request (Round 2 + `@briefready/ai` Intelligence)
- **Method & Route**: `POST /api/briefs/analyze`
- **Authentication**: Optional (`optionalAuth`); **required (`401`) when `save: true`**.
- **Rate Limiting**: Protected by `aiEndpointRateLimiter` (`429 RATE_LIMIT_EXCEEDED`).
- **Headers (optional)**: `Idempotency-Key: <string (4-128 chars)>`
- **Request Body**:
  ```json
  {
    "rawRequest": "Client requirement text (10..15000 chars; combined rawRequest + additionalContext must also be <= 15000 chars)",
    "projectTitle": "Optional project title (2..160 chars)",
    "clientName": "Optional client name (2..120 chars)",
    "projectType": "Optional project type (2..80 chars)",
    "additionalContext": "Optional additional context (max 5000 chars)",
    "inputSource": "Optional input source: 'text' | 'voice_transcript' | 'cleaned_chat'",
    "voiceMetadata": {
      "wasTranscriptEdited": false,
      "language": "Optional BCP-47/ISO code (2..20 chars, e.g. 'en-US')",
      "durationSeconds": 45
    },
    "projectId": "Optional existing owned project UUID when save=true",
    "save": false,
    "idempotencyKey": "optional-client-generated-key",
    "allowDuplicate": true
  }
  ```
- **Response (`200 OK`)**:
  - When `save: false`:
    ```json
    {
      "success": true,
      "data": {
        "analysis": { "...": "AiAnalysisResult contract" },
        "intelligence": { "...": "Full @briefready/ai BriefAnalysis (when GeminiBriefAiAdapter is active)" },
        "saved": false
      }
    }
    ```
  - When `save: true`: returns `analysis`, `intelligence` (when active on non-deduplicated run, and rehydrated from saved `structured_analysis.intelligence` on `idempotencyKey` replays if stored), `saved: true`, `projectId`, `briefId`, `brief` (and `deduplicated: true` if matched by `idempotencyKey`; note that on an `idempotencyKey` hit, `analysis` is normalized from the saved brief without `modelMetadata`, `brief` includes child arrays directly, and `intelligence` is included when stored in `structured_analysis`).
- **Error Responses**: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 RESOURCE_NOT_FOUND`, `409 DUPLICATE_RESOURCE` (if `allowDuplicate: false`), `409 IDEMPOTENCY_CONFLICT` (`idempotencyKey` already used with a different request payload or project; validated against immutable `version = 1` provenance on edited briefs), `429 RATE_LIMIT_EXCEEDED` / `429 AI_RATE_LIMITED`, `502 INVALID_AI_RESPONSE` / `502 AI_SERVICE_ERROR`, `503 AI_SERVICE_NOT_CONNECTED` / `503 AI_CONFIGURATION_ERROR`, `504 AI_SERVICE_TIMEOUT`.

### 0.3 Round 2 Brief, Project Sub-Resource & Approval Routes (Preserved)
- `GET /api/briefs?projectId=&limit=20&offset=0` (`requireAuth`)
- `GET /api/briefs/:briefId` (`requireAuth`)
- `POST /api/briefs` (`requireAuth`)
- `PATCH /api/briefs/:briefId` (`requireAuth` — records `brief_versions` snapshots, supports `expectedVersion`, accepts optional deliverable/checklist UUID `id`s, preserves omitted collections, and preserves task/checklist progress via 3-pass reconciliation)
- `POST /api/projects` (`requireAuth`)
- `POST /api/projects/:projectId/requirements`, `PATCH /api/projects/requirements/:requirementId` (`requireAuth`)
- `POST /api/projects/:projectId/tasks` (`requireAuth`)
- `PATCH /api/projects/tasks/:taskId` (`requireAuth` — partial update of `{ title?, description?, acceptanceCriteria?, priority?, status?, estimatedEffort?, dueDate? }`; omitted fields remain untouched; returns updated snake_case task row)
- `POST /api/projects/:projectId/checklist` (`requireAuth`)
- `PATCH /api/projects/checklist/:itemId` (`requireAuth` — partial update of `{ label?, category?, isRequired?, isCompleted? }`; omitted fields remain untouched; returns updated snake_case checklist row)
- `GET /api/approvals/briefs/:briefId`, `PATCH /api/approvals/briefs/:briefId` (`requireAuth`)

---

## Feature 1: Project Saving & Analysis History

All endpoints below require `Authorization: Bearer <supabase_access_token>` (`requireAuth`).

### 1.1 Save Analyzed Project Brief
- **Method & Route**: `POST /api/projects/save`
- **Authentication**: Required (`requireAuth`)
- **Headers (optional)**: `Idempotency-Key: <string (4-128 chars)>`
- **Request Body**:
  ```json
  {
    "projectId": "optional-uuid-to-attach-brief-to-existing-owned-project",
    "projectTitle": "Acme Client Portal",
    "clientName": "Acme Corp",
    "projectType": "Web App",
    "description": "Optional project summary",
    "status": "active",
    "rawRequest": "Original client requirement text (10..25000 chars)",
    "structuredAnalysis": {
      "title": "Acme Client Portal MVP",
      "summary": "Executive summary (10..5000 chars)",
      "problemStatement": "Problem statement (5..5000 chars)",
      "targetAudience": "Optional target audience",
      "goals": ["Goal 1"],
      "scope": { "inScope": ["Feature A"], "outOfScope": ["Feature B"] },
      "requirements": [
        {
          "title": "User Login",
          "description": "Email/password login",
          "category": "functional",
          "priority": "high"
        }
      ],
      "deliverables": [
        {
          "title": "Web App MVP",
          "description": "Production web app",
          "acceptanceCriteria": ["Login works"],
          "estimatedEffort": "2 weeks"
        }
      ],
      "checklist": [
        { "label": "Confirm brand colors", "category": "Discovery", "isRequired": true }
      ],
      "assumptions": ["Client provides logo"],
      "openQuestions": ["Which payment provider?"],
      "risks": [
        { "description": "Scope creep", "severity": "medium", "mitigation": "Phase 2 backlog" }
      ]
    },
    "changeSummary": "Initial saved brief",
    "idempotencyKey": "optional-client-generated-key",
    "allowDuplicate": false
  }
  ```
- **Validation Rules**:
  - `projectTitle`: string, 2–160 chars (required).
  - `rawRequest`: string, 10–25,000 chars (required).
  - `structuredAnalysis`: matches `structuredBriefPayloadSchema` (required).
  - `status`: `'draft' | 'active' | 'completed' | 'archived'` (optional, defaults to `'active'`).
  - `allowDuplicate`: boolean (optional, default `false`).
- **Response (`201 Created`, or `200 OK` if `deduplicated: true`)**:
  ```json
  {
    "success": true,
    "data": {
      "project": {
        "id": "uuid",
        "owner_id": "uuid",
        "name": "Acme Client Portal",
        "client_name": "Acme Corp",
        "project_type": "Web App",
        "status": "active",
        "created_at": "2026-12-17T06:00:00.000Z",
        "updated_at": "2026-12-17T06:00:00.000Z",
        "versionCount": 1,
        "latestBrief": { "..." : "..." }
      },
      "brief": { "id": "uuid", "version": 1, "..." : "..." },
      "deduplicated": false
    }
  }
  ```
- **Error Responses**:
  - `401 UNAUTHORIZED` – missing/invalid bearer token.
  - `400 VALIDATION_ERROR` – invalid field lengths or types.
  - `403 FORBIDDEN` – RLS or table privilege violation.
  - `404 RESOURCE_NOT_FOUND` – `projectId` does not exist or belongs to another user.
  - `409 DUPLICATE_RESOURCE` – identical project title/request already saved (or same raw request on `projectId` when `allowDuplicate: false`; `details: { existingProjectId, existingBriefId }`).
  - `409 IDEMPOTENCY_CONFLICT` – `idempotencyKey` already used with a different request payload or project (`details: { existingProjectId, existingBriefId }`; validated against immutable `version = 1` provenance on edited briefs).
- **Multi-brief Note**: When attaching a new brief via `projectId`, `data.brief` always returns the newly created brief (matched by `briefId`), whereas `data.project.latestBrief` follows `GET /api/projects/:projectId` ordering (`version DESC`).

---

### 1.2 Retrieve Project History (Paginated, Searchable, Filterable)
- **Method & Route**: `GET /api/projects`
- **Authentication**: Required (`requireAuth`)
- **Query Parameters**:
  - `page`: integer `1..10000` (default `1`)
  - `limit`: integer `1..100` (default `20`)
  - `offset`: integer `>= 0` (optional; overrides `page` if provided)
  - `search`: string `max 120` (case-insensitive substring match on project title `name`)
  - `projectType`: string `max 80` (case-insensitive filter on `project_type`)
  - `status`: `'draft' | 'active' | 'completed' | 'archived'` (optional)
  - `sortBy`: `'updated_at' | 'created_at' | 'name'` (default `'updated_at'`)
  - `sortOrder`: `'asc' | 'desc'` (default `'desc'`)
- **Response (`200 OK`)** (lightweight metadata only; excludes `raw_request` and `structured_analysis`):
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "uuid",
        "owner_id": "uuid",
        "name": "Acme Client Portal",
        "client_name": "Acme Corp",
        "description": null,
        "project_type": "Web App",
        "status": "active",
        "created_at": "2026-12-17T06:00:00.000Z",
        "updated_at": "2026-12-17T06:05:00.000Z",
        "briefCount": 1,
        "latestBrief": {
          "id": "uuid",
          "title": "Acme Client Portal MVP",
          "version": 2,
          "approvalStatus": "draft",
          "updatedAt": "2026-12-17T06:05:00.000Z"
        }
      }
    ],
    "meta": {
      "total": 1,
      "page": 1,
      "limit": 20,
      "offset": 0,
      "totalPages": 1,
      "hasMore": false
    }
  }
  ```
- **Error Responses**: `401 UNAUTHORIZED`, `400 VALIDATION_ERROR`.
- **Multi-brief Note**: For projects with multiple briefs, `latestBrief` selects the brief with the highest `version` (`version DESC, updated_at DESC`), rather than the most recently created brief.

---

### 1.3 Retrieve Individual Saved Project
- **Method & Route**: `GET /api/projects/:projectId`
- **Authentication**: Required (`requireAuth`)
- **Path Params**: `projectId` (UUID)
- **Response (`200 OK`)**: Returns project metadata, `briefs`, `requirements`, `tasks`, `checklist`, `versionCount`, and `latestBrief` (containing `rawRequest` and normalized camelCase `structuredAnalysis`).
- **Error Responses**: `401 UNAUTHORIZED`, `400 VALIDATION_ERROR`, `404 RESOURCE_NOT_FOUND` (if missing or owned by another user).
- **Multi-brief Note**: `latestBrief` is selected by `version DESC, created_at DESC` (not newest `created_at` alone).

---

### 1.4 Update Saved Project (and Record New Brief Version)
- **Method & Route**: `PATCH /api/projects/:projectId`
- **Authentication**: Required (`requireAuth`)
- **Path Params**: `projectId` (UUID)
- **Request Body** (at least one field besides `changeSummary` / `expectedVersion` required):
  ```json
  {
    "name": "Updated Project Title",
    "clientName": "Acme Corp",
    "description": "Updated description",
    "projectType": "SaaS",
    "status": "active",
    "expectedVersion": 1,
    "changeSummary": "Added SSO and reporting scope",
    "rawRequest": "Optional updated raw request",
    "structuredAnalysis": { "...": "optional structuredBriefUpdatePayloadSchema (omitted collections remain untouched; deliverables[] and checklist[] accept optional UUID id fields with duplicate IDs rejected)" },
    "brief": {
      "expectedVersion": 1,
      "title": "Optional partial brief update",
      "summary": "...",
      "goals": ["..."],
      "requirements": [
        {
          "title": "SAML SSO",
          "description": "Support enterprise SAML login",
          "category": "functional",
          "priority": "high"
        }
      ],
      "deliverables": [
        {
          "id": "optional-existing-task-uuid-for-rename-safe-matching",
          "title": "SSO Module",
          "description": "Phase: Engineering",
          "acceptanceCriteria": ["SAML login works"],
          "estimatedEffort": "1 week"
        }
      ],
      "checklist": [
        {
          "id": "optional-existing-checklist-uuid-for-rename-safe-matching",
          "label": "Confirm IdP metadata XML",
          "category": "Discovery",
          "isRequired": true
        }
      ]
    }
  }
  ```
- **Behavior**: Uses PostgreSQL RPC `public.update_brief_versioned` when deployed (single transaction with `FOR UPDATE` locks and optimistic locking on `expectedVersion`, preserving existing task `status`/`priority`/`due_date` and checklist `is_completed` via 3-pass reconciliation in migration `005_preserve_task_checklist_progress.sql`). Under the JS fallback (`PGRST202`), multi-statement child updates are **not** single-transaction atomic (brief scalar row is reverted on failure, while already-applied child mutations are not rolled back to avoid overwriting concurrent progress updates). Updates `projects` metadata and `updated_at`. If `rawRequest`, `structuredAnalysis`, or `brief` is provided, targets the brief with the highest `version` (`version DESC, created_at DESC`), increments its `version`, and persists an immutable snapshot in `brief_versions`. Foreign or unknown deliverable/checklist `id`s are stripped (never matching another owner's or brief's row). On multi-brief projects, use `PATCH /api/briefs/:briefId` to target a specific brief.
- **Response (`200 OK`)**: Full updated project object (same shape as `GET /api/projects/:projectId`).
- **Error Responses**: `401 UNAUTHORIZED`, `400 VALIDATION_ERROR`, `404 RESOURCE_NOT_FOUND`, `409 VERSION_CONFLICT`.

---

### 1.5 Brief Version History Endpoints
- **List project versions**: `GET /api/projects/:projectId/versions?briefId=<optional-uuid>&limit=20&offset=0`
  - **Authentication**: Required (`requireAuth`)
  - **Response (`200 OK`)**: Array of lightweight version metadata (`id, brief_id, project_id, version, title, change_summary, created_by, created_at`) ordered newest-first, with `meta: { total, limit, offset, hasMore }`.
- **Get specific project version snapshot**: `GET /api/projects/:projectId/versions/:version?briefId=<optional-uuid>`
  - `:version` accepts either positive 32-bit integer version number (`1..2147483647`) or version row UUID.
  - **Response (`200 OK`)**: Full version record including `raw_request`, `structured_analysis`, and `snapshot`.
  - **Multi-brief Note**: When `briefId` is omitted and `:version` is an integer on a multi-brief project, the newest snapshot matching `version = N` (`created_at DESC`) is returned.
- **Brief-centric aliases**:
  - `GET /api/briefs/:briefId/versions`
  - `GET /api/briefs/:briefId/versions/:version`
  - `PATCH /api/briefs/:briefId` (supports optional `expectedVersion`, automatically increments `version`, and stores snapshots in `brief_versions`).
- **Compare two brief versions (`@briefready/ai` Version Comparison)**:
  - **Method & Route**: `POST /api/projects/:projectId/versions/compare` and `POST /api/briefs/:briefId/versions/compare`
  - **Authentication**: Required (`requireAuth`)
  - **Rate Limiting**: Protected by `aiEndpointRateLimiter` (`429 RATE_LIMIT_EXCEEDED`).
  - **Request Body**:
    ```json
    {
      "previousVersion": 1,
      "currentVersion": 2,
      "briefId": "Optional UUID (accepted on /api/projects/:projectId/versions/compare)"
    }
    ```
    - `previousVersion` and `currentVersion` accept positive 32-bit integers (`1..2147483647`), numeric strings, or version row UUIDs, and must refer to two distinct versions of the same brief. On `/api/projects/:projectId/versions/compare`, omitting `briefId` with integer versions resolves each version independently (`created_at DESC`), so pass `briefId` or version UUIDs on multi-brief projects. Explicit cross-brief UUIDs return `400 VALIDATION_ERROR` on `/projects/:projectId/versions/compare` and `404 RESOURCE_NOT_FOUND` on `/briefs/:briefId/versions/compare`.
  - **Response (`200 OK`)**:
    ```json
    {
      "success": true,
      "data": {
        "briefId": "uuid",
        "projectId": "uuid",
        "previousVersion": {
          "id": "uuid",
          "version": 1,
          "title": "Acme Client Portal MVP",
          "changeSummary": "Initial saved brief",
          "createdAt": "2026-12-17T06:00:00.000Z"
        },
        "currentVersion": {
          "id": "uuid",
          "version": 2,
          "title": "Acme Client Portal MVP - Phase 2",
          "changeSummary": "Added SSO and reporting scope",
          "createdAt": "2026-12-17T06:05:00.000Z"
        },
        "comparison": {
          "meta": {
            "comparisonId": "cmp_uuid",
            "comparedAt": "2026-12-17T06:10:00.000Z",
            "modelUsed": "gemini-3.5-flash-lite",
            "previousVersionLabel": "v1",
            "currentVersionLabel": "v2",
            "hasChanges": true,
            "shortCircuitedNoDiff": false,
            "counts": {
              "newRequirements": 1,
              "removedRequirements": 0,
              "modifiedRequirements": 0,
              "deadlineChanges": 0,
              "deliverableChanges": 0,
              "constraintChanges": 0,
              "contradictions": 0,
              "unchangedRequirements": 1
            }
          },
          "newRequirements": [],
          "removedRequirements": [],
          "modifiedRequirements": [],
          "deadlineChanges": [],
          "deliverableChanges": [],
          "constraintChanges": [],
          "contradictions": [],
          "unchangedRequirements": [],
          "changeSummary": "Summary of additions, modifications, and open risks between v1 and v2."
        }
      }
    }
    ```
  - **Notes**: If both versions normalize to identical content, `@briefready/ai` short-circuits deterministically (`shortCircuitedNoDiff: true`, `hasChanges: false`) without invoking Gemini. Both legacy Round 2 backfilled `brief_versions` rows (`structured_analysis: null`) and modern Round 3 snapshots are supported without silent text truncation.
- **Error Responses**: `401 UNAUTHORIZED`, `400 VALIDATION_ERROR`, `404 RESOURCE_NOT_FOUND`, `409 VERSION_CONFLICT` (on `PATCH` conflict), `429 RATE_LIMIT_EXCEEDED` / `429 AI_RATE_LIMITED`, `502 INVALID_AI_RESPONSE` / `502 AI_SERVICE_ERROR`, `503 AI_SERVICE_NOT_CONNECTED` / `503 AI_CONFIGURATION_ERROR`, `504 AI_SERVICE_TIMEOUT`.

---

### 1.6 Delete Saved Project
- **Method & Route**: `DELETE /api/projects/:projectId`
- **Authentication**: Required (`requireAuth`)
- **Path Params**: `projectId` (UUID)
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "deleted": true,
      "projectId": "uuid",
      "name": "Acme Client Portal"
    }
  }
  ```
- **Error Responses**: `401 UNAUTHORIZED`, `400 VALIDATION_ERROR`, `404 RESOURCE_NOT_FOUND` (blocks deleting another user's project).

### 1.7 Known Limitations
- **Multi-brief `latestBrief` selection**: When a project has multiple briefs, `GET /api/projects`, `GET /api/projects/:projectId`, and `PATCH /api/projects/:projectId` select `latestBrief` (and target brief updates) by highest `version` (`version DESC`), so an older `v2` brief outranks a newer `v1` brief. Use `PATCH /api/briefs/:briefId` to update a specific brief.
- **Multi-brief integer version ambiguity in comparison**: Calling `POST /api/projects/:projectId/versions/compare` with integer `previousVersion`/`currentVersion` and no `briefId` resolves each version independently (`created_at DESC`) and can fail same-brief validation (`400 VALIDATION_ERROR`) when briefs have different version counts. Supply `briefId` or version-row UUIDs.
- **Idempotency replay shape on `POST /api/briefs/analyze` (`save: true`)**: When `idempotencyKey` matches a previously saved brief, `data.analysis` is returned via `normalizeStructuredAnalysis` (without `modelMetadata`), `data.intelligence` is rehydrated from `structured_analysis.intelligence` when present, and `data.brief` uses the `GET /api/briefs/:briefId` shape rather than the `saveProjectWithBrief` `formatDetailedBrief` shape.
- **Gemini version comparison latency**: `AI_TIMEOUT_MS` applies per Gemini SDK attempt alongside bounded retries in `@briefready/ai`, so total latency for a retried comparison can exceed `AI_TIMEOUT_MS`.
- **Voice transcription live speech coverage**: Server-side `POST /api/voice/transcribe` has been verified with unit mocks and synthetic audio (`422 TRANSCRIPTION_EMPTY`), while live Gemini transcription of real spoken-speech audio remains unverified.

---

## Feature 2: Messy Chat Cleaner

### 2.1 Clean Unstructured Client Conversation
- **Method & Route**: `POST /api/chat/clean`
- **Authentication**: Optional (`optionalAuth` — works for preview/unauthenticated users; if an `Authorization` header is supplied, it must be a valid Bearer JWT).
- **Rate Limiting**: Protected by `aiEndpointRateLimiter` (`429 RATE_LIMIT_EXCEEDED`).
- **Request Body**:
  ```json
  {
    "rawConversation": "[12/10, 9:15 AM] Client: Hey! Hope you're well... Need booking app by March 15...",
    "sourceType": "whatsapp",
    "projectTitle": "Optional project title hint",
    "clientName": "Optional client name",
    "projectType": "Optional project type"
  }
  ```
- **Validation Rules**:
  - `rawConversation`: string, 15–40,000 chars, must contain readable alphanumeric content.
  - `sourceType`: `'whatsapp' | 'email' | 'slack' | 'chat' | 'other'` (default `'chat'`).
  - Prompt-injection protection: raw text is sanitized and wrapped in `<conversation_input>` delimiters by `@briefready/ai`; instructions inside the conversation are ignored.
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "sourceType": "whatsapp",
      "projectRequirements": [
        {
          "title": "Patient Appointment Booking",
          "description": "Patients book slots online with Twilio SMS reminders.",
          "category": "functional",
          "priority": "high",
          "status": "explicit",
          "demotedFromConfirmed": false,
          "speaker": "Priya",
          "sourceQuote": "..."
        }
      ],
      "deliverables": [
        {
          "title": "Responsive Clinic Web App",
          "description": "Web-only portal usable on mobile browsers.",
          "basis": "explicit",
          "sourceQuote": "..."
        }
      ],
      "deadlines": [
        {
          "item": "Branch 2 Launch",
          "dateOrTimeframe": "March 15, 2027",
          "isHardDeadline": true,
          "status": "active",
          "supersedesNote": "Replaces earlier April estimate",
          "messageRef": "MSG-7",
          "contextNote": "Client confirmed final launch milestone",
          "speaker": "Priya",
          "sourceQuote": "..."
        }
      ],
      "clientExpectations": [
        { "expectation": "...", "category": "ux", "isExplicit": true }
      ],
      "constraints": [
        { "type": "budget", "description": "$8,000 maximum budget", "sourceQuote": "..." }
      ],
      "irrelevantMessages": [
        { "message": "did you watch the cricket match?", "reason": "Off-topic small talk", "speaker": "Priya" }
      ],
      "missingInformation": [
        { "topic": "Payment Flow", "impact": "blocker", "whyItMatters": "..." }
      ],
      "clarificationQuestions": [
        {
          "question": "Should patients pay online or in-clinic?",
          "targetAudience": "client",
          "priority": "must_ask",
          "whyAsking": "..."
        }
      ],
      "contradictions": [
        {
          "summary": "Conflicting payment timing preferences",
          "statementA": "pay online before booking",
          "statementB": "maybe pay at the clinic",
          "resolutionNeeded": "Confirm Phase 1 payment flow"
        }
      ],
      "cleanedBriefInput": "Clean project summary ready to pass to POST /api/briefs/analyze",
      "verifiedQuoteRate": 0.9,
      "unverifiedClaimWarnings": [],
      "modelMetadata": {
        "provider": "google-gemini",
        "model": "gemini-3.5-flash-lite",
        "processedAt": "2026-12-17T06:00:00.000Z"
      }
    }
  }
  ```
- **Error Responses**:
  - `400 VALIDATION_ERROR` (missing/short/oversized/non-readable conversation)
  - `401 UNAUTHORIZED` (invalid Bearer token if provided)
  - `429 RATE_LIMIT_EXCEEDED` / `429 AI_RATE_LIMITED`
  - `502 INVALID_AI_RESPONSE` / `502 AI_SERVICE_ERROR`
  - `503 AI_SERVICE_NOT_CONNECTED` / `503 AI_CONFIGURATION_ERROR`
  - `504 AI_SERVICE_TIMEOUT`

---

## Feature 3: Voice-Based Requirement Input

### 3.1 Server-Side Audio Transcription
- **Method & Route**: `POST /api/voice/transcribe`
- **Authentication**: Optional (`optionalAuth`)
- **Rate Limiting**: Protected by `aiEndpointRateLimiter` (`429 RATE_LIMIT_EXCEEDED`).
- **Supported Input Modes**:
  1. **`multipart/form-data` (Recommended for browser `MediaRecorder` / audio file uploads)**:
     - `audio` (file, required): max `15 MB` (configurable via `VOICE_MAX_FILE_SIZE_BYTES`), kept in memory only and never stored on disk.
     - `mode` (optional form field): `'smart'` (default, cleans filler words/formatting) or `'verbatim'`.
     - `languageCodes` (optional form field): comma-separated BCP-47 codes, e.g. `en-US,hi-IN` (max 5).
     - `durationSeconds` (optional form field): positive number `<= 600` (10 minutes).
     - `sourceText` (optional form field): up to 65,536 chars for Smart voice editing.
  2. **`application/json` (Alternative base64 mode)**:
     ```json
     {
       "audioBase64": "<base64-encoded audio bytes>",
       "mimeType": "audio/webm",
       "mode": "smart",
       "languageCodes": ["en-US"],
       "durationSeconds": 45,
       "fileName": "Optional original filename",
       "sourceText": "Optional existing text (max 65536 chars) for Smart voice editing"
     }
     ```
- **Supported Audio Formats**:
  - `audio/wav` (`audio/wave`, `audio/x-wav`), `audio/mp3`, `audio/mpeg`, `audio/webm` (`video/webm`, `audio/webm;codecs=opus`), `audio/ogg` (`application/ogg`, `audio/ogg;codecs=opus`), `audio/m4a` (`audio/x-m4a`, `audio/mp4`), `audio/aac`, `audio/flac`, `audio/opus`, `audio/aiff`, `audio/l16`, `audio/alaw`, `audio/mulaw`.
  - Minimum audio size: 16 bytes.
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "transcript": "We need an internal inventory management dashboard with barcode scanning...",
      "mode": "smart",
      "mimeType": "audio/webm",
      "sizeBytes": 48120,
      "durationSeconds": 45,
      "analysisPayloadTemplate": {
        "rawRequest": "We need an internal inventory management dashboard with barcode scanning...",
        "additionalContext": "Transcribed from voice requirement input",
        "inputSource": "voice_transcript",
        "voiceMetadata": {
          "language": "en-US",
          "durationSeconds": 45
        }
      },
      "modelMetadata": {
        "provider": "google-gemini",
        "model": "gemini-3.5-transcribe",
        "processedAt": "2026-12-17T06:00:00.000Z"
      }
    }
  }
  ```
- **Error Responses**:
  - `400 MISSING_AUDIO_FILE` / `400 EMPTY_AUDIO_FILE` / `400 INVALID_AUDIO_DATA` / `400 UPLOAD_ERROR` / `400 VALIDATION_ERROR`
  - `401 UNAUTHORIZED` (invalid Bearer token if provided)
  - `413 AUDIO_FILE_TOO_LARGE` / `413 PAYLOAD_TOO_LARGE` (file or JSON payload exceeds configured limit)
  - `415 UNSUPPORTED_AUDIO_FORMAT` (e.g., PDF, image, video, text)
  - `422 TRANSCRIPTION_EMPTY` (no speech detected) / `422 TRANSCRIPTION_FAILED` (corrupt or undecodable audio)
  - `429 RATE_LIMIT_EXCEEDED` / `429 AI_RATE_LIMITED`
  - `502 AI_SERVICE_ERROR`
  - `503 VOICE_TRANSCRIPTION_NOT_CONFIGURED` / `503 AI_CONFIGURATION_ERROR`
  - `504 AI_SERVICE_TIMEOUT`

### 3.2 Transcript Submission & Browser Speech Recognition Contract
Whether the transcript comes from `POST /api/voice/transcribe` (after optional freelancer edits) OR from browser-native Web Speech API (`SpeechRecognition`), submit it directly to `POST /api/briefs/analyze`:
```json
{
  "rawRequest": "<edited or browser-recognized transcript (10..15000 chars; combined with additionalContext <= 15000)>",
  "projectTitle": "Optional title",
  "clientName": "Optional client name",
  "projectType": "Optional project type",
  "additionalContext": "Transcribed from voice requirement input",
  "inputSource": "voice_transcript",
  "voiceMetadata": {
    "wasTranscriptEdited": true,
    "language": "en-US",
    "durationSeconds": 45
  },
  "save": false
}
```
