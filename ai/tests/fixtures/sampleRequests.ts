import type { ModelBriefAnalysis } from "../../src/schemas/analysisSchema";
import type { AnalyzeBriefInput } from "../../src/types/contracts";

/**
 * 1. VAGUE CLIENT REQUEST: heavy on buzzwords/analogies, low on actionable specs.
 */
export const VAGUE_REQUEST_INPUT: AnalyzeBriefInput = {
  rawRequest:
    "We want a modern AI-powered platform like Airbnb for local workshops. Make it super fast, sleek, and viral so anyone can join easily. Launch soon on a startup budget.",
  projectContext: {
    domain: "Consumer Marketplace",
    requesterRole: "Founder",
  },
};

export const VAGUE_MODEL_RESPONSE: ModelBriefAnalysis = {
  requirements: {
    confirmed: [
      {
        id: "REQ-C1",
        title: "Local Workshop Marketplace Concept",
        description: "Platform connecting users with local workshops.",
        category: "business",
        priority: "high",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "platform like Airbnb for local workshops",
            contextNote: "Defines the core domain of local workshop discovery/booking.",
          },
        ],
      },
    ],
    unclear: [
      {
        id: "REQ-U1",
        title: "AI-Powered Capabilities",
        description: "Client wants an AI-powered platform without specifying AI use cases.",
        ambiguityReason: "No specific AI feature (search, recommendations, pricing, chat) is stated.",
        assumptionRisk: "Building custom ML models could inflate cost and timeline unnecessarily.",
        evidence: [
          {
            quote: "modern AI-powered platform",
            contextNote: "Buzzword usage without concrete AI workflow.",
          },
        ],
        relatedQuestionIds: ["Q-1"],
      },
    ],
  },
  missingInformation: [
    {
      id: "MISS-1",
      topic: "Target Platform",
      category: "technical",
      impact: "blocker",
      whyItMatters: "Does not specify web app, iOS, Android, or cross-platform.",
    },
    {
      id: "MISS-2",
      topic: "Exact Budget and Target Launch Date",
      category: "budget",
      impact: "blocker",
      whyItMatters: "'Startup budget' and 'soon' cannot guide scope trade-offs.",
    },
  ],
  vaguenessFlags: [
    {
      id: "VAG-1",
      phrase: "like Airbnb",
      evidence: {
        quote: "like Airbnb for local workshops",
        contextNote: "Analogy substitutes for booking, payout, and review flows.",
      },
      issueType: "buzzword_analogy",
      explanation: "Does not clarify whether payments, messaging, or host dashboards are needed in v1.",
      suggestedClarification: "Specify exact v1 flows: listing discovery, booking, and payments.",
    },
    {
      id: "VAG-2",
      phrase: "super fast, sleek, and viral",
      evidence: {
        quote: "super fast, sleek, and viral",
        contextNote: "Subjective quality adjectives.",
      },
      issueType: "subjective_quality",
      explanation: "No measurable latency SLA, UI reference, or referral mechanism.",
      suggestedClarification: "Define concrete referral features or performance expectations.",
    },
    {
      id: "VAG-3",
      phrase: "startup budget",
      evidence: {
        quote: "startup budget",
        contextNote: "Unquantified budget phrase.",
      },
      issueType: "unquantified_constraint",
      explanation: "Budget bracket is missing.",
      suggestedClarification: "Provide an estimated build and monthly hosting budget.",
    },
  ],
  contradictions: [],
  clarificationQuestions: [
    {
      id: "Q-1",
      question: "What specific task should AI perform in v1 (e.g., workshop recommendations or auto-tagging)?",
      targetAudience: "client",
      priority: "must_ask",
      linkedToIds: ["REQ-U1"],
      whyAsking: "Prevents building unneeded AI infrastructure.",
    },
    {
      id: "Q-2",
      question: "What is your numeric budget range and exact target launch date?",
      targetAudience: "client",
      priority: "must_ask",
      linkedToIds: ["MISS-2", "VAG-3"],
      whyAsking: "Determines MVP scope boundaries.",
    },
  ],
  projectBrief: {
    title: "Local Workshop Marketplace (Draft Discovery Brief)",
    executiveSummary: "Early-stage concept for a local workshop platform requiring scope, platform, and budget definition.",
    problemStatement: "Not explicitly stated; client aims to make joining local workshops easy.",
    targetUsers: ["Workshop attendees", "Workshop hosts (implied by Airbnb analogy)"],
    confirmedFacts: ["Focuses on local workshops.", "Client prioritizes easy onboarding."],
    aiAssumptionsAndSuggestions: [
      "SUGGESTION (not confirmed): Start with a responsive web MVP before native mobile apps.",
      "ASSUMPTION: Workshop hosts need a basic submission or management flow.",
    ],
    confirmedScope: ["Local workshop listing/discovery concept"],
    outOfScopeOrDeferred: ["Undefined viral mechanics until clarified"],
    constraints: {
      timeline: null,
      budget: null,
      technical: [],
    },
    openRisks: ["High ambiguity across platform, payments, and AI scope."],
  },
  deliverablesChecklist: [
    {
      id: "DEL-1",
      title: "Workshop Discovery & Listing Flow",
      phase: "Phase 1 - Discovery MVP",
      basis: "confirmed_requirement",
      description: "Core browsing experience for local workshops.",
      acceptanceCriteria: ["Users can browse available local workshops"],
      linkedRequirementIds: ["REQ-C1"],
    },
    {
      id: "DEL-2",
      title: "AI Recommendation Prototype",
      phase: "Phase 2 - Enhancements",
      basis: "ai_suggestion_pending_confirmation",
      description: "Provisional AI matching pending client confirmation of AI use case.",
      acceptanceCriteria: ["Client approves exact AI feature before build"],
      linkedRequirementIds: ["REQ-U1"],
    },
  ],
  toolkitRecommendations: [
    {
      category: "Full-Stack Web & Database",
      recommendedTool: "Next.js + Supabase",
      reason: "Rapid MVP iteration with built-in Postgres and auth suited for a lean budget.",
      fitBasedOnQuotes: ["platform like Airbnb for local workshops", "startup budget"],
      alternatives: [
        {
          name: "React + Express + PostgreSQL",
          whenToChoose: "If the team prefers a separate REST API backend.",
        },
      ],
    },
  ],
};

