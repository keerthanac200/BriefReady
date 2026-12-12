import type { AnalysisResult, SampleRequest } from '@/types/brief';

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: 'saas-portal',
    label: 'B2B SaaS Client Portal',
    industry: 'B2B SaaS',
    summary: 'Customer login, milestone tracking, invoice downloads, and account messaging with a 6-week launch target.',
    estimatedScope: '6 weeks · ~$12k',
    text: 'Hi team, we need a B2B client portal where our customers can log in, view project milestones, download invoices, and message their account manager. We want it live in 6 weeks with clean modern branding (navy and white). Budget is around $12k, though we are unsure whether we need full Stripe subscription billing in v1 or just PDF invoice uploads first. Also it should feel super fast and scale easily if we onboard enterprise clients later.',
  },
  {
    id: 'ai-support',
    label: 'AI Support Copilot',
    industry: 'AI Operations',
    summary: 'Ticket summarization, doc-grounded reply drafts, Slack bug alerts, and weekly metrics for 15 agents.',
    estimatedScope: '15 agents · Internal',
    text: 'We want an internal support dashboard that summarizes incoming customer tickets and drafts replies from our help docs. Needs instant Slack alerts for urgent bugs, role-based access for 15 agents, and exportable weekly metrics. Not sure yet which LLM provider or CRM integration to prioritize, and we need enterprise-grade security on a startup timeline.',
  },
  {
    id: 'ecommerce-mvp',
    label: 'Coffee Subscription MVP',
    industry: 'E-Commerce',
    summary: 'Custom roast frequency, pause/resume subscriptions, gift card redemption, and warehouse inventory sync.',
    estimatedScope: 'Mobile-first · Flexible',
    text: 'Looking to rebuild our specialty coffee subscription storefront. Customers should customize roast frequency, pause subscriptions, and redeem gift cards. Need fast mobile checkout and real-time inventory sync with our warehouse, timeline flexible, and we want seamless migration from our old spreadsheets without disrupting existing subscribers.',
  },
];

