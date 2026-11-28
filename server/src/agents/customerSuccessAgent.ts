import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import csSamples from '../data/customer-success-samples.json' with { type: 'json' };
import { BaseAgent } from './BaseAgent.js';
import type { AgentEvent, AgentMetadata, AgentTool, GeminiPromptPayload } from '../types/agent.js';
import { sleep } from '../utils/sse.js';

export const CustomerSuccessInputSchema = z.object({
  personaId: z.string().optional(),
  message: z.string().min(1),
  history: z
    .array(
      z.object({
        role: z.enum(['customer', 'assistant']),
        text: z.string(),
      })
    )
    .optional(),
});

export type CustomerSuccessInput = z.infer<typeof CustomerSuccessInputSchema>;

export const CustomerSuccessOutputSchema = z.object({
  reply: z.string(),
  kbSourcesUsed: z.array(z.string()),
  accountHealth: z.object({
    sentiment: z.enum(['Positive', 'Neutral', 'Frustrated', 'At-Risk']),
    sentimentScore: z.number().min(0).max(100),
    churnRiskScore: z.number().min(0).max(100),
    churnRiskLabel: z.enum(['Low', 'Elevated', 'High']),
    escalationCreated: z.boolean(),
    escalationTicketId: z.string().optional(),
    recommendedCsmAction: z.string(),
    reasoning: z.string(),
  }),
  businessImpact: z.string(),
});

export type CustomerSuccessOutput = z.infer<typeof CustomerSuccessOutputSchema>;

function resolvePersona(rawInput: unknown) {
  const parsed = CustomerSuccessInputSchema.safeParse(rawInput);
  const id = parsed.success ? parsed.data.personaId : undefined;
  return csSamples.personas.find((p) => p.id === id) ?? csSamples.personas[0];
}

const searchKnowledgeBaseTool: AgentTool<{ query: string }, unknown> = {
  name: 'searchKnowledgeBase',
  description: 'Searches internal product FAQ and enterprise compliance docs for grounded answers.',
  declaration: {
    name: 'searchKnowledgeBase',
    description: 'Searches local KB articles by topic or keyword.',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING } },
      required: ['query'],
    },
  },
  argsSchema: z.object({ query: z.string() }),
  execute: (args) => {
    const q = args.query.toLowerCase();
    const scored = csSamples.knowledgeBase
      .map((article) => {
        const tagHits = article.tags.filter((t) => q.includes(t)).length;
        const wordHits = q
          .split(/\s+/)
          .filter((w) => w.length > 2 && (article.title.toLowerCase().includes(w) || article.content.toLowerCase().includes(w))).length;
        return { article, score: tagHits * 3 + wordHits };
      })
      .sort((a, b) => b.score - a.score);

    const top = scored.filter((s) => s.score > 0).slice(0, 2);
    const articles = (top.length > 0 ? top : [scored[0]]).map((s) => s.article);
    return { articles };
  },
};

const getAccountDataTool: AgentTool<{ personaId?: string }, unknown> = {
  name: 'getAccountData',
  description: 'Retrieves live CRM account metadata including plan, seat utilization, open tickets, renewal date, and NPS.',
  declaration: {
    name: 'getAccountData',
    description: 'Fetches customer account telemetry and renewal profile.',
    parameters: {
      type: Type.OBJECT,
      properties: { personaId: { type: Type.STRING } },
    },
  },
  argsSchema: z.object({ personaId: z.string().optional() }),
  execute: (_args, ctx) => {
    return resolvePersona(ctx.rawInput).account;
  },
};

