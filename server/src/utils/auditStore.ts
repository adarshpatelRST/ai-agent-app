import type { AgentEvent, AgentId } from '../types/agent.js';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  applicationContext: string;
  agentId: AgentId;
  agentName: string;
  mode: 'live' | 'demo';
  operationSummary: string;
  verdictSummary: string;
  businessImpact: string;
  durationMs: number;
  toolsUsed: string[];
  steps: AgentEvent[];
}

const INITIAL_STORY_LOGS: AuditLogEntry[] = [
  {
    id: 'RUN-1003',
    timestamp: new Date(Date.now() - 28 * 60 * 1000).toISOString(),
    actorName: 'Ananya Sharma',
    applicationContext: 'Enterprise Operations Portal',
    agentId: 'inventory-reminder',
    agentName: 'Inventory Stock Reminder',
    mode: 'demo',
    operationSummary: 'Multi-hub replenishment scan across 25 SKUs (3 warehouses)',
    verdictSummary: '9 Critical · 5 Warning · 6 Supplier PO Drafts',
    businessImpact: 'Prevented an estimated ₹5.2L operational stockout across 9 critical lines.',
    durationMs: 2480,
    toolsUsed: ['calculateDaysOfStock', 'findBelowThreshold', 'prioritizeByUrgency', 'draftSupplierMessage'],
    steps: [
      {
        type: 'thought',
        title: 'Demo Mode active',
        detail: 'Executing Inventory Stock Reminder deterministic verification pipeline.',
        timestamp: new Date(Date.now() - 28 * 60 * 1000).toISOString(),
        durationMs: 120,
      },
      {
        type: 'tool_call',
        title: 'Running Calculate Days Of Stock',
        detail: 'Computing stock runway across 25 SKUs (All Warehouses)',
        timestamp: new Date(Date.now() - 28 * 60 * 1000 + 400).toISOString(),
        durationMs: 420,
      },
      {
        type: 'tool_result',
        title: 'Calculate Days Of Stock verified',
        detail: 'Calculated days-of-cover for 25 active SKUs.',
        timestamp: new Date(Date.now() - 28 * 60 * 1000 + 800).toISOString(),
        durationMs: 145,
      },
      {
        type: 'tool_call',
        title: 'Running Prioritize By Urgency',
        detail: 'Ranking Critical vs. Warning SKUs and calculating 21-day safety buffer quantities.',
        timestamp: new Date(Date.now() - 28 * 60 * 1000 + 1400).toISOString(),
        durationMs: 350,
      },
      {
        type: 'tool_result',
        title: 'Prioritize By Urgency verified',
        detail: 'Ranked 9 Critical, 5 Warning, 11 Healthy SKUs.',
        timestamp: new Date(Date.now() - 28 * 60 * 1000 + 1850).toISOString(),
        durationMs: 135,
      },
      {
        type: 'final',
        title: 'Inventory Stock Reminder complete',
        detail: 'Prioritized replenishment plan and supplier outreach drafts ready.',
        timestamp: new Date(Date.now() - 28 * 60 * 1000 + 2480).toISOString(),
        durationMs: 2480,
      },
    ],
  },
  {
    id: 'RUN-1002',
    timestamp: new Date(Date.now() - 52 * 60 * 1000).toISOString(),
    actorName: 'Rohan Desai',
    applicationContext: 'Accounts Payable Intake',
    agentId: 'document-verification',
    agentName: 'Document Verification Agent',
    mode: 'live',
    operationSummary: 'Verified Supplier Capital Equipment Invoice (KIA/2026/1192)',
    verdictSummary: 'Rejected (18% confidence)',
    businessImpact: 'Blocked ₹6.45L altered invoice payout prior to ERP approval.',
    durationMs: 3120,
    toolsUsed: ['extractFields', 'validateFormat', 'crossCheckFields', 'checkTamperingSignals'],
    steps: [
      {
        type: 'thought',
        title: 'Analyzing task & planning tool strategy',
        detail: 'Evaluating input with gemini-3-flash-preview and selecting diagnostic tools.',
        timestamp: new Date(Date.now() - 52 * 60 * 1000).toISOString(),
        durationMs: 0,
      },
      {
        type: 'tool_call',
        title: 'Running Validate Format',
        detail: 'Pan Number: AAKFK9032Z · Gstin: 99AAKFK9032M1Z8 · Invoice Date: 2027-02-30',
        timestamp: new Date(Date.now() - 52 * 60 * 1000 + 950).toISOString(),
        durationMs: 950,
      },
      {
        type: 'tool_result',
        title: 'Validate Format verified',
        detail: 'Invalid state code (99) in GSTIN and non-existent calendar date 2027-02-30.',
        timestamp: new Date(Date.now() - 52 * 60 * 1000 + 1060).toISOString(),
        durationMs: 110,
      },
      {
        type: 'tool_call',
        title: 'Running Check Tampering Signals',
        detail: 'Inspecting producer metadata and GST arithmetic.',
        timestamp: new Date(Date.now() - 52 * 60 * 1000 + 1800).toISOString(),
        durationMs: 740,
      },
      {
        type: 'tool_result',
        title: 'Check Tampering Signals verified',
        detail: 'Photoshop CC 2024 signature detected; missing authorized signatory.',
        timestamp: new Date(Date.now() - 52 * 60 * 1000 + 1950).toISOString(),
        durationMs: 150,
      },
      {
        type: 'final',
        title: 'Document Verification Agent complete',
        detail: 'Verdict: Rejected (18% confidence)',
        timestamp: new Date(Date.now() - 52 * 60 * 1000 + 3120).toISOString(),
        durationMs: 3120,
      },
    ],
  },
  {
    id: 'RUN-1001',
    timestamp: new Date(Date.now() - 95 * 60 * 1000).toISOString(),
    actorName: 'Ananya Sharma',
    applicationContext: 'Enterprise Operations Portal',
    agentId: 'customer-success',
    agentName: 'Customer Success Bot',
    mode: 'demo',
    operationSummary: 'Evaluated renewal risk message from Apex Retail Conglomerate',
    verdictSummary: 'At-Risk · Churn Risk 85/100 · P1 Ticket Created',
    businessImpact: 'Triggered instant P1 recovery workflow protecting ₹42.0L strategic ARR.',
    durationMs: 2150,
    toolsUsed: ['getAccountData', 'searchKnowledgeBase', 'analyzeSentiment', 'calculateChurnRisk', 'createEscalationTicket', 'suggestNextBestAction'],
    steps: [
      {
        type: 'tool_call',
        title: 'Running Analyze Sentiment',
        detail: 'Evaluating customer tone, urgency, and escalation signals',
        timestamp: new Date(Date.now() - 95 * 60 * 1000 + 600).toISOString(),
        durationMs: 300,
      },
      {
        type: 'tool_result',
        title: 'Analyze Sentiment verified',
        detail: 'Sentiment: At-Risk (18/100) · Cues: Renewal jeopardy, Competitor evaluation',
        timestamp: new Date(Date.now() - 95 * 60 * 1000 + 900).toISOString(),
        durationMs: 80,
      },
      {
        type: 'final',
        title: 'Customer Success response ready',
        detail: 'Churn Risk: 85/100 (High)',
        timestamp: new Date(Date.now() - 95 * 60 * 1000 + 2150).toISOString(),
        durationMs: 2150,
      },
    ],
  },
];

// Temporary in-memory store (zero database persistence)
let auditLogs: AuditLogEntry[] = [...INITIAL_STORY_LOGS];
let runCounter = 1004;

export function addAuditLog(entry: Omit<AuditLogEntry, 'id'>): AuditLogEntry {
  const created: AuditLogEntry = {
    id: `RUN-${runCounter++}`,
    ...entry,
  };
  auditLogs = [created, ...auditLogs].slice(0, 100);
  return created;
}

export function getAuditLogs(): AuditLogEntry[] {
  return auditLogs;
}

export function resetAuditLogs(): AuditLogEntry[] {
  auditLogs = [...INITIAL_STORY_LOGS];
  runCounter = 1004;
  return auditLogs;
}