const PRESET_ANALYSES: Record<string, Omit<AnalysisResult, 'id' | 'analyzedAt' | 'originalRequest'>> = {
  'saas-portal': {
    sourceLabel: 'B2B SaaS Client Portal',
    confidenceScore: 84,
    isMockPreview: true,
    confirmedRequirements: [
      {
        id: 'conf-1',
        title: 'Authenticated Customer Portal',
        description: 'Customers must be able to securely log in to access a dedicated account workspace.',
        tag: 'Authentication',
        supportingQuote: 'customers can log in',
      },
      {
        id: 'conf-2',
        title: 'Project Milestone Visibility',
        description: 'Client-facing view displaying project phases, statuses, and key delivery dates.',
        tag: 'Core Feature',
        supportingQuote: 'view project milestones',
      },
      {
        id: 'conf-3',
        title: 'Invoice Download Access',
        description: 'Clients can view and download billing invoices directly from their portal.',
        tag: 'Billing UX',
        supportingQuote: 'download invoices',
      },
      {
        id: 'conf-4',
        title: 'Account Manager Messaging',
        description: 'Built-in communication thread between client users and their assigned account manager.',
        tag: 'Communication',
        supportingQuote: 'message their account manager',
      },
      {
        id: 'conf-5',
        title: 'Navy & White Brand System',
        description: 'Clean modern UI aligned with the client’s navy and white visual identity.',
        tag: 'Design',
        supportingQuote: 'clean modern branding (navy and white)',
      },
    ],
    unclearRequirements: [
      {
        id: 'unc-1',
        title: 'Billing Scope: Stripe vs. Manual PDF Invoices',
        description: 'Client is undecided between automated Stripe subscription billing or simple admin-uploaded PDF invoices for v1.',
        tag: 'Scope Decision',
        supportingQuote: 'unsure whether we need full Stripe subscription billing in v1 or just PDF invoice uploads first',
        reason: 'Directly impacts backend payment webhooks, PCI compliance, and 1–2 weeks of engineering effort.',
      },
      {
        id: 'unc-2',
        title: 'Enterprise Scalability & Multi-Tenancy Expectations',
        description: 'Mentions onboarding enterprise clients later without defining SSO, audit logs, or custom roles.',
        tag: 'Non-Functional',
        supportingQuote: 'scale easily if we onboard enterprise clients later',
        reason: '"Scale easily" could mean 50 accounts or enterprise SSO + SOC2 controls.',
      },
      {
        id: 'unc-3',
        title: 'Real-Time vs. Asynchronous Messaging',
        description: 'Messaging expectation is unspecified (live WebSocket chat vs. email-notified comment threads).',
        tag: 'Communication',
        supportingQuote: 'message their account manager',
        reason: 'Async comment threads fit a 6-week MVP far better than full real-time chat.',
      },
    ],
    missingInformation: [
      {
        id: 'miss-1',
        title: 'Admin / Account Manager Portal Workflows',
        description: 'No mention of how internal staff create milestones, upload invoices, or manage client accounts.',
        tag: 'Admin Ops',
        impact: 'high',
      },
      {
        id: 'miss-2',
        title: 'Authentication Method & Invite Flow',
        description: 'Missing details on magic links, email/password, or whether clients self-register vs. invite-only.',
        tag: 'Security',
        impact: 'high',
      },
      {
        id: 'miss-3',
        title: 'Notification Channels & Email Provider',
        description: 'Unclear if new messages or invoice uploads should trigger email or Slack notifications.',
        tag: 'Integrations',
        impact: 'medium',
      },
      {
        id: 'miss-4',
        title: 'Hosting Ownership & Existing Tech Preferences',
        description: 'No target cloud platform, domain setup, or existing CRM/accounting source of truth mentioned.',
        tag: 'Infrastructure',
        impact: 'low',
      },
    ],
    highlights: [
      {
        id: 'hl-1',
        quote: 'customers can log in, view project milestones, download invoices, and message their account manager',
        category: 'confirmed',
        label: 'Confirmed Core Scope',
        note: 'Defines the 4 primary client-facing modules for v1.',
      },
      {
        id: 'hl-2',
        quote: 'live in 6 weeks',
        category: 'contradiction',
        label: 'Tight Timeline Constraint',
        note: '6 weeks is achievable for PDF invoices + async threads, risky with full Stripe billing + enterprise features.',
      },
      {
        id: 'hl-3',
        quote: 'unsure whether we need full Stripe subscription billing in v1 or just PDF invoice uploads first',
        category: 'unclear',
        label: 'Open Architecture Decision',
        note: 'Must lock down before sprint 1 estimation.',
      },
      {
        id: 'hl-4',
        quote: 'super fast and scale easily if we onboard enterprise clients later',
        category: 'unclear',
        label: 'Vague Performance & Scale Phrase',
        note: 'Requires concrete targets (concurrency, SSO, tenant isolation).',
      },
    ],
    vaguenessIndicators: [
      {
        id: 'vag-1',
        type: 'contradiction',
        phrase: 'live in 6 weeks ... $12k ... full Stripe subscription billing ... enterprise clients',
        explanation: 'Combining a 6-week / $12k budget with full subscription billing, real-time messaging, and enterprise readiness creates scope-timeline tension.',
        severity: 'high',
        recommendation: 'Recommend shipping v1 with PDF invoice downloads and async threads, deferring Stripe self-serve billing to v1.1.',
      },
      {
        id: 'vag-2',
        type: 'vagueness',
        phrase: 'feel super fast and scale easily',
        explanation: 'Subjective non-functional requirement without measurable latency, user count, or SLA targets.',
        severity: 'medium',
        recommendation: 'Define p95 page load (<1.5s) and initial tenant capacity (e.g., 100 client organizations).',
      },
    ],
    deliverables: [
      {
        id: 'del-1',
        title: 'Discovery & Scope Lock (PDF Invoices vs. Stripe v1)',
        phase: 'Discovery',
        completed: true,
        effort: '3 days',
      },
      {
        id: 'del-2',
        title: 'Navy & White Design System + Portal Wireframes',
        phase: 'Design',
        completed: true,
        effort: '5 days',
      },
      {
        id: 'del-3',
        title: 'Client Authentication & Role-Based Workspace Access',
        phase: 'Engineering',
        completed: false,
        effort: '1 week',
      },
      {
        id: 'del-4',
        title: 'Milestone Tracker & Account Manager Message Thread',
        phase: 'Engineering',
        completed: false,
        effort: '2 weeks',
      },
      {
        id: 'del-5',
        title: 'Invoice Vault (Upload, Preview & PDF Download)',
        phase: 'Engineering',
        completed: false,
        effort: '1 week',
      },
      {
        id: 'del-6',
        title: 'QA Testing, Staging Review & Production Launch',
        phase: 'QA & Launch',
        completed: false,
        effort: '4 days',
      },
    ],
    clarificationQuestions: [
      {
        id: 'q-1',
        question: 'For v1 launch within 6 weeks, can we start with admin-uploaded PDF invoices and defer automated Stripe subscription billing to Phase 2?',
        priority: 'high',
        topic: 'Billing Scope',
        rationale: 'Protects the 6-week deadline and $12k budget while still letting clients download invoices.',
        resolved: false,
      },
      {
        id: 'q-2',
        question: 'Does client–account manager messaging need real-time live chat, or is an asynchronous message thread with email notifications sufficient?',
        priority: 'high',
        topic: 'Messaging UX',
        rationale: 'Async threads reduce infrastructure complexity and create a cleaner audit trail.',
        resolved: false,
      },
      {
        id: 'q-3',
        question: 'How should internal account managers update milestones and upload invoices—via a lightweight admin view inside this portal or an existing tool?',
        priority: 'medium',
        topic: 'Admin Workflow',
        rationale: 'Determines whether an internal admin dashboard must be built in v1.',
        resolved: false,
      },
      {
        id: 'q-4',
        question: 'What specific enterprise requirements do you anticipate later (e.g., SAML SSO, custom permissions, or dedicated data export)?',
        priority: 'low',
        topic: 'Future Scale',
        rationale: 'Lets us design the database tenant schema cleanly now without overbuilding v1.',
        resolved: false,
      },
    ],
    techRecommendations: [
      {
        id: 'tech-1',
        layer: 'Frontend',
        tool: 'React + TypeScript + Tailwind CSS',
        reason: 'Fast iteration for clean navy/white SaaS interfaces with strong component reusability and type safety.',
        alternatives: ['Next.js App Router', 'Vue 3 + Nuxt'],
      },
      {
        id: 'tech-2',
        layer: 'Backend & Auth',
        tool: 'Supabase (Postgres + Row-Level Security)',
        reason: 'Built-in invite/magic-link auth, tenant isolation via RLS, and PDF storage—ideal for a 6-week MVP.',
        alternatives: ['Node.js + Prisma + Clerk', 'Firebase'],
      },
      {
        id: 'tech-3',
        layer: 'Billing (Optional Phase 2)',
        tool: 'Stripe Customer Portal & Webhooks',
        reason: 'Drop-in hosted invoice history and subscription upgrades once automated billing is approved.',
        alternatives: ['Paddle', 'Lemon Squeezy'],
      },
      {
        id: 'tech-4',
        layer: 'Notifications',
        tool: 'Resend + React Email',
        reason: 'Clean transactional alerts when an account manager posts a milestone update or invoice.',
        alternatives: ['Postmark', 'SendGrid'],
      },
    ],
    brief: {
      projectTitle: 'B2B Client Portal — Discovery & v1 Project Brief',
      executiveSummary:
        'Build a clean, navy-and-white B2B client portal enabling customers to securely log in, track project milestones, download invoices, and message their account manager within a 6-week launch window and ~$12k target budget.',
      scopeOverview:
        'v1 focuses on four core client experiences: (1) invite-only client authentication, (2) project milestone timeline visibility, (3) downloadable invoice archive, and (4) asynchronous client–account manager messaging backed by email notifications.',
      timelineAndBudget:
        'Target delivery: 6 weeks from scope sign-off | Indicative budget: ~$12,000. To protect timeline and budget, automated Stripe subscription billing and enterprise SSO are recommended as Phase 2 extensions after validating v1 adoption.',
      nextSteps:
        '1. Confirm PDF invoice upload vs. Stripe billing for v1.\n2. Align on async messaging + internal admin workflow.\n3. Finalize visual brand assets and kick off Week 1 wireframes.',
    },
  },

  'ai-support': {
    sourceLabel: 'AI Support Copilot',
    confidenceScore: 79,
    isMockPreview: true,
    confirmedRequirements: [
      {
        id: 'conf-1',
        title: 'AI Ticket Summarization',
        description: 'Automatically condense incoming customer support tickets into quick-read summaries.',
        tag: 'AI Workflow',
        supportingQuote: 'summarizes incoming customer tickets',
      },
      {
        id: 'conf-2',
        title: 'Knowledge-Grounded Reply Drafting',
        description: 'Generate draft agent responses retrieved from existing help documentation.',
        tag: 'RAG / Docs',
        supportingQuote: 'drafts replies from our help docs',
      },
      {
        id: 'conf-3',
        title: 'Urgent Bug Slack Alerts',
        description: 'Trigger automated Slack notifications when tickets indicate urgent bugs.',
        tag: 'Integrations',
        supportingQuote: 'instant Slack alerts for urgent bugs',
      },
      {
        id: 'conf-4',
        title: 'Role-Based Access for 15 Agents',
        description: 'Permission controls separating support agents, leads, and admins across a 15-seat team.',
        tag: 'Security',
        supportingQuote: 'role-based access for 15 agents',
      },
      {
        id: 'conf-5',
        title: 'Exportable Weekly Metrics',
        description: 'Weekly performance analytics (volume, response time, bug escalations) with CSV/report export.',
        tag: 'Analytics',
        supportingQuote: 'exportable weekly metrics',
      },
    ],
    unclearRequirements: [
      {
        id: 'unc-1',
        title: 'Primary CRM / Helpdesk Integration',
        description: 'CRM/ticketing source (Zendesk, Intercom, Freshdesk, or email inbox) has not been chosen.',
        tag: 'Integrations',
        supportingQuote: 'Not sure yet which LLM provider or CRM integration to prioritize',
        reason: 'Webhook schemas, ticket sync, and reply posting depend on the CRM chosen first.',
      },
      {
        id: 'unc-2',
        title: 'LLM Provider & Data Residency Policy',
        description: 'Undecided between hosted API models (Claude / OpenAI) or VPC-isolated inference.',
        tag: 'AI Architecture',
        supportingQuote: 'which LLM provider',
        reason: 'Affects latency, zero-data-retention guarantees, and monthly token cost.',
      },
    ],
    missingInformation: [
      {
        id: 'miss-1',
        title: 'Help Docs Format & Update Cadence',
        description: 'No details on where help docs live (Notion, Zendesk Guide, Markdown) or how often they change.',
        tag: 'Data Source',
        impact: 'high',
      },
      {
        id: 'miss-2',
        title: 'Definition of "Urgent Bug" Escalation Rules',
        description: 'Missing severity criteria or confidence threshold for firing Slack alerts.',
        tag: 'Workflow Logic',
        impact: 'high',
      },
      {
        id: 'miss-3',
        title: 'Enterprise Security Compliance Checklist',
        description: 'Unclear whether "enterprise-grade security" requires SOC2, PII redaction, or SSO.',
        tag: 'Compliance',
        impact: 'medium',
      },
    ],
    highlights: [
      {
        id: 'hl-1',
        quote: 'summarizes incoming customer tickets and drafts replies from our help docs',
        category: 'confirmed',
        label: 'Core AI Pipeline',
        note: 'Clear summarization + retrieval-augmented drafting workflow.',
      },
      {
        id: 'hl-2',
        quote: 'instant Slack alerts for urgent bugs, role-based access for 15 agents, and exportable weekly metrics',
        category: 'confirmed',
        label: 'Operational Requirements',
        note: 'Concrete team size (15 agents) and output formats.',
      },
      {
        id: 'hl-3',
        quote: 'Not sure yet which LLM provider or CRM integration to prioritize',
        category: 'unclear',
        label: 'Unselected Core Dependencies',
        note: 'Need at least 1 launch CRM target before backend ingestion design.',
      },
      {
        id: 'hl-4',
        quote: 'enterprise-grade security on a startup timeline',
        category: 'contradiction',
        label: 'Timeline vs. Compliance Tension',
        note: 'Full enterprise security reviews conflict with rapid startup shipping unless scoped carefully.',
      },
    ],
    vaguenessIndicators: [
      {
        id: 'vag-1',
        type: 'contradiction',
        phrase: 'enterprise-grade security on a startup timeline',
        explanation: 'Enterprise compliance (SOC2, SSO, audit trails, PII scrubbing) typically expands MVP timelines.',
        severity: 'high',
        recommendation: 'Start with RBAC, encrypted tokens, and zero-retention LLM APIs for v1; add SAML SSO in Phase 2.',
      },
      {
        id: 'vag-2',
        type: 'vagueness',
        phrase: 'urgent bugs',
        explanation: 'Urgency classification criteria are undefined and could create noisy Slack alert fatigue.',
        severity: 'medium',
        recommendation: 'Define explicit severity tags (e.g., outage, billing failure, data loss) with human override.',
      },
    ],
    deliverables: [
      {
        id: 'del-1',
        title: 'CRM & Help Docs Ingestion Mapping',
        phase: 'Discovery',
        completed: true,
        effort: '3 days',
      },
      {
        id: 'del-2',
        title: 'Agent Triage Dashboard & Draft Review UI',
        phase: 'Design',
        completed: false,
        effort: '1 week',
      },
      {
        id: 'del-3',
        title: 'Ticket Summarization + Help-Doc RAG Pipeline',
        phase: 'Engineering',
        completed: false,
        effort: '2 weeks',
      },
      {
        id: 'del-4',
        title: 'Urgent Bug Classifier & Slack Webhook Alerts',
        phase: 'Engineering',
        completed: false,
        effort: '4 days',
      },
      {
        id: 'del-5',
        title: 'RBAC (15 Agents) + Weekly CSV Metrics Export',
        phase: 'Engineering',
        completed: false,
        effort: '1 week',
      },
    ],
    clarificationQuestions: [
      {
        id: 'q-1',
        question: 'Which ticketing/CRM platform holds your live customer tickets today (e.g., Zendesk, Intercom, HubSpot, or shared Gmail)?',
        priority: 'high',
        topic: 'CRM Integration',
        rationale: 'We should build one rock-solid CRM connector first rather than abstracting multiple systems in v1.',
        resolved: false,
      },
      {
        id: 'q-2',
        question: 'Where are your help docs hosted, and should agents always approve AI drafts before sending?',
        priority: 'high',
        topic: 'Human-in-the-Loop',
        rationale: 'Confirming draft-only approval prevents hallucinated replies from reaching customers.',
        resolved: false,
      },
      {
        id: 'q-3',
        question: 'Which security controls are mandatory for launch (e.g., PII redaction, SSO, or zero-data-retention AI agreements)?',
        priority: 'medium',
        topic: 'Security',
        rationale: 'Shapes LLM vendor selection and infrastructure boundaries.',
        resolved: false,
      },
    ],
    techRecommendations: [
      {
        id: 'tech-1',
        layer: 'LLM & Drafting',
        tool: 'Anthropic Claude API (Zero-Data-Retention)',
        reason: 'Strong instruction following for grounded support drafts and clean citation formatting.',
        alternatives: ['OpenAI GPT-4o', 'Azure OpenAI'],
      },
      {
        id: 'tech-2',
        layer: 'Vector Knowledge Base',
        tool: 'PostgreSQL + pgvector',
        reason: 'Keeps relational ticket data, RBAC, and help-doc embeddings in one unified database.',
        alternatives: ['Pinecone', 'Qdrant'],
      },
      {
        id: 'tech-3',
        layer: 'Alerting & Automation',
        tool: 'Slack Incoming Webhooks / Block Kit',
        reason: 'Rich interactive alerts allowing engineers to acknowledge or mute urgent bug tickets directly in Slack.',
        alternatives: ['PagerDuty', 'Microsoft Teams'],
      },
    ],
    brief: {
      projectTitle: 'Internal AI Support Copilot — Scoping & Architecture Brief',
      executiveSummary:
        'An internal support intelligence workspace for 15 agents that summarizes incoming customer tickets, drafts help-doc-grounded replies for human review, routes urgent bug alerts to Slack, and exports weekly KPI reports.',
      scopeOverview:
        'v1 delivers single-CRM ticket ingestion, RAG-powered draft generation with source citations, 3-tier RBAC (Agent / Lead / Admin), Slack bug escalation alerts, and downloadable weekly CSV summaries.',
      timelineAndBudget:
        'Estimated 5–6 weeks for a focused single-CRM + single-LLM MVP. Enterprise SSO and multi-CRM connectors are staged for Phase 2.',
      nextSteps:
        '1. Select primary CRM and help-doc source.\n2. Confirm PII/data-retention rules for LLM calls.\n3. Define urgent-bug Slack routing rules.',
    },
  },

  'ecommerce-mvp': {
    sourceLabel: 'Coffee Subscription MVP',
    confidenceScore: 76,
    isMockPreview: true,
    confirmedRequirements: [
      {
        id: 'conf-1',
        title: 'Custom Roast Frequency Subscriptions',
        description: 'Subscribers can configure delivery intervals (weekly, bi-weekly, monthly) and roast preferences.',
        tag: 'Subscriptions',
        supportingQuote: 'customize roast frequency',
      },
      {
        id: 'conf-2',
        title: 'Self-Serve Subscription Pause',
        description: 'Customers can pause and resume recurring coffee deliveries directly from their account.',
        tag: 'Retention UX',
        supportingQuote: 'pause subscriptions',
      },
      {
        id: 'conf-3',
        title: 'Gift Card Redemption',
        description: 'Support applying gift card balances during checkout and subscription setup.',
        tag: 'Payments',
        supportingQuote: 'redeem gift cards',
      },
      {
        id: 'conf-4',
        title: 'Mobile-Optimized Fast Checkout',
        description: 'Streamlined mobile checkout experience supporting modern wallets.',
        tag: 'Conversion',
        supportingQuote: 'fast mobile checkout',
      },
      {
        id: 'conf-5',
        title: 'Warehouse Inventory Synchronization',
        description: 'Real-time stock sync between storefront SKUs and warehouse fulfillment quantities.',
        tag: 'Operations',
        supportingQuote: 'real-time inventory sync with our warehouse',
      },
    ],
    unclearRequirements: [
      {
        id: 'unc-1',
        title: 'Warehouse System & Sync API Availability',
        description: 'Uncertain whether the warehouse uses a modern WMS with webhooks/APIs or manual spreadsheet exports.',
        tag: 'Integrations',
        supportingQuote: 'real-time inventory sync with our warehouse',
        reason: 'Real-time sync is impossible if the warehouse lacks an API or barcode feed.',
      },
      {
        id: 'unc-2',
        title: 'Existing Subscriber Data Migration',
        description: 'Needs seamless migration from spreadsheets without losing active billing cycles or tokens.',
        tag: 'Data Migration',
        supportingQuote: 'seamless migration from our old spreadsheets without disrupting existing subscribers',
        reason: 'Payment tokens cannot simply be imported from spreadsheets without customer re-auth or gateway token migration.',
      },
    ],
    missingInformation: [
      {
        id: 'miss-1',
        title: 'Target Launch Window & Budget Range',
        description: 'Timeline is marked "flexible" with no budget guardrails or seasonal launch goal.',
        tag: 'Project Controls',
        impact: 'high',
      },
      {
        id: 'miss-2',
        title: 'Shipping Carrier & Tax Rules',
        description: 'Missing shipping zones, fulfillment cutoffs, and local tax calculation requirements.',
        tag: 'Commerce Ops',
        impact: 'medium',
      },
      {
        id: 'miss-3',
        title: 'Subscription Skip / Swap Behavior',
        description: 'Unclear if pausing also requires skipping a single order or swapping coffee blends mid-cycle.',
        tag: 'Subscriptions',
        impact: 'low',
      },
    ],
    highlights: [
      {
        id: 'hl-1',
        quote: 'customize roast frequency, pause subscriptions, and redeem gift cards',
        category: 'confirmed',
        label: 'Confirmed Subscriber Actions',
        note: 'Core storefront subscription lifecycle features.',
      },
      {
        id: 'hl-2',
        quote: 'real-time inventory sync with our warehouse',
        category: 'unclear',
        label: 'Integration Dependency',
        note: 'Depends on warehouse WMS API capability.',
      },
      {
        id: 'hl-3',
        quote: 'timeline flexible',
        category: 'unclear',
        label: 'Open Schedule',
        note: 'Helpful flexibility, but needs target milestone dates.',
      },
      {
        id: 'hl-4',
        quote: 'seamless migration from our old spreadsheets without disrupting existing subscribers',
        category: 'contradiction',
        label: 'Migration Friction Risk',
        note: 'Spreadsheet records lack tokenized payment methods, meaning existing subscribers may need a one-time card confirmation link.',
      },
    ],
    vaguenessIndicators: [
      {
        id: 'vag-1',
        type: 'contradiction',
        phrase: 'seamless migration from our old spreadsheets without disrupting existing subscribers',
        explanation: 'Spreadsheets cannot hold raw PCI payment tokens; transitioning subscribers usually requires either gateway token export or a frictionless re-verification email.',
        severity: 'high',
        recommendation: 'Audit how existing subscribers currently pay (Stripe/Square/manual) and plan a staged invite migration.',
      },
      {
        id: 'vag-2',
        type: 'vagueness',
        phrase: 'timeline flexible',
        explanation: 'Without a target date or budget band, engineering scope and platform choices (Shopify vs. custom) remain open-ended.',
        severity: 'low',
        recommendation: 'Establish an 8-week target MVP milestone and clarify budget.',
      },
    ],
    deliverables: [
      {
        id: 'del-1',
        title: 'Warehouse WMS & Subscriber Payment Audit',
        phase: 'Discovery',
        completed: true,
        effort: '4 days',
      },
      {
        id: 'del-2',
        title: 'Mobile-First Storefront & Subscription Builder UI',
        phase: 'Design',
        completed: false,
        effort: '1.5 weeks',
      },
      {
        id: 'del-3',
        title: 'Subscription Engine (Frequency, Pause & Gift Cards)',
        phase: 'Engineering',
        completed: false,
        effort: '2.5 weeks',
      },
      {
        id: 'del-4',
        title: 'Warehouse Inventory Webhook Sync & Subscriber Migration',
        phase: 'Engineering',
        completed: false,
        effort: '1.5 weeks',
      },
      {
        id: 'del-5',
        title: 'Mobile Checkout QA (Apple Pay / Google Pay) & Launch',
        phase: 'QA & Launch',
        completed: false,
        effort: '5 days',
      },
    ],
    clarificationQuestions: [
      {
        id: 'q-1',
        question: 'What software does your warehouse currently use to track coffee inventory, and does it expose an API or webhooks?',
        priority: 'high',
        topic: 'Warehouse Sync',
        rationale: 'Determines whether inventory sync can be real-time or scheduled CSV/webhook batches.',
        resolved: false,
      },
      {
        id: 'q-2',
        question: 'How are existing spreadsheet subscribers currently billed today (e.g., Stripe, Square, PayPal, or manual invoicing)?',
        priority: 'high',
        topic: 'Subscriber Migration',
        rationale: 'Critical to avoid billing interruption during migration.',
        resolved: false,
      },
      {
        id: 'q-3',
        question: 'Do gift cards need to apply toward recurring subscription renewals or only the initial checkout?',
        priority: 'medium',
        topic: 'Gift Cards',
        rationale: 'Changes credit-ledger vs. one-time coupon implementation.',
        resolved: false,
      },
    ],
    techRecommendations: [
      {
        id: 'tech-1',
        layer: 'Storefront Frontend',
        tool: 'Next.js / React + Tailwind CSS',
        reason: 'High-speed mobile storefront rendering with customizable subscription cadence controls.',
        alternatives: ['Shopify Hydrogen', 'Remix'],
      },
      {
        id: 'tech-2',
        layer: 'Payments & Subscriptions',
        tool: 'Stripe Billing + Payment Element (Apple/Google Pay)',
        reason: 'Native pause/resume subscription states, fast mobile wallets, and promotion/gift-credit balances.',
        alternatives: ['Shopify + Recharge', 'Paddle'],
      },
      {
        id: 'tech-3',
        layer: 'Inventory Sync',
        tool: 'Event-Driven Webhooks + Background Queue',
        reason: 'Prevents overselling roasted inventory during checkout spikes and retries failed warehouse updates safely.',
        alternatives: ['Shopify Inventory API', 'Scheduled Sync Cron'],
      },
    ],
    brief: {
      projectTitle: 'Specialty Coffee Subscription Storefront — MVP Brief',
      executiveSummary:
        'A mobile-first specialty coffee subscription storefront allowing customers to customize roast cadence, pause subscriptions, and redeem gift cards, backed by reliable warehouse inventory sync and smooth subscriber migration.',
      scopeOverview:
        'Core capabilities include interactive roast-frequency selection, self-serve pause/resume portal, gift card checkout, express mobile wallets, and automated inventory synchronization.',
      timelineAndBudget:
        'Timeline is flexible; recommended 7–8 week phased rollout starting with warehouse & billing audit to ensure zero disruption to existing spreadsheet-tracked subscribers.',
      nextSteps:
        '1. Inspect warehouse software & current subscriber billing method.\n2. Confirm gift card renewal behavior.\n3. Approve mobile storefront UX wireframes.',
    },
  },
};