/**
 * 2. INCOMPLETE CLIENT REQUEST: clear idea fragment, missing critical operational details.
 */
export const INCOMPLETE_REQUEST_INPUT: AnalyzeBriefInput = {
  rawRequest:
    "Please build an internal inventory tracker where warehouse staff scan barcodes to update stock counts in real time.",
};

export const INCOMPLETE_MODEL_RESPONSE: ModelBriefAnalysis = {
  requirements: {
    confirmed: [
      {
        id: "REQ-C1",
        title: "Barcode Scanning for Stock Updates",
        description: "Warehouse staff scan barcodes to update inventory counts.",
        category: "functional",
        priority: "high",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "warehouse staff scan barcodes to update stock counts",
            contextNote: "Explicit core workflow.",
          },
        ],
      },
      {
        id: "REQ-C2",
        title: "Real-Time Stock Synchronization",
        description: "Stock count updates must reflect in real time.",
        category: "non_functional",
        priority: "high",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "update stock counts in real time",
            contextNote: "Explicit real-time requirement.",
          },
        ],
      },
    ],
    unclear: [],
  },
  missingInformation: [
    {
      id: "MISS-1",
      topic: "Scanner Hardware vs. Phone Camera",
      category: "technical",
      impact: "blocker",
      whyItMatters: "Dedicated Bluetooth/Zebra scanners require different integration than smartphone camera scanning.",
    },
    {
      id: "MISS-2",
      topic: "ERP / Existing Database Integration",
      category: "technical",
      impact: "high",
      whyItMatters: "Unclear if this replaces spreadsheets or syncs with an existing ERP.",
    },
    {
      id: "MISS-3",
      topic: "Timeline and Budget",
      category: "timeline",
      impact: "high",
      whyItMatters: "No delivery deadline or budget constraints were provided.",
    },
    {
      id: "MISS-4",
      topic: "Role Permissions & Audit Logs",
      category: "compliance",
      impact: "medium",
      whyItMatters: "Unknown whether managers need approval or audit history for stock adjustments.",
    },
  ],
  vaguenessFlags: [],
  contradictions: [],
  clarificationQuestions: [
    {
      id: "Q-1",
      question: "Will warehouse staff scan using smartphone/tablet cameras or dedicated handheld barcode scanners?",
      targetAudience: "client",
      priority: "must_ask",
      linkedToIds: ["MISS-1"],
      whyAsking: "Determines mobile web vs. native hardware SDK requirements.",
    },
    {
      id: "Q-2",
      question: "Does the tracker need to sync with an existing ERP or accounting system?",
      targetAudience: "technical_lead",
      priority: "should_ask",
      linkedToIds: ["MISS-2"],
      whyAsking: "Affects API and data sync architecture.",
    },
  ],
  projectBrief: {
    title: "Internal Real-Time Warehouse Barcode Inventory Tracker",
    executiveSummary: "Internal tool enabling warehouse staff to scan item barcodes and update inventory counts in real time.",
    problemStatement: "Warehouse staff need fast, real-time stock count updates via barcode scanning.",
    targetUsers: ["Warehouse staff (explicit)"],
    confirmedFacts: [
      "System is for internal use.",
      "Warehouse staff scan barcodes to update stock counts in real time.",
    ],
    aiAssumptionsAndSuggestions: [
      "SUGGESTION (not confirmed): Include low-stock alert thresholds and adjustment audit logs.",
    ],
    confirmedScope: ["Barcode scan input", "Real-time inventory count updates"],
    outOfScopeOrDeferred: ["ERP integration pending confirmation"],
    constraints: {
      timeline: null,
      budget: null,
      technical: ["Real-time updates"],
    },
    openRisks: ["Hardware compatibility unknown."],
  },
  deliverablesChecklist: [
    {
      id: "DEL-1",
      title: "Barcode Scan & Stock Adjustment Module",
      phase: "Phase 1 - Core",
      basis: "confirmed_requirement",
      description: "Scan interface that updates item quantities.",
      acceptanceCriteria: ["Scanning a valid barcode updates stock immediately"],
      linkedRequirementIds: ["REQ-C1", "REQ-C2"],
    },
  ],
  toolkitRecommendations: [
    {
      category: "Real-Time Backend & Database",
      recommendedTool: "Supabase Realtime + PostgreSQL",
      reason: "Provides ACID stock transactions alongside real-time WebSocket subscriptions.",
      fitBasedOnQuotes: ["update stock counts in real time"],
      alternatives: [
        {
          name: "Node.js + Socket.IO + PostgreSQL",
          whenToChoose: "If self-hosting on internal company infrastructure.",
        },
      ],
    },
  ],
};

