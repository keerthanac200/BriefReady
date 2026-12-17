import type { SampleConversation } from '@/types/chatCleaner';

/**
 * Sample unstructured client conversations used solely to populate the Chat Cleaner
 * input textarea for UI testing. They do not simulate or hardcode AI extraction output.
 */
export const SAMPLE_CONVERSATIONS: SampleConversation[] = [
  {
    id: 'whatsapp-clinic',
    label: 'WhatsApp Thread · Dental Clinic Portal',
    sourceFormat: 'whatsapp',
    description: 'Noisy WhatsApp messages mixed with greetings, scheduling chatter, and real scope.',
    text: `[10:14 AM] Dr. Mehta: Hey!! Good morning, sorry was stuck with a root canal patient lol
[10:15 AM] Dr. Mehta: Anyway, remember we talked about revamping our clinic website?
[10:16 AM] Freelancer: Morning Doctor! Yes, ready whenever you want to share the details.
[10:17 AM] Dr. Mehta: Cool so patients should be able to book appointments online without calling reception.
[10:17 AM] Dr. Mehta: Also my nephew designed a logo in Canva, ignore the old blue one.
[10:18 AM] Dr. Mehta: Wait, lunch break in 10 mins so typing fast - we need SMS/WhatsApp reminders before visits, plus a page showing our 4 doctors and treatments.
[10:19 AM] Dr. Mehta: Ideally launch before Diwali rush (Oct 20) if possible!
[10:20 AM] Dr. Mehta: Budget wise we cannot cross Rs. 85,000 total and it has to run smoothly on cheap Android phones because most patients book from mobile.
[10:21 AM] Dr. Mehta: Oh also please don't use WordPress, our old WP site got hacked twice last year. Need an admin dashboard where reception can reschedule slots.`,
  },
  {
    id: 'email-logistics',
    label: 'Email Chain · B2B Logistics Dashboard',
    sourceFormat: 'email',
    description: 'Forwarded multi-stakeholder email thread with constraints and expectations.',
    text: `From: Priya Nair <priya@swiftfreight.in>
Subject: Re: Re: Fwd: Fleet Tracker UI Revamp - quick thoughts

Hi team, looping you in from our internal thread below. Ignore the Q2 offsite dinner notes at the bottom!

We need a live shipment tracking portal for our top 40 enterprise clients. Key deliverables we expect are:
1) Responsive web app with role-based login for client ops managers and internal dispatchers
2) Live map view + CSV export of monthly delivery SLA reports
3) Automated email alerts whenever a truck is delayed > 2 hours

Must integrate with our existing REST webhook feed (no changes to legacy ERP allowed). We have a board demo on May 15 so Phase 1 clickable prototype is needed in 2 weeks, full MVP by May 10. Expect weekly Friday Loom demos and clean handoff docs.

--
From: Rohan (Ops)
Hey Priya, also reminder to order snacks for Friday's townhall! Also ask the vendor if they can match our dark navy palette.`,
  },
];
