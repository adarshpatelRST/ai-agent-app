import cors from 'cors';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { config } from './config.js';
import { InventoryAgent } from './agents/inventoryAgent.js';
import { DocumentVerificationAgent } from './agents/documentAgent.js';
import { ClaimVerificationAgent } from './agents/claimAgent.js';
import { MachineLifecycleAgent } from './agents/machineAgent.js';
import { CustomerSuccessAgent } from './agents/customerSuccessAgent.js';
import type { AgentEvent, AgentId } from './types/agent.js';
import { addAuditLog, getAuditLogs, resetAuditLogs } from './utils/auditStore.js';
import { createSseStream } from './utils/sse.js';

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB limit for KYC/invoice uploads
});

app.use(cors());
app.use(express.json({ limit: '15mb' }));

// Agent registry — populated as each agent is registered
const agents = new Map<AgentId, {
  run: (input: unknown, options: { demoMode?: boolean; emit: (e: unknown) => void }) => Promise<unknown>;
  getSampleData: () => unknown;
  metadata: {
    id: AgentId;
    name: string;
    tagline: string;
    kpis: { timeSaved: string; accuracy: string; costAvoided: string };
  };
}>();

const registeredAgents = [
  new DocumentVerificationAgent(),
  new InventoryAgent(),
  new ClaimVerificationAgent(),
  new MachineLifecycleAgent(),
  new CustomerSuccessAgent(),
];

for (const agent of registeredAgents) {
  agents.set(agent.metadata.id, agent as never);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'AgentHub API',
    model: config.geminiModel,
    hasApiKey: Boolean(config.geminiApiKey),
    defaultDemoMode: config.demoMode,
    registeredAgents: Array.from(agents.values()).map((a) => a.metadata),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/agents/:agentId/sample', (req: Request, res: Response) => {
  const agentId = req.params.agentId as AgentId;
  const agent = agents.get(agentId);
  if (!agent) {
    res.status(404).json({ error: `Unknown or unregistered agent: ${agentId}` });
    return;
  }
  res.json({
    agentId,
    metadata: agent.metadata,
    sample: agent.getSampleData(),
  });
});

function summarizeOperation(agentId: AgentId, input: unknown): string {
  const obj = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  switch (agentId) {
    case 'document-verification': {
      const file = obj.uploadedFile as { filename?: string } | undefined;
      if (file?.filename) return `Analyzed uploaded document "${file.filename}"`;
      const sample = String(obj.sampleId ?? 'clean-kyc-invoice');
      return `Verified submitted document (${sample})`;
    }
    case 'inventory-reminder': {
      const scope = String(obj.warehouseFilter ?? 'All Warehouses');
      const count = Array.isArray(obj.items) ? obj.items.length : 25;
      return `Stock cover & reorder scan (${scope}, ${count} SKUs)`;
    }
    case 'claim-verification': {
      const sample = String(obj.sampleId ?? 'clean-approve');
      return `Adjudicated claim packet (${sample})`;
    }
    case 'machine-lifecycle': {
      const machineId = String(obj.machineId ?? 'CNC-BLR-01');
      return `Telemetry & RUL audit for asset ${machineId}`;
    }
    case 'customer-success': {
      const persona = String(obj.personaId ?? 'happy-champion');
      const msg = String(obj.message ?? '').slice(0, 65);
      return `Account triage (${persona}): "${msg}${String(obj.message ?? '').length > 65 ? '...' : ''}"`;
    }
  }
}

function summarizeVerdict(agentId: AgentId, result: unknown): { verdictSummary: string; businessImpact: string } {
  const r = (result && typeof result === 'object' ? result : {}) as Record<string, unknown>;
  const businessImpact = typeof r.businessImpact === 'string' ? r.businessImpact : 'Completed automated analysis.';

  switch (agentId) {
    case 'document-verification':
      return {
        verdictSummary: `${String(r.verdict ?? 'Reviewed')} (${String(r.overallConfidence ?? 0)}% confidence)`,
        businessImpact,
      };
    case 'inventory-reminder': {
      const summary = (r.summary && typeof r.summary === 'object' ? r.summary : {}) as Record<string, unknown>;
      return {
        verdictSummary: `${String(summary.criticalCount ?? 0)} Critical · ${String(summary.warningCount ?? 0)} Warning`,
        businessImpact,
      };
    }
    case 'claim-verification':
      return {
        verdictSummary: `${String(r.decision ?? 'Reviewed')} (Fraud Risk ${String(r.fraudRiskScore ?? 0)}/100)`,
        businessImpact,
      };
    case 'machine-lifecycle':
      return {
        verdictSummary: `Health ${String(r.healthScore ?? 0)}/100 · RUL ${String(r.remainingUsefulLifeDays ?? 0)}d`,
        businessImpact,
      };
    case 'customer-success': {
      const ah = (r.accountHealth && typeof r.accountHealth === 'object' ? r.accountHealth : {}) as Record<string, unknown>;
      return {
        verdictSummary: `${String(ah.sentiment ?? 'Neutral')} · Churn Risk ${String(ah.churnRiskScore ?? 0)}/100`,
        businessImpact,
      };
    }
  }
}