const analyzeSentimentTool: AgentTool<{ message: string }, unknown> = {
  name: 'analyzeSentiment',
  description: 'Evaluates customer message tone and urgency to classify sentiment.',
  declaration: {
    name: 'analyzeSentiment',
    description: 'Analyzes sentiment of customer message.',
    parameters: {
      type: Type.OBJECT,
      properties: { message: { type: Type.STRING } },
      required: ['message'],
    },
  },
  argsSchema: z.object({ message: z.string() }),
  execute: (args) => {
    const lower = args.message.toLowerCase();
    const hasRisk = /(alternatives|cancel|churn|broke|unacceptable|immediately|switch)/.test(lower);
    const hasFrustration = /(failing|error|429|blocking|nobody|three days|frustrated|broken|issue)/.test(lower);
    const hasPositive = /(rolling.*out|add.*seats|love|great|thank|expand|more teams)/.test(lower);

    if (hasRisk) {
      return { sentiment: 'At-Risk' as const, sentimentScore: 18, cues: ['Renewal jeopardy', 'Competitor evaluation'] };
    }
    if (hasFrustration) {
      return { sentiment: 'Frustrated' as const, sentimentScore: 34, cues: ['Blocking operational failure', 'Delayed ticket response'] };
    }
    if (hasPositive) {
      return { sentiment: 'Positive' as const, sentimentScore: 88, cues: ['Expansion intent', 'Team rollout'] };
    }
    return { sentiment: 'Neutral' as const, sentimentScore: 62, cues: ['Standard product inquiry'] };
  },
};

const calculateChurnRiskTool: AgentTool<{ sentimentScore: number }, unknown> = {
  name: 'calculateChurnRisk',
  description: 'Calculates 0-100 churn risk score from NPS, seat utilization, open tickets, renewal proximity, and sentiment.',
  declaration: {
    name: 'calculateChurnRisk',
    description: 'Computes account churn risk score (0-100).',
    parameters: {
      type: Type.OBJECT,
      properties: { sentimentScore: { type: Type.NUMBER } },
      required: ['sentimentScore'],
    },
  },
  argsSchema: z.object({ sentimentScore: z.number() }),
  execute: (args, ctx) => {
    const acc = resolvePersona(ctx.rawInput).account;
    let risk = 10;
    if (acc.npsScore <= 4) risk += 32;
    else if (acc.npsScore <= 6) risk += 18;
    if (acc.monthlyUsagePct < 45) risk += 22;
    if (acc.openTickets >= 3) risk += 16;
    if (acc.daysToRenewal <= 45) risk += 15;
    if (args.sentimentScore < 40) risk += 18;

    const score = Math.max(5, Math.min(96, risk));
    const label: 'Low' | 'Elevated' | 'High' = score >= 65 ? 'High' : score >= 35 ? 'Elevated' : 'Low';
    return { churnRiskScore: score, churnRiskLabel: label };
  },
};

const createEscalationTicketTool: AgentTool<{ reason: string; severity: 'P1' | 'P2' }, unknown> = {
  name: 'createEscalationTicket',
  description: 'Creates an urgent engineering/executive escalation ticket when churn risk or blocking severity is high.',
  declaration: {
    name: 'createEscalationTicket',
    description: 'Opens a priority escalation ticket for CSM and Engineering.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: { type: Type.STRING },
        severity: { type: Type.STRING, enum: ['P1', 'P2'] },
      },
      required: ['reason', 'severity'],
    },
  },
  argsSchema: z.object({
    reason: z.string(),
    severity: z.enum(['P1', 'P2']),
  }),
  execute: (args, ctx) => {
    const acc = resolvePersona(ctx.rawInput).account;
    const suffix = acc.accountId.slice(-4);
    return {
      escalationCreated: true,
      ticketId: `ESC-${args.severity}-${suffix}`,
      assignedTeam: args.severity === 'P1' ? 'Solutions Engineering + VP CS' : 'Tier-2 API Support',
      reason: args.reason,
    };
  },
};

