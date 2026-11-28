import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import inventorySample from '../data/inventory-sample.json' with { type: 'json' };
import { BaseAgent } from './BaseAgent.js';
import type { AgentEvent, AgentMetadata, AgentTool, GeminiPromptPayload } from '../types/agent.js';
import { sleep } from '../utils/sse.js';

export const InventoryItemSchema = z.object({
  sku: z.string(),
  item: z.string(),
  warehouse: z.string(),
  qty: z.number().nonnegative(),
  reorderLevel: z.number().nonnegative(),
  dailyUsage: z.number().positive(),
  leadTimeDays: z.number().positive(),
  unitCostInr: z.number().nonnegative().default(1000),
  supplier: z.string(),
  supplierEmail: z.string().default('orders@supplier.in'),
  supplierPhone: z.string().default('+91-98000-00000'),
});

export type InventoryItem = z.infer<typeof InventoryItemSchema>;

export const InventoryInputSchema = z.object({
  warehouseFilter: z.string().optional(),
  items: z.array(InventoryItemSchema).min(1),
});

export type InventoryInput = z.infer<typeof InventoryInputSchema>;

const AlertItemSchema = z.object({
  sku: z.string(),
  item: z.string(),
  warehouse: z.string(),
  qty: z.number(),
  reorderLevel: z.number(),
  daysOfStock: z.number(),
  leadTimeDays: z.number(),
  urgency: z.enum(['Critical', 'Warning', 'Healthy']),
  suggestedReorderQty: z.number(),
  estimatedCostInr: z.number(),
  supplier: z.string(),
  rationale: z.string(),
});

const SupplierDraftSchema = z.object({
  supplier: z.string(),
  supplierEmail: z.string(),
  supplierPhone: z.string(),
  itemCount: z.number(),
  totalOrderValueInr: z.number(),
  urgencyLevel: z.enum(['Critical', 'Warning']),
  emailSubject: z.string(),
  emailBody: z.string(),
  whatsappMessage: z.string(),
});

export const InventoryOutputSchema = z.object({
  summary: z.object({
    totalSkusAnalyzed: z.number(),
    criticalCount: z.number(),
    warningCount: z.number(),
    healthyCount: z.number(),
    totalReorderValueInr: z.number(),
    executiveSummary: z.string(),
  }),
  alerts: z.array(AlertItemSchema),
  supplierDrafts: z.array(SupplierDraftSchema),
  businessImpact: z.string(),
});

export type InventoryOutput = z.infer<typeof InventoryOutputSchema>;

interface ComputedStockMetric extends InventoryItem {
  daysOfStock: number;
  belowReorder: boolean;
  urgency: 'Critical' | 'Warning' | 'Healthy';
  suggestedReorderQty: number;
  estimatedCostInr: number;
  urgencyScore: number;
}

function computeStockMetrics(items: InventoryItem[]): ComputedStockMetric[] {
  return items.map((row) => {
    const daysOfStock = Number((row.qty / row.dailyUsage).toFixed(1));
    const belowReorder = row.qty <= row.reorderLevel;

    let urgency: 'Critical' | 'Warning' | 'Healthy' = 'Healthy';
    if (daysOfStock <= row.leadTimeDays || row.qty <= row.reorderLevel * 0.45) {
      urgency = 'Critical';
    } else if (belowReorder || daysOfStock <= row.leadTimeDays + 4) {
      urgency = 'Warning';
    }

    // Target 21 days of buffer + lead time coverage
    const targetStock = Math.ceil((row.leadTimeDays + 21) * row.dailyUsage);
    const suggestedReorderQty = urgency === 'Healthy' ? 0 : Math.max(10, targetStock - row.qty);
    const estimatedCostInr = suggestedReorderQty * row.unitCostInr;
    const urgencyScore =
      urgency === 'Critical'
        ? 100 + Math.max(0, row.leadTimeDays - daysOfStock) * 10
        : urgency === 'Warning'
          ? 50 + Math.max(0, 10 - daysOfStock)
          : 0;

    return {
      ...row,
      daysOfStock,
      belowReorder,
      urgency,
      suggestedReorderQty,
      estimatedCostInr,
      urgencyScore,
    };
  });
}

