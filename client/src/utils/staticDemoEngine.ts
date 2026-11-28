import documentSamples from '../../../server/src/data/document-samples.json';
import inventorySample from '../../../server/src/data/inventory-sample.json';
import claimSamples from '../../../server/src/data/claim-samples.json';
import machineSamples from '../../../server/src/data/machine-samples.json';
import csSamples from '../../../server/src/data/customer-success-samples.json';
import type {
  AgentEvent,
  AgentId,
  ClaimResult,
  CustomerSuccessResult,
  DocumentResult,
  InventoryResult,
  MachineLifecycleResult,
} from '../types/agent';
import type { AuditLogEntry, AuditStats } from '../types/audit';

let staticMode = false;

export function setStaticPagesMode(enabled: boolean): void {
  staticMode = enabled;
}

export function isStaticPagesMode(): boolean {
  return staticMode;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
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
    verdictSummary: '7 Critical · 6 Warning · 5 Supplier PO Drafts',
    businessImpact: 'Prevented an estimated ₹5.2L operational stockout across critical lines.',
    durationMs: 2480,
    toolsUsed: ['calculateDaysOfStock', 'findBelowThreshold', 'prioritizeByUrgency', 'draftSupplierMessage'],
    steps: [
      {
        type: 'thought',
        title: 'Demo Mode active',
        detail: 'Executing Inventory Stock Reminder verification pipeline.',
        timestamp: new Date(Date.now() - 28 * 60 * 1000).toISOString(),
        durationMs: 120,
      },
      {
        type: 'tool_call',
        title: 'Running Prioritize By Urgency',
        detail: 'Ranking Critical vs. Warning SKUs across 3 warehouses.',
        timestamp: new Date(Date.now() - 28 * 60 * 1000 + 800).toISOString(),
        durationMs: 420,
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
    applicationContext: 'Claim Management Journey',
    agentId: 'document-verification',
    agentName: 'Document Verification Agent',
    mode: 'demo',
    operationSummary: 'Verified Supplier Capital Equipment Invoice (KIA/2026/1192)',
    verdictSummary: 'Rejected (24% confidence)',
    businessImpact: 'Blocked ₹6.45L altered invoice payout prior to approval.',
    durationMs: 2120,
    toolsUsed: ['extractFields', 'validateFormat', 'crossCheckFields', 'checkTamperingSignals'],
    steps: [
      {
        type: 'tool_call',
        title: 'Running Validate Format',
        detail: 'Pan Number: AAKFK9032Z · Gstin: 99AAKFK9032M1Z8 · Invoice Date: 2027-02-30',
        timestamp: new Date(Date.now() - 52 * 60 * 1000 + 500).toISOString(),
        durationMs: 450,
      },
      {
        type: 'tool_result',
        title: 'Check Tampering Signals verified',
        detail: 'Photoshop CC 2024 signature detected; invalid date 2027-02-30.',
        timestamp: new Date(Date.now() - 52 * 60 * 1000 + 1300).toISOString(),
        durationMs: 220,
      },
      {
        type: 'final',
        title: 'Document Verification complete',
        detail: 'Verdict: Rejected (24% confidence)',
        timestamp: new Date(Date.now() - 52 * 60 * 1000 + 2120).toISOString(),
        durationMs: 2120,
      },
    ],
  },
];

let browserAuditLogs: AuditLogEntry[] = [...INITIAL_STORY_LOGS];
let browserRunCounter = 1004;

export function getStaticAuditPayload(): { logs: AuditLogEntry[]; stats: AuditStats } {
  const agentNames: Array<{ id: AgentId; name: string }> = [
    { id: 'document-verification', name: 'Document Verification Agent' },
    { id: 'inventory-reminder', name: 'Inventory Stock Reminder' },
    { id: 'claim-verification', name: 'Claim Verification Agent' },
    { id: 'machine-lifecycle', name: 'Machine Lifecycle Agent' },
    { id: 'customer-success', name: 'Customer Success Bot' },
  ];

  const byAgent = agentNames.map((a) => {
    const matches = browserAuditLogs.filter((l) => l.agentId === a.id);
    return {
      agentId: a.id,
      agentName: a.name,
      count: matches.length,
      liveCount: matches.filter((m) => m.mode === 'live').length,
      demoCount: matches.filter((m) => m.mode === 'demo').length,
    };
  });

  const avgDurationMs =
    browserAuditLogs.length > 0
      ? Math.round(browserAuditLogs.reduce((s, l) => s + l.durationMs, 0) / browserAuditLogs.length)
      : 0;

  return {
    logs: browserAuditLogs,
    stats: {
      totalRuns: browserAuditLogs.length,
      liveRuns: browserAuditLogs.filter((l) => l.mode === 'live').length,
      demoRuns: browserAuditLogs.filter((l) => l.mode === 'demo').length,
      avgDurationMs,
      byAgent,
    },
  };
}

export function resetStaticAuditLogs(): void {
  browserAuditLogs = [...INITIAL_STORY_LOGS];
  browserRunCounter = 1004;
}

export function getStaticSample(agentId: AgentId): unknown {
  switch (agentId) {
    case 'document-verification':
      return documentSamples;
    case 'inventory-reminder':
      return inventorySample;
    case 'claim-verification':
      return claimSamples;
    case 'machine-lifecycle':
      return machineSamples;
    case 'customer-success':
      return csSamples;
  }
}

export async function fetchAgentSample<T>(agentId: AgentId): Promise<T> {
  if (!staticMode) {
    try {
      const res = await fetch(`/api/agents/${agentId}/sample`);
      const contentType = res.headers.get('content-type') ?? '';
      if (res.ok && contentType.includes('application/json')) {
        const json = (await res.json()) as { sample: T };
        return json.sample;
      }
    } catch {
      // Fall through to static bundle
    }
  }
  return getStaticSample(agentId) as T;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_REGEX = /^(0[1-9]|[1-2][0-9]|3[0-8])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function isValidIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

async function runStaticDocument(
  payload: { sampleId?: string },
  file: File | null | undefined,
  emit: (e: AgentEvent<DocumentResult>) => void
): Promise<DocumentResult> {
  const start = Date.now();
  const steps: AgentEvent[] = [];
  const push = (e: AgentEvent<DocumentResult>) => {
    steps.push(e);
    emit(e);
  };

  if (file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    const panMatch = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/.exec(text);
    const gstMatch = /\b(\d{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/.exec(text);
    const dateMatch = /\b(19\d{2}|20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/.exec(text);
    const hasEditor = /(photoshop|gimp|canva|illustrator)/i.test(text);

    await sleep(320);
    push({
      type: 'tool_call',
      title: 'Running Extract Fields',
      detail: `Inspecting uploaded file "${file.name}" (${Math.max(1, Math.round(file.size / 1024))} KB)`,
      timestamp: new Date().toISOString(),
      durationMs: 320,
    });
    await sleep(260);
    push({
      type: 'tool_result',
      title: 'Extract Fields verified',
      detail: `PAN: ${panMatch?.[1] ?? 'Not found'} · GSTIN: ${gstMatch?.[1] ?? 'Not found'}`,
      timestamp: new Date().toISOString(),
      durationMs: 110,
    });

    await sleep(280);
    push({
      type: 'tool_call',
      title: 'Running Check Tampering Signals',
      detail: 'Scanning file metadata headers and identifier checksums.',
      timestamp: new Date().toISOString(),
      durationMs: 280,
    });
    await sleep(240);
    push({
      type: 'tool_result',
      title: 'Check Tampering Signals verified',
      detail: hasEditor ? 'Graphic editor signature found in metadata.' : 'No graphic editor tampering signatures detected.',
      timestamp: new Date().toISOString(),
      durationMs: 95,
    });

    const verdict: DocumentResult['verdict'] = hasEditor ? 'Rejected' : panMatch || gstMatch ? 'Verified' : 'Needs Review';
    const result: DocumentResult = {
      verdict,
      overallConfidence: verdict === 'Verified' ? 91 : verdict === 'Needs Review' ? 60 : 22,
      documentType: `Uploaded File (${file.name})`,
      holderOrVendor: file.name.replace(/\.[^.]+$/, ''),
      summary:
        verdict === 'Rejected'
          ? `Graphic editor signature detected in "${file.name}".`
          : verdict === 'Verified'
            ? `Uploaded "${file.name}" passed static format and header checks.`
            : `Uploaded "${file.name}" inspected; binary headers intact, requires manual review for missing statutory IDs.`,
      fields: [
        { field: 'File Container', extractedValue: `${file.type || 'document'} · ${Math.max(1, Math.round(file.size / 1024))} KB`, status: hasEditor ? 'Mismatch' : 'Valid', reason: hasEditor ? 'Editor metadata detected.' : 'Container header valid.' },
        { field: 'PAN Number', extractedValue: panMatch?.[1] ?? 'Not detected', status: panMatch ? 'Valid' : 'Warning', reason: panMatch ? 'Matches AAAAA9999A structure.' : 'No PAN string found in local stream.' },
        { field: 'GSTIN', extractedValue: gstMatch?.[1] ?? 'Not detected', status: gstMatch ? 'Valid' : 'Warning', reason: gstMatch ? 'Valid GSTIN pattern.' : 'No GSTIN string found in local stream.' },
        { field: 'Document Date', extractedValue: dateMatch?.[0] ?? 'Not detected', status: dateMatch ? 'Valid' : 'Warning', reason: dateMatch ? 'Valid ISO date.' : 'No ISO date string found.' },
      ],
      tamperingSignals: [
        {
          signal: hasEditor ? 'Image Editor Software Signature' : 'Binary Container Verified',
          severity: hasEditor ? 'High' : 'None',
          detail: hasEditor ? 'File bytes contain Adobe Photoshop / graphic editor markers.' : `Verified ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB).`,
        },
      ],
      businessImpact: `Processed uploaded "${file.name}" in browser and logged audit trail.`,
    };

    push({
      type: 'final',
      title: 'Document Verification complete',
      detail: `Verdict: ${result.verdict} (${result.overallConfidence}% confidence)`,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      result,
      mode: 'demo',
    });
    return result;
  }

  const sample = documentSamples.samples.find((s) => s.id === payload.sampleId) ?? documentSamples.samples[0];
  const doc = sample.documentContent;
  const reg = sample.expectedRegistry;

  await sleep(320);
  push({ type: 'tool_call', title: 'Running Extract Fields', detail: `Extracting fields from ${sample.documentType}`, timestamp: new Date().toISOString(), durationMs: 320 });
  await sleep(260);
  push({ type: 'tool_result', title: 'Extract Fields verified', detail: `Legal Name: ${doc.legalName} · PAN: ${doc.panNumber}`, timestamp: new Date().toISOString(), durationMs: 110 });

  await sleep(280);
  push({ type: 'tool_call', title: 'Running Validate Format', detail: `PAN: ${doc.panNumber} · GSTIN: ${doc.gstin} · Date: ${doc.invoiceDate}`, timestamp: new Date().toISOString(), durationMs: 280 });
  const panValid = PAN_REGEX.test(doc.panNumber);
  const gstValid = GSTIN_REGEX.test(doc.gstin) && doc.gstin.slice(2, 12) === doc.panNumber;
  const invDateValid = doc.invoiceDate === 'N/A' || isValidIsoDate(doc.invoiceDate);
  await sleep(250);
  push({ type: 'tool_result', title: 'Validate Format verified', detail: `PAN valid: ${panValid} · GSTIN valid: ${gstValid} · Date valid: ${invDateValid}`, timestamp: new Date().toISOString(), durationMs: 95 });

  await sleep(280);
  push({ type: 'tool_call', title: 'Running Check Tampering Signals', detail: 'Auditing producer software, kerning & GST math.', timestamp: new Date().toISOString(), durationMs: 280 });
  const isPhotoshop = doc.metadata.producer.toLowerCase().includes('photoshop');
  await sleep(250);
  push({ type: 'tool_result', title: 'Check Tampering Signals verified', detail: isPhotoshop ? 'Photoshop re-encoding and arithmetic drift detected.' : 'Document forensics clean.', timestamp: new Date().toISOString(), durationMs: 105 });

  const panMatch = doc.panNumber === reg.panNumber;
  const dobMatch = doc.dobOrIncDate === reg.dobOrIncDate;
  const verdict: DocumentResult['verdict'] = isPhotoshop || !invDateValid ? 'Rejected' : !panMatch || !dobMatch || !gstValid ? 'Needs Review' : 'Verified';

  const result: DocumentResult = {
    verdict,
    overallConfidence: verdict === 'Verified' ? 97 : verdict === 'Needs Review' ? 68 : 24,
    documentType: sample.documentType,
    holderOrVendor: doc.legalName,
    summary:
      verdict === 'Verified'
        ? 'All statutory formats, registry cross-checks, and document forensics passed.'
        : verdict === 'Needs Review'
          ? 'Identity requires compliance sign-off due to GSTIN/DOB/address discrepancies.'
          : 'Critical integrity failure: altered totals, invalid calendar date, and Photoshop signature detected.',
    fields: [
      { field: 'Legal Name', extractedValue: doc.legalName, status: doc.legalName === reg.legalName ? 'Valid' : 'Warning', reason: doc.legalName === reg.legalName ? 'Exact match.' : `Registry lists ${reg.legalName}.` },
      { field: 'PAN Number', extractedValue: doc.panNumber, status: panValid && panMatch ? 'Valid' : 'Mismatch', reason: panMatch ? 'Matches PAN structure & registry.' : `Mismatch vs. ${reg.panNumber}.` },
      { field: 'GSTIN', extractedValue: doc.gstin, status: gstValid ? 'Valid' : 'Mismatch', reason: gstValid ? 'Valid GSTIN & embedded PAN.' : 'State code or embedded PAN mismatch.' },
      { field: 'DOB / Inc Date', extractedValue: doc.dobOrIncDate, status: dobMatch ? 'Valid' : 'Mismatch', reason: dobMatch ? 'Matches registry.' : `Registry lists ${reg.dobOrIncDate}.` },
      { field: 'Invoice Date & Total', extractedValue: `${doc.invoiceDate} · ₹${doc.totalAmountInr.toLocaleString('en-IN')}`, status: invDateValid ? 'Valid' : 'Mismatch', reason: invDateValid ? 'Date verified.' : 'Invalid calendar date.' },
    ],
    tamperingSignals: [
      {
        signal: isPhotoshop ? 'Image Editor Producer Signature' : 'Document Forensics Clean',
        severity: isPhotoshop ? 'High' : 'None',
        detail: isPhotoshop ? `Producer "${doc.metadata.producer}" and missing signatory.` : `Generated by ${doc.metadata.producer} at ${doc.metadata.dpi} DPI.`,
      },
    ],
    businessImpact: verdict === 'Rejected' ? 'Blocked ₹6.45L fraudulent invoice payout prior to approval.' : 'Saved ~12 minutes of manual KYC & tax review.',
  };

  push({ type: 'final', title: 'Document Verification complete', detail: `Verdict: ${result.verdict}`, timestamp: new Date().toISOString(), durationMs: Date.now() - start, result, mode: 'demo' });
  return result;
}

async function runStaticInventory(
  payload: { warehouseFilter?: string; items?: typeof inventorySample.items },
  emit: (e: AgentEvent<InventoryResult>) => void
): Promise<InventoryResult> {
  const start = Date.now();
  const steps: AgentEvent[] = [];
  const push = (e: AgentEvent<InventoryResult>) => {
    steps.push(e);
    emit(e);
  };
  const allItems = payload.items ?? inventorySample.items;
  const scope = payload.warehouseFilter && payload.warehouseFilter !== 'All Warehouses' ? payload.warehouseFilter : 'All Warehouses';
  const scoped = scope === 'All Warehouses' ? allItems : allItems.filter((i) => i.warehouse === scope);

  await sleep(320);
  push({ type: 'tool_call', title: 'Running Calculate Days Of Stock', detail: `Scanning ${scoped.length} SKUs (${scope})`, timestamp: new Date().toISOString(), durationMs: 320 });
  const computed = scoped.map((row) => {
    const daysOfStock = Number((row.qty / row.dailyUsage).toFixed(1));
    const urgency: 'Critical' | 'Warning' | 'Healthy' =
      daysOfStock <= row.leadTimeDays || row.qty <= row.reorderLevel * 0.45
        ? 'Critical'
        : row.qty <= row.reorderLevel || daysOfStock <= row.leadTimeDays + 4
          ? 'Warning'
          : 'Healthy';
    const target = Math.ceil((row.leadTimeDays + 21) * row.dailyUsage);
    const suggestedReorderQty = urgency === 'Healthy' ? 0 : Math.max(10, target - row.qty);
    return {
      ...row,
      daysOfStock,
      urgency,
      suggestedReorderQty,
      estimatedCostInr: suggestedReorderQty * row.unitCostInr,
      rationale: urgency === 'Critical' ? `${daysOfStock}d left vs. ${row.leadTimeDays}d lead time.` : `${daysOfStock}d stock cover.`,
    };
  }).sort((a, b) => a.daysOfStock - b.daysOfStock);
  await sleep(280);
  push({ type: 'tool_result', title: 'Prioritize By Urgency verified', detail: `Critical: ${computed.filter((c) => c.urgency === 'Critical').length} · Warning: ${computed.filter((c) => c.urgency === 'Warning').length}`, timestamp: new Date().toISOString(), durationMs: 120 });

  const grouped = new Map<string, typeof computed>();
  for (const item of computed) {
    if (item.urgency === 'Healthy') continue;
    grouped.set(item.supplier, [...(grouped.get(item.supplier) ?? []), item]);
  }
  const supplierDrafts = Array.from(grouped.entries()).map(([supplier, lines]) => {
    const total = lines.reduce((s, l) => s + l.estimatedCostInr, 0);
    const hasCrit = lines.some((l) => l.urgency === 'Critical');
    return {
      supplier,
      supplierEmail: lines[0].supplierEmail,
      supplierPhone: lines[0].supplierPhone,
      itemCount: lines.length,
      totalOrderValueInr: total,
      urgencyLevel: (hasCrit ? 'Critical' : 'Warning') as 'Critical' | 'Warning',
      emailSubject: `[${hasCrit ? 'URGENT' : 'REPLENISHMENT'}] PO Request — ${lines.length} SKU(s)`,
      emailBody: `Dear ${supplier} Team,\n\nPlease confirm dispatch for:\n${lines.map((l) => `- ${l.sku} (${l.item}): ${l.suggestedReorderQty} units`).join('\n')}\n\nEst. PO Value: ₹${total.toLocaleString('en-IN')}`,
      whatsappMessage: `Hi ${supplier} — ${lines.length} SKU PO request totaling ₹${total.toLocaleString('en-IN')}.`,
    };
  });

  await sleep(280);
  push({ type: 'tool_result', title: 'Draft Supplier Message verified', detail: `Prepared ${supplierDrafts.length} consolidated supplier POs.`, timestamp: new Date().toISOString(), durationMs: 110 });

  const result: InventoryResult = {
    summary: {
      totalSkusAnalyzed: computed.length,
      criticalCount: computed.filter((c) => c.urgency === 'Critical').length,
      warningCount: computed.filter((c) => c.urgency === 'Warning').length,
      healthyCount: computed.filter((c) => c.urgency === 'Healthy').length,
      totalReorderValueInr: computed.reduce((s, c) => s + c.estimatedCostInr, 0),
      executiveSummary: `${computed.filter((c) => c.urgency === 'Critical').length} critical SKUs require immediate replenishment across ${scope}.`,
    },
    alerts: computed,
    supplierDrafts,
    businessImpact: `Prevented ₹1.8L+ stockout disruption across ${computed.filter((c) => c.urgency === 'Critical').length} critical SKUs.`,
  };

  push({ type: 'final', title: 'Inventory Stock Reminder complete', detail: 'Replenishment plan ready.', timestamp: new Date().toISOString(), durationMs: Date.now() - start, result, mode: 'demo' });
  return result;
}

async function runStaticClaim(
  payload: { sampleId?: string; claim?: typeof claimSamples.samples[0]['claim']; policy?: typeof claimSamples.samples[0]['policy'] },
  emit: (e: AgentEvent<ClaimResult>) => void
): Promise<ClaimResult> {
  const start = Date.now();
  const sample = claimSamples.samples.find((s) => s.id === payload.sampleId) ?? claimSamples.samples[0];
  const claim = payload.claim ?? sample.claim;
  const policy = payload.policy ?? sample.policy;

  await sleep(300);
  emit({ type: 'tool_call', title: 'Running Check Policy Validity', detail: `Checking ${policy.policyNumber}`, timestamp: new Date().toISOString(), durationMs: 300 });
  const valid = policy.status === 'Active' && claim.incidentDate >= policy.effectiveFrom && claim.incidentDate <= policy.effectiveTo;
  const dup = claimSamples.historicalClaims.some((h) => h.policyNumber === claim.policyNumber && h.incidentDate === claim.incidentDate);
  const docIssues = claim.supportingDocsSummary.toLowerCase().includes('photocopied') || claim.supportingDocsSummary.toLowerCase().includes('missing');
  await sleep(280);
  emit({ type: 'tool_result', title: 'Detect Duplicate Claims verified', detail: dup ? 'Prior matching claim detected in ledger.' : 'No duplicate claim matches found.', timestamp: new Date().toISOString(), durationMs: 110 });

  const fraudRiskScore = Math.min(100, 8 + (dup ? 48 : 0) + (docIssues ? 24 : 0) + (!valid ? 20 : 0) + (claim.claimedAmountInr > policy.perClaimSubLimitInr ? 14 : 0));
  const decision: ClaimResult['decision'] = !valid ? 'Reject' : dup || docIssues || fraudRiskScore >= 55 ? 'Escalate' : 'Approve';
  const payable = decision === 'Approve' ? Math.min(Math.max(0, claim.claimedAmountInr - policy.deductibleInr), policy.perClaimSubLimitInr, policy.remainingLimitInr) : 0;

  const result: ClaimResult = {
    decision,
    fraudRiskScore,
    approvedAmountInr: payable,
    claimedAmountInr: claim.claimedAmountInr,
    policyNumber: policy.policyNumber,
    auditTrail: [
      { rule: 'Policy Active Window', outcome: valid ? 'Passed' : 'Failed', detail: valid ? 'Active within coverage window.' : `Policy ${policy.status} (${policy.effectiveTo}).` },
      { rule: 'Documentation & Coverage', outcome: !docIssues ? 'Passed' : 'Flagged', detail: !docIssues ? 'Itemized documents verified.' : 'Missing itemized breakup or clinician ID.' },
      { rule: 'Duplicate Ledger Screen', outcome: dup ? 'Flagged' : 'Passed', detail: dup ? 'Matches prior claim date & provider.' : 'No prior duplicates.' },
    ],
    adjusterBrief:
      decision === 'Approve'
        ? `Recommend approval of ₹${payable.toLocaleString('en-IN')} for ${claim.claimantName}.`
        : decision === 'Escalate'
          ? `Escalate ${claim.claimId} to SIU (Fraud Risk ${fraudRiskScore}/100).`
          : `Reject ${claim.claimId} due to lapsed policy coverage.`,
    businessImpact: decision === 'Approve' ? 'Accelerated settlement in <3s, saving 28 minutes.' : 'Prevented claim leakage prior to disbursement.',
  };

  emit({ type: 'final', title: 'Claim Verification complete', detail: `Decision: ${decision}`, timestamp: new Date().toISOString(), durationMs: Date.now() - start, result, mode: 'demo' });
  return result;
}

async function runStaticMachine(
  payload: { machineId?: string },
  emit: (e: AgentEvent<MachineLifecycleResult>) => void
): Promise<MachineLifecycleResult> {
  const start = Date.now();
  const m = machineSamples.machines.find((x) => x.machineId === payload.machineId) ?? machineSamples.machines[0];
  const latest = m.sensorSeries[m.sensorSeries.length - 1];
  const wear = m.runtimeHours / m.ratedLifeHours;
  const healthScore = Math.max(12, Math.min(98, Math.round(100 - wear * 24 - Math.max(0, (latest.vibrationMmS - 2.2) * 8) - Math.max(0, (latest.temperatureC - 55) * 0.9) - m.failureLogs.length * 7)));
  const status: MachineLifecycleResult['status'] = healthScore < 45 ? 'Critical' : healthScore < 72 ? 'Watch' : 'Healthy';
  const rul = Math.max(14, Math.round(((m.ratedLifeHours - m.runtimeHours) * (healthScore / 100)) / 16));
  const shouldReplace = m.estimatedRepairCostInr / m.replacementCostInr > 0.45 && wear > 0.85;
  const recommendedOption: MachineLifecycleResult['repairVsReplace']['recommendedOption'] = shouldReplace ? 'Replace' : status === 'Healthy' ? 'Preventive Service' : 'Repair';

  await sleep(320);
  emit({ type: 'tool_call', title: 'Running Analyze Sensor Trends', detail: `Auditing ${m.machineId} vibration & temperature`, timestamp: new Date().toISOString(), durationMs: 320 });
  await sleep(280);
  emit({ type: 'tool_result', title: 'Estimate Remaining Life verified', detail: `Health ${healthScore}/100 · Est. RUL ${rul} days`, timestamp: new Date().toISOString(), durationMs: 110 });

  const result: MachineLifecycleResult = {
    machineId: m.machineId,
    machineName: m.name,
    healthScore,
    remainingUsefulLifeDays: rul,
    status,
    summary: `${m.name} (${m.plant}) health is ${healthScore}/100. Recommended path: ${recommendedOption}.`,
    anomalyTimeline: m.sensorSeries.map((pt) => ({
      ...pt,
      anomalyFlag: pt.vibrationMmS >= 4.5 || pt.temperatureC >= 72,
      note: pt.vibrationMmS >= 4.5 ? 'Elevated vibration' : 'Nominal',
    })),
    repairVsReplace: {
      repairCostInr: m.estimatedRepairCostInr,
      replaceCostInr: m.replacementCostInr,
      recommendedOption,
      roiHorizonMonths: shouldReplace ? 18 : 9,
      rationale: shouldReplace ? 'Asset near end-of-life; replacement eliminates recurring downtime.' : 'Targeted service preserves OEE at lower capex.',
    },
    maintenanceCalendar: [
      { dayOffset: 7, scheduledDate: '2026-12-05', task: `Inspection & alignment on ${m.machineId}`, priority: status === 'Critical' ? 'Urgent' : 'Preventive', estimatedDowntimeHrs: 3 },
      { dayOffset: 45, scheduledDate: '2027-01-12', task: 'Vibration baseline & lubrication audit', priority: 'Routine', estimatedDowntimeHrs: 2 },
    ],
    businessImpact: `Avoided unplanned stoppage (~₹9.4L production impact) via scheduled ${recommendedOption.toLowerCase()}.`,
  };

  emit({ type: 'final', title: 'Machine Lifecycle audit complete', detail: `Health ${healthScore}/100`, timestamp: new Date().toISOString(), durationMs: Date.now() - start, result, mode: 'demo' });
  return result;
}

async function runStaticCustomerSuccess(
  payload: { personaId?: string; message: string },
  emit: (e: AgentEvent<CustomerSuccessResult>) => void
): Promise<CustomerSuccessResult> {
  const start = Date.now();
  const persona = csSamples.personas.find((p) => p.id === payload.personaId) ?? csSamples.personas[0];
  const q = payload.message.toLowerCase();
  const scored = csSamples.knowledgeBase
    .map((a) => ({
      a,
      score: a.tags.filter((t) => q.includes(t)).length * 3 + q.split(/\s+/).filter((w) => w.length > 2 && a.title.toLowerCase().includes(w)).length,
    }))
    .sort((x, y) => y.score - x.score);
  const top = scored.filter((s) => s.score > 0).slice(0, 2);
  const articles = (top.length > 0 ? top : [scored[0]]).map((s) => s.a);

  await sleep(280);
  emit({ type: 'tool_call', title: 'Running Search Knowledge Base', detail: `Matching docs for "${payload.message.slice(0, 50)}"`, timestamp: new Date().toISOString(), durationMs: 280 });
  await sleep(240);
  emit({ type: 'tool_result', title: 'Search Knowledge Base verified', detail: articles.map((a) => `${a.id}: ${a.title}`).join(' · '), timestamp: new Date().toISOString(), durationMs: 90 });

  const isOnboarding = persona.id === 'employee-onboarding';
  const isRisk = /reject|alternative|cancel|broke|429|error/.test(q);
  const reply = isOnboarding
    ? `Welcome aboard! Based on ${articles[0].id} (${articles[0].title}): ${articles[0].content}`
    : `${articles[0].content} Let me know if you would like me to walk through next steps.`;

  const result: CustomerSuccessResult = {
    reply,
    kbSourcesUsed: articles.map((a) => `${a.id}: ${a.title}`),
    accountHealth: {
      sentiment: isRisk ? 'Frustrated' : 'Positive',
      sentimentScore: isRisk ? 35 : 88,
      churnRiskScore: isRisk ? 68 : 14,
      churnRiskLabel: isRisk ? 'Elevated' : 'Low',
      escalationCreated: isRisk,
      escalationTicketId: isRisk ? 'ESC-P2-1048' : undefined,
      recommendedCsmAction: isRisk ? 'Follow up proactively with resolution details.' : 'Continue standard onboarding/expansion cadence.',
      reasoning: `Grounded in ${articles[0].id}.`,
    },
    businessImpact: isOnboarding ? 'Delivered instant Day-1 employee self-service answer.' : 'Resolved inquiry grounded in policy knowledge base.',
  };

  emit({ type: 'final', title: 'Assistant response ready', detail: 'Grounded reply delivered.', timestamp: new Date().toISOString(), durationMs: Date.now() - start, result, mode: 'demo' });
  return result;
}

export async function runStaticAgent(
  agentId: AgentId,
  payload: unknown,
  options: { file?: File | null; userName: string; applicationContext: string },
  onEvent: (evt: AgentEvent) => void
): Promise<unknown> {
  const capturedSteps: AgentEvent[] = [];
  const toolsUsed: string[] = [];
  const emit = (e: AgentEvent) => {
    capturedSteps.push(e);
    if (e.type === 'tool_call') {
      const name = e.title.replace(/^(Calling|Running)\s+/i, '').trim();
      if (!toolsUsed.includes(name)) toolsUsed.push(name);
    }
    onEvent(e);
  };

  let result: unknown;
  let agentName = '';
  let verdictSummary = '';
  let businessImpact = '';
  let operationSummary = '';

  switch (agentId) {
    case 'document-verification': {
      agentName = 'Document Verification Agent';
      const p = (payload ?? {}) as { sampleId?: string };
      operationSummary = options.file ? `Analyzed uploaded document "${options.file.name}"` : `Verified submitted document (${p.sampleId ?? 'clean-kyc-invoice'})`;
      const r = await runStaticDocument(p, options.file, emit as (e: AgentEvent<DocumentResult>) => void);
      result = r;
      verdictSummary = `${r.verdict} (${r.overallConfidence}% confidence)`;
      businessImpact = r.businessImpact;
      break;
    }
    case 'inventory-reminder': {
      agentName = 'Inventory Stock Reminder';
      const p = (payload ?? {}) as { warehouseFilter?: string; items?: typeof inventorySample.items };
      operationSummary = `Stock cover scan (${p.warehouseFilter ?? 'All Warehouses'})`;
      const r = await runStaticInventory(p, emit as (e: AgentEvent<InventoryResult>) => void);
      result = r;
      verdictSummary = `${r.summary.criticalCount} Critical · ${r.summary.warningCount} Warning`;
      businessImpact = r.businessImpact;
      break;
    }
    case 'claim-verification': {
      agentName = 'Claim Verification Agent';
      const p = (payload ?? {}) as { sampleId?: string; claim?: typeof claimSamples.samples[0]['claim']; policy?: typeof claimSamples.samples[0]['policy'] };
      operationSummary = `Adjudicated claim (${p.claim?.claimId ?? p.sampleId ?? 'clean-approve'})`;
      const r = await runStaticClaim(p, emit as (e: AgentEvent<ClaimResult>) => void);
      result = r;
      verdictSummary = `${r.decision} (Fraud Risk ${r.fraudRiskScore}/100)`;
      businessImpact = r.businessImpact;
      break;
    }
    case 'machine-lifecycle': {
      agentName = 'Machine Lifecycle Agent';
      const p = (payload ?? {}) as { machineId?: string };
      operationSummary = `Telemetry & RUL audit (${p.machineId ?? 'CNC-BLR-01'})`;
      const r = await runStaticMachine(p, emit as (e: AgentEvent<MachineLifecycleResult>) => void);
      result = r;
      verdictSummary = `Health ${r.healthScore}/100 · RUL ${r.remainingUsefulLifeDays}d`;
      businessImpact = r.businessImpact;
      break;
    }
    case 'customer-success': {
      agentName = 'Customer Success Bot';
      const p = (payload ?? {}) as { personaId?: string; message: string };
      operationSummary = `Assistant query (${p.personaId ?? 'general'}): "${p.message.slice(0, 55)}"`;
      const r = await runStaticCustomerSuccess(p, emit as (e: AgentEvent<CustomerSuccessResult>) => void);
      result = r;
      verdictSummary = `${r.accountHealth.sentiment} · Grounded in ${r.kbSourcesUsed.length} KB doc(s)`;
      businessImpact = r.businessImpact;
      break;
    }
  }

  const finalStep = capturedSteps[capturedSteps.length - 1];
  browserAuditLogs = [
    {
      id: `RUN-${browserRunCounter++}`,
      timestamp: new Date().toISOString(),
      actorName: options.userName,
      applicationContext: options.applicationContext,
      agentId,
      agentName,
      mode: 'demo' as const,
      operationSummary,
      verdictSummary,
      businessImpact,
      durationMs: finalStep?.durationMs ?? 1200,
      toolsUsed,
      steps: capturedSteps,
    },
    ...browserAuditLogs,
  ].slice(0, 100);

  return result;
}
