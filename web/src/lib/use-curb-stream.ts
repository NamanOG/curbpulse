'use client';
// opens /api/stream and keeps the street picture in state
import { useEffect, useReducer, useState } from 'react';
import { apply, empty, fromSnapshot, type State } from './store';
import type { CurbEvent, Snapshot } from './types';

type Action = { kind: 'snapshot'; s: Snapshot } | { kind: 'event'; e: CurbEvent };

function reducer(st: State, a: Action): State {
  if (a.kind === 'snapshot') return { ...fromSnapshot(a.s), log: st.log, outcomes: st.outcomes };
  return apply(st, a.e);
}

export type Link = 'connecting' | 'live' | 'down';

export function useCurbStream() {
  const [state, dispatch] = useReducer(reducer, empty);
  const [link, setLink] = useState<Link>('connecting');

  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout>;
    const open = () => {
      es = new EventSource('/api/stream');
      es.addEventListener('state', (m) => { dispatch({ kind: 'snapshot', s: JSON.parse((m as MessageEvent).data) }); setLink('live'); });
      es.addEventListener('down', () => { setLink('down'); es?.close(); retry = setTimeout(open, 4000); });
      es.onmessage = (m) => { try { dispatch({ kind: 'event', e: JSON.parse(m.data) }); setLink('live'); } catch {} };
      es.onerror = () => { setLink('down'); es?.close(); retry = setTimeout(open, 4000); };
    };
    open();
    return () => { clearTimeout(retry); es?.close(); };
  }, []);

  return { state, link };
}
