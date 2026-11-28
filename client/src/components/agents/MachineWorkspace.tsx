import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Wrench } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { AGENT_CATALOG, type MachineLifecycleResult } from '../../types/agent';
import { useAgentStream } from '../../hooks/useAgentStream';
import { AgentTrace } from '../AgentTrace';
import { KpiHeader } from '../KpiHeader';
import { BusinessImpactStrip } from '../BusinessImpactStrip';
import { ResultSkeleton } from '../ResultSkeleton';
import { AnimatedCounter, ScoreGauge } from '../ScoreGauge';

interface MachineSample {
  machineId: string;
  name: string;
  plant: string;
  installDate: string;
  runtimeHours: number;
  ratedLifeHours: number;
  failureLogs: Array<{ date: string; code: string }>;
}

export function MachineWorkspace({ demoMode }: { demoMode: boolean }) {
  const meta = AGENT_CATALOG.find((a) => a.id === 'machine-lifecycle')!;
  const { events, result, mode, isRunning, run } = useAgentStream<MachineLifecycleResult>('machine-lifecycle');

  const [machines, setMachines] = useState<MachineSample[]>([]);
  const [selectedMachineId, setSelectedMachineId] = useState<string>('CNC-BLR-01');
  const [activeTab, setActiveTab] = useState<'economics' | 'calendar'>('economics');
  const [workOrderStatus, setWorkOrderStatus] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/agents/machine-lifecycle/sample')
      .then((r) => r.json())
      .then((data: { sample: { machines: MachineSample[] } }) => {
        setMachines(data.sample.machines);
        if (data.sample.machines[0]) {
          setSelectedMachineId(data.sample.machines[0].machineId);
        }
      })
      .catch(() => {});
  }, []);

  const activeMachine = machines.find((m) => m.machineId === selectedMachineId) ?? machines[0];

  const handleRun = () => {
    setActiveTab('economics');
    setWorkOrderStatus(null);
    void run({ machineId: selectedMachineId }, { demoMode });
  };

  const healthTone =
    !result
      ? 'primary'
      : result.healthScore >= 72
        ? 'success'
        : result.healthScore >= 45
          ? 'warning'
          : 'danger';

  return (
    <div className="space-y-6">
      <KpiHeader agent={meta} hasResult={Boolean(result)} mode={mode} />

      {/* Zone A: Clean Input Bar */}
      <section className="glass-card p-5" aria-label="Machine Selector">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {machines.map((m) => {
              const active = m.machineId === selectedMachineId;
              return (
                <button
                  key={m.machineId}
                  type="button"
                  onClick={() => setSelectedMachineId(m.machineId)}
                  className={`rounded-xl px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[#4A857D] text-white shadow-xs'
                      : 'bg-[#F7FAFB] text-[#2D3B45] hover:bg-[#EFF6F5]'
                  }`}
                >
                  {m.machineId}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning || !activeMachine}
            className="no-print inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#4A857D] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#3B6F68] disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {isRunning ? 'Diagnosing...' : 'Run Agent'}
          </button>
        </div>

        {activeMachine && (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-[#E7EEF2] pt-3.5 text-xs text-[#6B7C88]">
            <span>Asset: <strong className="font-medium text-[#2D3B45]">{activeMachine.name}</strong></span>
            <span>Plant: <strong className="font-medium text-[#2D3B45]">{activeMachine.plant}</strong></span>
            <span>Runtime: <strong className="font-medium text-[#2D3B45]">{activeMachine.runtimeHours.toLocaleString()} / {activeMachine.ratedLifeHours.toLocaleString()} hrs</strong></span>
            <span>Alerts: <strong className="font-medium text-[#2D3B45]">{activeMachine.failureLogs.length}</strong></span>
          </div>
        )}
      </section>

      {/* Zone B & Zone C */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-4">
          <AgentTrace events={events} isRunning={isRunning} />
        </div>

        <section className="glass-card p-6 xl:col-span-8" aria-label="Asset Lifecycle Report">
          {isRunning && !result ? (
            <ResultSkeleton />
          ) : !result ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#7FC8A9]/20 text-[#3A7D60]">
                <Wrench className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[#2D3B45]">Ready to diagnose asset telemetry</p>
              <p className="mt-1 max-w-sm text-xs text-[#6B7C88]">
                Select any of the 6 machines above and click Run Agent to project remaining useful life and repair ROI.
              </p>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="space-y-6"
            >
              {/* Hero Health + RUL */}
              <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[#E7EEF2] pb-6">
                <div className="flex-1 min-w-[240px] space-y-2">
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
                    <span className="text-xs font-medium text-[#6B7C88]">
                      Est. Remaining Life:{' '}
                      <strong className="text-[#2D3B45]">
                        <AnimatedCounter value={result.remainingUsefulLifeDays} suffix=" days" />
                      </strong>
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-[#2D3B45]">{result.machineName}</h2>
                  <p className="text-sm leading-relaxed text-[#6B7C88]">{result.summary}</p>
                </div>

                <ScoreGauge
                  value={result.healthScore}
                  label="Health Score"
                  sublabel="/ 100"
                  tone={healthTone}
                  size={110}
                />
              </div>

              {/* Sensor Chart */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#2D3B45]">Vibration & Temperature Trend</span>
                  <span className="text-[#6B7C88]">mm/s & °C</span>
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={result.anomalyTimeline} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6B7C88' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#6B7C88' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: 12,
                          border: '1px solid #E7EEF2',
                          fontSize: 12,
                          backgroundColor: '#FFFFFF',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="vibrationMmS"
                        name="Vibration (mm/s)"
                        stroke="#6BA8A0"
                        fill="#6BA8A0"
                        fillOpacity={0.18}
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="temperatureC"
                        name="Temp (°C)"
                        stroke="#8FB8DE"
                        fill="#8FB8DE"
                        fillOpacity={0.16}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Segmented Tabs: Economics vs 90-Day Schedule */}
              <div className="flex items-center gap-2 border-b border-[#E7EEF2] pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('economics')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    activeTab === 'economics'
                      ? 'bg-[#6BA8A0]/14 text-[#356B64]'
                      : 'text-[#6B7C88] hover:text-[#2D3B45]'
                  }`}
                >
                  Repair vs. Replace ROI
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('calendar')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    activeTab === 'calendar'
                      ? 'bg-[#6BA8A0]/14 text-[#356B64]'
                      : 'text-[#6B7C88] hover:text-[#2D3B45]'
                  }`}
                >
                  90-Day Schedule ({result.maintenanceCalendar.length})
                </button>
              </div>

              {activeTab === 'economics' ? (
                <div className="soft-inset p-5 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-4">
                    <div className="flex gap-8">
                      <div>
                        <div className="text-xs text-[#6B7C88]">Est. Repair</div>
                        <div className="text-lg font-semibold text-[#2D3B45]">
                          ₹{(result.repairVsReplace.repairCostInr / 100000).toFixed(2)}L
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#6B7C88]">Replacement Capex</div>
                        <div className="text-lg font-semibold text-[#2D3B45]">
                          ₹{(result.repairVsReplace.replaceCostInr / 100000).toFixed(2)}L
                        </div>
                      </div>
                    </div>
                    <span className="rounded-full bg-[#6BA8A0]/15 px-3 py-1 text-xs font-semibold text-[#356B64]">
                      Recommended: {result.repairVsReplace.recommendedOption}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#6B7C88]">
                    {result.repairVsReplace.rationale}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E7EEF2]/80">
                  {result.maintenanceCalendar.map((item) => (
                    <div key={`${item.dayOffset}-${item.task}`} className="flex items-center justify-between gap-4 py-3 text-xs">
                      <div>
                        <div className="font-medium text-[#2D3B45]">{item.task}</div>
                        <div className="mt-0.5 text-[#6B7C88]">
                          {item.scheduledDate} (Day +{item.dayOffset}) · {item.estimatedDowntimeHrs}h window
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          item.priority === 'Urgent'
                            ? 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                            : item.priority === 'Preventive'
                              ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                              : 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                        }`}
                      >
                        {item.priority}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <BusinessImpactStrip text={result.businessImpact} />

              <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EEF2] pt-4 text-xs">
                <span className="text-[#6B7C88]">
                  {workOrderStatus ? (
                    <strong className="font-medium text-[#2E6B52]">{workOrderStatus}</strong>
                  ) : (
                    `Plant maintenance action for ${result.machineId}`
                  )}
                </span>
                <button
                  type="button"
                  disabled={Boolean(workOrderStatus)}
                  onClick={() =>
                    setWorkOrderStatus(
                      `Work Order #WO-${result.machineId.slice(-2)}26 (${result.repairVsReplace.recommendedOption}) scheduled at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    )
                  }
                  className="rounded-xl bg-[#4A857D] px-4 py-2 font-medium text-white transition hover:bg-[#3B6F68] disabled:bg-[#7FC8A9] disabled:text-[#1D4E3A]"
                >
                  {workOrderStatus ? 'Work Order Scheduled' : `Schedule ${result.repairVsReplace.recommendedOption} (simulated)`}
                </button>
              </div>
            </motion.div>
          )}
        </section>
      </div>
    </div>
  );
}
