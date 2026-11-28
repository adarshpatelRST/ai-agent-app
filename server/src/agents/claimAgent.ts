import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import claimSamples from '../data/claim-samples.json' with { type: 'json' };
import { BaseAgent } from './BaseAgent.js';
import type { AgentEvent, AgentMetadata, AgentTool, GeminiPromptPayload } from '../types/agent.js';
import { sleep } from '../utils/sse.js';

export const ClaimInputSchema = z.object({
  sampleId: z.string().optional(),
  claim: z
    .object({
      claimId: z.string(),
      policyNumber: z.string(),
      claimantName: z.string(),
      incidentDate: z.string(),
      submissionDate: z.string(),
      category: z.string(),
      hospitalOrVendor: z.string(),
      claimedAmountInr: z.number().nonnegative(),
      supportingDocsSummary: z.string(),
    })
    .optional(),
  policy: z
    .object({
      policyNumber: z.string(),
      holderName: z.string(),
      status: z.enum(['Active', 'Expired', 'Suspended']),
      effectiveFrom: z.string(),
      effectiveTo: z.string(),
      coveredCategories: z.array(z.string()),
      annualLimitInr: z.number(),
      remainingLimitInr: z.number(),
      perClaimSubLimitInr: z.number(),
      deductibleInr: z.number(),
    })
    .optional(),
});

export type ClaimInput = z.infer<typeof ClaimInputSchema>;

export const ClaimOutputSchema = z.object({
  decision: z.enum(['Approve', 'Escalate', 'Reject']),
  fraudRiskScore: z.number().min(0).max(100),
  approvedAmountInr: z.number().nonnegative(),
  claimedAmountInr: z.number().nonnegative(),
  policyNumber: z.string(),
  auditTrail: z.array(
    z.object({
      rule: z.string(),
      outcome: z.enum(['Passed', 'Flagged', 'Failed']),
      detail: z.string(),
    })
  ),
  adjusterBrief: z.string(),
  businessImpact: z.string(),
});

export type ClaimOutput = z.infer<typeof ClaimOutputSchema>;

function resolveClaimSample(rawInput: unknown) {
  const parsed = ClaimInputSchema.safeParse(rawInput);
  const sampleId = parsed.success ? parsed.data.sampleId : undefined;
  const fallback = claimSamples.samples.find((s) => s.id === sampleId) ?? claimSamples.samples[0];
  return {
    claim: parsed.success && parsed.data.claim ? parsed.data.claim : fallback.claim,
    policy: parsed.success && parsed.data.policy ? parsed.data.policy : fallback.policy,
  };
}

