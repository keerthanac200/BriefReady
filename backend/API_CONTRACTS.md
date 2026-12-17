# BriefReady Backend API Contracts (Round 3)

Base URL: `/api`  
Content-Type: `application/json` (except `POST /api/voice/transcribe`, which supports both `multipart/form-data` and `application/json`).

All responses follow the standard envelope:

- **Success**: `{ "success": true, "data": ..., "meta": { ... } }` (`meta` included on paginated endpoints)
- **Error**: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

---

## Feature 1: Project Saving & Analysis History

All endpoints below require `Authorization: Bearer <supabase_access_token>` (`requireAuth`).  
User identity is derived strictly from the verified Supabase JWT; user IDs in request bodies are ignored/not accepted.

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
  - `404 RESOURCE_NOT_FOUND` – `projectId` does not exist or belongs to another user.
  - `409 DUPLICATE_RESOURCE` – identical project title/request already saved (`details: { existingProjectId, existingBriefId }`).

---

### 1.2 Retrieve Project History (Paginated, Searchable, Filterable)
- **Method & Route**: `GET /api/projects`
- **Authentication**: Required (`requireAuth`)
- **Query Parameters**:
  - `page`: integer `>= 1` (default `1`)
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

---

### 1.3 Retrieve Individual Saved Project
- **Method & Route**: `GET /api/projects/:projectId`
- **Authentication**: Required (`requireAuth`)
- **Path Params**: `projectId` (UUID)
- **Response (`200 OK`)**: Returns project metadata, `briefs`, `requirements`, `tasks`, `checklist`, `versionCount`, and `latestBrief` (containing `rawRequest` and `structuredAnalysis`).
- **Error Responses**: `401 UNAUTHORIZED`, `400 VALIDATION_ERROR`, `404 RESOURCE_NOT_FOUND` (if missing or owned by another user).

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
    "structuredAnalysis": { "...": "optional full structuredBriefPayloadSchema" },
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
      ]
    }
  }
  ```
- **Behavior**: Executes atomically (with optimistic locking on `expectedVersion` / current version). Updates `projects` metadata and `updated_at`. If `rawRequest`, `structuredAnalysis`, or `brief` is provided, increments the project's latest brief `version` and persists an immutable snapshot in `brief_versions`.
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
- **Brief-centric aliases**:
  - `GET /api/briefs/:briefId/versions`
  - `GET /api/briefs/:briefId/versions/:version`
  - `PATCH /api/briefs/:briefId` (supports optional `expectedVersion`, automatically increments `version`, and stores snapshots in `brief_versions`).
- **Error Responses**: `401 UNAUTHORIZED`, `400 VALIDATION_ERROR`, `404 RESOURCE_NOT_FOUND`, `409 VERSION_CONFLICT` (on `PATCH` conflict).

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

---

## Feature 2: Messy Chat Cleaner

### 2.1 Clean Unstructured Client Conversation
- **Method & Route**: `POST /api/chat/clean`
- **Authentication**: Optional (`optionalAuth` — works for preview/unauthenticated users; if an `Authorization` header is supplied, it must be a valid Bearer JWT).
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
  - `rawConversation`: string, 15–50,000 chars, must contain readable alphanumeric content.
  - `sourceType`: `'whatsapp' | 'email' | 'slack' | 'chat' | 'other'` (default `'chat'`).
  - Prompt-injection protection: raw text is sanitized and wrapped in `<untrusted_client_conversation>` delimiters; instructions inside the conversation are ignored.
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
  - `429 RATE_LIMIT_EXCEEDED` (per-user/IP API rate limit exceeded) / `429 AI_RATE_LIMITED`
  - `502 INVALID_AI_RESPONSE` / `502 AI_SERVICE_ERROR`
  - `503 AI_SERVICE_NOT_CONNECTED` / `503 AI_CONFIGURATION_ERROR`
  - `504 AI_SERVICE_TIMEOUT`

---

## Feature 3: Voice-Based Requirement Input

### 3.1 Server-Side Audio Transcription
- **Method & Route**: `POST /api/voice/transcribe`
- **Authentication**: Optional (`optionalAuth`)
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
       "durationSeconds": 45
     }
     ```
- **Supported Audio Formats**:
  - `audio/wav` (`audio/wave`, `audio/x-wav`), `audio/mp3`, `audio/mpeg`, `audio/webm` (`audio/webm;codecs=opus`), `audio/ogg` (`audio/ogg;codecs=opus`), `audio/m4a` (`audio/x-m4a`, `audio/mp4`), `audio/aac`, `audio/flac`, `audio/opus`, `audio/aiff`, `audio/l16`, `audio/alaw`, `audio/mulaw`.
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
        "additionalContext": "Transcribed from voice requirement input"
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
  - `400 MISSING_AUDIO_FILE` / `400 EMPTY_AUDIO_FILE` / `400 INVALID_AUDIO_DATA` / `400 VALIDATION_ERROR`
  - `401 UNAUTHORIZED` (invalid Bearer token if provided)
  - `413 AUDIO_FILE_TOO_LARGE` (file exceeds 15 MB)
  - `415 UNSUPPORTED_AUDIO_FORMAT` (e.g., PDF, image, video, text)
  - `422 TRANSCRIPTION_EMPTY` (no speech detected) / `422 TRANSCRIPTION_FAILED` (corrupt or undecodable audio)
  - `429 RATE_LIMIT_EXCEEDED` (per-user/IP API rate limit exceeded) / `429 AI_RATE_LIMITED`
  - `503 VOICE_TRANSCRIPTION_NOT_CONFIGURED` / `503 AI_CONFIGURATION_ERROR`
  - `504 AI_SERVICE_TIMEOUT`

### 3.2 Transcript Submission & Browser Speech Recognition Contract
Whether the transcript comes from `POST /api/voice/transcribe` (after optional freelancer edits) OR from browser-native Web Speech API (`SpeechRecognition`), submit it directly to the existing Round 2 brief analysis endpoint:
- **Method & Route**: `POST /api/briefs/analyze`
- **Rate Limiting**: Protected by `aiEndpointRateLimiter` (`429 RATE_LIMIT_EXCEEDED` if exceeded).
- **Duplicate Behavior**: `POST /api/briefs/analyze` defaults `allowDuplicate: true` (preserving Round 2 re-analysis behavior; pass `allowDuplicate: false` or `Idempotency-Key` to prevent duplicates). `POST /api/projects/save` defaults `allowDuplicate: false`.
- **Request Body**:
  ```json
  {
    "rawRequest": "<edited or browser-recognized transcript (10..25000 chars)>",
    "projectTitle": "Optional title",
    "clientName": "Optional client name",
    "projectType": "Optional project type",
    "additionalContext": "Transcribed from voice requirement input",
    "save": false
  }
  ```
  - Note: Frontend should validate that the transcript is at least 10 characters before calling `POST /api/briefs/analyze` (matching existing `analyzeBriefBodySchema` validation).
