import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Play,
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AGENT_CATALOG, type DocumentResult } from '../../types/agent';
import { useAgentStream } from '../../hooks/useAgentStream';
import { AgentTrace } from '../AgentTrace';
import { KpiHeader } from '../KpiHeader';
import { BusinessImpactStrip } from '../BusinessImpactStrip';
import { ResultSkeleton } from '../ResultSkeleton';
import { ScoreGauge } from '../ScoreGauge';

interface DocumentSample {
  id: string;
  label: string;
  badge: string;
  documentType: string;
  documentContent: {
    legalName: string;
    panNumber: string;
    gstin: string;
    dobOrIncDate: string;
    address: string;
    invoiceNumber: string;
    invoiceDate: string;
    totalAmountInr: number;
  };
}

export function DocumentWorkspace({ demoMode }: { demoMode: boolean }) {
  const meta = AGENT_CATALOG.find((a) => a.id === 'document-verification')!;
  const { events, result, mode, isRunning, error, run } = useAgentStream<DocumentResult>('document-verification');

  const [samples, setSamples] = useState<DocumentSample[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState<string>('clean-kyc-invoice');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'fields' | 'forensics'>('fields');
  const [signOffNote, setSignOffNote] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/agents/document-verification/sample')
      .then((r) => r.json())
      .then((data: { sample: { samples: DocumentSample[] } }) => {
        setSamples(data.sample.samples);
        if (data.sample.samples[0]) {
          setSelectedSampleId(data.sample.samples[0].id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!uploadedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(uploadedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [uploadedFile]);

  const activeSample = samples.find((s) => s.id === selectedSampleId) ?? samples[0];

  const handleRun = () => {
    setActiveTab('fields');
    setSignOffNote(null);
    void run({ sampleId: selectedSampleId }, { demoMode, file: uploadedFile });
  };

  const verdictTone =
    result?.verdict === 'Verified'
      ? { pill: 'bg-[#7FC8A9]/22 text-[#2E6B52]', gauge: 'success' as const }
      : result?.verdict === 'Needs Review'
        ? { pill: 'bg-[#F0CB84]/28 text-[#7D5817]', gauge: 'warning' as const }
        : { pill: 'bg-[#E89A9A]/22 text-[#8B3A3A]', gauge: 'danger' as const };

  return (
    <div className="space-y-6">
      <KpiHeader agent={meta} hasResult={Boolean(result)} mode={mode} />

      {/* Zone A: Clean Input Bar */}
      <section className="glass-card p-5" aria-label="Document Input">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {samples.map((s) => {
              const active = s.id === selectedSampleId && !uploadedFile;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setUploadedFile(null);
                    setSelectedSampleId(s.id);
                  }}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[#4A857D] text-white shadow-xs'
                      : 'bg-[#F7FAFB] text-[#2D3B45] hover:bg-[#EFF6F5]'
                  }`}
                >
                  {s.label.replace(/^(Clean|Mismatched|Suspicious)\s+/i, '')}
                </button>
              );
            })}

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#6BA8A0]/50 bg-white px-3.5 py-2 text-xs font-medium text-[#4A857D] transition hover:bg-[#EFF6F5]">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadedFile ? uploadedFile.name : 'Upload File'}</span>
              <input
                type="file"
                accept="image/*,application/pdf,.txt,.csv,.json"
                className="sr-only"
                onChange={(e) => setUploadedFile(e.target.files?.[0] ?? null)}
              />
            </label>

            {uploadedFile && (
              <button
                type="button"
                onClick={() => setUploadedFile(null)}
                aria-label="Clear uploaded file"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#6B7C88] hover:bg-[#F7FAFB] hover:text-[#2D3B45]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning || (!activeSample && !uploadedFile)}
            className="no-print inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#4A857D] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#3B6F68] disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {isRunning ? 'Verifying...' : 'Run Agent'}
          </button>
        </div>

        {/* Quiet Context Summary */}
        {uploadedFile ? (
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-[#E7EEF2] pt-3.5 text-xs text-[#6B7C88]">
            {previewUrl && uploadedFile.type.startsWith('image/') && (
              <img
                src={previewUrl}
                alt={uploadedFile.name}
                className="h-12 w-12 rounded-lg border border-[#E7EEF2] object-cover"
              />
            )}
            <span>
              <strong className="font-medium text-[#2D3B45]">{uploadedFile.name}</strong> ({Math.max(1, Math.round(uploadedFile.size / 1024))} KB)
            </span>
          </div>
        ) : activeSample ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-[#E7EEF2] pt-3.5 text-xs text-[#6B7C88]">
            <span>Entity: <strong className="font-medium text-[#2D3B45]">{activeSample.documentContent.legalName}</strong></span>
            <span>PAN: <strong className="font-mono font-medium text-[#2D3B45]">{activeSample.documentContent.panNumber}</strong></span>
            <span>GSTIN: <strong className="font-mono font-medium text-[#2D3B45]">{activeSample.documentContent.gstin}</strong></span>
            {activeSample.documentContent.totalAmountInr > 0 && (
              <span>Total: <strong className="font-medium text-[#2D3B45]">₹{activeSample.documentContent.totalAmountInr.toLocaleString('en-IN')}</strong></span>
            )}
          </div>
        ) : null}
      </section>

      {/* Zone B (Trace) & Zone C (Spacious Result) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-4">
          <AgentTrace events={events} isRunning={isRunning} />
        </div>

        <section className="glass-card p-6 xl:col-span-8" aria-label="Verification Result">
          {isRunning && !result ? (
            <ResultSkeleton />
          ) : error && !result ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E89A9A]/22 text-[#8B3A3A]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[#2D3B45]">Unable to run live verification</p>
              <p className="mt-1 max-w-md text-xs text-[#6B7C88]">{error}</p>
            </div>
          ) : !result ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#6BA8A0]/12 text-[#4A857D]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[#2D3B45]">Ready to verify document</p>
              <p className="mt-1 max-w-sm text-xs text-[#6B7C88]">
                Select a bundled scenario or upload your own file above, then click Run Agent.
              </p>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="space-y-6"
            >
              {/* Hero Verdict */}
              <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[#E7EEF2] pb-6">
                <div className="flex-1 min-w-[240px] space-y-2">
                  <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${verdictTone.pill}`}>
                    {result.verdict}
                  </span>
                  <h2 className="text-xl font-semibold text-[#2D3B45]">{result.holderOrVendor}</h2>
                  <p className="text-sm leading-relaxed text-[#6B7C88]">{result.summary}</p>
                </div>
                <ScoreGauge
                  value={result.overallConfidence}
                  label="Confidence"
                  tone={verdictTone.gauge}
                  size={110}
                  suffix="%"
                />
              </div>

              {/* Clean Segmented Tabs */}
              <div className="flex items-center gap-2 border-b border-[#E7EEF2] pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('fields')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    activeTab === 'fields'
                      ? 'bg-[#6BA8A0]/14 text-[#356B64]'
                      : 'text-[#6B7C88] hover:text-[#2D3B45]'
                  }`}
                >
                  Field Audit ({result.fields.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('forensics')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    activeTab === 'forensics'
                      ? 'bg-[#6BA8A0]/14 text-[#356B64]'
                      : 'text-[#6B7C88] hover:text-[#2D3B45]'
                  }`}
                >
                  Tampering Forensics ({result.tamperingSignals.length})
                </button>
              </div>

              {activeTab === 'fields' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E7EEF2] text-[#6B7C88]">
                      <tr>
                        <th className="py-2.5 pr-4 font-medium">Field</th>
                        <th className="py-2.5 pr-4 font-medium">Extracted Value</th>
                        <th className="py-2.5 pr-4 font-medium">Audit Note</th>
                        <th className="py-2.5 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EEF2]/70">
                      {result.fields.map((f) => (
                        <tr key={f.field}>
                          <td className="py-3 pr-4 font-medium text-[#2D3B45] whitespace-nowrap">{f.field}</td>
                          <td className="py-3 pr-4 font-medium text-[#2D3B45]">{f.extractedValue}</td>
                          <td className="py-3 pr-4 text-[#6B7C88]">{f.reason}</td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                f.status === 'Valid'
                                  ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                                  : f.status === 'Warning'
                                    ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                                    : 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                              }`}
                            >
                              {f.status === 'Valid' ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : f.status === 'Warning' ? (
                                <AlertTriangle className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {f.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-3">
                  {result.tamperingSignals.map((sig) => (
                    <div
                      key={sig.signal}
                      className="soft-inset flex items-start justify-between gap-4 px-4 py-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#2D3B45]">{sig.signal}</div>
                        <p className="mt-1 text-[#6B7C88]">{sig.detail}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          sig.severity === 'High'
                            ? 'bg-[#E89A9A]/25 text-[#8B3A3A]'
                            : sig.severity === 'Low'
                              ? 'bg-[#F0CB84]/30 text-[#7D5817]'
                              : 'bg-[#7FC8A9]/25 text-[#2E6B52]'
                        }`}
                      >
                        {sig.severity} Risk
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <BusinessImpactStrip text={result.businessImpact} />

              <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EEF2] pt-4 text-xs">
                <span className="text-[#6B7C88]">
                  {signOffNote ? (
                    <strong className="font-medium text-[#2E6B52]">{signOffNote}</strong>
                  ) : (
                    'Human-in-the-loop governance: confirm ERP onboarding or payout action'
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSignOffNote(
                        `Held for Compliance Review at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      )
                    }
                    className="rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 font-medium text-[#2D3B45] transition hover:border-[#E89A9A] hover:text-[#8B3A3A]"
                  >
                    Hold for Audit
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSignOffNote(
                        `${result.verdict === 'Verified' ? 'Approved for ERP Payout' : 'Escalated to Finance Lead'} at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      )
                    }
                    className="rounded-xl bg-[#4A857D] px-3.5 py-2 font-medium text-white transition hover:bg-[#3B6F68]"
                  >
                    {result.verdict === 'Verified' ? 'Approve for Payout' : 'Escalate Decision'}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </section>
      </div>
    </div>
  );
}
