import { useCallback, useRef, useState } from 'react';
import type { AgentEvent, AgentId } from '../types/agent';
import { isStaticPagesMode, runStaticAgent } from '../utils/staticDemoEngine';

let activeTelemetryContext = {
  userName: 'Ananya Sharma',
  applicationContext: 'Enterprise Operations Portal',
};

export function setActiveTelemetrySession(userName: string, applicationContext: string): void {
  activeTelemetryContext = { userName, applicationContext };
}

export interface AgentStreamState<TResult> {
  events: AgentEvent[];
  result: TResult | null;
  mode?: 'live' | 'demo';
  isRunning: boolean;
  error: string | null;
  run: (payload: unknown, options?: { demoMode?: boolean; file?: File | null }) => Promise<TResult | null>;
  reset: () => void;
}

export function useAgentStream<TResult>(agentId: AgentId): AgentStreamState<TResult> {
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [result, setResult] = useState<TResult | null>(null);
  const [mode, setMode] = useState<'live' | 'demo' | undefined>(undefined);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setEvents([]);
    setResult(null);
    setMode(undefined);
    setError(null);
    setIsRunning(false);
  }, []);

  const run = useCallback(
    async (payload: unknown, options?: { demoMode?: boolean; file?: File | null }): Promise<TResult | null> => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setEvents([]);
      setResult(null);
      setMode(undefined);
      setError(null);
      setIsRunning(true);

      let finalResult: TResult | null = null;

      try {
        if (isStaticPagesMode()) {
          const staticRes = await runStaticAgent(
            agentId,
            payload,
            {
              file: options?.file,
              userName: activeTelemetryContext.userName,
              applicationContext: activeTelemetryContext.applicationContext,
            },
            (evt) => {
              const typedEvt = evt as AgentEvent<TResult>;
              setEvents((prev) => [...prev, typedEvt]);
              if (typedEvt.type === 'final' && typedEvt.result) {
                finalResult = typedEvt.result;
                setResult(typedEvt.result);
                if (typedEvt.mode) setMode(typedEvt.mode);
              }
            }
          );
          return (finalResult ?? staticRes) as TResult;
        }

        const telemetryHeaders = {
          'x-user-name': activeTelemetryContext.userName,
          'x-app-context': activeTelemetryContext.applicationContext,
        };

        let response: Response;
        if (options?.file) {
          const formData = new FormData();
          formData.append('file', options.file);
          formData.append('payload', JSON.stringify(payload));
          if (typeof options.demoMode === 'boolean') {
            formData.append('demoMode', String(options.demoMode));
          }
          response = await fetch(`/api/agents/${agentId}/run`, {
            method: 'POST',
            headers: telemetryHeaders,
            body: formData,
            signal: controller.signal,
          });
        } else {
          response = await fetch(`/api/agents/${agentId}/run`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...telemetryHeaders,
            },
            body: JSON.stringify({
              input: payload,
              demoMode: options?.demoMode,
            }),
            signal: controller.signal,
          });
        }

        if (!response.ok || !response.body) {
          throw new Error(`Request failed (${response.status})`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n\n');
          buffer = lines.pop() ?? '';

          for (const block of lines) {
            const dataLine = block
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            const rawJson = dataLine.slice(6).trim();
            if (!rawJson) continue;

            const evt = JSON.parse(rawJson) as AgentEvent<TResult>;
            setEvents((prev) => [...prev, evt]);

            if (evt.type === 'final' && evt.result) {
              finalResult = evt.result;
              setResult(evt.result);
              if (evt.mode) setMode(evt.mode);
            } else if (evt.type === 'error') {
              setError(evt.detail);
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Streaming connection failed');
        }
      } finally {
        setIsRunning(false);
      }

      return finalResult;
    },
    [agentId]
  );

  return { events, result, mode, isRunning, error, run, reset };
}
