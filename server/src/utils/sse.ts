import type { Response } from 'express';
import type { AgentEvent } from '../types/agent.js';

/**
 * Initializes Server-Sent Events headers and provides a safe typed emitter
 * that stops writing if the client disconnects.
 */
export function createSseStream(res: Response): {
  emit: (event: AgentEvent) => void;
  close: () => void;
  isClosed: () => boolean;
} {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  res.on('close', () => {
    closed = true;
  });

  const emit = (event: AgentEvent): void => {
    if (closed) return;
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    res.end();
  };

  return { emit, close, isClosed: () => closed };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