app.get('/api/admin/audit-logs', (_req: Request, res: Response) => {
  const logs = getAuditLogs();
  const byAgent = Array.from(agents.values()).map((a) => {
    const matches = logs.filter((l) => l.agentId === a.metadata.id);
    return {
      agentId: a.metadata.id,
      agentName: a.metadata.name,
      count: matches.length,
      liveCount: matches.filter((m) => m.mode === 'live').length,
      demoCount: matches.filter((m) => m.mode === 'demo').length,
    };
  });

  const avgDurationMs =
    logs.length > 0 ? Math.round(logs.reduce((s, l) => s + l.durationMs, 0) / logs.length) : 0;

  res.json({
    logs,
    stats: {
      totalRuns: logs.length,
      liveRuns: logs.filter((l) => l.mode === 'live').length,
      demoRuns: logs.filter((l) => l.mode === 'demo').length,
      avgDurationMs,
      byAgent,
    },
  });
});

app.delete('/api/admin/audit-logs', (_req: Request, res: Response) => {
  const logs = resetAuditLogs();
  res.json({ status: 'reset', count: logs.length });
});

app.post('/api/agents/:agentId/run', upload.single('file'), async (req: Request, res: Response) => {
  const agentId = req.params.agentId as AgentId;
  const agent = agents.get(agentId);

  if (!agent) {
    res.status(404).json({ error: `Unknown or unregistered agent: ${agentId}` });
    return;
  }

  // Support both JSON body and multipart/form-data (for Document Verification uploads)
  let inputPayload: unknown = req.body;
  let demoModeOverride: boolean | undefined;

  if (req.body && typeof req.body === 'object' && 'payload' in req.body && typeof req.body.payload === 'string') {
    try {
      inputPayload = JSON.parse(req.body.payload);
    } catch {
      res.status(400).json({ error: 'Invalid JSON in multipart payload field.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object' && 'input' in req.body) {
    inputPayload = req.body.input;
  }

  if (req.body && typeof req.body === 'object' && 'demoMode' in req.body) {
    const rawDemo = req.body.demoMode;
    if (typeof rawDemo === 'boolean') demoModeOverride = rawDemo;
    if (typeof rawDemo === 'string') demoModeOverride = rawDemo.toLowerCase() === 'true';
  }

  const actorName =
    (typeof req.headers['x-user-name'] === 'string' && req.headers['x-user-name'].trim()) ||
    (req.body && typeof req.body === 'object' && typeof req.body.actorName === 'string' && req.body.actorName.trim()) ||
    'Ananya Sharma';

  const applicationContext =
    (typeof req.headers['x-app-context'] === 'string' && req.headers['x-app-context'].trim()) ||
    (req.body && typeof req.body === 'object' && typeof req.body.applicationContext === 'string' && req.body.applicationContext.trim()) ||
    'Enterprise Operations Portal';

  if (req.file && inputPayload && typeof inputPayload === 'object') {
    (inputPayload as Record<string, unknown>).uploadedFile = {
      filename: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      base64: req.file.buffer.toString('base64'),
    };
  }

  const sse = createSseStream(res);
  const runStart = Date.now();
  const capturedSteps: AgentEvent[] = [];
  const toolsUsed: string[] = [];
  let finalEvent: AgentEvent | undefined;

  try {
    await agent.run(inputPayload, {
      demoMode: demoModeOverride,
      emit: (rawEvent) => {
        const event = rawEvent as AgentEvent;
        capturedSteps.push(event);
        if (event.type === 'tool_call') {
          const cleanName = event.title.replace(/^(Calling|Running)\s+/i, '').trim();
          if (cleanName && !toolsUsed.includes(cleanName)) {
            toolsUsed.push(cleanName);
          }
        }
        if (event.type === 'final') {
          finalEvent = event;
        }
        sse.emit(event);
      },
    });

    if (finalEvent) {
      const { verdictSummary, businessImpact } = summarizeVerdict(agentId, finalEvent.result);
      addAuditLog({
        timestamp: new Date().toISOString(),
        actorName,
        applicationContext,
        agentId,
        agentName: agent.metadata.name,
        mode: finalEvent.mode ?? (demoModeOverride ? 'demo' : 'live'),
        operationSummary: summarizeOperation(agentId, inputPayload),
        verdictSummary,
        businessImpact,
        durationMs: finalEvent.durationMs || Date.now() - runStart,
        toolsUsed,
        steps: capturedSteps,
      });
    }
  } catch (err) {
    const errEvent: AgentEvent = {
      type: 'error',
      title: 'Execution interrupted',
      detail: err instanceof Error ? err.message : 'Unexpected agent execution error',
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - runStart,
    };
    capturedSteps.push(errEvent);
    addAuditLog({
      timestamp: new Date().toISOString(),
      actorName,
      applicationContext,
      agentId,
      agentName: agent.metadata.name,
      mode: demoModeOverride ? 'demo' : 'live',
      operationSummary: summarizeOperation(agentId, inputPayload),
      verdictSummary: 'Execution Interrupted',
      businessImpact: errEvent.detail,
      durationMs: Date.now() - runStart,
      toolsUsed,
      steps: capturedSteps,
    });
    sse.emit(errEvent);
  } finally {
    sse.close();
  }
});

app.listen(config.port, () => {
  console.log(`AgentHub server listening on http://localhost:${config.port} (model=${config.geminiModel}, demoFallback=${config.demoMode})`);
});