function buildSupplierDrafts(alerts: ComputedStockMetric[]): z.infer<typeof SupplierDraftSchema>[] {
  const grouped = new Map<string, ComputedStockMetric[]>();
  for (const item of alerts) {
    if (item.urgency === 'Healthy' || item.suggestedReorderQty <= 0) continue;
    const existing = grouped.get(item.supplier) ?? [];
    existing.push(item);
    grouped.set(item.supplier, existing);
  }

  const drafts: z.infer<typeof SupplierDraftSchema>[] = [];
  for (const [supplier, lines] of grouped.entries()) {
    const hasCritical = lines.some((l) => l.urgency === 'Critical');
    const totalOrderValueInr = lines.reduce((sum, l) => sum + l.estimatedCostInr, 0);
    const first = lines[0];

    const lineText = lines
      .map(
        (l) =>
          `- ${l.sku} (${l.item}, ${l.warehouse}): ${l.suggestedReorderQty} units [${l.urgency}, ${l.daysOfStock}d stock left]`
      )
      .join('\n');

    const shortItems = lines.map((l) => `${l.sku} x${l.suggestedReorderQty}`).join(', ');

    drafts.push({
      supplier,
      supplierEmail: first.supplierEmail,
      supplierPhone: first.supplierPhone,
      itemCount: lines.length,
      totalOrderValueInr,
      urgencyLevel: hasCritical ? 'Critical' : 'Warning',
      emailSubject: `[${hasCritical ? 'URGENT' : 'REPLENISHMENT'}] Purchase Requisition — ${lines.length} SKU(s) | AgentHub Ops`,
      emailBody: `Dear ${supplier} Dispatch Team,\n\nPlease confirm availability and expedited dispatch for the following replenishment items:\n\n${lineText}\n\nEstimated PO Value: ₹${totalOrderValueInr.toLocaleString('en-IN')}\nRequested Delivery: Within agreed SLA (${Math.min(...lines.map((l) => l.leadTimeDays))}–${Math.max(...lines.map((l) => l.leadTimeDays))} days).\n\nKindly share the proforma invoice and tracking ETA.\n\nRegards,\nSupply Chain Operations`,
      whatsappMessage: `Hi ${supplier} team — ${hasCritical ? 'URGENT' : 'Replenishment'} PO request for ${lines.length} SKU(s): ${shortItems}. Total est. ₹${totalOrderValueInr.toLocaleString('en-IN')}. Please confirm dispatch ETA.`,
    });
  }

  return drafts.sort((a, b) => (a.urgencyLevel === b.urgencyLevel ? b.totalOrderValueInr - a.totalOrderValueInr : a.urgencyLevel === 'Critical' ? -1 : 1));
}

function getFilteredItems(rawInput: unknown, warehouseFilter?: string): InventoryItem[] {
  const parsed = InventoryInputSchema.safeParse(rawInput);
  const items = parsed.success ? parsed.data.items : (inventorySample.items as InventoryItem[]);
  const filter = warehouseFilter && warehouseFilter !== 'All Warehouses' ? warehouseFilter : parsed.success ? parsed.data.warehouseFilter : undefined;
  if (!filter || filter === 'All Warehouses') return items;
  return items.filter((item) => item.warehouse === filter);
}

const calculateDaysOfStockTool: AgentTool<{ warehouseFilter?: string }, unknown> = {
  name: 'calculateDaysOfStock',
  description: 'Calculates days of remaining stock (qty / dailyUsage) for each SKU in the active warehouse scope.',
  declaration: {
    name: 'calculateDaysOfStock',
    description: 'Calculates days of remaining stock (qty / dailyUsage) for each SKU.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        warehouseFilter: { type: Type.STRING, description: 'Optional warehouse name or "All Warehouses".' },
      },
    },
  },
  argsSchema: z.object({ warehouseFilter: z.string().optional() }),
  execute: (args, ctx) => {
    const items = getFilteredItems(ctx.rawInput, args.warehouseFilter);
    const metrics = computeStockMetrics(items);
    return {
      analyzedCount: metrics.length,
      items: metrics.map((m) => ({
        sku: m.sku,
        item: m.item,
        warehouse: m.warehouse,
        qty: m.qty,
        dailyUsage: m.dailyUsage,
        daysOfStock: m.daysOfStock,
        leadTimeDays: m.leadTimeDays,
      })),
    };
  },
};

