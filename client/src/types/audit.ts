import type { AgentEvent, AgentId } from './agent';

export type UserRole = 'user' | 'admin';

export interface SessionContext {
  role: UserRole;
  name: string;
  applicationContext: string;
}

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

export interface AuditStats {
  totalRuns: number;
  liveRuns: number;
  demoRuns: number;
  avgDurationMs: number;
  byAgent: Array<{
    agentId: AgentId;
    agentName: string;
    count: number;
    liveCount: number;
    demoCount: number;
  }>;
}