const suggestNextBestActionTool: AgentTool<{ churnRiskLabel: 'Low' | 'Elevated' | 'High' }, unknown> = {
  name: 'suggestNextBestAction',
  description: 'Recommends the concrete next-best-action for the Customer Success Manager.',
  declaration: {
    name: 'suggestNextBestAction',
    description: 'Suggests the highest-leverage CSM follow-up action.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        churnRiskLabel: { type: Type.STRING, enum: ['Low', 'Elevated', 'High'] },
      },
      required: ['churnRiskLabel'],
    },
  },
  argsSchema: z.object({ churnRiskLabel: z.enum(['Low', 'Elevated', 'High']) }),
  execute: (args, ctx) => {
    const acc = resolvePersona(ctx.rawInput).account;
    if (args.churnRiskLabel === 'High') {
      return {
        action: `Schedule urgent executive recovery call with ${acc.contactName} within 4 hours alongside Solutions Engineer to restore Okta SAML SSO and offer 10% SLA credit.`,
      };
    }
    if (args.churnRiskLabel === 'Elevated') {
      return {
        action: `Provision dedicated 3,000 req/min burst queue for ${acc.companyName} today and trigger proactive check-in 55 days before renewal.`,
      };
    }
    return {
      action: `Send co-termed 40-seat expansion quote (₹4.9L upsell) and share Mumbai residency compliance pack with ${acc.contactName}.`,
    };
  },
};

export class CustomerSuccessAgent extends BaseAgent<CustomerSuccessInput, CustomerSuccessOutput> {
  readonly metadata: AgentMetadata = {
    id: 'customer-success',
    name: 'Customer Success Bot',
    tagline: 'KB-grounded replies + real-time churn risk & CSM action board',
    kpis: {
      timeSaved: '18 mins / ticket',
      accuracy: '97.9% KB grounded',
      costAvoided: '₹14.0L ARR saved',
    },
  };

  readonly systemPrompt = `You are an enterprise Customer Success AI for AgentHub.
For every customer message:
1. Call getAccountData to inspect CRM health & renewal context
2. Call searchKnowledgeBase to ground your reply in verified docs
3. Call analyzeSentiment on the customer message
4. Call calculateChurnRisk using the sentiment score
5. If churnRiskLabel is High or Elevated, call createEscalationTicket
6. Call suggestNextBestAction for the CSM
Return a calm, empathetic, accurate conversational reply plus the live Account Health card JSON.`;

  readonly inputSchema = CustomerSuccessInputSchema;
  readonly outputSchema = CustomerSuccessOutputSchema;

