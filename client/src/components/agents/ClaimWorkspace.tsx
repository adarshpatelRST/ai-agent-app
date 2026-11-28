import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, CheckCircle2, AlertTriangle, XCircle, FileCheck } from 'lucide-react';
import { AGENT_CATALOG, type ClaimResult } from '../../types/agent';
import { useAgentStream } from '../../hooks/useAgentStream';
import { AgentTrace } from '../AgentTrace';
import { KpiHeader } from '../KpiHeader';
import { BusinessImpactStrip } from '../BusinessImpactStrip';
import { ResultSkeleton } from '../ResultSkeleton';
import { ScoreGauge } from '../ScoreGauge';

interface ClaimSample {
  id: string;
  label: string;
  badge: string;
  claim: {
    claimId: string;
    policyNumber: string;
    claimantName: string;
    incidentDate: string;
    category: string;
    hospitalOrVendor: string;
    claimedAmountInr: number;
    supportingDocsSummary: string;
  };
  policy: {
    policyNumber: string;
    status: string;
    perClaimSubLimitInr: number;
  };
}

export function ClaimWorkspace({ demoMode }: { demoMode: boolean }) {
  const meta = AGENT_CATALOG.find((a) => a.id === 'claim-verification')!;
  const { events, result, mode, isRunning, run } = useAgentStream<ClaimResult>('claim-verification');

  const [samples, setSamples] = useState<ClaimSample[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState<string>('clean-approve');
  const [adjusterSignedOff, setAdjusterSignedOff] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/agents/claim-verification/sample')
      .then((r) => r.json())
      .then((data: { sample: { samples: ClaimSample[] } }) => {
        setSamples(data.sample.samples);
        if (data.sample.samples[0]) {
          setSelectedSampleId(data.sample.samples[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const activeSample = samples.find((s) => s.id === selectedSampleId) ?? samples[0];

  const handleRun = () => {
    setAdjusterSignedOff(null);
    void run({ sampleId: selectedSampleId }, { demoMode });
  };

  const decisionPill =
    result?.decision === 'Approve'
      ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
      : result?.decision === 'Escalate'
        ? 'bg-[#F0CB84]/28 text-[#7D5817]'
        : 'bg-[#E89A9A]/22 text-[#8B3A3A]';

  return (
    <div className="space-y-6">
      <KpiHeader agent={meta} hasResult={Boolean(result)} mode={mode} />

      {/* Zone A: Input Bar */}
      <section className="glass-card p-5" aria-label="Claim Input">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {samples.map((s) => {
              const active = s.id === selectedSampleId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSampleId(s.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[#4A857D] text-white shadow-xs'
                      : 'bg-[#F7FAFB] text-[#2D3B45] hover:bg-[#EFF6F5]'
                  }`}
                >
                  {s.badge}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning || !activeSample}
            className="no-print inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#4A857D] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#3B6F68] disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {isRunning ? 'Auditing...' : 'Run Agent'}
          </button>
        </div>

        {activeSample && (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-[#E7EEF2] pt-3.5 text-xs text-[#6B7C88]">
            <span>Claim: <strong className="font-medium text-[#2D3B45]">{activeSample.claim.claimId}</strong> ({activeSample.claim.claimantName})</span>
            <span>Amount: <strong className="font-medium text-[#2D3B45]">₹{activeSample.claim.claimedAmountInr.toLocaleString('en-IN')}</strong></span>
            <span>Policy: <strong className="font-medium text-[#2D3B45]">{activeSample.policy.policyNumber}</strong> ({activeSample.policy.status})</span>
            <span>Incident: <strong className="font-medium text-[#2D3B45]">{activeSample.claim.incidentDate}</strong></span>
          </div>
        )}
      </section>

      {/* Zone B & Zone C */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-4">
          <AgentTrace events={events} isRunning={isRunning} />
        </div>

        <section className="glass-card p-6 xl:col-span-8" aria-label="Claim Decision">
          {isRunning && !result ? (
            <ResultSkeleton />
          ) : !result ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F2C6A0]/25 text-[#8F5A2B]">
                <FileCheck className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[#2D3B45]">Ready to audit insurance claim</p>
              <p className="mt-1 max-w-sm text-xs text-[#6B7C88]">
                Select a claim scenario above and click Run Agent to evaluate policy rules and fraud risk.
              </p>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="space-y-6"
            >
              {/* Verdict Hero */}
              <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[#E7EEF2] pb-6">
                <div className="space-y-2.5 flex-1 min-w-[240px]">
                  <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${decisionPill}`}>
                    Decision: {result.decision}
                  </span>
                  <div className="flex flex-wrap gap-8 pt-1 text-sm">
                    <div>
                      <div className="text-xs text-[#6B7C88]">Claimed</div>
                      <div className="text-lg font-semibold text-[#2D3B45]">₹{result.claimedAmountInr.toLocaleString('en-IN')}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#6B7C88]">Approved Payout</div>
                      <div className="text-lg font-semibold text-[#2E6B52]">₹{result.approvedAmountInr.toLocaleString('en-IN')}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#6B7C88]">Policy</div>
                      <div className="text-lg font-semibold text-[#2D3B45]">{result.policyNumber}</div>
                    </div>
                  </div>
                </div>

                <ScoreGauge
                  value={result.fraudRiskScore}
                  label="Fraud Risk"
                  sublabel="/ 100"
                  tone={result.fraudRiskScore >= 60 ? 'danger' : result.fraudRiskScore >= 30 ? 'warning' : 'success'}
                  size={110}
                />
              </div>

              {/* Adjuster Brief */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7C88]">
                  Adjuster Sign-Off Summary
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#2D3B45]">{result.adjusterBrief}</p>
              </div>

              {/* Rule Audit Trail */}
              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#6B7C88]">
                  Rule Audit Trail
                </h3>
                <div className="divide-y divide-[#E7EEF2]/80">
                  {result.auditTrail.map((item) => (
                    <div key={item.rule} className="flex items-start justify-between gap-4 py-3 text-xs">
                      <div>
                        <div className="font-semibold text-[#2D3B45]">{item.rule}</div>
                        <p className="mt-0.5 text-[#6B7C88]">{item.detail}</p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          item.outcome === 'Passed'
                            ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                            : item.outcome === 'Flagged'
                              ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                              : 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                        }`}
                      >
                        {item.outcome === 'Passed' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : item.outcome === 'Flagged' ? (
                          <AlertTriangle className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        {item.outcome}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <BusinessImpactStrip text={result.businessImpact} />

              <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EEF2] pt-4 text-xs">
                <span className="text-[#6B7C88]">
                  {adjusterSignedOff ? (
                    <strong className="font-medium text-[#2E6B52]">{adjusterSignedOff}</strong>
                  ) : (
                    'Ready for adjuster sign-off before weekly settlement batch'
                  )}
                </span>
                <button
                  type="button"
                  disabled={Boolean(adjusterSignedOff)}
                  onClick={() =>
                    setAdjusterSignedOff(
                      `Adjuster sign-off locked (${result.decision}) at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    )
                  }
                  className="rounded-xl bg-[#4A857D] px-4 py-2 font-medium text-white transition hover:bg-[#3B6F68] disabled:bg-[#7FC8A9] disabled:text-[#1D4E3A]"
                >
                  {adjusterSignedOff ? 'Decision Signed Off' : `Confirm & Sign Off (${result.decision})`}
                </button>
              </div>
            </motion.div>
          )}
        </section>
      </div>
    </div>
  );
}
