'use client';
import { useCallback, useEffect, useState } from 'react';
import { store } from '@/lib/client';

export const headers = () => ({ 'x-team-code': store.get('pp-code') || '' });

export async function hqFetch(url, init = {}) {
  const r = await fetch(url, { cache: 'no-store', ...init, headers: { ...headers(), ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j.error || `Couldn’t load (${r.status})`);
    err.code = j.code;
    throw err;
  }
  return j;
}

// HQ's private pipeline data: loaded only for someone signed in with the team code.
export default function useHQ(enabled) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!enabled) return;
    try { setData(await hqFetch('/api/hq')); setError(''); }
    catch (e) { setError(e.message); }
  }, [enabled]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    return () => clearInterval(t);
  }, [load]);

  const setTask = (id, patch) => setData((d) => d && { ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const toggle = async (task, actor) => {
    setTask(task.id, { done: !task.done, doneBy: !task.done ? actor : null });
    try { await hqFetch('/api/hq/task', { method: 'POST', body: JSON.stringify({ type: 'toggle', id: task.id, done: !task.done, actor }) }); }
    catch (e) { setTask(task.id, { done: task.done }); throw e; }
    load();
  };
  const focus = async (task, actor) => {
    setTask(task.id, { focusedBy: [...(task.focusedBy || []), actor] });
    await hqFetch('/api/hq/task', { method: 'POST', body: JSON.stringify({ type: 'focus', id: task.id, actor }) });
    load();
  };
  return { data, error, load, toggle, focus };
}

// The day plan from /api/hq/day (each person's short list, and each city's next call this week).
// Loaded again when a task is ticked off or HQ is re-synced.
export function useDayPlan(data) {
  const version = data ? data.tasks.filter((t) => t.done).length + ':' + (data.syncedAt || '') : null;
  const [day, setDay] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!version) return undefined;
    let live = true;
    hqFetch('/api/hq/day').then((d) => { if (live) { setDay(d); setError(''); } }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [version]);
  return { day, error };
}
