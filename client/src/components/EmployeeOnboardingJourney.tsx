import { useState } from 'react';
import { motion } from 'framer-motion';
import { Send, Sparkles, CheckCircle2, UserPlus } from 'lucide-react';
import type { CustomerSuccessResult } from '../types/agent';
import { useAgentStream } from '../hooks/useAgentStream';

interface ChatMessage {
  role: 'employee' | 'assistant';
  text: string;
}

const QUICK_PROMPTS = [
  'What KYC & payroll documents do I need before Day 1?',
  'How do I activate my Okta SSO and confirm laptop shipping?',
  'Walk me through health benefits, leave policy & compliance training.',
];

export function EmployeeOnboardingJourney({ demoMode }: { demoMode: boolean }) {
  const { result, mode, isRunning, run } = useAgentStream<CustomerSuccessResult>('customer-success');

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Welcome to Meridian! I am your Employee Onboarding Assistant. Ask me anything about Day-1 KYC & payroll documents, Okta SSO & laptop setup, or benefits & leave policies.',
    },
  ]);
  const [draft, setDraft] = useState('');

  const handleSend = async (custom?: string) => {
    const text = (custom ?? draft).trim();
    if (!text || isRunning) return;
    if (!custom) setDraft('');

    const nextHistory = [...messages, { role: 'employee' as const, text }];
    setMessages(nextHistory);

    const res = await run(
      {
        personaId: 'employee-onboarding',
        message: text,
        history: messages.map((m) => ({
          role: m.role === 'employee' ? 'customer' : 'assistant',
          text: m.text,
        })),
      },
      { demoMode }
    );

    if (res?.reply) {
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E7EEF2] pb-5 lg:flex-row lg:items-end">
        <div>
          <span className="rounded-full bg-[#F2C6A0]/30 px-2.5 py-0.5 text-[11px] font-semibold text-[#8F5A2B]">
            People Ops · Chatbot-Only Journey
          </span>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#2D3B45]">
            Employee Onboarding Assistant
          </h1>
          <p className="mt-1 text-sm text-[#6B7C88]">
            Guided self-service onboarding chatbot for new hires — grounded in HR, IT SSO, payroll KYC & benefits docs.
          </p>
        </div>

        {mode && (
          <span className="rounded-full bg-[#6BA8A0]/12 px-3 py-1 text-xs font-medium text-[#356B64]">
            {mode === 'live' ? 'Live Gemini' : 'Demo Mode'}
          </span>
        )}
      </div>

      <div className="mx-auto max-w-4xl">
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card flex flex-col p-6"
          aria-label="Employee Onboarding Chatbot"
        >
          <div className="mb-4 flex items-center justify-between border-b border-[#E7EEF2] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#6BA8A0]/15 text-[#4A857D]">
                <UserPlus className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#2D3B45]">Aarav Verma · Joining Dec 1</div>
                <div className="text-xs text-[#6B7C88]">Senior Product Engineer · People Ops Concierge</div>
              </div>
            </div>
            <Sparkles className="h-4 w-4 text-[#4A857D]" />
          </div>

          {/* Quick Suggested Questions */}
          <div className="mb-4 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void handleSend(q)}
                className="rounded-xl bg-[#F7FAFB] px-3 py-1.5 text-xs font-medium text-[#4A857D] transition hover:bg-[#EFF6F5]"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Chat Thread */}
          <div className="mb-4 space-y-3 overflow-y-auto min-h-[300px] max-h-[420px] pr-1">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'employee'
                    ? 'ml-12 bg-[#8FB8DE]/20 text-[#2D3B45]'
                    : 'mr-10 bg-[#F7FAFB] text-[#2D3B45]'
                }`}
              >
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B7C88]">
                  {m.role === 'employee' ? 'Aarav Verma' : 'Onboarding Assistant'}
                </div>
                {m.text}
              </div>
            ))}
            {isRunning && (
              <div className="mr-10 flex items-center gap-2 rounded-2xl bg-[#F7FAFB] px-4 py-3 text-xs text-[#6B7C88]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#6BA8A0]" />
                Searching HR & IT onboarding guides...
              </div>
            )}
          </div>

          {/* Grounded Sources Strip */}
          {result && result.kbSourcesUsed.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] text-[#6B7C88]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#2E6B52]" />
              <span>Grounded in: {result.kbSourcesUsed.join(' · ')}</span>
            </div>
          )}

          <div className="flex gap-2 border-t border-[#E7EEF2] pt-3">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Ask anything about Day-1 onboarding, IT laptop, payroll KYC, or benefits..."
              className="flex-1 rounded-xl border border-[#E7EEF2] bg-[#F7FAFB] px-4 py-2.5 text-sm text-[#2D3B45] focus:bg-white"
            />
            <button
              type="button"
              disabled={isRunning || !draft.trim()}
              onClick={() => void handleSend()}
              aria-label="Send onboarding message"
              className="inline-flex items-center justify-center rounded-xl bg-[#4A857D] px-5 text-white transition hover:bg-[#3B6F68] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
