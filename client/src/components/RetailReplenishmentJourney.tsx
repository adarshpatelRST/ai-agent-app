import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Copy, Check, Send, CheckCircle2, RotateCcw, Boxes } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import type { InventoryResult } from '../types/agent';
import { useAgentStream } from '../hooks/useAgentStream';
import { fetchAgentSample } from '../utils/staticDemoEngine';
import { AgentTrace } from './AgentTrace';
import { BusinessImpactStrip } from './BusinessImpactStrip';
import { ResultSkeleton } from './ResultSkeleton';
import { AnimatedCounter } from './ScoreGauge';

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

export function RetailReplenishmentJourney({ demoMode }: { demoMode: boolean }) {
  const { events, result, mode, isRunning, run, reset } = useAgentStream<InventoryResult>('inventory-reminder');

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [warehouses, setWarehouses] = useState<string[]>([]);
  const [items, setItems] = useState<InventorySampleItem[]>([]);
  const [selectedWarehouse, setSelectedWarehouse] = useState('All Warehouses');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dispatched, setDispatched] = useState<Record<string, string>>({});

  useEffect(() => {
    fetchAgentSample<{ warehouses: string[]; items: InventorySampleItem[] }>('inventory-reminder')
      .then((sample) => {
        setWarehouses(sample.warehouses);
        setItems(sample.items);
      })
      .catch(() => {});
  }, []);

  const scopedItems = useMemo(() => {
    if (selectedWarehouse === 'All Warehouses') return items;
    return items.filter((i) => i.warehouse === selectedWarehouse);
  }, [items, selectedWarehouse]);

  const handleAnalyze = async () => {
    if (items.length === 0) return;
    setStep(2);
    setDispatched({});
    await run({ warehouseFilter: selectedWarehouse, items }, { demoMode });
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleDispatch = (supplier: string) => {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setDispatched((prev) => ({ ...prev, [supplier]: `Dispatched at ${time}` }));
  };

  const handleReset = () => {
    setStep(1);
    setDispatched({});
    reset();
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
      <div className="flex flex-col justify-between gap-4 border-b border-[#E7EEF2] pb-5 lg:flex-row lg:items-end">
        <div>
          <span className="rounded-full bg-[#8FB8DE]/22 px-2.5 py-0.5 text-[11px] font-semibold text-[#3F6E9A]">
            Retail Flow · Supply & Store Replenishment
          </span>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#2D3B45]">
            Retail Store & Hub Stock Replenishment
          </h1>
          <p className="mt-1 text-sm text-[#6B7C88]">
            Select retail hub → Inventory Agent forecasts stockout risk → Merchandiser approves & dispatches supplier POs.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs font-medium text-[#6B7C88] hover:text-[#2D3B45]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Flow
        </button>
      </div>

      {/* 3-Step Flow Indicator */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { id: 1, label: 'Select Retail Scope', sub: '25 SKUs across 3 hubs' },
          { id: 2, label: 'Stockout Risk Analysis', sub: 'Inventory Agent' },
          { id: 3, label: 'Supplier PO Dispatch', sub: 'Merchandiser Sign-Off' },
        ].map((s) => {
          const active = step === s.id;
          const done = step > s.id;
          return (
            <button
              key={s.id}
              type="button"
              disabled={s.id > step && !(s.id === 3 && result)}
              onClick={() => (s.id <= step || (s.id === 3 && result)) && setStep(s.id as 1 | 2 | 3)}
              className={`rounded-2xl border p-3.5 text-left transition ${
                active
                  ? 'border-[#6BA8A0] bg-white shadow-xs'
                  : done
                    ? 'border-[#7FC8A9]/50 bg-[#7FC8A9]/10'
                    : 'border-[#E7EEF2] bg-white/50 opacity-60'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#4A857D]">
                <span>STEP 0{s.id}</span>
                {done && <CheckCircle2 className="h-3.5 w-3.5 text-[#2E6B52]" />}
              </div>
              <div className="mt-1 text-xs font-semibold text-[#2D3B45]">{s.label}</div>
              <div className="text-[11px] text-[#6B7C88]">{s.sub}</div>
            </button>
          );
        })}
      </div>

      {/* STEP 1 */}
      {step === 1 && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedWarehouse('All Warehouses')}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  selectedWarehouse === 'All Warehouses' ? 'bg-[#4A857D] text-white' : 'bg-[#F7FAFB] text-[#2D3B45]'
                }`}
              >
                All Hubs ({items.length} SKUs)
              </button>
              {warehouses.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setSelectedWarehouse(w)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    selectedWarehouse === w ? 'bg-[#4A857D] text-white' : 'bg-[#F7FAFB] text-[#2D3B45]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleAnalyze()}
              disabled={items.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-[#4A857D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#3B6F68]"
            >
              <Play className="h-4 w-4" />
              Run Replenishment Check
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto border-t border-[#E7EEF2] pt-3">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E7EEF2] text-[#6B7C88]">
                <tr>
                  <th className="py-2 pr-3 font-medium">SKU</th>
                  <th className="py-2 pr-3 font-medium">Product</th>
                  <th className="py-2 pr-3 font-medium">Hub</th>
                  <th className="py-2 pr-3 font-medium text-right">On Hand</th>
                  <th className="py-2 font-medium text-right">Reorder Pt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EEF2]/70">
                {scopedItems.map((i) => (
                  <tr key={i.sku}>
                    <td className="py-2 pr-3 font-mono text-[#2D3B45]">{i.sku}</td>
                    <td className="py-2 pr-3 font-medium text-[#2D3B45]">{i.item}</td>
                    <td className="py-2 pr-3 text-[#6B7C88]">{i.warehouse}</td>
                    <td className="py-2 pr-3 text-right text-[#2D3B45]">{i.qty}</td>
                    <td className="py-2 text-right text-[#6B7C88]">{i.reorderLevel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="xl:col-span-4">
            <AgentTrace events={events} isRunning={isRunning} />
          </div>

          <section className="glass-card p-6 xl:col-span-8">
            {isRunning && !result ? (
              <ResultSkeleton />
            ) : result ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#E7EEF2] pb-4">
                  <div className="flex gap-8">
                    <div>
                      <div className="text-xs text-[#6B7C88]">Critical</div>
                      <div className="text-2xl font-semibold text-[#8B3A3A]"><AnimatedCounter value={result.summary.criticalCount} /></div>
                    </div>
                    <div>
                      <div className="text-xs text-[#6B7C88]">Warning</div>
                      <div className="text-2xl font-semibold text-[#7D5817]"><AnimatedCounter value={result.summary.warningCount} /></div>
                    </div>
                    <div>
                      <div className="text-xs text-[#6B7C88]">Healthy</div>
                      <div className="text-2xl font-semibold text-[#2E6B52]"><AnimatedCounter value={result.summary.healthyCount} /></div>
                    </div>
                  </div>
                  {mode && (
                    <span className="rounded-full bg-[#6BA8A0]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#356B64]">
                      {mode === 'live' ? 'Live Gemini' : 'Demo Mode'}
                    </span>
                  )}
                </div>

                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                      <XAxis dataKey="sku" tick={{ fontSize: 11, fill: '#6B7C88' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#6B7C88' }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #E7EEF2', fontSize: 12, backgroundColor: '#fff' }} />
                      <Bar dataKey="daysOfStock" name="Days Left" radius={[6, 6, 0, 0]}>
                        {chartData.map((entry) => (
                          <Cell key={entry.sku} fill={entry.urgency === 'Critical' ? '#E89A9A' : entry.urgency === 'Warning' ? '#F0CB84' : '#7FC8A9'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <BusinessImpactStrip text={result.businessImpact} />

                <div className="flex justify-end border-t border-[#E7EEF2] pt-4">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#4A857D] px-5 py-2 text-xs font-medium text-white hover:bg-[#3B6F68]"
                  >
                    Proceed to Supplier PO Dispatch ({result.supplierDrafts.length})
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-14 text-center text-xs text-[#6B7C88]">
                <Boxes className="mx-auto mb-2 h-6 w-6 text-[#3F6E9A]" />
                Preparing replenishment run...
              </div>
            )}
          </section>
        </div>
      )}

      {/* STEP 3 */}
      {step === 3 && result && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          {result.supplierDrafts.map((draft) => {
            const sent = dispatched[draft.supplier];
            return (
              <div key={draft.supplier} className="glass-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#2D3B45]">{draft.supplier}</div>
                    <div className="text-xs text-[#6B7C88]">
                      {draft.itemCount} SKU(s) · Est. PO ₹{draft.totalOrderValueInr.toLocaleString('en-IN')} · {draft.supplierEmail}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy(`e-${draft.supplier}`, `${draft.emailSubject}\n\n${draft.emailBody}`)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E7EEF2] bg-white px-3 py-1.5 text-xs font-medium text-[#2D3B45]"
                    >
                      {copiedKey === `e-${draft.supplier}` ? <Check className="h-3.5 w-3.5 text-[#2E6B52]" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy Email
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(sent)}
                      onClick={() => handleDispatch(draft.supplier)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A857D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#3B6F68] disabled:bg-[#7FC8A9] disabled:text-[#1D4E3A]"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {sent ?? 'Approve & Send PO'}
                    </button>
                  </div>
                </div>
                <p className="soft-inset p-3.5 text-xs leading-relaxed text-[#6B7C88] whitespace-pre-line">
                  {draft.emailBody}
                </p>
              </div>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}
