'use client';
import { useEffect, useRef, useState } from 'react';
import { store } from '@/lib/client';

export default function PlanView({ me }) {
  const [state, setState] = useState({ loading: true });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  const headers = () => ({ 'x-team-code': store.get('pp-code') || '' });

  async function load() {
    setState((s) => ({ ...s, loading: true }));
    try {
      const r = await fetch('/api/plan', { cache: 'no-store', headers: headers() });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Couldn’t load the plan (${r.status})`);
      setState({ loading: false, ...j });
    } catch (e) {
      setState({ loading: false, error: e.message });
    }
  }
  useEffect(() => { load(); }, []);

  async function upload(file) {
    if (!file) return;
    setBusy(true);
    try {
      const html = await file.text();
      const r = await fetch('/api/plan', { method: 'PUT', headers: { 'content-type': 'application/json', ...headers() }, body: JSON.stringify({ html, actor: me }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Couldn’t save the plan.');
      await load();
    } catch (e) {
      setState((s) => ({ ...s, error: e.message }));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <section className="plan-view">
      <div className="plan-bar">
        <span>{state.updatedAt ? `Plan updated ${new Date(state.updatedAt).toLocaleDateString()}${state.updatedBy ? ` by ${state.updatedBy}` : ''}` : 'Business plan'}</span>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? 'Saving…' : 'Upload new version'}</button>
        <input ref={fileRef} type="file" accept=".html,text/html" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {state.error && <p className="plan-msg" role="alert">{state.error}</p>}
      {state.loading && !state.html && <p className="plan-msg">Loading the plan…</p>}
      {!state.loading && !state.error && !state.html && <p className="plan-msg">No plan yet. Use “Upload new version” and pick the plan’s .html file.</p>}
      {state.html && <iframe className="plan-frame" title="Permit Path business plan" srcDoc={state.html} sandbox="allow-scripts allow-same-origin" />}
    </section>
  );
}