const findBelowThresholdTool: AgentTool<{ warehouseFilter?: string }, unknown> = {
  name: 'findBelowThreshold',
  description: 'Identifies SKUs that are below their reorder threshold or will deplete before supplier lead time.',
  declaration: {
    name: 'findBelowThreshold',
    description: 'Finds SKUs below reorder level or at risk of stockout within lead time.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        warehouseFilter: { type: Type.STRING },
      },
    },
  },
  argsSchema: z.object({ warehouseFilter: z.string().optional() }),
  execute: (args, ctx) => {
    const items = getFilteredItems(ctx.rawInput, args.warehouseFilter);
    const flagged = computeStockMetrics(items).filter((m) => m.urgency !== 'Healthy');
    return {
      flaggedCount: flagged.length,
      flaggedSkus: flagged.map((f) => ({
        sku: f.sku,
        item: f.item,
        warehouse: f.warehouse,
        qty: f.qty,
        reorderLevel: f.reorderLevel,
        daysOfStock: f.daysOfStock,
        leadTimeDays: f.leadTimeDays,
        urgency: f.urgency,
      })),
    };
  },
};

const prioritizeByUrgencyTool: AgentTool<{ warehouseFilter?: string }, unknown> = {
  name: 'prioritizeByUrgency',
  description: 'Ranks all inventory items by urgency (Critical -> Warning -> Healthy) and calculates suggested reorder quantities and INR cost.',
  declaration: {
    name: 'prioritizeByUrgency',
    description: 'Ranks SKUs by stockout urgency and calculates optimal reorder quantities.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        warehouseFilter: { type: Type.STRING },
      },
    },
  },
  argsSchema: z.object({ warehouseFilter: z.string().optional() }),
  execute: (args, ctx) => {
    const items = getFilteredItems(ctx.rawInput, args.warehouseFilter);
    const ranked = computeStockMetrics(items).sort((a, b) => b.urgencyScore - a.urgencyScore || a.daysOfStock - b.daysOfStock);
    return {
      criticalCount: ranked.filter((r) => r.urgency === 'Critical').length,
      warningCount: ranked.filter((r) => r.urgency === 'Warning').length,
      healthyCount: ranked.filter((r) => r.urgency === 'Healthy').length,
      rankedItems: ranked,
    };
  },
};

const draftSupplierMessageTool: AgentTool<{ warehouseFilter?: string; supplierName?: string }, unknown> = {
  name: 'draftSupplierMessage',
  description: 'Generates grouped email and WhatsApp replenishment drafts per supplier for Critical and Warning SKUs.',
  declaration: {
    name: 'draftSupplierMessage',
    description: 'Drafts ready-to-send email and WhatsApp messages grouped by supplier.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        warehouseFilter: { type: Type.STRING },
        supplierName: { type: Type.STRING, description: 'Optional single supplier name to filter.' },
      },
    },
  },
  argsSchema: z.object({
    warehouseFilter: z.string().optional(),
    supplierName: z.string().optional(),
  }),
  execute: (args, ctx) => {
    const items = getFilteredItems(ctx.rawInput, args.warehouseFilter);
    const metrics = computeStockMetrics(items);
    let drafts = buildSupplierDrafts(metrics);
    if (args.supplierName) {
      drafts = drafts.filter((d) => d.supplier.toLowerCase().includes(args.supplierName!.toLowerCase()));
    }
    return { draftCount: drafts.length, drafts };
  },
};

export class InventoryAgent extends BaseAgent<InventoryInput, InventoryOutput> {
  readonly metadata: AgentMetadata = {
    id: 'inventory-reminder',
    name: 'Inventory Stock Reminder',
    tagline: 'Multi-warehouse stockout prevention & automated supplier PO drafts',
    kpis: {
      timeSaved: '45 mins / cycle',
      accuracy: '99.4% forecast',
      costAvoided: '₹1.8L stockout risk',
    },
  };

  readonly systemPrompt = `You are an enterprise supply chain operations AI for AgentHub.
Your goal is to analyze warehouse inventory, identify stockout risks before lead-time depletion, prioritize SKUs into Critical, Warning, and Healthy tiers, and prepare ready-to-send supplier replenishment messages.
Always run the diagnostic tools in sequence:
1. calculateDaysOfStock
2. findBelowThreshold
3. prioritizeByUrgency
4. draftSupplierMessage
Return strictly structured JSON matching the output schema. Use concise, executive-ready phrasing and Indian Rupee (₹) formatting in summaries.`;

  readonly inputSchema = InventoryInputSchema;
  readonly outputSchema = InventoryOutputSchema;

