import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, CheckCircle2, RotateCcw, Wrench } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import type { MachineLifecycleResult } from '../types/agent';
import { useAgentStream } from '../hooks/useAgentStream';
import { AgentTrace } from './AgentTrace';
import { BusinessImpactStrip } from './BusinessImpactStrip';
import { ResultSkeleton } from './ResultSkeleton';
import { AnimatedCounter, ScoreGauge } from './ScoreGauge';

interface MachineSample {
  machineId: string;
  name: string;
  plant: string;
  installDate: string;
  runtimeHours: number;
  ratedLifeHours: number;
  failureLogs: Array<{ date: string; code: string }>;
}

export function ManufacturingLifecycleJourney({ demoMode }: { demoMode: boolean }) {
  const { events, result, mode, isRunning, run, reset } = useAgentStream<MachineLifecycleResult>('machine-lifecycle');

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [machines, setMachines] = useState<MachineSample[]>([]);
  const [selectedMachineId, setSelectedMachineId] = useState('CMP-DEL-03');
  const [workOrderNote, setWorkOrderNote] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/agents/machine-lifecycle/sample')
      .then((r) => r.json())
      .then((data: { sample: { machines: MachineSample[] } }) => {
        setMachines(data.sample.machines);
      })
      .catch(() => {});
  }, []);

  const activeMachine = machines.find((m) => m.machineId === selectedMachineId) ?? machines[0];

  const handleInspect = async () => {
    setStep(2);
    setWorkOrderNote(null);
    await run({ machineId: selectedMachineId }, { demoMode });
  };

  const handleReset = () => {
    setStep(1);
    setWorkOrderNote(null);
    reset();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E7EEF2] pb-5 lg:flex-row lg:items-end">
        <div>
          <span className="rounded-full bg-[#7FC8A9]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#2E6B52]">
            Manufacturing Flow · Predictive Plant Maintenance
          </span>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#2D3B45]">
            Plant Asset Health & Capex Maintenance Flow
          </h1>
          <p className="mt-1 text-sm text-[#6B7C88]">
            Select factory asset → Machine Lifecycle Agent audits sensor drift → Plant Manager schedules overhaul or replacement.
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

      {/* 3-Step Indicator */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { id: 1, label: 'Select Plant Asset', sub: '6 monitored factory lines' },
          { id: 2, label: 'Telemetry & RUL Audit', sub: 'Machine Lifecycle Agent' },
          { id: 3, label: 'Maintenance Sign-Off', sub: '90-Day Plan & Work Order' },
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {machines.map((m) => {
              const active = m.machineId === selectedMachineId;
              const pct = Math.round((m.runtimeHours / m.ratedLifeHours) * 100);
              return (
                <button
                  key={m.machineId}
                  type="button"
                  onClick={() => setSelectedMachineId(m.machineId)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    active ? 'border-[#6BA8A0] bg-[#6BA8A0]/10' : 'border-[#E7EEF2] bg-white hover:bg-[#F7FAFB]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[#2D3B45]">
                    <span>{m.machineId}</span>
                    <span className="text-[#6B7C88]">{pct}% life used</span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-[#2D3B45]">{m.name}</div>
                  <div className="mt-0.5 text-[11px] text-[#6B7C88]">{m.plant} · {m.failureLogs.length} alert(s)</div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t border-[#E7EEF2] pt-4">
            <span className="text-xs text-[#6B7C88]">
              Selected: <strong className="text-[#2D3B45]">{activeMachine?.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => void handleInspect()}
              disabled={!activeMachine}
              className="inline-flex items-center gap-2 rounded-xl bg-[#4A857D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#3B6F68]"
            >
              <Play className="h-4 w-4" />
              Run Reliability Inspection
            </button>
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
                <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[#E7EEF2] pb-5">
                  <div className="space-y-2 flex-1 min-w-[240px]">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                          result.status === 'Healthy'
                            ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                            : result.status === 'Watch'
                              ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                              : 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                        }`}
                      >
                        {result.status}
                      </span>
                      <span className="text-xs text-[#6B7C88]">
                        Remaining Useful Life: <strong className="text-[#2D3B45]"><AnimatedCounter value={result.remainingUsefulLifeDays} suffix=" days" /></strong>
                      </span>
                      {mode && (
                        <span className="rounded-full bg-[#6BA8A0]/12 px-2 py-0.5 text-[11px] text-[#356B64]">
                          {mode === 'live' ? 'Live Gemini' : 'Demo Mode'}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-semibold text-[#2D3B45]">{result.machineName}</h2>
                    <p className="text-xs leading-relaxed text-[#6B7C88]">{result.summary}</p>
                  </div>

                  <ScoreGauge
                    value={result.healthScore}
                    label="Asset Health"
                    sublabel="/ 100"
                    tone={result.healthScore >= 72 ? 'success' : result.healthScore >= 45 ? 'warning' : 'danger'}
                    size={110}
                  />
                </div>

                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={result.anomalyTimeline} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6B7C88' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#6B7C88' }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #E7EEF2', fontSize: 12, backgroundColor: '#fff' }} />
                      <Area type="monotone" dataKey="vibrationMmS" name="Vibration (mm/s)" stroke="#6BA8A0" fill="#6BA8A0" fillOpacity={0.18} strokeWidth={2} />
                      <Area type="monotone" dataKey="temperatureC" name="Temp (°C)" stroke="#8FB8DE" fill="#8FB8DE" fillOpacity={0.16} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <BusinessImpactStrip text={result.businessImpact} />

                <div className="flex justify-end border-t border-[#E7EEF2] pt-4">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="rounded-xl bg-[#4A857D] px-5 py-2 text-xs font-medium text-white hover:bg-[#3B6F68]"
                  >
                    Proceed to Capex & 90-Day Work Order →
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-14 text-center text-xs text-[#6B7C88]">
                <Wrench className="mx-auto mb-2 h-6 w-6 text-[#3A7D60]" />
                Running sensor telemetry audit...
              </div>
            )}
          </section>
        </div>
      )}

      {/* STEP 3 */}
      {step === 3 && result && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-6 space-y-5">
          <div className="soft-inset p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex gap-8">
              <div>
                <div className="text-xs text-[#6B7C88]">Repair / Overhaul</div>
                <div className="text-lg font-semibold text-[#2D3B45]">₹{(result.repairVsReplace.repairCostInr / 100000).toFixed(2)}L</div>
              </div>
              <div>
                <div className="text-xs text-[#6B7C88]">Capital Replacement</div>
                <div className="text-lg font-semibold text-[#2D3B45]">₹{(result.repairVsReplace.replaceCostInr / 100000).toFixed(2)}L</div>
              </div>
            </div>
            <span className="rounded-full bg-[#6BA8A0]/15 px-3 py-1 text-xs font-semibold text-[#356B64]">
              Recommended: {result.repairVsReplace.recommendedOption}
            </span>
          </div>

          <p className="text-xs text-[#6B7C88]">{result.repairVsReplace.rationale}</p>

          <div className="divide-y divide-[#E7EEF2]">
            {result.maintenanceCalendar.map((item) => (
              <div key={`${item.dayOffset}-${item.task}`} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <div className="font-medium text-[#2D3B45]">{item.task}</div>
                  <div className="text-[#6B7C88]">{item.scheduledDate} (Day +{item.dayOffset}) · {item.estimatedDowntimeHrs}h downtime</div>
                </div>
                <span className="rounded-full bg-[#F7FAFB] px-2.5 py-0.5 text-[11px] font-medium text-[#2D3B45]">
                  {item.priority}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EEF2] pt-4 text-xs">
            <span className="text-[#6B7C88]">
              {workOrderNote ? <strong className="text-[#2E6B52]">{workOrderNote}</strong> : `Approve plant intervention for ${result.machineId}`}
            </span>
            <button
              type="button"
              disabled={Boolean(workOrderNote)}
              onClick={() =>
                setWorkOrderNote(
                  `Plant Work Order #WO-${result.machineId.slice(-2)}26 (${result.repairVsReplace.recommendedOption}) approved at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                )
              }
              className="rounded-xl bg-[#4A857D] px-4 py-2 font-medium text-white hover:bg-[#3B6F68] disabled:bg-[#7FC8A9] disabled:text-[#1D4E3A]"
            >
              {workOrderNote ? 'Work Order Approved' : `Approve ${result.repairVsReplace.recommendedOption} Plan`}
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
}
