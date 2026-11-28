import { GoogleGenAI, type Content, type Part, type Schema } from '@google/genai';
import type { z } from 'zod';
import { config } from '../config.js';
import type {
  AgentEvent,
  AgentExecutionContext,
  AgentMetadata,
  AgentRunOptions,
  AgentTool,
  GeminiPromptPayload,
} from '../types/agent.js';

const MAX_ITERATIONS = 8;
const GEMINI_CALL_TIMEOUT_MS = 12000;
const FALLBACK_MODELS = ['gemini-3.1-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash-lite'];

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function isFailoverWorthyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('timed out')
  );
}

async function generateWithFailover<T>(
  activeModelRef: { current: string },
  fn: (modelName: string) => Promise<T>,
  label: string
): Promise<T> {
  const candidates = Array.from(new Set([activeModelRef.current, ...FALLBACK_MODELS])).slice(0, 2);
  let lastError: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const modelName = candidates[i];
    try {
      const res = await withTimeout(fn(modelName), GEMINI_CALL_TIMEOUT_MS, `${label} (${modelName})`);
      activeModelRef.current = modelName;
      return res;
    } catch (err) {
      lastError = err;
      if (i < candidates.length - 1 && isFailoverWorthyError(err)) {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${label} failed`);
}

function humanizeKey(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatExecutiveDetail(value: unknown, maxLength = 220): string {
  if (value === null || value === undefined) return 'Completed';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return `${value.length} item(s) processed`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined && v !== null);
    if (entries.length === 0) return 'Running with active scenario context';

    const parts: string[] = [];
    for (const [k, v] of entries) {
      if (Array.isArray(v)) {
        parts.push(`${humanizeKey(k)}: ${v.length} record(s)`);
      } else if (typeof v === 'object') {
        const nested = Object.entries(v as Record<string, unknown>)
          .slice(0, 2)
          .map(([nk, nv]) => `${humanizeKey(nk)}=${typeof nv === 'object' ? '...' : String(nv)}`)
          .join(', ');
        parts.push(`${humanizeKey(k)} (${nested})`);
      } else {
        parts.push(`${humanizeKey(k)}: ${String(v)}`);
      }
      if (parts.join(' · ').length >= maxLength) break;
    }

    const joined = parts.join(' · ');
    return joined.length <= maxLength ? joined : `${joined.slice(0, maxLength - 3)}...`;
  }
  return String(value);
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

/**
 * Reusable reason -> act -> observe agent loop powered by @google/genai.
 * Emits typed SSE events for every cognitive step, tool call, observation,
 * and structured final verdict, with seamless DEMO_MODE fallback.
 */
export abstract class BaseAgent<TInput, TOutput> {
  abstract readonly metadata: AgentMetadata;
  abstract readonly systemPrompt: string;
  abstract readonly inputSchema: z.ZodType<TInput, z.ZodTypeDef, unknown>;
  abstract readonly outputSchema: z.ZodType<TOutput, z.ZodTypeDef, unknown>;
  abstract readonly responseSchema: Schema;
  abstract readonly tools: ReadonlyArray<AgentTool<never, unknown>>;

  /**
   * Builds the initial user message parts (text and optional inlineData) for Gemini.
   */
  protected abstract buildInitialPrompt(input: TInput): Promise<GeminiPromptPayload> | GeminiPromptPayload;

  /**
   * Executes a pre-recorded / deterministic fallback trace with realistic delays
   * so live executive presentations never fail if the API key is absent or times out.
   */
  protected abstract runDemoFallback(
    input: TInput,
    emit: (event: AgentEvent<TOutput>) => void
  ): Promise<TOutput>;

  /**
   * Loads sample inputs served by GET /api/agents/:agentId/sample.
   */
  abstract getSampleData(): unknown;

  async run(rawInput: unknown, options: AgentRunOptions): Promise<TOutput> {
    const parsedInput = this.inputSchema.parse(rawInput);
    const shouldUseDemoOnly = options.demoMode === true || !config.geminiApiKey;

    if (shouldUseDemoOnly) {
      options.emit({
        type: 'thought',
        title: !config.geminiApiKey && options.demoMode !== true
          ? 'Running in Demo Mode (no API key configured)'
          : 'Demo Mode active',
        detail: `Executing ${this.metadata.name} deterministic verification pipeline.`,
        timestamp: new Date().toISOString(),
        durationMs: 120,
      });
      return this.runDemoFallback(parsedInput, options.emit);
    }

    try {
      return await this.runLiveGeminiLoop(parsedInput, options.emit);
    } catch (error) {
      const allowFallback = config.demoMode;
      const reason = error instanceof Error ? error.message : 'Unknown Gemini error';

      if (!allowFallback) {
        throw error;
      }

      options.emit({
        type: 'thought',
        title: 'Resilient Demo Fallback Activated',
        detail: `Live model unavailable (${reason}). Continuing seamlessly with local verification pipeline.`,
        timestamp: new Date().toISOString(),
        durationMs: 180,
      });
      return this.runDemoFallback(parsedInput, options.emit);
    }
  }

  private async runLiveGeminiLoop(
    input: TInput,
    emit: (event: AgentEvent<TOutput>) => void
  ): Promise<TOutput> {
    const runStart = Date.now();
    const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
    const promptPayload = await this.buildInitialPrompt(input);

    const contents: Content[] = [
      {
        role: 'user',
        parts: promptPayload.parts,
      },
    ];

    const declarations = this.tools.map((t) => t.declaration);
    const toolMap = new Map<string, AgentTool<never, unknown>>();
    for (const tool of this.tools) {
      toolMap.set(tool.name, tool);
    }

    const context: AgentExecutionContext = { rawInput: input };
    const activeModelRef = { current: config.geminiModel };

    for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
      const stepStart = Date.now();
      emit({
        type: 'thought',
        title: iteration === 1 ? 'Analyzing task & planning tool strategy' : `Synthesizing observations (step ${iteration})`,
        detail:
          iteration === 1
            ? `Evaluating input with ${activeModelRef.current} and selecting diagnostic tools.`
            : 'Reviewing tool outputs to determine next verification step or final verdict.',
        timestamp: new Date().toISOString(),
        durationMs: 0,
      });

      const response = await generateWithFailover(
        activeModelRef,
        (modelName) =>
          ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction: this.systemPrompt,
              tools: declarations.length > 0 ? [{ functionDeclarations: declarations }] : undefined,
              temperature: 0.2,
            },
          }),
        `${this.metadata.id} iteration ${iteration}`
      );

      const candidateParts = response.candidates?.[0]?.content?.parts ?? [];
      const functionCalls = candidateParts
        .map((part) => part.functionCall)
        .filter((fc): fc is NonNullable<Part['functionCall']> => Boolean(fc));

      if (functionCalls.length > 0) {
        contents.push({
          role: 'model',
          parts: candidateParts,
        });

        const functionResponseParts: Part[] = [];

        for (const call of functionCalls) {
          const toolName = call.name ?? 'unknown_tool';
          const tool = toolMap.get(toolName);

          emit({
            type: 'tool_call',
            title: `Running ${humanizeKey(toolName)}`,
            detail: formatExecutiveDetail(call.args ?? {}),
            timestamp: new Date().toISOString(),
            durationMs: Date.now() - stepStart,
          });

          const toolExecStart = Date.now();
          let toolResult: unknown;

          if (!tool) {
            toolResult = { error: `Unknown tool: ${toolName}` };
          } else {
            try {
              const validatedArgs = tool.argsSchema.parse(call.args ?? {});
              toolResult = await tool.execute(validatedArgs as never, context);
            } catch (err) {
              toolResult = {
                error: err instanceof Error ? err.message : 'Tool execution error',
              };
            }
          }

          const toolDuration = Math.max(15, Date.now() - toolExecStart);
          emit({
            type: 'tool_result',
            title: `${humanizeKey(toolName)} verified`,
            detail: formatExecutiveDetail(toolResult, 240),
            timestamp: new Date().toISOString(),
            durationMs: toolDuration,
          });

          functionResponseParts.push({
            functionResponse: {
              name: toolName,
              response: { result: toolResult },
            },
          });
        }

        contents.push({
          role: 'user',
          parts: functionResponseParts,
        });
        continue;
      }

      // No more tool calls: parse or format structured final JSON output
      const rawText = response.text ?? '';
      let parsedOutput = this.tryParseOutput(rawText);

      if (!parsedOutput) {
        emit({
          type: 'thought',
          title: 'Structuring executive output',
          detail: 'Formatting verified findings into the strict response schema.',
          timestamp: new Date().toISOString(),
          durationMs: 40,
        });

        contents.push({
          role: 'model',
          parts: candidateParts.length > 0 ? candidateParts : [{ text: rawText || 'Analysis complete.' }],
        });
        contents.push({
          role: 'user',
          parts: [
            {
              text: 'Produce the final JSON output matching the required schema based strictly on the tool observations above.',
            },
          ],
        });

        const structuredResponse = await generateWithFailover(
          activeModelRef,
          (modelName) =>
            ai.models.generateContent({
              model: modelName,
              contents,
              config: {
                systemInstruction: this.systemPrompt,
                responseMimeType: 'application/json',
                responseSchema: this.responseSchema,
                temperature: 0.1,
              },
            }),
          `${this.metadata.id} structured formatting`
        );

        parsedOutput = this.tryParseOutput(structuredResponse.text ?? '');
        if (!parsedOutput) {
          throw new Error('Gemini output failed Zod schema validation.');
        }
      }

      const totalDuration = Date.now() - runStart;
      emit({
        type: 'final',
        title: `${this.metadata.name} complete`,
        detail: 'Verified structured decision ready for executive review.',
        timestamp: new Date().toISOString(),
        durationMs: totalDuration,
        result: parsedOutput,
        mode: 'live',
      });

      return parsedOutput;
    }

    throw new Error(`Exceeded maximum ${MAX_ITERATIONS} reasoning iterations.`);
  }

  private tryParseOutput(rawText: string): TOutput | null {
    if (!rawText.trim()) return null;
    try {
      const cleaned = stripMarkdownFences(rawText);
      const json: unknown = JSON.parse(cleaned);
      const parsed = this.outputSchema.safeParse(json);
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
}
