export type AgentId =
  | 'document-verification'
  | 'inventory-reminder'
  | 'claim-verification'
  | 'machine-lifecycle'
  | 'customer-success';

export type AgentEventType = 'thought' | 'tool_call' | 'tool_result' | 'final' | 'error';

export interface AgentEvent<TResult = unknown> {
  type: AgentEventType;
  title: string;
  detail: string;
  timestamp: string;
  durationMs: number;
  result?: TResult;
  mode?: 'live' | 'demo';
}

export interface AgentCatalogItem {
  id: AgentId;
  name: string;
  shortName: string;
  oneLiner: string;
  description: string;
  accentBg: string;
  accentText: string;
  kpis: {
    timeSaved: string;
    accuracy: string;
    costAvoided: string;
  };
}

export const AGENT_CATALOG: AgentCatalogItem[] = [
  {
    id: 'document-verification',
    name: 'Document Verification Agent',
    shortName: 'Doc Verify',
    oneLiner: 'KYC & invoice compliance with tampering detection',
    description:
      'Reads uploaded KYC IDs and vendor invoices multimodally, validates PAN/GST formats, cross-checks identity consistency, and flags tampering signals.',
    accentBg: 'bg-[#6BA8A0]/15',
    accentText: 'text-[#4A857D]',
    kpis: {
      timeSaved: '12 mins / doc',
      accuracy: '99.1% field check',
      costAvoided: '₹4.2L fraud block',
    },
  },
  {
    id: 'inventory-reminder',
    name: 'Inventory Stock Reminder',
    shortName: 'Inventory',
    oneLiner: 'Multi-warehouse stockout alerts & supplier drafts',
    description:
      'Monitors 25+ SKUs across regional hubs, forecasts days-of-cover against supplier lead times, and prepares ready-to-send email & WhatsApp POs.',
    accentBg: 'bg-[#8FB8DE]/20',
    accentText: 'text-[#3F6E9A]',
    kpis: {
      timeSaved: '45 mins / cycle',
      accuracy: '99.4% forecast',
      costAvoided: '₹1.8L stockout risk',
    },
  },
  {
    id: 'claim-verification',
    name: 'Claim Verification Agent',
    shortName: 'Claim Audit',
    oneLiner: 'Policy rule audit, duplicate check & fraud scoring',
    description:
      'Evaluates insurance claims against policy validity, sub-limits, and duplicate history to deliver an explainable adjuster sign-off brief.',
    accentBg: 'bg-[#F2C6A0]/25',
    accentText: 'text-[#8F5A2B]',
    kpis: {
      timeSaved: '28 mins / claim',
      accuracy: '98.7% rule audit',
      costAvoided: '₹6.5L leakage',
    },
  },
  {
    id: 'machine-lifecycle',
    name: 'Machine Lifecycle Agent',
    shortName: 'Asset Health',
    oneLiner: 'Predictive vibration telemetry & 90-day maintenance',
    description:
      'Detects sensor anomalies across vibration and temperature logs, estimates remaining useful life, and models repair vs. replacement ROI.',
    accentBg: 'bg-[#7FC8A9]/20',
    accentText: 'text-[#3A7D60]',
    kpis: {
      timeSaved: '3.5 hrs / audit',
      accuracy: '96.8% RUL model',
      costAvoided: '₹9.4L downtime',
    },
  },
  {
    id: 'customer-success',
    name: 'Customer Success Bot',
    shortName: 'Success AI',
    oneLiner: 'Grounded support + live churn risk & CSM actions',
    description:
      'Resolves enterprise inquiries from internal docs while continuously updating account sentiment, churn risk, and next-best-action for CSMs.',
    accentBg: 'bg-[#8FB8DE]/20',
    accentText: 'text-[#3F6E9A]',
    kpis: {
      timeSaved: '18 mins / ticket',
      accuracy: '97.9% KB grounded',
      costAvoided: '₹14.0L ARR saved',
    },
  },
];

// Result types matching server Zod outputs
export interface InventoryAlertItem {
  sku: string;
  item: string;
  warehouse: string;
  qty: number;
  reorderLevel: number;
  daysOfStock: number;
  leadTimeDays: number;
  urgency: 'Critical' | 'Warning' | 'Healthy';
  suggestedReorderQty: number;
  estimatedCostInr: number;
  supplier: string;
  rationale: string;
}

export interface SupplierDraft {
  supplier: string;
  supplierEmail: string;
  supplierPhone: string;
  itemCount: number;
  totalOrderValueInr: number;
  urgencyLevel: 'Critical' | 'Warning';
  emailSubject: string;
  emailBody: string;
  whatsappMessage: string;
}

export interface InventoryResult {
  summary: {
    totalSkusAnalyzed: number;
    criticalCount: number;
    warningCount: number;
    healthyCount: number;
    totalReorderValueInr: number;
    executiveSummary: string;
  };
  alerts: InventoryAlertItem[];
  supplierDrafts: SupplierDraft[];
  businessImpact: string;
}

export interface DocumentFieldResult {
  field: string;
  extractedValue: string;
  status: 'Valid' | 'Warning' | 'Mismatch';
  reason: string;
}

export interface DocumentResult {
  verdict: 'Verified' | 'Needs Review' | 'Rejected';
  overallConfidence: number;
  documentType: string;
  holderOrVendor: string;
  summary: string;
  fields: DocumentFieldResult[];
  tamperingSignals: Array<{
    signal: string;
    severity: 'None' | 'Low' | 'High';
    detail: string;
  }>;
  businessImpact: string;
}

export interface ClaimResult {
  decision: 'Approve' | 'Escalate' | 'Reject';
  fraudRiskScore: number;
  approvedAmountInr: number;
  claimedAmountInr: number;
  policyNumber: string;
  auditTrail: Array<{
    rule: string;
    outcome: 'Passed' | 'Flagged' | 'Failed';
    detail: string;
  }>;
  adjusterBrief: string;
  businessImpact: string;
}

export interface MachineLifecycleResult {
  machineId: string;
  machineName: string;
  healthScore: number;
  remainingUsefulLifeDays: number;
  status: 'Healthy' | 'Watch' | 'Critical';
  summary: string;
  anomalyTimeline: Array<{
    date: string;
    vibrationMmS: number;
    temperatureC: number;
    anomalyFlag: boolean;
    note: string;
  }>;
  repairVsReplace: {
    repairCostInr: number;
    replaceCostInr: number;
    recommendedOption: 'Repair' | 'Replace' | 'Preventive Service';
    roiHorizonMonths: number;
    rationale: string;
  };
  maintenanceCalendar: Array<{
    dayOffset: number;
    scheduledDate: string;
    task: string;
    priority: 'Routine' | 'Preventive' | 'Urgent';
    estimatedDowntimeHrs: number;
  }>;
  businessImpact: string;
}

export interface CustomerSuccessResult {
  reply: string;
  kbSourcesUsed: string[];
  accountHealth: {
    sentiment: 'Positive' | 'Neutral' | 'Frustrated' | 'At-Risk';
    sentimentScore: number;
    churnRiskScore: number;
    churnRiskLabel: 'Low' | 'Elevated' | 'High';
    escalationCreated: boolean;
    escalationTicketId?: string;
    recommendedCsmAction: string;
    reasoning: string;
  };
  businessImpact: string;
}