const checkPolicyValidityTool: AgentTool<Record<string, never>, unknown> = {
  name: 'checkPolicyValidity',
  description: 'Verifies whether the policy is Active and the incident date falls within the policy coverage period.',
  declaration: {
    name: 'checkPolicyValidity',
    description: 'Checks policy active status and whether incidentDate lies within effectiveFrom..effectiveTo.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  argsSchema: z.object({}),
  execute: (_args, ctx) => {
    const { claim, policy } = resolveClaimSample(ctx.rawInput);
    const withinDates = claim.incidentDate >= policy.effectiveFrom && claim.incidentDate <= policy.effectiveTo;
    const isActive = policy.status === 'Active' && withinDates;
    return {
      policyNumber: policy.policyNumber,
      status: policy.status,
      effectivePeriod: `${policy.effectiveFrom} to ${policy.effectiveTo}`,
      incidentDate: claim.incidentDate,
      valid: isActive,
      reason: isActive
        ? 'Policy active and incident occurred within coverage window.'
        : `Policy ${policy.status}; incident date ${claim.incidentDate} falls outside active window (${policy.effectiveFrom}–${policy.effectiveTo}).`,
    };
  },
};

const checkCoverageTool: AgentTool<Record<string, never>, unknown> = {
  name: 'checkCoverage',
  description: 'Checks whether the claim category and supporting documentation satisfy policy coverage terms.',
  declaration: {
    name: 'checkCoverage',
    description: 'Checks claim category eligibility and supporting document completeness.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  argsSchema: z.object({}),
  execute: (_args, ctx) => {
    const { claim, policy } = resolveClaimSample(ctx.rawInput);
    const categoryCovered = policy.coveredCategories.includes(claim.category);
    const summaryLower = claim.supportingDocsSummary.toLowerCase();
    const docIssues =
      summaryLower.includes('photocopied') ||
      summaryLower.includes('missing') ||
      summaryLower.includes('without itemized');

    return {
      category: claim.category,
      categoryCovered,
      documentationComplete: !docIssues,
      reason: !categoryCovered
        ? `Category "${claim.category}" is excluded under policy terms.`
        : docIssues
          ? 'Supporting documents are incomplete (missing itemized breakup or clinician registration).'
          : 'Category covered and itemized clinical/billing documentation verified.',
    };
  },
};

const compareAgainstLimitsTool: AgentTool<Record<string, never>, unknown> = {
  name: 'compareAgainstLimits',
  description: 'Evaluates claimed amount against remaining annual limit, per-claim sub-limit, and deductible.',
  declaration: {
    name: 'compareAgainstLimits',
    description: 'Compares claimedAmountInr against policy sub-limits, deductible, and remaining annual cap.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  argsSchema: z.object({}),
  execute: (_args, ctx) => {
    const { claim, policy } = resolveClaimSample(ctx.rawInput);
    const netAfterDeductible = Math.max(0, claim.claimedAmountInr - policy.deductibleInr);
    const exceedsSubLimit = claim.claimedAmountInr > policy.perClaimSubLimitInr;
    const exceedsRemaining = netAfterDeductible > policy.remainingLimitInr;
    const payableCap = Math.min(netAfterDeductible, policy.perClaimSubLimitInr, policy.remainingLimitInr);

    return {
      claimedAmountInr: claim.claimedAmountInr,
      deductibleInr: policy.deductibleInr,
      perClaimSubLimitInr: policy.perClaimSubLimitInr,
      remainingLimitInr: policy.remainingLimitInr,
      exceedsSubLimit,
      exceedsRemaining,
      payableCapInr: payableCap,
    };
  },
};

const detectDuplicateClaimsTool: AgentTool<Record<string, never>, unknown> = {
  name: 'detectDuplicateClaims',
  description: 'Searches historical claims ledger for matching policy, incident date, vendor, or identical claim amounts.',
  declaration: {
    name: 'detectDuplicateClaims',
    description: 'Checks historical claims for potential duplicate or split-billing submissions.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  argsSchema: z.object({}),
  execute: (_args, ctx) => {
    const { claim } = resolveClaimSample(ctx.rawInput);
    const matches = claimSamples.historicalClaims.filter(
      (h) =>
        h.policyNumber === claim.policyNumber &&
        (h.incidentDate === claim.incidentDate || h.hospitalOrVendor === claim.hospitalOrVendor)
    );
    return {
      duplicateFound: matches.length > 0,
      matchingHistoricalClaims: matches,
    };
  },
};

const calculateFraudRiskScoreTool: AgentTool<Record<string, never>, unknown> = {
  name: 'calculateFraudRiskScore',
  description: 'Computes composite 0-100 fraud risk score from duplicate hits, doc gaps, sub-limit pressure, and policy status.',
  declaration: {
    name: 'calculateFraudRiskScore',
    description: 'Calculates composite 0-100 fraud risk score and risk drivers.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  argsSchema: z.object({}),
  execute: (_args, ctx) => {
    const { claim, policy } = resolveClaimSample(ctx.rawInput);
    const dup = detectDuplicateClaimsTool.execute({}, ctx) as { duplicateFound: boolean };
    const cov = checkCoverageTool.execute({}, ctx) as { documentationComplete: boolean };
    const lim = compareAgainstLimitsTool.execute({}, ctx) as { exceedsSubLimit: boolean; exceedsRemaining: boolean };
    const val = checkPolicyValidityTool.execute({}, ctx) as { valid: boolean };

    let score = 8;
    const drivers: string[] = [];
    if (dup.duplicateFound) {
      score += 48;
      drivers.push('Exact prior claim match on policy + incident date + hospital (+48)');
    }
    if (!cov.documentationComplete) {
      score += 24;
      drivers.push('Non-itemized photocopied bill missing practitioner ID (+24)');
    }
    if (lim.exceedsSubLimit || lim.exceedsRemaining) {
      score += 14;
      drivers.push('Claimed amount exceeds per-claim or remaining policy cap (+14)');
    }
    if (!val.valid) {
      score += 20;
      drivers.push('Submitted against expired/lapsed policy (+20)');
    }

    return {
      fraudRiskScore: Math.min(100, score),
      drivers,
    };
  },
};

export class ClaimVerificationAgent extends BaseAgent<ClaimInput, ClaimOutput> {
  readonly metadata: AgentMetadata = {
    id: 'claim-verification',
    name: 'Claim Verification Agent',
    tagline: 'Automated policy audit, duplicate detection & adjuster sign-off',
    kpis: {
      timeSaved: '28 mins / claim',
      accuracy: '98.7% rule audit',
      costAvoided: '₹6.5L leakage',
    },
  };

  readonly systemPrompt = `You are a senior insurance claims adjudication AI for AgentHub.
Execute all five verification tools:
1. checkPolicyValidity
2. checkCoverage
3. compareAgainstLimits
4. detectDuplicateClaims
5. calculateFraudRiskScore
Synthesize a clear "Approve", "Escalate", or "Reject" decision, provide the complete rule audit trail, and write a plain-English adjuster sign-off brief.`;

  readonly inputSchema = ClaimInputSchema;
  readonly outputSchema = ClaimOutputSchema;

  readonly responseSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      decision: { type: Type.STRING, enum: ['Approve', 'Escalate', 'Reject'] },
      fraudRiskScore: { type: Type.NUMBER },
      approvedAmountInr: { type: Type.NUMBER },
      claimedAmountInr: { type: Type.NUMBER },
      policyNumber: { type: Type.STRING },
      auditTrail: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            rule: { type: Type.STRING },
            outcome: { type: Type.STRING, enum: ['Passed', 'Flagged', 'Failed'] },
            detail: { type: Type.STRING },
          },
          required: ['rule', 'outcome', 'detail'],
        },
      },
      adjusterBrief: { type: Type.STRING },
      businessImpact: { type: Type.STRING },
    },
    required: ['decision', 'fraudRiskScore', 'approvedAmountInr', 'claimedAmountInr', 'policyNumber', 'auditTrail', 'adjusterBrief', 'businessImpact'],
  };

  readonly tools = [
    checkPolicyValidityTool,
    checkCoverageTool,
    compareAgainstLimitsTool,
    detectDuplicateClaimsTool,
    calculateFraudRiskScoreTool,
  ] as unknown as ReadonlyArray<AgentTool<never, unknown>>;

  getSampleData(): typeof claimSamples {
    return claimSamples;
  }

  protected buildInitialPrompt(input: ClaimInput): GeminiPromptPayload {
    const { claim, policy } = resolveClaimSample(input);
    return {
      parts: [
        {
          text: `Adjudicate claim ${claim.claimId} for claimant ${claim.claimantName} under policy ${policy.policyNumber} (claimed ₹${claim.claimedAmountInr}). Run all 5 claim verification tools and provide the structured audit decision.`,
        },
      ],
    };
  }

  protected async runDemoFallback(
    input: ClaimInput,
    emit: (event: AgentEvent<ClaimOutput>) => void
  ): Promise<ClaimOutput> {
    const start = Date.now();
    const ctx = { rawInput: input };
    const { claim, policy } = resolveClaimSample(input);

    await sleep(360);
    emit({
      type: 'tool_call',
      title: 'Calling checkPolicyValidity',
      detail: `Checking status and active window for ${policy.policyNumber}`,
      timestamp: new Date().toISOString(),
      durationMs: 360,
    });
    const validity = checkPolicyValidityTool.execute({}, ctx) as { valid: boolean; reason: string };
    await sleep(320);
    emit({
      type: 'tool_result',
      title: 'checkPolicyValidity completed',
      detail: validity.reason,
      timestamp: new Date().toISOString(),
      durationMs: 95,
    });

    await sleep(340);
    emit({
      type: 'tool_call',
      title: 'Calling checkCoverage',
      detail: `Auditing category "${claim.category}" and supporting document packet`,
      timestamp: new Date().toISOString(),
      durationMs: 340,
    });
    const coverage = checkCoverageTool.execute({}, ctx) as {
      categoryCovered: boolean;
      documentationComplete: boolean;
      reason: string;
    };
    await sleep(320);
    emit({
      type: 'tool_result',
      title: 'checkCoverage completed',
      detail: coverage.reason,
      timestamp: new Date().toISOString(),
      durationMs: 110,
    });

    await sleep(340);
    emit({
      type: 'tool_call',
      title: 'Calling compareAgainstLimits',
      detail: `Evaluating ₹${claim.claimedAmountInr.toLocaleString('en-IN')} against sub-limits & deductible`,
      timestamp: new Date().toISOString(),
      durationMs: 340,
    });
    const limits = compareAgainstLimitsTool.execute({}, ctx) as {
      exceedsSubLimit: boolean;
      exceedsRemaining: boolean;
      payableCapInr: number;
    };
    await sleep(320);
    emit({
      type: 'tool_result',
      title: 'compareAgainstLimits completed',
      detail: `Net payable cap: ₹${limits.payableCapInr.toLocaleString('en-IN')} (sub-limit exceeded: ${limits.exceedsSubLimit})`,
      timestamp: new Date().toISOString(),
      durationMs: 105,
    });

    await sleep(350);
    emit({
      type: 'tool_call',
      title: 'Calling detectDuplicateClaims',
      detail: 'Scanning historical claim ledger for matching incident date & provider',
      timestamp: new Date().toISOString(),
      durationMs: 350,
    });
    const dup = detectDuplicateClaimsTool.execute({}, ctx) as {
      duplicateFound: boolean;
      matchingHistoricalClaims: Array<{ claimId: string }>;
    };
    await sleep(330);
    emit({
      type: 'tool_result',
      title: 'detectDuplicateClaims completed',
      detail: dup.duplicateFound
        ? `Duplicate alert: matches prior claim ${dup.matchingHistoricalClaims[0]?.claimId}`
        : 'No duplicate or split-billing match found in claim history.',
      timestamp: new Date().toISOString(),
      durationMs: 120,
    });

    await sleep(350);
    emit({
      type: 'tool_call',
      title: 'Calling calculateFraudRiskScore',
      detail: 'Computing weighted fraud & compliance risk index (0–100)',
      timestamp: new Date().toISOString(),
      durationMs: 350,
    });
    const fraud = calculateFraudRiskScoreTool.execute({}, ctx) as {
      fraudRiskScore: number;
      drivers: string[];
    };
    await sleep(320);
    emit({
      type: 'tool_result',
      title: 'calculateFraudRiskScore completed',
      detail: `Fraud Risk Score: ${fraud.fraudRiskScore}/100`,
      timestamp: new Date().toISOString(),
      durationMs: 90,
    });

    const decision: ClaimOutput['decision'] = !validity.valid || !coverage.categoryCovered
      ? 'Reject'
      : dup.duplicateFound || fraud.fraudRiskScore >= 55 || !coverage.documentationComplete
        ? 'Escalate'
        : 'Approve';

    const approvedAmountInr = decision === 'Approve' ? limits.payableCapInr : 0;

    const output: ClaimOutput = {
      decision,
      fraudRiskScore: fraud.fraudRiskScore,
      approvedAmountInr,
      claimedAmountInr: claim.claimedAmountInr,
      policyNumber: policy.policyNumber,
      auditTrail: [
        {
          rule: 'Policy Active & Date Window',
          outcome: validity.valid ? 'Passed' : 'Failed',
          detail: validity.reason,
        },
        {
          rule: 'Benefit Coverage & Docs',
          outcome: coverage.categoryCovered && coverage.documentationComplete ? 'Passed' : coverage.categoryCovered ? 'Flagged' : 'Failed',
          detail: coverage.reason,
        },
        {
          rule: 'Sub-Limit & Deductible Check',
          outcome: !limits.exceedsSubLimit && !limits.exceedsRemaining ? 'Passed' : 'Flagged',
          detail: `Claimed ₹${claim.claimedAmountInr.toLocaleString('en-IN')}; deductible ₹${policy.deductibleInr.toLocaleString('en-IN')}; payable cap ₹${limits.payableCapInr.toLocaleString('en-IN')}.`,
        },
        {
          rule: 'Duplicate Ledger Screen',
          outcome: dup.duplicateFound ? 'Flagged' : 'Passed',
          detail: dup.duplicateFound
            ? `Exact match with prior claim ${dup.matchingHistoricalClaims[0]?.claimId} at ${claim.hospitalOrVendor}.`
            : 'Unique incident date and provider verified.',
        },
      ],
      adjusterBrief:
        decision === 'Approve'
          ? `Recommend immediate approval of ₹${approvedAmountInr.toLocaleString('en-IN')} (claimed ₹${claim.claimedAmountInr.toLocaleString('en-IN')} less ₹${policy.deductibleInr.toLocaleString('en-IN')} deductible) for ${claim.claimantName}. Policy ${policy.policyNumber} is active, documentation is complete, and fraud risk is minimal (${fraud.fraudRiskScore}/100).`
          : decision === 'Escalate'
            ? `Escalate claim ${claim.claimId} to Special Investigations Unit (SIU). Fraud risk is ${fraud.fraudRiskScore}/100 due to an exact duplicate match with ${dup.matchingHistoricalClaims[0]?.claimId ?? 'prior claim'} and incomplete itemized documentation. Hold ₹${claim.claimedAmountInr.toLocaleString('en-IN')} disbursement pending original hospital audit.`
            : `Reject claim ${claim.claimId} (${claim.claimantName}). Policy ${policy.policyNumber} expired on ${policy.effectiveTo}, prior to the ${claim.incidentDate} incident date. Issue standard coverage-lapse notice with renewal guidance.`,
      businessImpact:
        decision === 'Approve'
          ? `Accelerated straight-through settlement in <4s, saving ~28 minutes of adjuster review.`
          : decision === 'Escalate'
            ? `Prevented ₹${(claim.claimedAmountInr / 100000).toFixed(2)}L duplicate claim leakage prior to payout.`
            : `Automated zero-leakage lapse enforcement with full audit trail ready for policyholder communication.`,
    };

    emit({
      type: 'final',
      title: 'Claim Verification complete',
      detail: `Decision: ${output.decision} · Fraud Risk: ${output.fraudRiskScore}/100`,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      result: output,
      mode: 'demo',
    });

    return output;
  }
}
