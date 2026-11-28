import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Send, HeartHandshake, Ticket, Sparkles } from 'lucide-react';
import { AGENT_CATALOG, type CustomerSuccessResult } from '../../types/agent';
import { useAgentStream } from '../../hooks/useAgentStream';
import { AgentTrace } from '../AgentTrace';
import { KpiHeader } from '../KpiHeader';
import { BusinessImpactStrip } from '../BusinessImpactStrip';
import { ScoreGauge } from '../ScoreGauge';

interface CsPersona {
  id: string;
  label: string;
  badge: string;
  account: {
    accountId: string;
    companyName: string;
    contactName: string;
    plan: string;
    arrInr: number;
    monthlyUsagePct: number;
    openTickets: number;
    daysToRenewal: number;
    npsScore: number;
  };
  suggestedMessage: string;
}

interface ChatMessage {
  role: 'customer' | 'assistant';
  text: string;
}

export function CustomerSuccessWorkspace({ demoMode }: { demoMode: boolean }) {
  const meta = AGENT_CATALOG.find((a) => a.id === 'customer-success')!;
  const { events, result, mode, isRunning, run, reset } = useAgentStream<CustomerSuccessResult>('customer-success');

  const [personas, setPersonas] = useState<CsPersona[]>([]);
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>('happy-champion');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [draftMessage, setDraftMessage] = useState<string>('');
  const [csmDispatched, setCsmDispatched] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/agents/customer-success/sample')
      .then((r) => r.json())
      .then((data: { sample: { personas: CsPersona[] } }) => {
        setPersonas(data.sample.personas);
        if (data.sample.personas[0]) {
          setSelectedPersonaId(data.sample.personas[0].id);
          setDraftMessage(data.sample.personas[0].suggestedMessage);
        }
      })
      .catch(() => {});
  }, []);

  const activePersona = personas.find((p) => p.id === selectedPersonaId) ?? personas[0];

  const handleSelectPersona = (persona: CsPersona) => {
    setSelectedPersonaId(persona.id);
    setChatHistory([]);
    setDraftMessage(persona.suggestedMessage);
    setCsmDispatched(null);
    reset();
  };

  const handleSendMessage = async () => {
    const trimmed = draftMessage.trim();
    if (!trimmed || isRunning) return;

    setCsmDispatched(null);
    const updatedHistory: ChatMessage[] = [...chatHistory, { role: 'customer', text: trimmed }];
    setChatHistory(updatedHistory);
    setDraftMessage('');

    const res = await run(
      { personaId: selectedPersonaId, message: trimmed, history: chatHistory },
      { demoMode }
    );

    if (res?.reply) {
      setChatHistory((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    }
  };

  return (
    <div className="space-y-6">
      <KpiHeader agent={meta} hasResult={Boolean(result)} mode={mode} />

      {/* Persona Switcher Bar */}
      <section className="glass-card p-5" aria-label="Customer Persona">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {personas.map((p) => {
              const active = p.id === selectedPersonaId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPersona(p)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[#4A857D] text-white shadow-xs'
                      : 'bg-[#F7FAFB] text-[#2D3B45] hover:bg-[#EFF6F5]'
                  }`}
                >
                  {p.badge}
                </button>
              );
            })}
          </div>

          {activePersona && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#6B7C88]">
              <span><strong className="font-semibold text-[#2D3B45]">{activePersona.account.companyName}</strong> ({activePersona.account.plan})</span>
              <span>Usage: <strong className="text-[#2D3B45]">{activePersona.account.monthlyUsagePct}%</strong></span>
              <span>Tickets: <strong className="text-[#2D3B45]">{activePersona.account.openTickets}</strong></span>
              <span>Renewal: <strong className="text-[#2D3B45]">{activePersona.account.daysToRenewal}d</strong></span>
              <span>NPS: <strong className="text-[#2D3B45]">{activePersona.account.npsScore}/10</strong></span>
            </div>
          )}
        </div>
      </section>

      {/* Main Grid: Chat (4) + Trace (3) + Account Health (5) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Live Chat */}
        <section className="glass-card flex flex-col p-6 xl:col-span-5" aria-label="Customer Chat">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#2D3B45]">Live Conversation</h2>
            <p className="text-xs text-[#6B7C88]">{activePersona?.account.contactName ?? 'Enterprise Contact'}</p>
          </div>

          <div className="mb-4 flex-1 space-y-3 overflow-y-auto min-h-[240px] max-h-80 pr-1">
            {chatHistory.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center text-xs text-[#6B7C88]">
                <Sparkles className="mb-2 h-4 w-4 text-[#6BA8A0]" />
                Send the suggested prompt below or ask any question.
              </div>
            ) : (
              chatHistory.map((msg, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    msg.role === 'customer'
                      ? 'ml-8 bg-[#8FB8DE]/20 text-[#2D3B45]'
                      : 'mr-6 bg-[#F7FAFB] text-[#2D3B45]'
                  }`}
                >
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B7C88]">
                    {msg.role === 'customer' ? activePersona?.account.contactName.split(' ')[0] ?? 'Customer' : 'AgentHub'}
                  </div>
                  {msg.text}
                </div>
              ))
            )}
          </div>

          <div className="no-print flex gap-2 border-t border-[#E7EEF2] pt-3">
            <textarea
              rows={2}
              value={draftMessage}
              onChange={(e) => setDraftMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendMessage();
                }
              }}
              placeholder="Write a customer message..."
              className="flex-1 resize-none rounded-xl border border-[#E7EEF2] bg-[#F7FAFB] px-3 py-2 text-xs text-[#2D3B45] focus:border-[#6BA8A0] focus:bg-white"
            />
            <button
              type="button"
              onClick={() => void handleSendMessage()}
              disabled={isRunning || !draftMessage.trim()}
              aria-label="Send message"
              className="inline-flex items-center justify-center rounded-xl bg-[#4A857D] px-4 text-white transition hover:bg-[#3B6F68] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* Trace */}
        <div className="xl:col-span-3">
          <AgentTrace events={events} isRunning={isRunning} />
        </div>

        {/* Account Health */}
        <section className="glass-card p-6 xl:col-span-4" aria-label="Account Health">
          <div className="mb-5">
            <h2 className="text-sm font-semibold text-[#2D3B45]">Account Health</h2>
            <p className="text-xs text-[#6B7C88]">Updates live after every message</p>
          </div>

          {!result ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#8FB8DE]/20 text-[#3F6E9A]">
                <HeartHandshake className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[#2D3B45]">Standing by</p>
              <p className="mt-1 max-w-xs text-xs text-[#6B7C88]">
                Send a message to compute sentiment, churn risk, and recommended CSM action.
              </p>
            </div>
          ) : (
            <motion.div
              key={result.reply.slice(0, 20)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="space-y-5"
            >
              <div className="flex items-center justify-around border-b border-[#E7EEF2] pb-5">
                <ScoreGauge
                  value={result.accountHealth.sentimentScore}
                  label="Sentiment"
                  sublabel={result.accountHealth.sentiment}
                  tone={
                    result.accountHealth.sentiment === 'Positive'
                      ? 'success'
                      : result.accountHealth.sentiment === 'Neutral'
                        ? 'primary'
                        : 'danger'
                  }
                  size={102}
                />
                <ScoreGauge
                  value={result.accountHealth.churnRiskScore}
                  label="Churn Risk"
                  sublabel={`${result.accountHealth.churnRiskLabel} Risk`}
                  tone={
                    result.accountHealth.churnRiskLabel === 'Low'
                      ? 'success'
                      : result.accountHealth.churnRiskLabel === 'Elevated'
                        ? 'warning'
                        : 'danger'
                  }
                  size={102}
                />
              </div>

              {result.accountHealth.escalationCreated && result.accountHealth.escalationTicketId && (
                <div className="flex items-center gap-2.5 rounded-xl bg-[#E89A9A]/15 px-3.5 py-2.5 text-xs">
                  <Ticket className="h-4 w-4 shrink-0 text-[#8B3A3A]" />
                  <div>
                    <span className="font-semibold text-[#8B3A3A]">
                      Escalation {result.accountHealth.escalationTicketId}
                    </span>
                    <div className="text-[11px] text-[#6B7C88]">{result.accountHealth.reasoning}</div>
                  </div>
                </div>
              )}

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4A857D]">
                  Next Best Action for CSM
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#2D3B45]">
                  {result.accountHealth.recommendedCsmAction}
                </p>
              </div>

              <div className="text-[11px] text-[#6B7C88]">
                <span className="font-medium text-[#2D3B45]">KB Sources: </span>
                {result.kbSourcesUsed.join(' · ')}
              </div>

              <BusinessImpactStrip text={result.businessImpact} />

              <div className="no-print flex items-center justify-between gap-3 border-t border-[#E7EEF2] pt-4 text-xs">
                <span className="text-[#6B7C88]">
                  {csmDispatched ? (
                    <strong className="font-medium text-[#2E6B52]">{csmDispatched}</strong>
                  ) : (
                    'Route playbook to account owner'
                  )}
                </span>
                <button
                  type="button"
                  disabled={Boolean(csmDispatched)}
                  onClick={() =>
                    setCsmDispatched(
                      `Playbook assigned to CSM at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    )
                  }
                  className="shrink-0 rounded-xl bg-[#4A857D] px-3.5 py-2 font-medium text-white transition hover:bg-[#3B6F68] disabled:bg-[#7FC8A9] disabled:text-[#1D4E3A]"
                >
                  {csmDispatched ? 'Assigned' : 'Assign to CSM (simulated)'}
                </button>
              </div>
            </motion.div>
          )}
        </section>
      </div>
    </div>
  );
}
