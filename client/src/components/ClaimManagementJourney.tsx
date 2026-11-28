import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  MessageCircle,
  Send,
  X,
  RotateCcw,
  FileText,
  UserCheck,
  Briefcase,
  Sparkles,
} from 'lucide-react';
import type { ClaimResult, CustomerSuccessResult, DocumentResult } from '../types/agent';
import { useAgentStream } from '../hooks/useAgentStream';
import { AgentTrace } from './AgentTrace';
import { ScoreGauge } from './ScoreGauge';
import { BusinessImpactStrip } from './BusinessImpactStrip';
import { ResultSkeleton } from './ResultSkeleton';

interface ClaimPreset {
  id: string;
  label: string;
  docSampleId: string;
  claim: {
    claimId: string;
    policyNumber: string;
    claimantName: string;
    incidentDate: string;
    submissionDate: string;
    category: string;
    hospitalOrVendor: string;
    claimedAmountInr: number;
    supportingDocsSummary: string;
  };
  policy: {
    policyNumber: string;
    holderName: string;
    status: 'Active' | 'Expired' | 'Suspended';
    effectiveFrom: string;
    effectiveTo: string;
    coveredCategories: string[];
    annualLimitInr: number;
    remainingLimitInr: number;
    perClaimSubLimitInr: number;
    deductibleInr: number;
  };
}

const PRESETS: ClaimPreset[] = [
  {
    id: 'clean-approve',
    label: 'Standard Hospitalization Claim',
    docSampleId: 'clean-kyc-invoice',
    claim: {
      claimId: 'CLM-2026-5104',
      policyNumber: 'POL-ENT-90315',
      claimantName: 'Rohan Kulkarni',
      incidentDate: '2026-11-12',
      submissionDate: '2026-11-27',
      category: 'In-Patient Hospitalization',
      hospitalOrVendor: 'Manipal Hospital, Whitefield',
      claimedAmountInr: 142000,
      supportingDocsSummary: 'Itemized hospital bill (#MH-88921), signed discharge summary, pre-authorization AUTH-7712, and lab reports attached.',
    },
    policy: {
      policyNumber: 'POL-ENT-90315',
      holderName: 'Rohan Kulkarni',
      status: 'Active',
      effectiveFrom: '2026-01-01',
      effectiveTo: '2026-12-31',
      coveredCategories: ['In-Patient Hospitalization', 'Day-Care Surgery', 'Diagnostic Follow-Up'],
      annualLimitInr: 500000,
      remainingLimitInr: 420000,
      perClaimSubLimitInr: 250000,
      deductibleInr: 5000,
    },
  },
  {
    id: 'suspected-fraud',
    label: 'Flagged Duplicate / Altered Claim',
    docSampleId: 'suspicious-invoice',
    claim: {
      claimId: 'CLM-2026-5119',
      policyNumber: 'POL-ENT-77209',
      claimantName: 'Vikram Sethi',
      incidentDate: '2026-11-04',
      submissionDate: '2026-11-27',
      category: 'Surgical Procedure',
      hospitalOrVendor: 'Metro Care Clinic, Mumbai',
      claimedAmountInr: 342000,
      supportingDocsSummary: 'Photocopied summary bill without itemized pharmacy breakup; missing attending surgeon registration number.',
    },
    policy: {
      policyNumber: 'POL-ENT-77209',
      holderName: 'Vikram Sethi',
      status: 'Active',
      effectiveFrom: '2026-03-01',
      effectiveTo: '2027-02-28',
      coveredCategories: ['In-Patient Hospitalization', 'Surgical Procedure'],
      annualLimitInr: 400000,
      remainingLimitInr: 260000,
      perClaimSubLimitInr: 250000,
      deductibleInr: 10000,
    },
  },
  {
    id: 'expired-policy',
    label: 'Lapsed Policy Claim',
    docSampleId: 'mismatched-kyc',
    claim: {
      claimId: 'CLM-2026-5140',
      policyNumber: 'POL-ENT-61904',
      claimantName: 'Ananya Iyer',
      incidentDate: '2026-11-15',
      submissionDate: '2026-11-27',
      category: 'Diagnostic Follow-Up',
      hospitalOrVendor: 'Fortis Diagnostics, Chennai',
      claimedAmountInr: 48000,
      supportingDocsSummary: 'Lab invoice and physician referral attached; policy renewal payment pending prior to incident date.',
    },
    policy: {
      policyNumber: 'POL-ENT-61904',
      holderName: 'Ananya Iyer',
      status: 'Expired',
      effectiveFrom: '2025-10-01',
      effectiveTo: '2026-09-30',
      coveredCategories: ['In-Patient Hospitalization', 'Diagnostic Follow-Up'],
      annualLimitInr: 300000,
      remainingLimitInr: 300000,
      perClaimSubLimitInr: 100000,
      deductibleInr: 2500,
    },
  },
];