/**
 * 3. CONTRADICTORY CLIENT REQUEST: contains both a genuine logical contradiction and a potential technical conflict.
 */
export const CONTRADICTORY_REQUEST_INPUT: AnalyzeBriefInput = {
  rawRequest:
    "Build a field inspection app that must work 100% offline with zero network calls allowed for security, while also streaming live multiplayer video and real-time cloud supervisor dashboards. Also keep no user login screen, yet save each inspector's private inspection history.",
};

export const CONTRADICTORY_MODEL_RESPONSE: ModelBriefAnalysis = {
  requirements: {
    confirmed: [
      {
        id: "REQ-C1",
        title: "Offline Field Inspection Capability",
        description: "Inspectors must be able to perform inspections offline.",
        category: "technical",
        priority: "high",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "work 100% offline",
            contextNote: "Explicit offline requirement.",
          },
        ],
      },
    ],
    unclear: [
      {
        id: "REQ-U1",
        title: "Private Inspector History without Login",
        description: "Save private per-inspector history while removing the login screen.",
        ambiguityReason: "Unclear how private per-user records are isolated without authentication.",
        assumptionRisk: "Device-level profiles or SSO/biometric unlock might be acceptable alternatives.",
        evidence: [
          {
            quote: "no user login screen, yet save each inspector's private inspection history",
            contextNote: "Requires clarification on identity mechanism.",
          },
        ],
        relatedQuestionIds: ["Q-2"],
      },
    ],
  },
  missingInformation: [
    {
      id: "MISS-1",
      topic: "Security & Sync Boundary",
      category: "compliance",
      impact: "blocker",
      whyItMatters: "Must clarify whether air-gapped offline is strict or deferred sync is permitted.",
    },
  ],
  vaguenessFlags: [],
  contradictions: [
    {
      id: "CON-1",
      conflictType: "logical_contradiction",
      summary: "Zero network calls allowed vs. live video streaming and real-time cloud dashboards",
      severity: "critical",
      statementA: {
        quote: "work 100% offline with zero network calls allowed for security",
        interpretation: "Prohibits any outbound or inbound network communication.",
      },
      statementB: {
        quote: "streaming live multiplayer video and real-time cloud supervisor dashboards",
        interpretation: "Continuously requires active internet/network connectivity.",
      },
      resolutionNeeded: "Clarify whether inspections run offline with delayed sync, or if live streaming requires network access.",
    },
    {
      id: "CON-2",
      conflictType: "potential_conflict",
      summary: "No login screen vs. private per-inspector history",
      severity: "moderate",
      statementA: {
        quote: "no user login screen",
        interpretation: "Wants zero manual username/password login friction.",
      },
      statementB: {
        quote: "save each inspector's private inspection history",
        interpretation: "Requires separating records by individual inspector.",
      },
      resolutionNeeded: "Confirm if device MDM identity, PIN/biometrics, or silent SSO resolves the UX tension.",
    },
  ],
  clarificationQuestions: [
    {
      id: "Q-1",
      question: "Is the app truly air-gapped (zero network calls ever), or should inspections cache offline and sync when back online?",
      targetAudience: "client",
      priority: "must_ask",
      linkedToIds: ["CON-1", "MISS-1"],
      whyAsking: "Live video and zero network calls are mutually exclusive.",
    },
    {
      id: "Q-2",
      question: "Would device biometric unlock or managed SSO satisfy 'no login screen' while keeping inspector history private?",
      targetAudience: "client",
      priority: "must_ask",
      linkedToIds: ["CON-2", "REQ-U1"],
      whyAsking: "Resolves how private data is tied to each inspector.",
    },
  ],
  projectBrief: {
    title: "Field Inspection App (Conflict Resolution Required)",
    executiveSummary: "Field inspection application containing conflicting network/security and authentication constraints that must be resolved before implementation.",
    problemStatement: "Inspectors need field inspection recording with unresolved connectivity and identity rules.",
    targetUsers: ["Field inspectors", "Supervisors"],
    confirmedFacts: ["App must support field inspections."],
    aiAssumptionsAndSuggestions: [
      "SUGGESTION (not confirmed): Adopt offline-first local storage with encrypted background sync once security policy is clarified.",
    ],
    confirmedScope: [],
    outOfScopeOrDeferred: ["Live multiplayer video pending resolution of zero-network rule"],
    constraints: {
      timeline: null,
      budget: null,
      technical: ["Conflicting offline vs. real-time cloud requirements"],
    },
    openRisks: ["Cannot design network or auth architecture until CON-1 and CON-2 are resolved."],
  },
  deliverablesChecklist: [
    {
      id: "DEL-1",
      title: "Architecture Sign-off on Offline vs. Sync Policy",
      phase: "Phase 0 - Alignment",
      basis: "ai_suggestion_pending_confirmation",
      description: "Resolve the network and authentication conflicts before sprint 1.",
      acceptanceCriteria: ["Written sign-off on connectivity and identity rules"],
      linkedRequirementIds: ["CON-1", "CON-2"],
    },
  ],
  toolkitRecommendations: [
    {
      category: "Offline-First Storage",
      recommendedTool: "SQLite (via Expo SQLite / WatermelonDB)",
      reason: "Enables reliable local inspection storage when offline.",
      fitBasedOnQuotes: ["work 100% offline"],
      alternatives: [
        {
          name: "IndexedDB (Dexie.js)",
          whenToChoose: "If delivered as a Progressive Web App.",
        },
      ],
    },
  ],
};

