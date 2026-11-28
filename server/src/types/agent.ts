import type { FunctionDeclaration, Part, Schema } from '@google/genai';
import type { z } from 'zod';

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

export interface AgentTool<TArgs = Record<string, unknown>, TResult = unknown> {
  name: string;
  description: string;
  declaration: FunctionDeclaration;
  argsSchema: z.ZodType<TArgs>;
  execute: (args: TArgs, context: AgentExecutionContext) => Promise<TResult> | TResult;
}

export interface AgentExecutionContext {
  rawInput: unknown;
}

export interface GeminiPromptPayload {
  parts: Part[];
}

export interface AgentRunOptions {
  demoMode?: boolean;
  emit: (event: AgentEvent) => void;
}

export interface AgentMetadata {
  id: AgentId;
  name: string;
  tagline: string;
  kpis: {
    timeSaved: string;
    accuracy: string;
    costAvoided: string;
  };
}

export interface StructuredAgentConfig<TInput, TOutput> {
  metadata: AgentMetadata;
  systemPrompt: string;
  inputSchema: z.ZodType<TInput>;
  outputSchema: z.ZodType<TOutput>;
  responseSchema: Schema;
}
