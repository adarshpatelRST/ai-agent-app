import { motion, AnimatePresence } from 'framer-motion';
import { Brain, Check, Wrench, Sparkles, AlertTriangle } from 'lucide-react';
import type { AgentEvent } from '../types/agent';

interface AgentTraceProps {
  events: AgentEvent[];
  isRunning: boolean;
}

export function AgentTrace({ events, isRunning }: AgentTraceProps) {
  return (
    <section aria-label="Live Agent Trace" className="glass-card flex h-full flex-col p-6">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#2D3B45]">Agent Trace</h2>
          <p className="text-xs text-[#6B7C88]">Live reasoning & tool calls</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7C88]">
          {isRunning && (
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#6BA8A0]" />
          )}
          {isRunning ? 'Running' : events.length > 0 ? 'Done' : 'Ready'}
        </span>
      </div>

      {events.length === 0 && !isRunning ? (
        <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#6BA8A0]/10 text-[#4A857D]">
            <Sparkles className="h-4 w-4" />
          </div>
          <p className="text-sm font-medium text-[#2D3B45]">Trace awaits execution</p>
          <p className="mt-1 max-w-[220px] text-xs text-[#6B7C88]">
            Run the agent to watch each step stream in real time.
          </p>
        </div>
      ) : (
        <div className="relative flex-1 space-y-4 overflow-y-auto pl-1 pr-1">
          <AnimatePresence initial={false}>
            {events.map((evt, index) => {
              const isThinking = evt.type === 'thought';
              const isToolCall = evt.type === 'tool_call';
              const isToolResult = evt.type === 'tool_result';
              const isFinal = evt.type === 'final';
              const isError = evt.type === 'error';
              const isLast = index === events.length - 1;

              const dotColor = isThinking
                ? 'bg-[#8FB8DE]/25 text-[#3F6E9A]'
                : isToolCall
                  ? 'bg-[#F2C6A0]/30 text-[#8F5A2B]'
                  : isToolResult
                    ? 'bg-[#7FC8A9]/25 text-[#2E6B52]'
                    : isError
                      ? 'bg-[#E89A9A]/30 text-[#8B3A3A]'
                      : 'bg-[#6BA8A0]/25 text-[#356B64]';

              const Icon = isThinking
                ? Brain
                : isToolCall
                  ? Wrench
                  : isToolResult
                    ? Check
                    : isError
                      ? AlertTriangle
                      : Sparkles;

              return (
                <motion.div
                  key={`${evt.timestamp}-${index}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: 'easeOut' }}
                  className="relative flex gap-3"
                >
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className="absolute left-[11px] top-7 bottom-[-16px] w-px bg-[#E7EEF2]"
                    />
                  )}
                  <div
                    className={`relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${dotColor}`}
                  >
                    <Icon className="h-3 w-3" />
                  </div>
                  <div className="min-w-0 flex-1 pb-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-xs font-medium ${isFinal ? 'font-semibold text-[#356B64]' : 'text-[#2D3B45]'
                          }`}
                      >
                        {evt.title}
                      </span>
                      {evt.durationMs > 0 && (
                        <span className="shrink-0 text-[11px] tabular-nums text-[#6B7C88]">
                          {evt.durationMs}ms
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#6B7C88]">
                      {evt.detail}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {isRunning && (
            <div className="flex items-center gap-3 pl-0.5 pt-1 text-xs text-[#4A857D]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#6BA8A0]" />
              <span>Observing next tool step...</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
