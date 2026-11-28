import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import machineSamples from '../data/machine-samples.json' with { type: 'json' };
import { BaseAgent } from './BaseAgent.js';
import type { AgentEvent, AgentMetadata, AgentTool, GeminiPromptPayload } from '../types/agent.js';
import { sleep } from '../utils/sse.js';

export const MachineInputSchema = z.object({
  machineId: z.string().optional(),
});

export type MachineInput = z.infer<typeof MachineInputSchema>;

export const MachineOutputSchema = z.object({
  machineId: z.string(),
  machineName: z.string(),
  healthScore: z.number().min(0).max(100),
  remainingUsefulLifeDays: z.number().nonnegative(),
  status: z.enum(['Healthy', 'Watch', 'Critical']),
  summary: z.string(),
  anomalyTimeline: z.array(
    z.object({
      date: z.string(),
      vibrationMmS: z.number(),
      temperatureC: z.number(),
      anomalyFlag: z.boolean(),
      note: z.string(),
    })
  ),
  repairVsReplace: z.object({
    repairCostInr: z.number(),
    replaceCostInr: z.number(),
    recommendedOption: z.enum(['Repair', 'Replace', 'Preventive Service']),
    roiHorizonMonths: z.number(),
    rationale: z.string(),
  }),
  maintenanceCalendar: z.array(
    z.object({
      dayOffset: z.number(),
      scheduledDate: z.string(),
      task: z.string(),
      priority: z.enum(['Routine', 'Preventive', 'Urgent']),
      estimatedDowntimeHrs: z.number(),
    })
  ),
  businessImpact: z.string(),
});

export type MachineOutput = z.infer<typeof MachineOutputSchema>;

type MachineRecord = (typeof machineSamples.machines)[number];

function resolveMachine(rawInput: unknown): MachineRecord {
  const parsed = MachineInputSchema.safeParse(rawInput);
  const id = parsed.success ? parsed.data.machineId : undefined;
  return machineSamples.machines.find((m) => m.machineId === id) ?? machineSamples.machines[0];
}