/**
 * 4. CLEAR CLIENT REQUEST: specific users, platform, features, timeline, budget, and constraints.
 */
export const CLEAR_REQUEST_INPUT: AnalyzeBriefInput = {
  rawRequest:
    "We need a responsive web portal for our 3 clinics built with React and PostgreSQL. Patients must log in via email magic link, book 30-minute appointments, and receive automated email reminders 24 hours before their visit. Clinics need an admin calendar view to cancel or reschedule slots. Must follow HIPAA-aligned encryption at rest and in transit. Target launch is 10 weeks from today with a fixed budget of $25,000.",
  projectContext: {
    domain: "Healthcare Clinic Scheduling",
    clientName: "Sunrise Clinics",
    requesterRole: "Operations Director",
  },
};

export const CLEAR_MODEL_RESPONSE: ModelBriefAnalysis = {
  requirements: {
    confirmed: [
      {
        id: "REQ-C1",
        title: "Responsive Web Portal for 3 Clinics",
        description: "Multi-clinic responsive web application supporting 3 clinic locations.",
        category: "technical",
        priority: "high",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "responsive web portal for our 3 clinics built with React and PostgreSQL",
            contextNote: "Explicit platform, multi-clinic scope, and tech stack.",
          },
        ],
      },
      {
        id: "REQ-C2",
        title: "Patient Magic-Link Authentication & 30-Minute Booking",
        description: "Patients sign in with email magic links and book 30-minute appointments.",
        category: "functional",
        priority: "high",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "Patients must log in via email magic link, book 30-minute appointments",
            contextNote: "Explicit auth and booking flow.",
          },
        ],
      },
      {
        id: "REQ-C3",
        title: "24-Hour Automated Email Reminders",
        description: "Automated email reminder sent 24 hours prior to visit.",
        category: "functional",
        priority: "medium",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "receive automated email reminders 24 hours before their visit",
            contextNote: "Explicit notification rule and timing.",
          },
        ],
      },
      {
        id: "REQ-C4",
        title: "Clinic Admin Calendar Management",
        description: "Admin calendar view allowing clinics to cancel or reschedule appointments.",
        category: "functional",
        priority: "high",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "Clinics need an admin calendar view to cancel or reschedule slots",
            contextNote: "Explicit admin workflow.",
          },
        ],
      },
      {
        id: "REQ-C5",
        title: "HIPAA-Aligned Encryption",
        description: "Encryption at rest and in transit aligned with HIPAA practices.",
        category: "compliance",
        priority: "high",
        isExplicitlyStated: true,
        evidence: [
          {
            quote: "HIPAA-aligned encryption at rest and in transit",
            contextNote: "Explicit security/compliance constraint.",
          },
        ],
      },
    ],
    unclear: [],
  },
  missingInformation: [
    {
      id: "MISS-1",
      topic: "Clinic Operating Hours & Provider Count",
      category: "functional",
      impact: "low",
      whyItMatters: "Needed to seed initial slot availability rules.",
    },
  ],
  vaguenessFlags: [],
  contradictions: [],
  clarificationQuestions: [
    {
      id: "Q-1",
      question: "Do all 3 clinics share the same operating hours, or does each clinic set independent schedules?",
      targetAudience: "client",
      priority: "nice_to_have",
      linkedToIds: ["MISS-1"],
      whyAsking: "Helps configure slot generation defaults.",
    },
  ],
  projectBrief: {
    title: "Sunrise Clinics Patient Appointment & Admin Scheduling Portal",
    executiveSummary: "A HIPAA-aligned React + PostgreSQL responsive web portal enabling patients across 3 clinics to book 30-minute appointments via magic-link login, receive 24-hour email reminders, and let clinic admins manage cancellations/rescheduling within 10 weeks and a $25,000 budget.",
    problemStatement: "Provide a unified online booking and clinic calendar portal across 3 clinic locations.",
    targetUsers: ["Patients", "Clinic Administrators"],
    confirmedFacts: [
      "3 clinic locations on a responsive web portal.",
      "Tech stack preference: React and PostgreSQL.",
      "Magic-link patient login and 30-minute appointment slots.",
      "24-hour automated email reminders.",
      "HIPAA-aligned encryption at rest and in transit.",
      "10-week timeline and $25,000 fixed budget.",
    ],
    aiAssumptionsAndSuggestions: [
      "SUGGESTION (not confirmed): Sign a Business Associate Agreement (BAA) with cloud and email providers for full HIPAA compliance.",
    ],
    confirmedScope: [
      "Patient magic-link auth",
      "30-minute appointment booking",
      "24-hour email reminders",
      "Admin calendar cancel/reschedule",
    ],
    outOfScopeOrDeferred: ["EHR integration (not requested)"],
    constraints: {
      timeline: "10 weeks from today",
      budget: "$25,000 fixed budget",
      technical: ["React", "PostgreSQL", "HIPAA-aligned encryption at rest and in transit"],
    },
    openRisks: ["Ensure selected email/hosting vendor offers a BAA if storing PHI."],
  },
  deliverablesChecklist: [
    {
      id: "DEL-1",
      title: "Magic-Link Auth & Encrypted PostgreSQL Schema",
      phase: "Phase 1 - Foundation",
      basis: "confirmed_requirement",
      description: "Passwordless patient login and encrypted database setup.",
      acceptanceCriteria: ["Patients authenticate via email link", "TLS + AES-256 at-rest encryption enabled"],
      linkedRequirementIds: ["REQ-C1", "REQ-C2", "REQ-C5"],
    },
    {
      id: "DEL-2",
      title: "30-Minute Slot Booking & 24h Reminder Worker",
      phase: "Phase 2 - Booking & Notifications",
      basis: "confirmed_requirement",
      description: "Patient booking flow and scheduled 24-hour email reminder job.",
      acceptanceCriteria: ["Booking prevents double-booking", "Reminder sends 24h pre-visit"],
      linkedRequirementIds: ["REQ-C2", "REQ-C3"],
    },
    {
      id: "DEL-3",
      title: "Clinic Admin Calendar View",
      phase: "Phase 3 - Admin Portal",
      basis: "confirmed_requirement",
      description: "Calendar view for cancelling and rescheduling clinic slots.",
      acceptanceCriteria: ["Admins can cancel or reschedule any booked slot"],
      linkedRequirementIds: ["REQ-C4"],
    },
  ],
  toolkitRecommendations: [
    {
      category: "Frontend & Backend Stack",
      recommendedTool: "React + Node.js/Express + PostgreSQL",
      reason: "Directly matches client-specified React and PostgreSQL requirements.",
      fitBasedOnQuotes: ["built with React and PostgreSQL"],
      alternatives: [
        {
          name: "Next.js + PostgreSQL",
          whenToChoose: "If unified SSR/API deployment in one repo is preferred.",
        },
      ],
    },
    {
      category: "HIPAA-Ready Email & Hosting",
      recommendedTool: "AWS (RDS Postgres + SES with BAA) or Paubox",
      reason: "Supports encryption at rest/in transit and BAA coverage for healthcare reminders.",
      fitBasedOnQuotes: ["HIPAA-aligned encryption at rest and in transit", "automated email reminders"],
      alternatives: [
        {
          name: "Render / Railway + Postmark",
          whenToChoose: "Only if no Protected Health Information (PHI) is included in reminder emails.",
        },
      ],
    },
  ],
};