type JourneyStage = 1 | 2 | 3 | 4;

interface ChatMsg {
  role: 'customer' | 'assistant';
  text: string;
}

export function ClaimManagementJourney({ demoMode }: { demoMode: boolean }) {
  const [stage, setStage] = useState<JourneyStage>(1);
  const [presetId, setPresetId] = useState<string>(PRESETS[0].id);
  const [claimantName, setClaimantName] = useState(PRESETS[0].claim.claimantName);
  const [policyNumber, setPolicyNumber] = useState(PRESETS[0].claim.policyNumber);
  const [category, setCategory] = useState(PRESETS[0].claim.category);
  const [hospital, setHospital] = useState(PRESETS[0].claim.hospitalOrVendor);
  const [incidentDate, setIncidentDate] = useState(PRESETS[0].claim.incidentDate);
  const [claimedAmount, setClaimedAmount] = useState(PRESETS[0].claim.claimedAmountInr);
  const [notes, setNotes] = useState(PRESETS[0].claim.supportingDocsSummary);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [docFile, setDocFile] = useState<File | null>(null);

  const [reviewerNote, setReviewerNote] = useState('');
  const [reviewerDecision, setReviewerDecision] = useState<'Approved' | 'Rejected' | null>(null);
  const [finalOutcome, setFinalOutcome] = useState<'Approved' | 'Rejected' | null>(null);

  // Always-available CSM Chatbot (drawer + Stage 4)
  const [csmOpen, setCsmOpen] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text: 'Hello! I am your Customer Success Manager assistant. Ask me anything about registering your claim, uploading bills/photos, or tracking approval & appeal steps.',
    },
  ]);
  const [chatDraft, setChatDraft] = useState('');

  const docStream = useAgentStream<DocumentResult>('document-verification');
  const claimStream = useAgentStream<ClaimResult>('claim-verification');
  const csmStream = useAgentStream<CustomerSuccessResult>('customer-success');

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  const activePreset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  const applyPreset = (p: ClaimPreset) => {
    setPresetId(p.id);
    setClaimantName(p.claim.claimantName);
    setPolicyNumber(p.claim.policyNumber);
    setCategory(p.claim.category);
    setHospital(p.claim.hospitalOrVendor);
    setIncidentDate(p.claim.incidentDate);
    setClaimedAmount(p.claim.claimedAmountInr);
    setNotes(p.claim.supportingDocsSummary);
  };

  const resetJourney = () => {
    setStage(1);
    setReviewerDecision(null);
    setFinalOutcome(null);
    setReviewerNote('');
    setPhotoFile(null);
    setDocFile(null);
    docStream.reset();
    claimStream.reset();
  };

  // Stage 1 -> Stage 2: Initiate Claim & Run Document Verification Agent
  const handleInitiateClaim = async () => {
    setStage(2);
    setReviewerDecision(null);
    setFinalOutcome(null);
    const attachment = docFile ?? photoFile;
    await docStream.run(
      { sampleId: activePreset.docSampleId },
      { demoMode, file: attachment }
    );
  };

  // Stage 2 -> Stage 3: Reviewer Approves Document & Routes to Sales User / Claims Desk
  const handleReviewerApprove = async () => {
    setReviewerDecision('Approved');
    setStage(3);
    await claimStream.run(
      {
        sampleId: activePreset.id,
        claim: {
          ...activePreset.claim,
          claimantName,
          policyNumber,
          category,
          hospitalOrVendor: hospital,
          incidentDate,
          claimedAmountInr: Number(claimedAmount) || 0,
          supportingDocsSummary: `${notes}${reviewerNote ? ` | Reviewer note: ${reviewerNote}` : ''}`,
        },
        policy: {
          ...activePreset.policy,
          policyNumber,
          holderName: claimantName,
        },
      },
      { demoMode }
    );
  };

  const handleReviewerReject = () => {
    setReviewerDecision('Rejected');
    setFinalOutcome('Rejected');
    setStage(4);
    setChatHistory((prev) => [
      ...prev,
      {
        role: 'assistant',
        text: `Your claim (${activePreset.claim.claimId}) was returned at Document Review (${docStream.result?.verdict ?? 'Needs Review'}, ${docStream.result?.overallConfidence ?? 0}% confidence). I'm here to help you upload corrected supporting documents or re-register the claim.`,
      },
    ]);
  };

  // Stage 3 -> Stage 4: Sales User Approves or Rejects Claim
  const handleSalesDecision = (outcome: 'Approved' | 'Rejected') => {
    setFinalOutcome(outcome);
    setStage(4);
    setChatHistory((prev) => [
      ...prev,
      {
        role: 'assistant',
        text:
          outcome === 'Approved'
            ? `Good news — claim ${activePreset.claim.claimId} has been Approved by Sales & Claims Desk for ₹${(claimStream.result?.approvedAmountInr ?? claimedAmount).toLocaleString('en-IN')}. Ask me anytime about settlement timelines or registering a new claim.`
            : `Claim ${activePreset.claim.claimId} was marked Rejected (Fraud Risk ${claimStream.result?.fraudRiskScore ?? 0}/100). I can walk you through the reasons and help you submit an appeal or register a corrected claim.`,
      },
    ]);
  };

  const sendCsmMessage = async (customText?: string) => {
    const text = (customText ?? chatDraft).trim();
    if (!text || csmStream.isRunning) return;
    if (!customText) setChatDraft('');

    const nextHist: ChatMsg[] = [...chatHistory, { role: 'customer', text }];
    setChatHistory(nextHist);

    const personaId =
      finalOutcome === 'Rejected'
        ? 'frustrated-ops'
        : finalOutcome === 'Approved'
          ? 'happy-champion'
          : 'happy-champion';

    const res = await csmStream.run(
      {
        personaId,
        message: `[Claim ${activePreset.claim.claimId}, Status: ${finalOutcome ?? `Stage ${stage}`}] ${text}`,
        history: chatHistory,
      },
      { demoMode }
    );

    if (res?.reply) {
      setChatHistory((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    }
  };

  const stages: Array<{ id: JourneyStage; label: string; role: string }> = [
    { id: 1, label: 'Initiate Claim', role: 'User + Photo/Doc' },
    { id: 2, label: 'Doc Validation', role: 'Doc Agent → Reviewer' },
    { id: 3, label: 'Sales & Claim Score', role: 'Sales → Claim Agent' },
    { id: 4, label: 'Decision & CSM Help', role: 'Outcome + Chatbot' },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Tagged Journey Stepper */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E7EEF2] pb-5 lg:flex-row lg:items-end">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#6BA8A0]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#356B64]">
              Tagged Journey · Claim Management
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#2D3B45]">
            End-to-End Claim Lifecycle
          </h1>
          <p className="mt-1 text-sm text-[#6B7C88]">
            Initiate claim with photo/docs → Document Agent & Reviewer → Sales Desk & Claim Agent → Always-on CSM Chatbot.
          </p>
        </div>

        <div className="no-print flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCsmOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#8FB8DE] bg-white px-3.5 py-2 text-xs font-medium text-[#2D3B45] transition hover:bg-[#8FB8DE]/12"
          >
            <MessageCircle className="h-3.5 w-3.5 text-[#3F6E9A]" />
            CSM Assistant
          </button>
          <button
            type="button"
            onClick={resetJourney}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs font-medium text-[#6B7C88] hover:text-[#2D3B45]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Claim
          </button>
        </div>
      </div>

      {/* 4-Stage Stepper */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stages.map((s) => {
          const active = stage === s.id;
          const completed = stage > s.id;
          return (
            <button
              key={s.id}
              type="button"
              disabled={s.id > stage}
              onClick={() => s.id <= stage && setStage(s.id)}
              className={`rounded-2xl border p-3.5 text-left transition ${
                active
                  ? 'border-[#6BA8A0] bg-white shadow-xs'
                  : completed
                    ? 'border-[#7FC8A9]/50 bg-[#7FC8A9]/10'
                    : 'border-[#E7EEF2] bg-white/50 opacity-60'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className={active ? 'text-[#356B64]' : completed ? 'text-[#2E6B52]' : 'text-[#6B7C88]'}>
                  STEP 0{s.id}
                </span>
                {completed && <CheckCircle2 className="h-3.5 w-3.5 text-[#2E6B52]" />}
              </div>
              <div className="mt-1 text-xs font-semibold text-[#2D3B45]">{s.label}</div>
              <div className="text-[11px] text-[#6B7C88]">{s.role}</div>
            </button>
          );
        })}
      </div>

      {/* STAGE 1: INITIATE CLAIM + PHOTO & DOCUMENT */}
      {stage === 1 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7EEF2] pb-4">
            <div>
              <h2 className="text-base font-semibold text-[#2D3B45]">Step 1 · Register Claim & Attach Evidence</h2>
              <p className="text-xs text-[#6B7C88]">Fill claim details or choose a quick scenario, attach a photo & document, and submit.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    presetId === p.id
                      ? 'bg-[#6BA8A0]/15 text-[#356B64]'
                      : 'bg-[#F7FAFB] text-[#6B7C88] hover:text-[#2D3B45]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Claim Form */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#2D3B45]">Claimant Name</label>
                <input
                  type="text"
                  value={claimantName}
                  onChange={(e) => setClaimantName(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#2D3B45]">Policy Number</label>
                <input
                  type="text"
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#2D3B45]">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45]"
                >
                  <option>In-Patient Hospitalization</option>
                  <option>Surgical Procedure</option>
                  <option>Diagnostic Follow-Up</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#2D3B45]">Hospital / Provider</label>
                <input
                  type="text"
                  value={hospital}
                  onChange={(e) => setHospital(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#2D3B45]">Incident Date</label>
                <input
                  type="date"
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#2D3B45]">Claimed Amount (₹)</label>
                <input
                  type="number"
                  value={claimedAmount}
                  onChange={(e) => setClaimedAmount(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-[#2D3B45]">Supporting Details</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45]"
                />
              </div>
            </div>

            {/* Photo & Document Upload */}
            <div className="space-y-4 lg:col-span-5">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#6BA8A0]/55 bg-[#F7FAFB] px-4 py-5 text-center transition hover:bg-[#EFF6F5]">
                <Upload className="mb-2 h-5 w-5 text-[#4A857D]" />
                <span className="text-xs font-semibold text-[#2D3B45]">
                  {photoFile ? `Photo: ${photoFile.name}` : 'Add Claim Photo (PNG / JPG)'}
                </span>
                <span className="mt-0.5 text-[11px] text-[#6B7C88]">Incident photo, ID card, or discharge sheet</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                />
              </label>

              {photoPreview && (
                <img
                  src={photoPreview}
                  alt="Claim attachment"
                  className="max-h-28 w-full rounded-xl border border-[#E7EEF2] object-contain bg-white"
                />
              )}

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#8FB8DE]/65 bg-[#F7FAFB] px-4 py-5 text-center transition hover:bg-[#EFF6F5]">
                <FileText className="mb-2 h-5 w-5 text-[#3F6E9A]" />
                <span className="text-xs font-semibold text-[#2D3B45]">
                  {docFile ? `Document: ${docFile.name}` : 'Add Supporting Document (PDF / TXT / Invoice)'}
                </span>
                <span className="mt-0.5 text-[11px] text-[#6B7C88]">
                  {docFile || photoFile ? 'Will be analyzed directly by Document Agent' : 'Optional — defaults to bundled scenario packet if omitted'}
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf,.txt,.csv,.json"
                  className="sr-only"
                  onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#E7EEF2] pt-4">
            <button
              type="button"
              onClick={() => setCsmOpen(true)}
              className="text-xs font-medium text-[#3F6E9A] hover:underline"
            >
              Need help registering this claim? Ask CSM Chatbot →
            </button>
            <button
              type="button"
              onClick={() => void handleInitiateClaim()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#4A857D] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#3B6F68]"
            >
              Submit & Validate Document
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      )}

      {/* STAGE 2: DOCUMENT VERIFICATION AGENT + REVIEWER GATE */}
      {stage === 2 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="xl:col-span-4">
            <AgentTrace events={docStream.events} isRunning={docStream.isRunning} />
          </div>

          <section className="glass-card p-6 xl:col-span-8">
            <div className="mb-4 flex items-center justify-between border-b border-[#E7EEF2] pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#4A857D]" />
                <h2 className="text-sm font-semibold text-[#2D3B45]">
                  Step 2 · Document Verification Analysis for Reviewer
                </h2>
              </div>
              {docStream.mode && (
                <span className="rounded-full bg-[#6BA8A0]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#356B64]">
                  {docStream.mode === 'live' ? 'Live Gemini' : 'Demo Mode'}
                </span>
              )}
            </div>

            {docStream.isRunning && !docStream.result ? (
              <ResultSkeleton />
            ) : docStream.result ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[#E7EEF2] pb-5">
                  <div className="space-y-2 flex-1 min-w-[240px]">
                    <span
                      className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                        docStream.result.verdict === 'Verified'
                          ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                          : docStream.result.verdict === 'Needs Review'
                            ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                            : 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                      }`}
                    >
                      Document Verdict: {docStream.result.verdict}
                    </span>
                    <h3 className="text-lg font-semibold text-[#2D3B45]">{docStream.result.holderOrVendor}</h3>
                    <p className="text-sm text-[#6B7C88]">{docStream.result.summary}</p>
                  </div>

                  <ScoreGauge
                    value={docStream.result.overallConfidence}
                    label="Doc Confidence"
                    tone={
                      docStream.result.overallConfidence >= 80
                        ? 'success'
                        : docStream.result.overallConfidence >= 50
                          ? 'warning'
                          : 'danger'
                    }
                    size={110}
                    suffix="%"
                  />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E7EEF2] text-[#6B7C88]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Field</th>
                        <th className="py-2 pr-3 font-medium">Extracted Value</th>
                        <th className="py-2 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EEF2]/70">
                      {docStream.result.fields.map((f) => (
                        <tr key={f.field}>
                          <td className="py-2.5 pr-3 font-medium text-[#2D3B45]">{f.field}</td>
                          <td className="py-2.5 pr-3 text-[#6B7C88]">{f.extractedValue}</td>
                          <td className="py-2.5 text-right">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                f.status === 'Valid'
                                  ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                                  : f.status === 'Warning'
                                    ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                                    : 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                              }`}
                            >
                              {f.status === 'Valid' ? <CheckCircle2 className="h-3 w-3" /> : f.status === 'Warning' ? <AlertTriangle className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                              {f.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Reviewer Decision Gate */}
                <div className="soft-inset p-4 space-y-3">
                  <div className="text-xs font-semibold text-[#2D3B45]">Reviewer Sign-Off</div>
                  <input
                    type="text"
                    value={reviewerNote}
                    onChange={(e) => setReviewerNote(e.target.value)}
                    placeholder="Optional reviewer remarks for the Sales & Claims desk..."
                    className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45]"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleReviewerReject}
                      className="rounded-xl border border-[#E89A9A] bg-white px-4 py-2 text-xs font-medium text-[#8B3A3A] hover:bg-[#E89A9A]/10"
                    >
                      Reject Document
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReviewerApprove()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A857D] px-4 py-2 text-xs font-medium text-white hover:bg-[#3B6F68]"
                    >
                      Approve & Route to Sales User
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}

      {/* STAGE 3: SALES USER + CLAIM AGENT SCORE */}
      {stage === 3 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="xl:col-span-4">
            <AgentTrace events={claimStream.events} isRunning={claimStream.isRunning} />
          </div>

          <section className="glass-card p-6 xl:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E7EEF2] pb-3">
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-[#8F5A2B]" />
                <h2 className="text-sm font-semibold text-[#2D3B45]">
                  Step 3 · Sales / Claims Desk Evaluation
                </h2>
              </div>
              <span className="rounded-full bg-[#7FC8A9]/20 px-2.5 py-0.5 text-[11px] font-medium text-[#2E6B52]">
                Doc Confidence: {docStream.result?.overallConfidence ?? 0}% ({reviewerDecision})
              </span>
            </div>

            {claimStream.isRunning && !claimStream.result ? (
              <ResultSkeleton />
            ) : claimStream.result ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[#E7EEF2] pb-5">
                  <div className="space-y-2 flex-1 min-w-[240px]">
                    <span
                      className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                        claimStream.result.decision === 'Approve'
                          ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                          : claimStream.result.decision === 'Escalate'
                            ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                            : 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                      }`}
                    >
                      Claim Agent Recommendation: {claimStream.result.decision}
                    </span>
                    <div className="flex gap-6 pt-1 text-sm">
                      <div>
                        <div className="text-xs text-[#6B7C88]">Claimed</div>
                        <div className="font-semibold text-[#2D3B45]">₹{claimStream.result.claimedAmountInr.toLocaleString('en-IN')}</div>
                      </div>
                      <div>
                        <div className="text-xs text-[#6B7C88]">Recommended Payout</div>
                        <div className="font-semibold text-[#2E6B52]">₹{claimStream.result.approvedAmountInr.toLocaleString('en-IN')}</div>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-[#6B7C88]">{claimStream.result.adjusterBrief}</p>
                  </div>

                  <ScoreGauge
                    value={claimStream.result.fraudRiskScore}
                    label="Fraud Risk"
                    sublabel="/ 100"
                    tone={claimStream.result.fraudRiskScore >= 60 ? 'danger' : claimStream.result.fraudRiskScore >= 30 ? 'warning' : 'success'}
                    size={110}
                  />
                </div>

                <div className="divide-y divide-[#E7EEF2]/80">
                  {claimStream.result.auditTrail.map((rule) => (
                    <div key={rule.rule} className="flex items-start justify-between gap-4 py-2.5 text-xs">
                      <div>
                        <div className="font-semibold text-[#2D3B45]">{rule.rule}</div>
                        <p className="text-[#6B7C88]">{rule.detail}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          rule.outcome === 'Passed'
                            ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                            : rule.outcome === 'Flagged'
                              ? 'bg-[#F0CB84]/28 text-[#7D5817]'
                              : 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                        }`}
                      >
                        {rule.outcome}
                      </span>
                    </div>
                  ))}
                </div>

                <BusinessImpactStrip text={claimStream.result.businessImpact} />

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E7EEF2] pt-4">
                  <button
                    type="button"
                    onClick={() => handleSalesDecision('Rejected')}
                    className="rounded-xl border border-[#E89A9A] bg-white px-4 py-2 text-xs font-medium text-[#8B3A3A] hover:bg-[#E89A9A]/10"
                  >
                    Reject Claim
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSalesDecision('Approved')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A857D] px-4 py-2 text-xs font-medium text-white hover:bg-[#3B6F68]"
                  >
                    Approve Claim
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}

      {/* STAGE 4: FINAL DECISION + ALWAYS-ON CUSTOMER SUCCESS MANAGER CHATBOT */}
      {stage === 4 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <section className="glass-card p-6 space-y-5 xl:col-span-5">
            <div>
              <span
                className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                  finalOutcome === 'Approved'
                    ? 'bg-[#7FC8A9]/22 text-[#2E6B52]'
                    : 'bg-[#E89A9A]/22 text-[#8B3A3A]'
                }`}
              >
                Claim {finalOutcome}
              </span>
              <h2 className="mt-2 text-xl font-semibold text-[#2D3B45]">
                {claimantName} · {activePreset.claim.claimId}
              </h2>
              <p className="text-xs text-[#6B7C88]">Policy {policyNumber} · {hospital}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="soft-inset p-3">
                <div className="text-[#6B7C88]">Document Confidence</div>
                <div className="mt-1 text-lg font-semibold text-[#2D3B45]">
                  {docStream.result?.overallConfidence ?? 0}%
                </div>
              </div>
              <div className="soft-inset p-3">
                <div className="text-[#6B7C88]">Claim Fraud Risk</div>
                <div className="mt-1 text-lg font-semibold text-[#2D3B45]">
                  {claimStream.result ? `${claimStream.result.fraudRiskScore}/100` : 'Stopped at Doc Review'}
                </div>
              </div>
            </div>

            <div className="border-t border-[#E7EEF2] pt-4 text-xs text-[#6B7C88] space-y-1">
              <div><strong className="text-[#2D3B45]">Reviewer Status:</strong> {reviewerDecision}</div>
              <div><strong className="text-[#2D3B45]">Final Settlement Status:</strong> {finalOutcome}</div>
            </div>

            <button
              type="button"
              onClick={resetJourney}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#E7EEF2] bg-white px-4 py-2.5 text-xs font-medium text-[#2D3B45] hover:border-[#6BA8A0]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Register Another Claim
            </button>
          </section>

          <section className="glass-card flex flex-col p-6 xl:col-span-7">
            <div className="mb-3 flex items-center justify-between border-b border-[#E7EEF2] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#2D3B45]">
                  Customer Success Manager Chatbot
                </h2>
                <p className="text-xs text-[#6B7C88]">
                  Always available for post-decision guidance, appeals & new claim registration
                </p>
              </div>
              <Sparkles className="h-4 w-4 text-[#4A857D]" />
            </div>

            <div className="mb-3 flex flex-wrap gap-1.5">
              {[
                'When will my approved claim payout arrive?',
                'Why was my claim rejected and how do I re-submit?',
                'How do I register a new claim with photos?',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendCsmMessage(q)}
                  className="rounded-lg bg-[#F7FAFB] px-2.5 py-1.5 text-[11px] font-medium text-[#4A857D] hover:bg-[#EFF6F5]"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="mb-3 flex-1 space-y-2.5 overflow-y-auto min-h-[220px] max-h-72 pr-1">
              {chatHistory.map((m, i) => (
                <div
                  key={i}
                  className={`rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                    m.role === 'customer'
                      ? 'ml-10 bg-[#8FB8DE]/20 text-[#2D3B45]'
                      : 'mr-8 bg-[#F7FAFB] text-[#2D3B45]'
                  }`}
                >
                  <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B7C88]">
                    {m.role === 'customer' ? claimantName : 'CSM Assistant'}
                  </div>
                  {m.text}
                </div>
              ))}
            </div>

            <div className="flex gap-2 border-t border-[#E7EEF2] pt-3">
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void sendCsmMessage();
                  }
                }}
                placeholder="Ask CSM Manager about settlement, appeals, or registering a claim..."
                className="flex-1 rounded-xl border border-[#E7EEF2] bg-[#F7FAFB] px-3.5 py-2 text-xs text-[#2D3B45] focus:bg-white"
              />
              <button
                type="button"
                disabled={csmStream.isRunning || !chatDraft.trim()}
                onClick={() => void sendCsmMessage()}
                className="inline-flex items-center justify-center rounded-xl bg-[#4A857D] px-4 text-white hover:bg-[#3B6F68] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Always-Available Floating CSM Helper Drawer */}
      <AnimatePresence>
        {csmOpen && (
          <motion.aside
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.2 }}
            aria-label="Customer Success Manager Help Drawer"
            className="no-print fixed right-5 bottom-5 z-40 flex h-[460px] w-[360px] max-w-[calc(100vw-2.5rem)] flex-col glass-card p-4 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#E7EEF2] pb-2.5">
              <div>
                <div className="text-xs font-semibold text-[#2D3B45]">CSM Claim Help Desk</div>
                <div className="text-[11px] text-[#6B7C88]">Always here to help register & track claims</div>
              </div>
              <button
                type="button"
                onClick={() => setCsmOpen(false)}
                aria-label="Close CSM assistant"
                className="rounded-lg p-1 text-[#6B7C88] hover:bg-[#F7FAFB]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-2 flex-1 space-y-2 overflow-y-auto pr-1">
              {chatHistory.map((m, i) => (
                <div
                  key={i}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    m.role === 'customer'
                      ? 'ml-6 bg-[#8FB8DE]/20 text-[#2D3B45]'
                      : 'mr-4 bg-[#F7FAFB] text-[#2D3B45]'
                  }`}
                >
                  {m.text}
                </div>
              ))}
            </div>

            <div className="flex gap-2 border-t border-[#E7EEF2] pt-2.5">
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void sendCsmMessage();
                  }
                }}
                placeholder="Ask CSM how to register a claim..."
                className="flex-1 rounded-xl border border-[#E7EEF2] bg-[#F7FAFB] px-3 py-2 text-xs text-[#2D3B45]"
              />
              <button
                type="button"
                disabled={csmStream.isRunning || !chatDraft.trim()}
                onClick={() => void sendCsmMessage()}
                className="inline-flex items-center justify-center rounded-xl bg-[#4A857D] px-3 text-white hover:bg-[#3B6F68] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
