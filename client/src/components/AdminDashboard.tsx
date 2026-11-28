import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, RotateCcw, Clock, Cpu, ShieldCheck, Wrench } from 'lucide-react';
import type { AuditLogEntry, AuditStats } from '../types/audit';
import {
  getStaticAuditPayload,
  isStaticPagesMode,
  resetStaticAuditLogs,
} from '../utils/staticDemoEngine';
import { AgentIcon } from './AgentIcon';
import { AgentTrace } from './AgentTrace';

export function AdminDashboard() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [stats, setStats] = useState<AuditStats | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLogs = async () => {
    setLoading(true);
    try {
      let data: { logs: AuditLogEntry[]; stats: AuditStats } | null = null;
      if (!isStaticPagesMode()) {
        try {
          const res = await fetch('/api/admin/audit-logs');
          const ct = res.headers.get('content-type') ?? '';
          if (res.ok && ct.includes('application/json')) {
            data = (await res.json()) as { logs: AuditLogEntry[]; stats: AuditStats };
          }
        } catch {
          // Fall back to browser in-memory audit store
        }
      }
      if (!data) {
        data = getStaticAuditPayload();
      }
      setLogs(data.logs);
      setStats(data.stats);
      if (data.logs.length > 0 && (!selectedId || !data.logs.some((l) => l.id === selectedId))) {
        setSelectedId(data.logs[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const handleReset = async () => {
    if (!isStaticPagesMode()) {
      try {
        await fetch('/api/admin/audit-logs', { method: 'DELETE' });
      } catch {
        // Ignore network errors in static host mode
      }
    }
    resetStaticAuditLogs();
    setSelectedId(null);
    await loadLogs();
  };

  const selectedLog = logs.find((l) => l.id === selectedId) ?? logs[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E7EEF2] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#3F6E9A]">
            Admin Console · Temporary Session Telemetry
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#2D3B45]">
            Agent Usage, Operations & Reasoning Analysis
          </h1>
          <p className="mt-1 text-sm text-[#6B7C88]">
            Inspect which agent ran, when it executed, what operation it performed, and how it reached its verdict.
          </p>
        </div>

        <div className="no-print flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs font-medium text-[#2D3B45] hover:border-[#6BA8A0]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs font-medium text-[#6B7C88] hover:text-[#2D3B45]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Story
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {stats && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="glass-card p-4">
            <div className="text-xs text-[#6B7C88]">Total Agent Runs</div>
            <div className="mt-1 text-2xl font-semibold text-[#2D3B45]">{stats.totalRuns}</div>
          </div>
          <div className="glass-card p-4">
            <div className="text-xs text-[#6B7C88]">Live Gemini Runs</div>
            <div className="mt-1 text-2xl font-semibold text-[#2E6B52]">{stats.liveRuns}</div>
          </div>
          <div className="glass-card p-4">
            <div className="text-xs text-[#6B7C88]">Demo Mode Runs</div>
            <div className="mt-1 text-2xl font-semibold text-[#3F6E9A]">{stats.demoRuns}</div>
          </div>
          <div className="glass-card p-4">
            <div className="text-xs text-[#6B7C88]">Avg Execution Time</div>
            <div className="mt-1 text-2xl font-semibold text-[#2D3B45]">
              {(stats.avgDurationMs / 1000).toFixed(1)}s
            </div>
          </div>
        </div>
      )}

      {/* Agent Utilization Bar Strip */}
      {stats && (
        <section className="glass-card p-5" aria-label="Agent usage breakdown">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#6B7C88]">
            Utilization Across Agents
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            {stats.byAgent.map((item) => (
              <div key={item.agentId} className="soft-inset p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#2D3B45]">
                  <AgentIcon id={item.agentId} className="h-3.5 w-3.5 text-[#4A857D]" />
                  <span className="truncate">{item.agentName.replace(' Agent', '').replace(' Bot', '')}</span>
                </div>
                <div className="mt-2 flex items-baseline justify-between text-xs">
                  <span className="text-lg font-semibold text-[#2D3B45]">{item.count}</span>
                  <span className="text-[11px] text-[#6B7C88]">
                    {item.liveCount} live · {item.demoCount} demo
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Split View: Audit Ledger (7) + Reasoning Inspector (5) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="glass-card p-6 xl:col-span-7" aria-label="Execution Audit Ledger">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#2D3B45]">Execution Audit Ledger</h2>
              <p className="text-xs text-[#6B7C88]">Select any run to inspect its complete reasoning & tool analysis</p>
            </div>
          </div>

          <div className="divide-y divide-[#E7EEF2]">
            {logs.map((entry) => {
              const isSelected = selectedLog?.id === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedId(entry.id)}
                  className={`flex w-full flex-col gap-1.5 px-3 py-3.5 text-left transition rounded-xl ${isSelected ? 'bg-[#6BA8A0]/10' : 'hover:bg-[#F7FAFB]'
                    }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#6BA8A0]/15 text-[#4A857D]">
                        <AgentIcon id={entry.agentId} className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-xs font-semibold text-[#2D3B45]">{entry.agentName}</span>
                      <span className="text-[11px] text-[#6B7C88]">· {entry.applicationContext}</span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px]">
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium ${entry.mode === 'live'
                            ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                            : 'bg-[#8FB8DE]/22 text-[#3F6E9A]'
                          }`}
                      >
                        {entry.mode === 'live' ? 'Live Gemini' : 'Demo Mode'}
                      </span>
                      <span className="text-[#6B7C88]">
                        {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  <div className="pl-8 text-xs text-[#2D3B45]">{entry.operationSummary}</div>

                  <div className="flex flex-wrap items-center gap-3 pl-8 text-[11px] text-[#6B7C88]">
                    <span>Operator: <strong className="font-medium text-[#2D3B45]">{entry.actorName}</strong></span>
                    <span>Outcome: <strong className="font-medium text-[#356B64]">{entry.verdictSummary}</strong></span>
                    <span>{(entry.durationMs / 1000).toFixed(1)}s</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* How It Analyzed It Inspector */}
        <div className="space-y-4 xl:col-span-5">
          {selectedLog && (
            <motion.div
              key={selectedLog.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="glass-card p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-[#E7EEF2] pb-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4A857D]">
                    {selectedLog.id} · How It Analyzed
                  </span>
                  <h3 className="text-sm font-semibold text-[#2D3B45]">{selectedLog.agentName}</h3>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-[#6B7C88]">
                  <Clock className="h-3.5 w-3.5" />
                  {(selectedLog.durationMs / 1000).toFixed(2)}s
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="soft-inset p-2.5">
                  <div className="text-[11px] text-[#6B7C88]">User & App</div>
                  <div className="font-medium text-[#2D3B45]">{selectedLog.actorName}</div>
                  <div className="text-[11px] text-[#6B7C88]">{selectedLog.applicationContext}</div>
                </div>
                <div className="soft-inset p-2.5">
                  <div className="text-[11px] text-[#6B7C88]">Decision</div>
                  <div className="font-medium text-[#2D3B45]">{selectedLog.verdictSummary}</div>
                  <div className="text-[11px] text-[#6B7C88] flex items-center gap-1">
                    <Cpu className="h-3 w-3" />
                    {selectedLog.mode === 'live' ? 'Live Gemini' : 'Demo Pipeline'}
                  </div>
                </div>
              </div>

              <div className="text-xs">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#2D3B45]">
                  <Wrench className="h-3.5 w-3.5 text-[#4A857D]" />
                  Tools Invoked ({selectedLog.toolsUsed.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedLog.toolsUsed.map((tool) => (
                    <span
                      key={tool}
                      className="rounded-lg bg-[#F7FAFB] px-2 py-1 text-[11px] font-medium text-[#2D3B45] border border-[#E7EEF2]"
                    >
                      {tool}
                    </span>
                  ))}
                </div>
              </div>

              <div className="border-t border-[#E7EEF2] pt-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#2E6B52]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Business Impact
                </div>
                <p className="mt-1 text-[#6B7C88]">{selectedLog.businessImpact}</p>
              </div>
            </motion.div>
          )}

          {selectedLog && <AgentTrace events={selectedLog.steps} isRunning={false} />}
        </div>
      </div>
    </div>
  );
}