/**
 * Generates structured mock analysis for custom user-entered requests so that
 * any arbitrary client message pasted during testing renders a coherent,
 * text-grounded preview without hardcoding unrelated sample copy.
 */
export function buildMockAnalysis(rawRequest: string, sampleId: string | null): AnalysisResult {
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (sampleId && PRESET_ANALYSES[sampleId]) {
    const preset = PRESET_ANALYSES[sampleId];
    return {
      ...preset,
      id: `analysis-${Date.now()}`,
      analyzedAt: now,
      originalRequest: rawRequest,
    };
  }

  // Split custom text into sentences for realistic quote-grounded fallback preview
  const sentences = rawRequest
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10);

  const firstSentence = sentences[0] ?? rawRequest.trim().slice(0, 140);
  const secondSentence = sentences[1] ?? '';

  return {
    id: `analysis-${Date.now()}`,
    sourceLabel: 'Custom Client Request',
    analyzedAt: now,
    confidenceScore: Math.min(88, Math.max(62, 58 + sentences.length * 6)),
    originalRequest: rawRequest,
    isMockPreview: true,
    confirmedRequirements: [
      {
        id: 'custom-conf-1',
        title: 'Primary Client Objective Captured',
        description: firstSentence,
        tag: 'Core Scope',
        supportingQuote: firstSentence.slice(0, 90),
      },
      ...(secondSentence
        ? [
            {
              id: 'custom-conf-2',
              title: 'Secondary Functional Expectation',
              description: secondSentence,
              tag: 'Feature Requirement',
              supportingQuote: secondSentence.slice(0, 90),
            },
          ]
        : []),
    ],
    unclearRequirements: [
      {
        id: 'custom-unc-1',
        title: 'Success Metrics & User Role Boundaries',
        description:
          'The request outlines high-level goals but does not yet specify user roles, edge cases, or acceptance criteria.',
        tag: 'Clarification Needed',
        reason: 'Defining user roles and v1 boundaries prevents mid-sprint scope creep.',
      },
      {
        id: 'custom-unc-2',
        title: 'Integration & Data Ownership Details',
        description:
          'Third-party services, existing data imports, or external API dependencies need explicit confirmation.',
        tag: 'Architecture',
        reason: 'External integrations are often the primary driver of timeline variance.',
      },
    ],
    missingInformation: [
      {
        id: 'custom-miss-1',
        title: 'Target Launch Date & Budget Range',
        description: 'No firm deadline, phased release preference, or budget ceiling was detected.',
        tag: 'Planning',
        impact: 'high',
      },
      {
        id: 'custom-miss-2',
        title: 'Authentication, Security & Compliance Needs',
        description: 'Access control rules, user invite flows, and compliance constraints are unspecified.',
        tag: 'Security',
        impact: 'high',
      },
      {
        id: 'custom-miss-3',
        title: 'Admin & Content Management Expectations',
        description: 'Unclear who manages records, settings, or reporting after launch.',
        tag: 'Operations',
        impact: 'medium',
      },
    ],
    highlights: [
      {
        id: 'custom-hl-1',
        quote: firstSentence,
        category: 'confirmed',
        label: 'Primary Goal Statement',
        note: 'Extracted as the anchor requirement from the client message.',
      },
      ...(secondSentence
        ? [
            {
              id: 'custom-hl-2',
              quote: secondSentence,
              category: 'unclear' as const,
              label: 'Requires Scope Breakdown',
              note: 'Needs concrete acceptance criteria and priority ranking.',
            },
          ]
        : []),
    ],
    vaguenessIndicators: [
      {
        id: 'custom-vag-1',
        type: 'vagueness',
        phrase: secondSentence ? secondSentence.slice(0, 75) : firstSentence.slice(0, 75),
        explanation:
          'High-level narrative request leaves technical constraints, non-functional targets, and v1 vs. v2 boundaries open.',
        severity: 'medium',
        recommendation:
          'Run a 15-minute discovery check using the clarification questions below before committing to estimates.',
      },
    ],
    deliverables: [
      {
        id: 'custom-del-1',
        title: 'Requirement Discovery & Scope Sign-Off',
        phase: 'Discovery',
        completed: true,
        effort: '2–3 days',
      },
      {
        id: 'custom-del-2',
        title: 'UX Wireframes & Interactive Prototype',
        phase: 'Design',
        completed: false,
        effort: '1 week',
      },
      {
        id: 'custom-del-3',
        title: 'Core Frontend & API Integration',
        phase: 'Engineering',
        completed: false,
        effort: '2–3 weeks',
      },
      {
        id: 'custom-del-4',
        title: 'End-to-End QA, Acceptance & Launch',
        phase: 'QA & Launch',
        completed: false,
        effort: '4 days',
      },
    ],
    clarificationQuestions: [
      {
        id: 'custom-q-1',
        question: 'What are the top 3 must-have capabilities for your initial launch vs. nice-to-haves for Phase 2?',
        priority: 'high',
        topic: 'MVP Prioritization',
        rationale: 'Keeps initial delivery focused and predictable.',
        resolved: false,
      },
      {
        id: 'custom-q-2',
        question: 'Do you have a target launch date, budget range, or existing tools/APIs we must integrate with?',
        priority: 'high',
        topic: 'Timeline & Integrations',
        rationale: 'Directly informs architecture and stack decisions.',
        resolved: false,
      },
      {
        id: 'custom-q-3',
        question: 'Which user roles will interact with the system, and what permissions does each role need?',
        priority: 'medium',
        topic: 'Access Control',
        rationale: 'Clarifies auth and dashboard complexity early.',
        resolved: false,
      },
    ],
    techRecommendations: [
      {
        id: 'custom-tech-1',
        layer: 'Frontend',
        tool: 'React + TypeScript + Tailwind CSS',
        reason: 'Rapid, maintainable UI delivery with clean responsive design tokens.',
        alternatives: ['Next.js', 'Remix'],
      },
      {
        id: 'custom-tech-2',
        layer: 'Backend & Database',
        tool: 'Node.js / FastAPI + PostgreSQL',
        reason: 'Reliable relational modeling with clean REST/JSON contracts for AI workflows.',
        alternatives: ['Supabase', 'Firebase'],
      },
      {
        id: 'custom-tech-3',
        layer: 'Hosting & CI',
        tool: 'Vercel (Frontend) + Railway / Render (API)',
        reason: 'Zero-config preview deployments ideal for fast hackathon and MVP iteration.',
        alternatives: ['Cloudflare Pages', 'Fly.io'],
      },
    ],
    brief: {
      projectTitle: 'Custom Project Discovery & Execution Brief',
      executiveSummary: `Initial structured project plan synthesized from the client request: "${firstSentence}"`,
      scopeOverview:
        'Deliver a focused v1 centered on the primary user workflow, backed by clear role permissions, tested integrations, and measurable acceptance criteria.',
      timelineAndBudget:
        'Timeline and budget are pending confirmation via the clarification questions above. Recommended 4–6 week phased MVP delivery.',
      nextSteps:
        '1. Review confirmed vs. missing items with the client.\n2. Resolve high-priority clarification questions.\n3. Lock v1 deliverables checklist and start sprint 1.',
    },
  };
}
