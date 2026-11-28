import { Printer } from 'lucide-react';
import type { AgentCatalogItem } from '../types/agent';

interface KpiHeaderProps {
  agent: AgentCatalogItem;
  hasResult: boolean;
  mode?: 'live' | 'demo';
  onExportReport?: () => void;
}

export function KpiHeader({ agent, hasResult, mode, onExportReport }: KpiHeaderProps) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-3 border-b border-[#E7EEF2] pb-5 lg:flex-row lg:items-end">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-[#2D3B45]">
            {agent.name}
          </h1>
          {mode && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                mode === 'live'
                  ? 'bg-[#7FC8A9]/25 text-[#2E6B52]'
                  : 'bg-[#8FB8DE]/22 text-[#3F6E9A]'
              }`}
            >
              {mode === 'live' ? 'Live Gemini' : 'Demo Mode'}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-[#6B7C88]">{agent.oneLiner}</p>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-[#6B7C88]">
        <span>
          <strong className="font-semibold text-[#2D3B45]">{agent.kpis.timeSaved}</strong> saved
        </span>
        <span className="text-[#CBD7DE]">·</span>
        <span>
          <strong className="font-semibold text-[#2D3B45]">{agent.kpis.accuracy}</strong>
        </span>
        <span className="text-[#CBD7DE]">·</span>
        <span>
          <strong className="font-semibold text-[#2D3B45]">{agent.kpis.costAvoided}</strong>
        </span>

        <button
          type="button"
          onClick={onExportReport ?? (() => window.print())}
          disabled={!hasResult}
          className="no-print ml-1 inline-flex items-center gap-1.5 rounded-xl border border-[#E7EEF2] bg-white px-3 py-1.5 text-xs font-medium text-[#2D3B45] transition hover:border-[#6BA8A0] hover:text-[#4A857D] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Printer className="h-3.5 w-3.5" />
          Export Report
        </button>
      </div>
    </div>
  );
}
