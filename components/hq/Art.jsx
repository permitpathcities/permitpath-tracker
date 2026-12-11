'use client';
// Cartoon art for HQ: a made-up skyline per city (how built it is = how far the relationship got)
// and a little figure per person (the face = how warm the last call or email was).

export function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const W = 640, H = 300, GROUND = 250;
const ROOFS = ['flat', 'flat', 'peak', 'dome', 'step', 'tank', 'antenna'];

function layout(seed) {
  const r = rng(seed);
  const hue = Math.floor(r() * 360);
  const front = [];
  let x = 96;
  const landmarkAt = 0.35 + r() * 0.3;
  let landmark = false;
  while (x < W - 70) {
    const big = !landmark && x / W > landmarkAt;
    if (big) landmark = true;
    const w = big ? 52 + Math.floor(r() * 18) : 30 + Math.floor(r() * 40);
    const h = big ? 168 + r() * 40 : 54 + r() * 112;
    front.push({ x, w, h, roof: big ? 'spire' : ROOFS[Math.floor(r() * ROOFS.length)], big, shade: Math.floor(r() * 3), jitter: r(), litSeed: Math.floor(r() * 1000) });
    x += w + 3 + Math.floor(r() * 7);
  }
  const back = [];
  for (let bx = 70; bx < W - 20;) {
    const w = 40 + Math.floor(r() * 50);
    back.push({ x: bx, w, h: 70 + r() * 120 });
    bx += w + Math.floor(r() * 6);
  }
  return { hue, front, back };
}

function roofPath(b, top) {
  const { x, w } = b;
  switch (b.roof) {
    case 'peak': return `M${x - 2} ${top} L${x + w / 2} ${top - 18} L${x + w + 2} ${top} Z`;
    case 'dome': return `M${x + 4} ${top} A${w / 2 - 4} ${w / 2 - 4} 0 0 1 ${x + w - 4} ${top} Z`;
    case 'step': return `M${x + 6} ${top} V${top - 10} H${x + w - 6} V${top} Z M${x + 14} ${top - 10} V${top - 18} H${x + w - 14} V${top - 10} Z`;
    case 'spire': return `M${x + w * 0.3} ${top} L${x + w / 2} ${top - 46} L${x + w * 0.7} ${top} Z`;
    case 'tank': return `M${x + w * 0.55} ${top} V${top - 8} M${x + w * 0.85} ${top} V${top - 8} M${x + w * 0.5} ${top - 8} H${x + w * 0.9} V${top - 22} H${x + w * 0.5} Z`;
    case 'antenna': return `M${x + w / 2 - 1} ${top} V${top - 26} H${x + w / 2 + 1} V${top} Z`;
    default: return '';
  }
}

