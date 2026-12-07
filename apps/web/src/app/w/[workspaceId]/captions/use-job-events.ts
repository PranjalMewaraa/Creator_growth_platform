'use client';

import { useEffect, useRef } from 'react';

const TERMINAL = new Set(['COMPLETE', 'FAILED', 'BLOCKED', 'CANCELLED']);

/**
 * Follows one job's status stream until it ends, then reports how it ended once. The same
 * stream Storyboard and Studio read: the server sends `status` events from Postgres, and the
 * browser closes the stream itself on the first terminal one (EventSource would reconnect).
 */
export function useJobEvents(base: string, jobId: string | null, onEnd: (status: string) => void) {
  const handler = useRef(onEnd);
  useEffect(() => {
    handler.current = onEnd;
  });

  useEffect(() => {
    if (!jobId) return;
    const events = new EventSource(`${base}/jobs/${jobId}/events`);
    events.addEventListener('status', (e) => {
      const { job } = JSON.parse((e as MessageEvent<string>).data) as { job: { status: string } };
      if (TERMINAL.has(job.status)) {
        events.close();
        handler.current(job.status);
      }
    });
    return () => events.close();
  }, [base, jobId]);
}
