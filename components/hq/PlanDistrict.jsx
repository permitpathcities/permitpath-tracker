'use client';
import { useState } from 'react';
import Sheet from '../Sheet';
import { fmtDay } from '@/lib/dates';

// Mak's business-plan timeline as a row of buildings in the goal city: past steps built, the current
// one under construction, later ones drawn as plans. Heights grow with the size of the goal.
const FLOOR = 11;
function Milestone({ step, i, state, onOpen }) {
  const floors = 3 + i;
  const w = 46;
  const H = floors * FLOOR + 30;
  const built = state === 'past' ? floors : state === 'now' ? Math.max(1, Math.round(floors / 2)) : 0;
  return (
    <button type="button" className={`milestone ms-${state}`} onClick={() => onOpen(step)} aria-label={`${step.name}, ${label(step)}. ${state === 'past' ? 'Past' : state === 'now' ? 'Now' : 'Ahead'}.`}>
      <svg viewBox={`-6 0 ${w + 12} ${H}`} width={w + 12} height={H} aria-hidden="true">
        {Array.from({ length: floors }, (_, k) => {
          const y = H - (k + 1) * FLOOR;
          return k < built
            ? <g key={k}><rect x="0" y={y} width={w} height={FLOOR} className="ms-floor" /><rect x="7" y={y + 3} width="8" height="5" className="ms-win" /><rect x="19" y={y + 3} width="8" height="5" className="ms-win" /><rect x="31" y={y + 3} width="8" height="5" className="ms-win" /></g>
            : <rect key={k} x="0.75" y={y + 0.75} width={w - 1.5} height={FLOOR - 1.5} className="ms-plan" />;
        })}
        {state === 'now' && <g className="ms-crane"><line x1={w - 4} y1={H - floors * FLOOR} x2={w - 4} y2={H - floors * FLOOR - 22} /><line x1="-4" y1={H - floors * FLOOR - 20} x2={w + 4} y2={H - floors * FLOOR - 20} /></g>}
        {state === 'past' && <g className="ms-flag"><line x1={w / 2} y1={H - floors * FLOOR} x2={w / 2} y2={H - floors * FLOOR - 20} /><path d={`M${w / 2} ${H - floors * FLOOR - 20} l12 4 l-12 4 z`} /></g>}
      </svg>
      <span className="ms-label"><span className="ms-name">{step.name}</span><span className="ms-when">{label(step)}</span></span>
    </button>
  );
}
function label(s) {
  const a = fmtDay(s.start, { month: 'short', year: 'numeric' });
  const b = fmtDay(s.end, { month: 'short', year: 'numeric' });
  return a === b ? a : `${fmtDay(s.start, { month: 'short' })}–${b}`;
}
export default function PlanDistrict({ steps, today }) {
  const [open, setOpen] = useState(null);
  if (!steps?.length) return null;
  const stateOf = (s) => (s.end < today ? 'past' : s.start <= today ? 'now' : 'future');
  return (
    <>
      <section className="district district-plan" aria-label="Business plan">
        <div className="district-row">
          {steps.map((s, i) => <Milestone key={s.id} step={s} i={i} state={stateOf(s)} onOpen={setOpen} />)}
        </div>
        <div className="street-sign"><span>Business Plan Blvd</span></div>
      </section>
      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)}>
          <p className="hq-muted">{label(open)} · from Mak’s business plan</p>
          <p>{open.detail}</p>
          {open.targets && (
            <dl className="ms-targets">
              {Object.entries(open.targets).map(([k, v]) => <div key={k}><dt>{k === 'money' ? 'Money' : k === 'signed' ? 'Cities signed' : 'Interested'}</dt><dd>{String(v)}</dd></div>)}
            </dl>
          )}
        </Sheet>
      )}
    </>
  );
}