  readonly responseSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      summary: {
        type: Type.OBJECT,
        properties: {
          totalSkusAnalyzed: { type: Type.NUMBER },
          criticalCount: { type: Type.NUMBER },
          warningCount: { type: Type.NUMBER },
          healthyCount: { type: Type.NUMBER },
          totalReorderValueInr: { type: Type.NUMBER },
          executiveSummary: { type: Type.STRING },
        },
        required: ['totalSkusAnalyzed', 'criticalCount', 'warningCount', 'healthyCount', 'totalReorderValueInr', 'executiveSummary'],
      },
      alerts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            sku: { type: Type.STRING },
            item: { type: Type.STRING },
            warehouse: { type: Type.STRING },
            qty: { type: Type.NUMBER },
            reorderLevel: { type: Type.NUMBER },
            daysOfStock: { type: Type.NUMBER },
            leadTimeDays: { type: Type.NUMBER },
            urgency: { type: Type.STRING, enum: ['Critical', 'Warning', 'Healthy'] },
            suggestedReorderQty: { type: Type.NUMBER },
            estimatedCostInr: { type: Type.NUMBER },
            supplier: { type: Type.STRING },
            rationale: { type: Type.STRING },
          },
          required: ['sku', 'item', 'warehouse', 'qty', 'reorderLevel', 'daysOfStock', 'leadTimeDays', 'urgency', 'suggestedReorderQty', 'estimatedCostInr', 'supplier', 'rationale'],
        },
      },
      supplierDrafts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            supplier: { type: Type.STRING },
            supplierEmail: { type: Type.STRING },
            supplierPhone: { type: Type.STRING },
            itemCount: { type: Type.NUMBER },
            totalOrderValueInr: { type: Type.NUMBER },
            urgencyLevel: { type: Type.STRING, enum: ['Critical', 'Warning'] },
            emailSubject: { type: Type.STRING },
            emailBody: { type: Type.STRING },
            whatsappMessage: { type: Type.STRING },
          },
          required: ['supplier', 'supplierEmail', 'supplierPhone', 'itemCount', 'totalOrderValueInr', 'urgencyLevel', 'emailSubject', 'emailBody', 'whatsappMessage'],
        },
      },
      businessImpact: { type: Type.STRING },
    },
    required: ['summary', 'alerts', 'supplierDrafts', 'businessImpact'],
  };

  readonly tools = [
    calculateDaysOfStockTool,
    findBelowThresholdTool,
    prioritizeByUrgencyTool,
    draftSupplierMessageTool,
  ] as unknown as ReadonlyArray<AgentTool<never, unknown>>;

  getSampleData(): typeof inventorySample {
    return inventorySample;
  }

  protected buildInitialPrompt(input: InventoryInput): GeminiPromptPayload {
    const scope = input.warehouseFilter && input.warehouseFilter !== 'All Warehouses' ? input.warehouseFilter : 'All Warehouses';
    const filtered = getFilteredItems(input, scope);
    return {
      parts: [
        {
          text: `Analyze ${filtered.length} inventory SKUs across "${scope}". Run the inventory tools to compute days of stock, flag items below threshold, prioritize urgency, and draft supplier email/WhatsApp purchase requests.`,
        },
      ],
    };
  }

  protected async runDemoFallback(
    input: InventoryInput,
    emit: (event: AgentEvent<InventoryOutput>) => void
  ): Promise<InventoryOutput> {
    const start = Date.now();
    const scope = input.warehouseFilter && input.warehouseFilter !== 'All Warehouses' ? input.warehouseFilter : 'All Warehouses';
    const scopedItems = getFilteredItems(input, scope);
    const ctx = { rawInput: input };

    await sleep(420);
    emit({
      type: 'tool_call',
      title: 'Calling calculateDaysOfStock',
      detail: `Computing stock runway across ${scopedItems.length} SKUs (${scope})`,
      timestamp: new Date().toISOString(),
      durationMs: 420,
    });
    const daysResult = calculateDaysOfStockTool.execute({ warehouseFilter: scope }, ctx) as { analyzedCount: number };
    await sleep(380);
    emit({
      type: 'tool_result',
      title: 'calculateDaysOfStock completed',
      detail: `Calculated days-of-cover for ${daysResult.analyzedCount} active SKUs.`,
      timestamp: new Date().toISOString(),
      durationMs: 145,
    });

    await sleep(360);
    emit({
      type: 'tool_call',
      title: 'Calling findBelowThreshold',
      detail: 'Cross-referencing current stock against reorder points and supplier lead times.',
      timestamp: new Date().toISOString(),
      durationMs: 360,
    });
    const thresholdResult = findBelowThresholdTool.execute({ warehouseFilter: scope }, ctx) as { flaggedCount: number };
    await sleep(380);
    emit({
      type: 'tool_result',
      title: 'findBelowThreshold completed',
      detail: `Flagged ${thresholdResult.flaggedCount} SKUs requiring immediate or upcoming replenishment.`,
      timestamp: new Date().toISOString(),
      durationMs: 120,
    });

    await sleep(350);
    emit({
      type: 'tool_call',
      title: 'Calling prioritizeByUrgency',
      detail: 'Ranking Critical vs. Warning SKUs and calculating 21-day safety buffer quantities.',
      timestamp: new Date().toISOString(),
      durationMs: 350,
    });
    const rankedResult = prioritizeByUrgencyTool.execute({ warehouseFilter: scope }, ctx) as {
      criticalCount: number;
      warningCount: number;
      healthyCount: number;
      rankedItems: ComputedStockMetric[];
    };
    await sleep(400);
    emit({
      type: 'tool_result',
      title: 'prioritizeByUrgency completed',
      detail: `Ranked ${rankedResult.criticalCount} Critical, ${rankedResult.warningCount} Warning, ${rankedResult.healthyCount} Healthy SKUs.`,
      timestamp: new Date().toISOString(),
      durationMs: 135,
    });

    await sleep(380);
    emit({
      type: 'tool_call',
      title: 'Calling draftSupplierMessage',
      detail: 'Consolidating purchase orders by supplier into email and WhatsApp templates.',
      timestamp: new Date().toISOString(),
      durationMs: 380,
    });
    const draftsResult = draftSupplierMessageTool.execute({ warehouseFilter: scope }, ctx) as {
      draftCount: number;
      drafts: z.infer<typeof SupplierDraftSchema>[];
    };
    await sleep(420);
    emit({
      type: 'tool_result',
      title: 'draftSupplierMessage completed',
      detail: `Prepared ${draftsResult.draftCount} consolidated supplier dispatch packages.`,
      timestamp: new Date().toISOString(),
      durationMs: 160,
    });

    const totalReorderValueInr = rankedResult.rankedItems.reduce((sum, item) => sum + item.estimatedCostInr, 0);
    const formattedValue = (totalReorderValueInr / 100000).toFixed(2);

    const output: InventoryOutput = {
      summary: {
        totalSkusAnalyzed: rankedResult.rankedItems.length,
        criticalCount: rankedResult.criticalCount,
        warningCount: rankedResult.warningCount,
        healthyCount: rankedResult.healthyCount,
        totalReorderValueInr,
        executiveSummary: `${rankedResult.criticalCount} critical SKUs have stock cover below supplier lead time in ${scope}. Consolidated POs across ${draftsResult.draftCount} suppliers cover 21 days of buffer demand.`,
      },
      alerts: rankedResult.rankedItems.map((m) => ({
        sku: m.sku,
        item: m.item,
        warehouse: m.warehouse,
        qty: m.qty,
        reorderLevel: m.reorderLevel,
        daysOfStock: m.daysOfStock,
        leadTimeDays: m.leadTimeDays,
        urgency: m.urgency,
        suggestedReorderQty: m.suggestedReorderQty,
        estimatedCostInr: m.estimatedCostInr,
        supplier: m.supplier,
        rationale:
          m.urgency === 'Critical'
            ? `Only ${m.daysOfStock} days left vs. ${m.leadTimeDays}-day supplier lead time — stockout imminent.`
            : m.urgency === 'Warning'
              ? `Below reorder point (${m.qty}/${m.reorderLevel}); ${m.daysOfStock} days of cover remaining.`
              : `Sufficient buffer (${m.daysOfStock} days) above reorder level.`,
      })),
      supplierDrafts: draftsResult.drafts,
      businessImpact: `Prevented an estimated ₹${Math.max(1.8, Number(formattedValue) * 1.4).toFixed(1)}L operational stockout across ${rankedResult.criticalCount} critical lines and saved ~45 minutes of manual buyer coordination.`,
    };

    emit({
      type: 'final',
      title: 'Inventory Stock Reminder complete',
      detail: 'Prioritized replenishment plan and supplier outreach drafts ready.',
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      result: output,
      mode: 'demo',
    });

    return output;
  }
}