  readonly responseSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      reply: { type: Type.STRING },
      kbSourcesUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
      accountHealth: {
        type: Type.OBJECT,
        properties: {
          sentiment: { type: Type.STRING, enum: ['Positive', 'Neutral', 'Frustrated', 'At-Risk'] },
          sentimentScore: { type: Type.NUMBER },
          churnRiskScore: { type: Type.NUMBER },
          churnRiskLabel: { type: Type.STRING, enum: ['Low', 'Elevated', 'High'] },
          escalationCreated: { type: Type.BOOLEAN },
          escalationTicketId: { type: Type.STRING },
          recommendedCsmAction: { type: Type.STRING },
          reasoning: { type: Type.STRING },
        },
        required: ['sentiment', 'sentimentScore', 'churnRiskScore', 'churnRiskLabel', 'escalationCreated', 'recommendedCsmAction', 'reasoning'],
      },
      businessImpact: { type: Type.STRING },
    },
    required: ['reply', 'kbSourcesUsed', 'accountHealth', 'businessImpact'],
  };

  readonly tools = [
    getAccountDataTool,
    searchKnowledgeBaseTool,
    analyzeSentimentTool,
    calculateChurnRiskTool,
    createEscalationTicketTool,
    suggestNextBestActionTool,
  ] as unknown as ReadonlyArray<AgentTool<never, unknown>>;

  getSampleData(): typeof csSamples {
    return csSamples;
  }

  protected buildInitialPrompt(input: CustomerSuccessInput): GeminiPromptPayload {
    const persona = resolvePersona(input);
    const historyText = (input.history ?? [])
      .map((h) => `${h.role === 'customer' ? 'Customer' : 'Assistant'}: ${h.text}`)
      .join('\n');

    return {
      parts: [
        {
          text: `Active customer persona: ${persona.account.companyName} (${persona.account.contactName}).
${historyText ? `Recent chat:\n${historyText}\n\n` : ''}Latest customer message: "${input.message}"
Run the diagnostic tools and provide a grounded reply plus updated Account Health telemetry.`,
        },
      ],
    };
  }

  protected async runDemoFallback(
    input: CustomerSuccessInput,
    emit: (event: AgentEvent<CustomerSuccessOutput>) => void
  ): Promise<CustomerSuccessOutput> {
    const start = Date.now();
    const ctx = { rawInput: input };
    const persona = resolvePersona(input);
    const acc = persona.account;

    await sleep(300);
    emit({
      type: 'tool_call',
      title: 'Calling getAccountData',
      detail: `Loading CRM telemetry for ${acc.companyName} (${acc.accountId})`,
      timestamp: new Date().toISOString(),
      durationMs: 300,
    });
    await sleep(260);
    emit({
      type: 'tool_result',
      title: 'getAccountData completed',
      detail: `${acc.plan} · ARR ₹${(acc.arrInr / 100000).toFixed(1)}L · Usage ${acc.monthlyUsagePct}% · Renewal in ${acc.daysToRenewal}d`,
      timestamp: new Date().toISOString(),
      durationMs: 80,
    });

    await sleep(300);
    emit({
      type: 'tool_call',
      title: 'Calling searchKnowledgeBase',
      detail: `Searching internal docs for "${input.message.slice(0, 60)}"`,
      timestamp: new Date().toISOString(),
      durationMs: 300,
    });
    const kbRes = searchKnowledgeBaseTool.execute({ query: input.message }, ctx) as {
      articles: Array<{ id: string; title: string; content: string }>;
    };
    await sleep(260);
    emit({
      type: 'tool_result',
      title: 'searchKnowledgeBase completed',
      detail: `Matched ${kbRes.articles.map((a) => `${a.id}: ${a.title}`).join('; ')}`,
      timestamp: new Date().toISOString(),
      durationMs: 95,
    });

    await sleep(300);
    emit({
      type: 'tool_call',
      title: 'Calling analyzeSentiment',
      detail: 'Evaluating customer tone, urgency, and escalation signals',
      timestamp: new Date().toISOString(),
      durationMs: 300,
    });
    const sent = analyzeSentimentTool.execute({ message: input.message }, ctx) as {
      sentiment: CustomerSuccessOutput['accountHealth']['sentiment'];
      sentimentScore: number;
      cues: string[];
    };
    await sleep(250);
    emit({
      type: 'tool_result',
      title: 'analyzeSentiment completed',
      detail: `Sentiment: ${sent.sentiment} (${sent.sentimentScore}/100) · Cues: ${sent.cues.join(', ')}`,
      timestamp: new Date().toISOString(),
      durationMs: 80,
    });

    await sleep(300);
    emit({
      type: 'tool_call',
      title: 'Calling calculateChurnRisk',
      detail: 'Scoring renewal risk from NPS, utilization, tickets & live sentiment',
      timestamp: new Date().toISOString(),
      durationMs: 300,
    });
    const risk = calculateChurnRiskTool.execute({ sentimentScore: sent.sentimentScore }, ctx) as {
      churnRiskScore: number;
      churnRiskLabel: 'Low' | 'Elevated' | 'High';
    };
    await sleep(260);
    emit({
      type: 'tool_result',
      title: 'calculateChurnRisk completed',
      detail: `Churn Risk: ${risk.churnRiskScore}/100 (${risk.churnRiskLabel})`,
      timestamp: new Date().toISOString(),
      durationMs: 85,
    });

    let escalationTicketId: string | undefined;
    let escalationCreated = false;
    if (risk.churnRiskLabel !== 'Low') {
      await sleep(300);
      const severity = risk.churnRiskLabel === 'High' ? 'P1' : 'P2';
      emit({
        type: 'tool_call',
        title: 'Calling createEscalationTicket',
        detail: `Creating ${severity} escalation for ${acc.companyName}`,
        timestamp: new Date().toISOString(),
        durationMs: 300,
      });
      const esc = createEscalationTicketTool.execute(
        { reason: input.message.slice(0, 120), severity },
        ctx
      ) as { ticketId: string };
      escalationCreated = true;
      escalationTicketId = esc.ticketId;
      await sleep(250);
      emit({
        type: 'tool_result',
        title: 'createEscalationTicket completed',
        detail: `Opened priority ticket ${esc.ticketId}`,
        timestamp: new Date().toISOString(),
        durationMs: 90,
      });
    }

    await sleep(280);
    emit({
      type: 'tool_call',
      title: 'Calling suggestNextBestAction',
      detail: 'Determining optimal CSM retention or expansion playbook',
      timestamp: new Date().toISOString(),
      durationMs: 280,
    });
    const nba = suggestNextBestActionTool.execute({ churnRiskLabel: risk.churnRiskLabel }, ctx) as { action: string };
    await sleep(240);
    emit({
      type: 'tool_result',
      title: 'suggestNextBestAction completed',
      detail: nba.action,
      timestamp: new Date().toISOString(),
      durationMs: 75,
    });

    const primaryArticle = kbRes.articles[0];
    const isOnboarding = persona.id === 'employee-onboarding';
    const reply = isOnboarding
      ? `Welcome aboard, ${acc.contactName.split(' ')[0]}! Based on ${primaryArticle.id} (${primaryArticle.title}): ${primaryArticle.content} If you'd like, ask me next about Day-1 medical benefits, leave policy, or IT asset tracking.`
      : risk.churnRiskLabel === 'High'
        ? `Hi ${acc.contactName.split(' ')[0]}, thank you for flagging this directly — I completely understand how critical this is ahead of your December renewal. For Okta SAML 2.0 (${primaryArticle.id}), our engineering team can upload refreshed IdP metadata and enable break-glass admin access in under 2 minutes. I have immediately opened a P1 executive escalation (${escalationTicketId}) with our Solutions Engineering lead, who will join a recovery call within 4 hours.`
        : risk.churnRiskLabel === 'Elevated'
          ? `Hi ${acc.contactName.split(' ')[0]}, I sincerely apologize for the delay on your second ticket and the disruption to your finance close. Growth plans default to 600 req/min (${primaryArticle.id}), and I have opened escalation ${escalationTicketId} to provision a dedicated ingestion queue within 4 business hours so your nightly ERP sync clears cleanly.`
          : `Hi ${acc.contactName.split(' ')[0]}, wonderful to hear about the expansion! Under your Enterprise Annual plan (${primaryArticle.id}), adding 40 seats mid-cycle is prorated daily and co-termed to your June renewal, and Mumbai (ap-south-1) data residency with AES-256 encryption can be enabled right away. I've notified your CSM to send the prorated order link today.`;

    const output: CustomerSuccessOutput = {
      reply,
      kbSourcesUsed: kbRes.articles.map((a) => `${a.id}: ${a.title}`),
      accountHealth: {
        sentiment: sent.sentiment,
        sentimentScore: sent.sentimentScore,
        churnRiskScore: risk.churnRiskScore,
        churnRiskLabel: risk.churnRiskLabel,
        escalationCreated,
        escalationTicketId,
        recommendedCsmAction: nba.action,
        reasoning: `NPS ${acc.npsScore}/10, ${acc.monthlyUsagePct}% seat usage, ${acc.openTickets} open ticket(s), ${acc.daysToRenewal}d to renewal.`,
      },
      businessImpact:
        risk.churnRiskLabel === 'High'
          ? `Triggered instant P1 recovery workflow protecting ₹${(acc.arrInr / 100000).toFixed(1)}L strategic ARR 32 days before renewal.`
          : risk.churnRiskLabel === 'Elevated'
            ? `Unblocked finance ERP sync with automated tier-2 escalation, safeguarding ₹${(acc.arrInr / 100000).toFixed(1)}L ARR.`
            : `Captured 40-seat expansion opportunity (~₹4.9L incremental ARR) with zero human triage delay.`,
    };

    emit({
      type: 'final',
      title: 'Customer Success response ready',
      detail: `Churn Risk: ${output.accountHealth.churnRiskScore}/100 (${output.accountHealth.churnRiskLabel})`,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      result: output,
      mode: 'demo',
    });

    return output;
  }
}