export function CityArt({ city, compact = false }) {
  const { hue, front, back } = layout(city.id);
  const level = Math.max(0.06, Math.min(1, city.level || 0.1));
  const signed = level >= 1;
  const warn = (city.alerts || []).some((a) => a.level === 'warn');
  const mood = city.mood ?? -1;
  const weather = signed ? 'shine' : mood >= 70 ? 'clear' : mood >= 40 ? 'hazy' : 'grey';
  const cranes = level < 1 ? [...front].sort((a, b) => b.h - a.h).slice(0, level < 0.4 ? 2 : 1) : [];
  const uid = `c-${city.id}`;
  const bodyColor = (b) => `hsl(${(hue + b.shade * 14) % 360} ${city.closed ? 6 : 38}% ${36 + b.shade * 7}%)`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`city-art weather-${weather}${city.closed ? ' city-closed' : ''}${signed ? ' city-signed' : ''}`} role="img"
      aria-label={`${city.name}: ${signed ? 'fully built' : `${Math.round(level * 100)}% built`}${warn ? ', warning on the live site' : ''}`}>
      <defs>
        <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="sky-top" />
          <stop offset="1" className="sky-bottom" />
        </linearGradient>
        <radialGradient id={`${uid}-sun`}>
          <stop offset="0" stopColor="#fff7c2" />
          <stop offset="0.55" stopColor="#ffd34d" />
          <stop offset="1" stopColor="#ffb300" />
        </radialGradient>
        <filter id={`${uid}-glow`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <rect width={W} height={H} fill={`url(#${uid}-sky)`} />

      {/* sun or clouds */}
      {signed ? (
        <g className="sun sun-shine" transform="translate(540 64)">
          <g className="sun-rays">
            {Array.from({ length: 14 }, (_, i) => (
              <path key={i} d="M0 -58 L6 -40 L-6 -40 Z" transform={`rotate(${i * (360 / 14)})`} />
            ))}
          </g>
          <circle r="34" fill={`url(#${uid}-sun)`} />
          <circle r="34" className="sun-ring" />
        </g>
      ) : weather !== 'grey' ? (
        <circle cx="548" cy="58" r={weather === 'clear' ? 24 : 18} className="sun" />
      ) : null}
      {(weather === 'grey' || weather === 'hazy') && (
        <g className="clouds">
          <path d="M120 70 a18 18 0 0 1 34 -6 a14 14 0 0 1 24 10 a12 12 0 0 1 -2 24 h-52 a14 14 0 0 1 -4 -28 z" />
          {weather === 'grey' && <path d="M430 48 a20 20 0 0 1 38 -6 a15 15 0 0 1 26 12 a12 12 0 0 1 -2 24 h-58 a15 15 0 0 1 -4 -30 z" />}
        </g>
      )}

      {/* the plan: faint far-off skyline */}
      <g className="far">
        {back.map((b, i) => <rect key={i} x={b.x} y={GROUND - b.h} width={b.w} height={b.h} />)}
      </g>

      {/* buildings */}
      {front.map((b, i) => {
        const f = signed ? 1 : Math.max(0.05, Math.min(0.97, level + (b.jitter - 0.5) * 0.45 * (1 - level) * 1.6));
        const builtH = b.h * f;
        const top = GROUND - builtH;
        const planTop = GROUND - b.h;
        const done = f >= 1;
        const rows = Math.floor((builtH - 10) / 14);
        const cols = Math.max(1, Math.floor((b.w - 8) / 11));
        const lit = rng(b.litSeed);
        return (
          <g key={i} className={done ? 'bld bld-done' : 'bld'}>
            {!done && <rect x={b.x + 0.75} y={planTop} width={b.w - 1.5} height={b.h - builtH} className="bld-plan" />}
            {!done && Array.from({ length: Math.min(6, Math.floor((b.h - builtH) / 14)) }, (_, k) => (
              <line key={k} x1={b.x} x2={b.x + b.w} y1={top - 14 * (k + 1)} y2={top - 14 * (k + 1)} className="bld-plan-floor" />
            ))}
            <g filter={signed ? `url(#${uid}-glow)` : undefined}>
              {done && b.roof !== 'flat' && <path d={roofPath(b, top)} fill={bodyColor(b)} className="bld-roof" />}
              <rect x={b.x} y={top} width={b.w} height={builtH} fill={bodyColor(b)} className="bld-body" />
            </g>
            {Array.from({ length: Math.max(0, rows) }, (_, rr) => Array.from({ length: cols }, (_, cc) => (
              <rect key={`${rr}-${cc}`} x={b.x + 6 + cc * ((b.w - 12) / cols) + ((b.w - 12) / cols - 6) / 2} y={GROUND - 12 - rr * 14 - 8} width="6" height="8" rx="1"
                className={lit() < (signed ? 0.75 : 0.45) ? 'win' : 'win win-off'} />
            )))}
            {!done && <rect x={b.x - 3} y={top - 3} width={b.w + 6} height="3" className="bld-cap" />}
          </g>
        );
      })}

      {/* cranes on the tallest unfinished buildings */}
      {cranes.map((b, i) => {
        const mastX = b.x + b.w - 6;
        const topY = GROUND - b.h - 26;
        const f = Math.max(0.05, Math.min(0.97, level + (b.jitter - 0.5) * 0.45 * (1 - level) * 1.6));
        const hookY = GROUND - b.h * f - 8;
        return (
          <g key={`cr${i}`} className="crane">
            <line x1={mastX} y1={GROUND} x2={mastX} y2={topY} />
            <path d={`M${mastX - 4} ${GROUND} L${mastX} ${topY} L${mastX + 4} ${GROUND}`} className="crane-lattice" />
            <line x1={b.x - 24} y1={topY + 2} x2={b.x + b.w + 18} y2={topY + 2} />
            <line x1={mastX} y1={topY - 10} x2={b.x - 24} y2={topY + 2} className="crane-thin" />
            <line x1={mastX} y1={topY - 10} x2={b.x + b.w + 18} y2={topY + 2} className="crane-thin" />
            <line x1={b.x + b.w / 2 - 6} y1={topY + 2} x2={b.x + b.w / 2 - 6} y2={hookY} className="crane-thin" />
            <rect x={b.x + b.w / 2 - 12} y={hookY} width="12" height="7" className="crane-load" />
          </g>
        );
      })}

      {/* ground and road */}
      <rect x="0" y={GROUND} width={W} height={H - GROUND} className="ground-fill" />
      <rect x="0" y={GROUND + 18} width={W} height="16" className="road" />
      <path d={`M0 ${GROUND + 26} H${W}`} className="road-line" />

      {/* city limits sign */}
      {!compact && (
        <g transform={`translate(14 ${GROUND - 64})`} className="limit-sign">
          <rect x="34" y="40" width="4" height="40" className="post" />
          <rect x="0" y="0" width="72" height="44" rx="4" />
          <text x="36" y="13" textAnchor="middle" className="limit-small">CITY OF</text>
          <text x="36" y="28" textAnchor="middle" className="limit-name" textLength={city.name.length > 9 ? 64 : undefined} lengthAdjust="spacingAndGlyphs">{city.name.toUpperCase()}</text>
          <text x="36" y="39" textAnchor="middle" className="limit-small">{city.state || ''}</text>
        </g>
      )}

      {/* warning sign: something on the live site needs us */}
      {warn && (
        <g transform={`translate(${W - 56} ${GROUND - 70})`} className="warn-sign">
          <rect x="18" y="30" width="4" height="56" className="post" />
          <path d="M20 0 L40 20 L20 40 L0 20 Z" />
          <text x="20" y="27" textAnchor="middle">!</text>
        </g>
      )}
      {city.paused && !city.closed && (
        <g transform={`translate(${W - (warn ? 150 : 110)} ${GROUND - 26})`} className="barrier">
          <path d="M6 26 L14 0 M60 26 L52 0" className="barrier-legs" />
          <rect x="0" y="0" width="66" height="14" rx="2" />
          <text x="33" y="11" textAnchor="middle">ON HOLD</text>
        </g>
      )}
      {city.closed && (
        <g transform={`translate(${W / 2 - 50} ${GROUND - 40})`} className="closed-sign">
          <rect x="0" y="0" width="100" height="26" rx="4" />
          <text x="50" y="18" textAnchor="middle">CLOSED</text>
        </g>
      )}
    </svg>
  );
}

