import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Play,
  Copy,
  Check,
  Send,
  PackageCheck,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { AGENT_CATALOG, type InventoryResult } from '../../types/agent';
import { useAgentStream } from '../../hooks/useAgentStream';
import { AgentTrace } from '../AgentTrace';
import { KpiHeader } from '../KpiHeader';
import { BusinessImpactStrip } from '../BusinessImpactStrip';
import { ResultSkeleton } from '../ResultSkeleton';
import { AnimatedCounter } from '../ScoreGauge';

interface InventorySampleItem {
  sku: string;
  item: string;
  warehouse: string;
  qty: number;
  reorderLevel: number;
  dailyUsage: number;
  leadTimeDays: number;
  unitCostInr: number;
  supplier: string;
  supplierEmail: string;
  supplierPhone: string;
}

export function InventoryWorkspace({ demoMode }: { demoMode: boolean }) {
  const meta = AGENT_CATALOG.find((a) => a.id === 'inventory-reminder')!;
  const { events, result, mode, isRunning, run } = useAgentStream<InventoryResult>('inventory-reminder');

  const [warehouses, setWarehouses] = useState<string[]>([]);
  const [items, setItems] = useState<InventorySampleItem[]>([]);
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>('All Warehouses');
  const [activeTab, setActiveTab] = useState<'alerts' | 'drafts'>('alerts');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sentSuppliers, setSentSuppliers] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch('/api/agents/inventory-reminder/sample')
      .then((r) => r.json())
      .then((data: { sample: { warehouses: string[]; items: InventorySampleItem[] } }) => {
        setWarehouses(data.sample.warehouses);
        setItems(data.sample.items);
      })
      .catch(() => {});
  }, []);

  const scopedItems = useMemo(() => {
    if (selectedWarehouse === 'All Warehouses') return items;
    return items.filter((item) => item.warehouse === selectedWarehouse);
  }, [items, selectedWarehouse]);

  const handleRun = () => {
    if (items.length === 0) return;
    setSentSuppliers({});
    setActiveTab('alerts');
    void run({ warehouseFilter: selectedWarehouse, items }, { demoMode });
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSimulatedSend = (supplier: string) => {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setSentSuppliers((prev) => ({ ...prev, [supplier]: `Sent at ${timestamp}` }));
  };

  const chartData = useMemo(() => {
    if (!result) return [];
    return result.alerts.slice(0, 10).map((a) => ({
      sku: a.sku,
      daysOfStock: a.daysOfStock,
      urgency: a.urgency,
    }));
  }, [result]);

  return (
    <div className="space-y-6">
      <KpiHeader agent={meta} hasResult={Boolean(result)} mode={mode} />

      {/* Zone A: Clean Input Bar */}
      <section className="glass-card p-5" aria-label="Inventory Input">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedWarehouse('All Warehouses')}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                selectedWarehouse === 'All Warehouses'
                  ? 'bg-[#4A857D] text-white shadow-xs'
                  : 'bg-[#F7FAFB] text-[#2D3B45] hover:bg-[#EFF6F5]'
              }`}
            >
              All Warehouses ({items.length})
            </button>
            {warehouses.map((wh) => (
              <button
                key={wh}
                type="button"
                onClick={() => setSelectedWarehouse(wh)}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  selectedWarehouse === wh
                    ? 'bg-[#4A857D] text-white shadow-xs'
                    : 'bg-[#F7FAFB] text-[#2D3B45] hover:bg-[#EFF6F5]'
                }`}
              >
                {wh}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning || items.length === 0}
            className="no-print inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#4A857D] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#3B6F68] disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {isRunning ? 'Analyzing...' : 'Run Agent'}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-[#E7EEF2] pt-3.5 text-xs text-[#6B7C88]">
          <span>Scope: <strong className="font-medium text-[#2D3B45]">{scopedItems.length} SKUs</strong></span>
          <span>Below Reorder Level: <strong className="font-medium text-[#2D3B45]">{scopedItems.filter((i) => i.qty <= i.reorderLevel).length} items</strong></span>
          <span>Active Suppliers: <strong className="font-medium text-[#2D3B45]">{new Set(scopedItems.map((i) => i.supplier)).size}</strong></span>
        </div>
      </section>

      {/* Zone B & Zone C */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-4">
          <AgentTrace events={events} isRunning={isRunning} />
        </div>

        <section className="glass-card p-6 xl:col-span-8" aria-label="Inventory Results">
          {isRunning && !result ? (
            <ResultSkeleton />
          ) : !result ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#8FB8DE]/20 text-[#3F6E9A]">
                <PackageCheck className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[#2D3B45]">Ready to audit warehouse stock</p>
              <p className="mt-1 max-w-sm text-xs text-[#6B7C88]">
                Select a warehouse scope above and click Run Agent to rank stockout risks and draft supplier POs.
              </p>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="space-y-6"
            >
              {/* Clean Typographic KPI Strip */}
              <div className="flex flex-wrap items-baseline justify-between gap-6 border-b border-[#E7EEF2] pb-5">
                <div className="flex items-baseline gap-8">
                  <div>
                    <div className="text-xs text-[#6B7C88]">Critical</div>
                    <div className="text-2xl font-semibold text-[#8B3A3A]">
                      <AnimatedCounter value={result.summary.criticalCount} />
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#6B7C88]">Warning</div>
                    <div className="text-2xl font-semibold text-[#7D5817]">
                      <AnimatedCounter value={result.summary.warningCount} />
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#6B7C88]">Healthy</div>
                    <div className="text-2xl font-semibold text-[#2E6B52]">
                      <AnimatedCounter value={result.summary.healthyCount} />
                    </div>
                  </div>
                </div>
                <p className="max-w-md text-xs leading-relaxed text-[#6B7C88]">
                  {result.summary.executiveSummary}
                </p>
              </div>

              {/* Clean Chart */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#2D3B45]">Lowest Days of Cover (Top 10 SKUs)</span>
                  <span className="text-[#6B7C88]">Days remaining</span>
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                      <XAxis dataKey="sku" tick={{ fontSize: 11, fill: '#6B7C88' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#6B7C88' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: 12,
                          border: '1px solid #E7EEF2',
                          fontSize: 12,
                          backgroundColor: '#FFFFFF',
                        }}
                      />
                      <Bar dataKey="daysOfStock" name="Days Left" radius={[6, 6, 0, 0]}>
                        {chartData.map((entry) => (
                          <Cell
                            key={entry.sku}
                            fill={
                              entry.urgency === 'Critical'
                                ? '#E89A9A'
                                : entry.urgency === 'Warning'
                                  ? '#F0CB84'
                                  : '#7FC8A9'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Segmented Tabs: Queue vs Supplier Drafts */}
              <div className="flex items-center gap-2 border-b border-[#E7EEF2] pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('alerts')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    activeTab === 'alerts'
                      ? 'bg-[#6BA8A0]/14 text-[#356B64]'
                      : 'text-[#6B7C88] hover:text-[#2D3B45]'
                  }`}
                >
                  Reorder Queue ({result.alerts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('drafts')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    activeTab === 'drafts'
                      ? 'bg-[#6BA8A0]/14 text-[#356B64]'
                      : 'text-[#6B7C88] hover:text-[#2D3B45]'
                  }`}
                >
                  Supplier Drafts ({result.supplierDrafts.length})
                </button>
              </div>

              {activeTab === 'alerts' ? (
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-white text-[#6B7C88] border-b border-[#E7EEF2]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Item</th>
                        <th className="py-2 pr-3 font-medium">Warehouse</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 pr-3 font-medium text-right">Cover</th>
                        <th className="py-2 font-medium text-right">Reorder</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EEF2]/70">
                      {result.alerts.map((alert) => (
                        <tr key={`${alert.sku}-${alert.warehouse}`}>
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-[#2D3B45]">{alert.item}</div>
                            <div className="text-[11px] text-[#6B7C88]">{alert.sku} · {alert.supplier}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-[#6B7C88]">{alert.warehouse}</td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                alert.urgency === 'Critical'
                                  ? 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                                  : alert.urgency === 'Warning'
                                    ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                                    : 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                              }`}
                            >
                              {alert.urgency}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-right text-[#2D3B45]">{alert.daysOfStock}d</td>
                          <td className="py-2.5 text-right font-semibold text-[#2D3B45]">
                            {alert.suggestedReorderQty > 0 ? `+${alert.suggestedReorderQty}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-4">
                  {result.supplierDrafts.map((draft) => {
                    const sentStatus = sentSuppliers[draft.supplier];
                    return (
                      <div key={draft.supplier} className="soft-inset p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-[#2D3B45]">{draft.supplier}</span>
                              <span className="text-xs text-[#6B7C88]">
                                {draft.itemCount} SKU(s) · ₹{draft.totalOrderValueInr.toLocaleString('en-IN')}
                              </span>
                            </div>
                          </div>
                          <div className="no-print flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopy(`email-${draft.supplier}`, `${draft.emailSubject}\n\n${draft.emailBody}`)}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#2D3B45] border border-[#E7EEF2] hover:border-[#6BA8A0]"
                            >
                              {copiedKey === `email-${draft.supplier}` ? <Check className="h-3 w-3 text-[#2E6B52]" /> : <Copy className="h-3 w-3" />}
                              Email
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`wa-${draft.supplier}`, draft.whatsappMessage)}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#2D3B45] border border-[#E7EEF2] hover:border-[#6BA8A0]"
                            >
                              {copiedKey === `wa-${draft.supplier}` ? <Check className="h-3 w-3 text-[#2E6B52]" /> : <Copy className="h-3 w-3" />}
                              WhatsApp
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSimulatedSend(draft.supplier)}
                              disabled={Boolean(sentStatus)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#4A857D] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#3B6F68] disabled:bg-[#7FC8A9] disabled:text-[#1D4E3A]"
                            >
                              <Send className="h-3 w-3" />
                              {sentStatus ? sentStatus : 'Send (simulated)'}
                            </button>
                          </div>
                        </div>
                        <p className="text-xs leading-relaxed text-[#6B7C88] whitespace-pre-line">
                          {draft.emailBody}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              <BusinessImpactStrip text={result.businessImpact} />
            </motion.div>
          )}
        </section>
      </div>
    </div>
  );
}