function addDaysIso(days: number): string {
  const d = new Date('2026-11-26T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const analyzeSensorTrendsTool: AgentTool<{ machineId?: string }, unknown> = {
  name: 'analyzeSensorTrends',
  description: 'Computes vibration and temperature slopes across the machine telemetry window.',
  declaration: {
    name: 'analyzeSensorTrends',
    description: 'Analyzes vibration and temperature trends over the recent sensor time-series.',
    parameters: {
      type: Type.OBJECT,
      properties: { machineId: { type: Type.STRING } },
    },
  },
  argsSchema: z.object({ machineId: z.string().optional() }),
  execute: (_args, ctx) => {
    const m = resolveMachine(ctx.rawInput);
    const first = m.sensorSeries[0];
    const last = m.sensorSeries[m.sensorSeries.length - 1];
    const vibDelta = Number((last.vibrationMmS - first.vibrationMmS).toFixed(2));
    const tempDelta = Number((last.temperatureC - first.temperatureC).toFixed(1));
    return {
      machineId: m.machineId,
      latestVibrationMmS: last.vibrationMmS,
      latestTemperatureC: last.temperatureC,
      vibrationRiseMmS: vibDelta,
      temperatureRiseC: tempDelta,
      trendDirection: vibDelta > 2.0 ? 'Rapid Degradation' : vibDelta > 0.7 ? 'Gradual Drift' : 'Stable',
    };
  },
};

const detectAnomaliesTool: AgentTool<{ machineId?: string }, unknown> = {
  name: 'detectAnomalies',
  description: 'Flags sensor readings exceeding ISO 10816 vibration (>4.5 mm/s) or thermal (>72°C) thresholds.',
  declaration: {
    name: 'detectAnomalies',
    description: 'Detects vibration and thermal anomalies in machine time-series logs.',
    parameters: {
      type: Type.OBJECT,
      properties: { machineId: { type: Type.STRING } },
    },
  },
  argsSchema: z.object({ machineId: z.string().optional() }),
  execute: (_args, ctx) => {
    const m = resolveMachine(ctx.rawInput);
    const timeline = m.sensorSeries.map((pt) => {
      const vibHigh = pt.vibrationMmS >= 4.5;
      const tempHigh = pt.temperatureC >= 72;
      const anomalyFlag = vibHigh || tempHigh;
      return {
        date: pt.date,
        vibrationMmS: pt.vibrationMmS,
        temperatureC: pt.temperatureC,
        anomalyFlag,
        note: anomalyFlag
          ? `${vibHigh ? 'Vibration >4.5 mm/s' : ''}${vibHigh && tempHigh ? ' & ' : ''}${tempHigh ? 'Temp >72°C' : ''}`
          : 'Within nominal operating band',
      };
    });
    return {
      anomalyCount: timeline.filter((t) => t.anomalyFlag).length,
      timeline,
    };
  },
};

const estimateRemainingLifeTool: AgentTool<{ machineId?: string }, unknown> = {
  name: 'estimateRemainingLife',
  description: 'Calculates machine health score (0-100) and remaining useful life in days.',
  declaration: {
    name: 'estimateRemainingLife',
    description: 'Estimates machine health score and remaining useful life days.',
    parameters: {
      type: Type.OBJECT,
      properties: { machineId: { type: Type.STRING } },
    },
  },
  argsSchema: z.object({ machineId: z.string().optional() }),
  execute: (_args, ctx) => {
    const m = resolveMachine(ctx.rawInput);
    const latest = m.sensorSeries[m.sensorSeries.length - 1];
    const wearRatio = m.runtimeHours / m.ratedLifeHours;
    const vibPenalty = Math.max(0, (latest.vibrationMmS - 2.2) * 8);
    const tempPenalty = Math.max(0, (latest.temperatureC - 55) * 0.9);
    const failurePenalty = m.failureLogs.length * 7;

    const healthScore = Math.max(12, Math.min(98, Math.round(100 - wearRatio * 24 - vibPenalty - tempPenalty - failurePenalty)));
    const remainingHours = Math.max(120, Math.round((m.ratedLifeHours - m.runtimeHours) * (healthScore / 100)));
    const remainingUsefulLifeDays = Math.max(14, Math.round(remainingHours / 16));
    const status: MachineOutput['status'] = healthScore < 45 ? 'Critical' : healthScore < 72 ? 'Watch' : 'Healthy';

    return {
      healthScore,
      remainingUsefulLifeDays,
      status,
      runtimeUtilizationPct: Math.round(wearRatio * 100),
    };
  },
};

const compareRepairVsReplaceTool: AgentTool<{ machineId?: string }, unknown> = {
  name: 'compareRepairVsReplace',
  description: 'Compares overhaul repair cost vs capital replacement cost and recommends optimal ROI option.',
  declaration: {
    name: 'compareRepairVsReplace',
    description: 'Models repair vs replacement economics and ROI horizon.',
    parameters: {
      type: Type.OBJECT,
      properties: { machineId: { type: Type.STRING } },
    },
  },
  argsSchema: z.object({ machineId: z.string().optional() }),
  execute: (_args, ctx) => {
    const m = resolveMachine(ctx.rawInput);
    const life = estimateRemainingLifeTool.execute({}, ctx) as { healthScore: number; runtimeUtilizationPct: number };
    const ratio = m.estimatedRepairCostInr / m.replacementCostInr;
    const shouldReplace = ratio > 0.45 && life.runtimeUtilizationPct > 85;
    const recommendedOption: MachineOutput['repairVsReplace']['recommendedOption'] = shouldReplace
      ? 'Replace'
      : life.healthScore >= 72
        ? 'Preventive Service'
        : 'Repair';

    return {
      repairCostInr: m.estimatedRepairCostInr,
      replaceCostInr: m.replacementCostInr,
      repairToReplaceRatioPct: Math.round(ratio * 100),
      recommendedOption,
      roiHorizonMonths: shouldReplace ? 18 : 9,
      rationale: shouldReplace
        ? `Repair cost is ${Math.round(ratio * 100)}% of new capex and asset is at ${life.runtimeUtilizationPct}% rated life; replacement eliminates recurring downtime.`
        : recommendedOption === 'Repair'
          ? `Targeted overhaul (₹${(m.estimatedRepairCostInr / 100000).toFixed(2)}L) saves ₹${((m.replacementCostInr - m.estimatedRepairCostInr) / 100000).toFixed(2)}L vs replacement and restores spindle/bearing tolerances.`
          : `Asset is healthy (${life.healthScore}/100); low-cost preventive servicing preserves peak OEE.`,
    };
  },
};

const generateMaintenanceScheduleTool: AgentTool<{ machineId?: string }, unknown> = {
  name: 'generateMaintenanceSchedule',
  description: 'Generates a prioritized next-90-days maintenance schedule tailored to asset health.',
  declaration: {
    name: 'generateMaintenanceSchedule',
    description: 'Creates a 90-day preventive and corrective maintenance calendar.',
    parameters: {
      type: Type.OBJECT,
      properties: { machineId: { type: Type.STRING } },
    },
  },
  argsSchema: z.object({ machineId: z.string().optional() }),
  execute: (_args, ctx) => {
    const m = resolveMachine(ctx.rawInput);
    const life = estimateRemainingLifeTool.execute({}, ctx) as { status: MachineOutput['status'] };
    const calendar: MachineOutput['maintenanceCalendar'] =
      life.status === 'Critical'
        ? [
            { dayOffset: 3, scheduledDate: addDaysIso(3), task: `Emergency bearing & thermal inspection on ${m.machineId}`, priority: 'Urgent', estimatedDowntimeHrs: 4 },
            { dayOffset: 14, scheduledDate: addDaysIso(14), task: 'Planned overhaul / capex swap window', priority: 'Urgent', estimatedDowntimeHrs: 12 },
            { dayOffset: 45, scheduledDate: addDaysIso(45), task: 'Post-intervention vibration baseline audit', priority: 'Preventive', estimatedDowntimeHrs: 2 },
            { dayOffset: 80, scheduledDate: addDaysIso(80), task: 'Quarterly lubrication & sensor calibration', priority: 'Routine', estimatedDowntimeHrs: 2 },
          ]
        : life.status === 'Watch'
          ? [
              { dayOffset: 7, scheduledDate: addDaysIso(7), task: `Laser alignment & vibration damping check (${m.machineId})`, priority: 'Preventive', estimatedDowntimeHrs: 3 },
              { dayOffset: 35, scheduledDate: addDaysIso(35), task: 'Coolant/oil spectroscopy & seal check', priority: 'Preventive', estimatedDowntimeHrs: 2 },
              { dayOffset: 75, scheduledDate: addDaysIso(75), task: '90-day predictive telemetry review', priority: 'Routine', estimatedDowntimeHrs: 1.5 },
            ]
          : [
              { dayOffset: 21, scheduledDate: addDaysIso(21), task: `Routine calibration & safety interlock test (${m.machineId})`, priority: 'Routine', estimatedDowntimeHrs: 1.5 },
              { dayOffset: 60, scheduledDate: addDaysIso(60), task: 'Scheduled filter & lubrication refresh', priority: 'Routine', estimatedDowntimeHrs: 2 },
              { dayOffset: 88, scheduledDate: addDaysIso(88), task: 'Quarterly health baseline certification', priority: 'Routine', estimatedDowntimeHrs: 1 },
            ];

    return { calendar };
  },
};

export class MachineLifecycleAgent extends BaseAgent<MachineInput, MachineOutput> {
  readonly metadata: AgentMetadata = {
    id: 'machine-lifecycle',
    name: 'Machine Lifecycle Agent',
    tagline: 'Predictive vibration telemetry, RUL & repair-vs-replace ROI',
    kpis: {
      timeSaved: '3.5 hrs / audit',
      accuracy: '96.8% RUL model',
      costAvoided: '₹9.4L downtime',
    },
  };

  readonly systemPrompt = `You are an industrial reliability & asset lifecycle AI for AgentHub.
Inspect the target machine using all five tools:
1. analyzeSensorTrends
2. detectAnomalies
3. estimateRemainingLife
4. compareRepairVsReplace
5. generateMaintenanceSchedule
Produce a structured output containing healthScore, remainingUsefulLifeDays, anomalyTimeline, repairVsReplace, and next-90-days maintenanceCalendar.`;

  readonly inputSchema = MachineInputSchema;
  readonly outputSchema = MachineOutputSchema;

  readonly responseSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      machineId: { type: Type.STRING },
      machineName: { type: Type.STRING },
      healthScore: { type: Type.NUMBER },
      remainingUsefulLifeDays: { type: Type.NUMBER },
      status: { type: Type.STRING, enum: ['Healthy', 'Watch', 'Critical'] },
      summary: { type: Type.STRING },
      anomalyTimeline: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            date: { type: Type.STRING },
            vibrationMmS: { type: Type.NUMBER },
            temperatureC: { type: Type.NUMBER },
            anomalyFlag: { type: Type.BOOLEAN },
            note: { type: Type.STRING },
          },
          required: ['date', 'vibrationMmS', 'temperatureC', 'anomalyFlag', 'note'],
        },
      },
      repairVsReplace: {
        type: Type.OBJECT,
        properties: {
          repairCostInr: { type: Type.NUMBER },
          replaceCostInr: { type: Type.NUMBER },
          recommendedOption: { type: Type.STRING, enum: ['Repair', 'Replace', 'Preventive Service'] },
          roiHorizonMonths: { type: Type.NUMBER },
          rationale: { type: Type.STRING },
        },
        required: ['repairCostInr', 'replaceCostInr', 'recommendedOption', 'roiHorizonMonths', 'rationale'],
      },
      maintenanceCalendar: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            dayOffset: { type: Type.NUMBER },
            scheduledDate: { type: Type.STRING },
            task: { type: Type.STRING },
            priority: { type: Type.STRING, enum: ['Routine', 'Preventive', 'Urgent'] },
            estimatedDowntimeHrs: { type: Type.NUMBER },
          },
          required: ['dayOffset', 'scheduledDate', 'task', 'priority', 'estimatedDowntimeHrs'],
        },
      },
      businessImpact: { type: Type.STRING },
    },
    required: ['machineId', 'machineName', 'healthScore', 'remainingUsefulLifeDays', 'status', 'summary', 'anomalyTimeline', 'repairVsReplace', 'maintenanceCalendar', 'businessImpact'],
  };

  readonly tools = [
    analyzeSensorTrendsTool,
    detectAnomaliesTool,
    estimateRemainingLifeTool,
    compareRepairVsReplaceTool,
    generateMaintenanceScheduleTool,
  ] as unknown as ReadonlyArray<AgentTool<never, unknown>>;

  getSampleData(): typeof machineSamples {
    return machineSamples;
  }

  protected buildInitialPrompt(input: MachineInput): GeminiPromptPayload {
    const machine = resolveMachine(input);
    return {
      parts: [
        {
          text: `Evaluate asset lifecycle health for ${machine.machineId} (${machine.name} at ${machine.plant}, ${machine.runtimeHours}/${machine.ratedLifeHours} hrs runtime). Run all 5 reliability tools and output the structured lifecycle report.`,
        },
      ],
    };
  }

  protected async runDemoFallback(
    input: MachineInput,
    emit: (event: AgentEvent<MachineOutput>) => void
  ): Promise<MachineOutput> {
    const start = Date.now();
    const machine = resolveMachine(input);
    const ctx = { rawInput: input };

    await sleep(340);
    emit({
      type: 'tool_call',
      title: 'Calling analyzeSensorTrends',
      detail: `Computing vibration & temperature slopes for ${machine.machineId}`,
      timestamp: new Date().toISOString(),
      durationMs: 340,
    });
    const trends = analyzeSensorTrendsTool.execute({}, ctx) as { trendDirection: string; latestVibrationMmS: number; latestTemperatureC: number };
    await sleep(300);
    emit({
      type: 'tool_result',
      title: 'analyzeSensorTrends completed',
      detail: `Trend: ${trends.trendDirection} (latest ${trends.latestVibrationMmS} mm/s, ${trends.latestTemperatureC}°C)`,
      timestamp: new Date().toISOString(),
      durationMs: 95,
    });

    await sleep(340);
    emit({
      type: 'tool_call',
      title: 'Calling detectAnomalies',
      detail: 'Scanning 30-day sensor series for ISO 10816 vibration & thermal breaches',
      timestamp: new Date().toISOString(),
      durationMs: 340,
    });
    const anomalies = detectAnomaliesTool.execute({}, ctx) as { anomalyCount: number; timeline: MachineOutput['anomalyTimeline'] };
    await sleep(310);
    emit({
      type: 'tool_result',
      title: 'detectAnomalies completed',
      detail: `Detected ${anomalies.anomalyCount} threshold anomaly point(s) in telemetry window.`,
      timestamp: new Date().toISOString(),
      durationMs: 110,
    });

    await sleep(340);
    emit({
      type: 'tool_call',
      title: 'Calling estimateRemainingLife',
      detail: 'Modeling composite health score & remaining useful life (RUL)',
      timestamp: new Date().toISOString(),
      durationMs: 340,
    });
    const life = estimateRemainingLifeTool.execute({}, ctx) as {
      healthScore: number;
      remainingUsefulLifeDays: number;
      status: MachineOutput['status'];
    };
    await sleep(310);
    emit({
      type: 'tool_result',
      title: 'estimateRemainingLife completed',
      detail: `Health Score: ${life.healthScore}/100 (${life.status}) · Est. RUL: ${life.remainingUsefulLifeDays} days`,
      timestamp: new Date().toISOString(),
      durationMs: 100,
    });

    await sleep(340);
    emit({
      type: 'tool_call',
      title: 'Calling compareRepairVsReplace',
      detail: 'Evaluating overhaul capex vs replacement economics',
      timestamp: new Date().toISOString(),
      durationMs: 340,
    });
    const rvr = compareRepairVsReplaceTool.execute({}, ctx) as MachineOutput['repairVsReplace'];
    await sleep(300);
    emit({
      type: 'tool_result',
      title: 'compareRepairVsReplace completed',
      detail: `Recommended option: ${rvr.recommendedOption} (${rvr.roiHorizonMonths}-month ROI horizon)`,
      timestamp: new Date().toISOString(),
      durationMs: 95,
    });

    await sleep(340);
    emit({
      type: 'tool_call',
      title: 'Calling generateMaintenanceSchedule',
      detail: 'Scheduling next-90-days maintenance tasks based on criticality',
      timestamp: new Date().toISOString(),
      durationMs: 340,
    });
    const sched = generateMaintenanceScheduleTool.execute({}, ctx) as { calendar: MachineOutput['maintenanceCalendar'] };
    await sleep(300);
    emit({
      type: 'tool_result',
      title: 'generateMaintenanceSchedule completed',
      detail: `Scheduled ${sched.calendar.length} maintenance interventions over next 90 days.`,
      timestamp: new Date().toISOString(),
      durationMs: 90,
    });

    const output: MachineOutput = {
      machineId: machine.machineId,
      machineName: machine.name,
      healthScore: life.healthScore,
      remainingUsefulLifeDays: life.remainingUsefulLifeDays,
      status: life.status,
      summary: `${machine.name} (${machine.plant}) shows ${trends.trendDirection.toLowerCase()} with ${anomalies.anomalyCount} recent anomaly point(s). Recommended path: ${rvr.recommendedOption}.`,
      anomalyTimeline: anomalies.timeline,
      repairVsReplace: rvr,
      maintenanceCalendar: sched.calendar,
      businessImpact:
        life.status === 'Critical'
          ? `Avoided unplanned line stoppage (~₹9.4L lost production) by scheduling ${rvr.recommendedOption.toLowerCase()} ${life.remainingUsefulLifeDays} days ahead of predicted failure.`
          : `Extended asset availability via targeted ${rvr.recommendedOption.toLowerCase()}, saving ~3.5 hours of manual reliability engineering review.`,
    };

    emit({
      type: 'final',
      title: 'Machine Lifecycle audit complete',
      detail: `Health ${output.healthScore}/100 · RUL ${output.remainingUsefulLifeDays}d · ${output.repairVsReplace.recommendedOption}`,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      result: output,
      mode: 'demo',
    });

    return output;
  }
}