// ---------- people ----------
// No score yet means Claude hasn't read the calls (or there were none): `none` says which.
export function moodWord(m, none = 'Not read yet') {
  if (m === null || m === undefined || m < 0) return none;
  if (m >= 85) return 'Thrilled';
  if (m >= 70) return 'Warm';
  if (m >= 50) return 'Polite';
  if (m >= 30) return 'Unsure';
  return 'Cold';
}

export function Figure({ seed, warmth, size = 76, label }) {
  const r = rng(seed);
  const hue = Math.floor(r() * 360);
  const hair = Math.floor(r() * 5);
  const hairColor = ['#3b2a20', '#6b4423', '#1f1f24', '#b5651d', '#7a7f87'][Math.floor(r() * 5)];
  const w = warmth ?? -1;
  const face = w < 0 ? 'unknown' : w >= 85 ? 'joy' : w >= 65 ? 'smile' : w >= 45 ? 'neutral' : w >= 25 ? 'meh' : 'sad';
  const mouth = {
    joy: 'M30 47 Q40 60 50 47 Z', smile: 'M31 48 Q40 56 49 48', neutral: 'M32 50 H48', meh: 'M32 52 Q40 48 48 52', sad: 'M31 54 Q40 45 49 54', unknown: 'M34 50 H46',
  }[face];
  const armsUp = face === 'joy';
  return (
    <svg viewBox="0 0 80 104" width={size} height={size * 1.3} className={`figure figure-${face}`} role="img" aria-label={label || moodWord(w)}>
      {face === 'sad' && (
        <g className="fig-cloud">
          <path d="M18 10 a7 7 0 0 1 13 -2 a6 6 0 0 1 10 4 a5 5 0 0 1 -1 10 h-20 a6 6 0 0 1 -2 -12 z" />
          <path d="M24 26 l-2 5 M32 26 l-2 5 M40 26 l-2 5" className="fig-rain" />
        </g>
      )}
      {face === 'joy' && <g className="fig-sparkle"><path d="M10 18 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 z" /><path d="M66 12 l1.5 -4 l1.5 4 l4 1.5 l-4 1.5 l-1.5 4 l-1.5 -4 l-4 -1.5 z" /></g>}
      {/* arms */}
      <g className="fig-arms" stroke={`hsl(${hue} 55% 45%)`}>
        {armsUp ? <><path d="M24 70 L12 48" /><path d="M56 70 L68 48" /></> : <><path d="M24 70 L16 88" /><path d="M56 70 L64 88" /></>}
      </g>
      {/* body */}
      <path d="M22 66 Q40 58 58 66 L62 100 H18 Z" fill={`hsl(${hue} 55% 55%)`} className="fig-body" />
      {/* head */}
      <circle cx="40" cy="44" r="20" className="fig-head" />
      {/* hair */}
      <path className="fig-hair" fill={hairColor} d={[
        'M20 42 Q22 20 40 22 Q58 20 60 42 Q54 30 40 30 Q26 30 20 42 Z',
        'M21 40 Q24 22 42 23 Q60 26 59 40 Q50 32 36 33 Q26 34 21 40 Z',
        'M22 38 Q30 18 52 26 Q60 32 60 44 L56 36 Q46 30 30 34 Z',
        'M20 44 Q18 22 40 22 Q62 22 60 44 L58 36 Q52 28 40 28 Q28 28 22 36 Z M20 44 L19 58 L23 48 Z M60 44 L61 58 L57 48 Z',
        'M28 26 Q40 16 52 26 Q46 24 40 25 Q34 24 28 26 Z',
      ][hair]} />
      {/* eyes */}
      {face === 'joy'
        ? <g className="fig-eyes-line"><path d="M30 42 q3 -4 6 0" /><path d="M44 42 q3 -4 6 0" /></g>
        : <g className="fig-eyes"><circle cx="33" cy="42" r="2.4" /><circle cx="47" cy="42" r="2.4" /></g>}
      {face === 'sad' && <g className="fig-brows"><path d="M29 36 l7 2" /><path d="M51 36 l-7 2" /></g>}
      {(face === 'joy' || face === 'smile') && <g className="fig-cheeks"><circle cx="28" cy="49" r="3" /><circle cx="52" cy="49" r="3" /></g>}
      <path d={mouth} className={`fig-mouth${face === 'joy' ? ' fig-mouth-open' : ''}`} />
    </svg>
  );
}

export function MoodMeter({ value, why, label = 'Mood', none = 'Not read yet', noneWhy = '' }) {
  const v = value ?? -1;
  const known = v >= 0;
  const word = moodWord(v, none);
  return (
    <div className="mood">
      <div className="mood-head"><span className="mood-label">{label}</span><span className={`mood-word${known ? '' : ' mood-none'}`}>{word}{known ? ` · ${v}` : ''}</span></div>
      <div className="mood-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={known ? v : undefined} aria-label={`${label}: ${word}`}>
        {known && <span className="mood-needle" style={{ left: `${v}%` }} />}
      </div>
      {(known ? why : noneWhy) && <p className="mood-why">{known ? why : noneWhy}</p>}
    </div>
  );
}
