// Patterns (P): number series, 5 terms shown, type the next. Rule families by level (spec 2.3).
import { numericTrial } from './input.js';

export const id = 'P';
export const name = 'Patterns';
export const LIMIT_MS = 20000;

export const LEVEL_EXAMPLES = ['2, 5, 8, 11, 14', '60, 53, 46, 39, 32', '3, 6, 12, 24, 48', '118, 155, 192, 229, 266', '12, 19, 15, 22, 18',
  '4, 5, 7, 10, 14', '4, 9, 16, 25, 36', '3, 20, 7, 18, 11', '2, 3, 5, 8, 13', '2, 4, 7, 14, 17'];

function build(level, rng) {
  const { int, random } = rng;
  const T = [];
  let rule = '';
  switch (level) {
    case 1: { const s = int(1, 10), k = int(1, 5); for (let i = 0; i < 6; i++) T.push(s + k * i); rule = `+${k}`; break; }
    case 2: { const k = int(2, 9), s = int(5 * k + 10, 99); for (let i = 0; i < 6; i++) T.push(s - k * i); rule = `-${k}`; break; }
    case 3: { const k = random() < 0.5 ? 2 : 3, s = int(1, k === 2 ? 9 : 5); for (let i = 0; i < 6; i++) T.push(s * k ** i); rule = `x${k}`; break; }
    case 4: { const s = int(20, 480), k = int(12, 89); for (let i = 0; i < 6; i++) T.push(s + k * i); rule = `+${k} (large)`; break; }
    case 5: {
      const a = int(3, 12); let b = int(1, 11); if (b === a) b = a - 1;
      let v = int(5, 40); T.push(v);
      for (let i = 1; i < 6; i++) { v += i % 2 ? a : -b; T.push(v); }
      rule = `alternating +${a}, -${b}`; break;
    }
    case 6: {
      const byOne = random() < 0.5, k = byOne ? 1 : int(2, 4), d0 = int(1, 6);
      let v = int(1, 20), d = d0; T.push(v);
      for (let i = 1; i < 6; i++) { v += d; T.push(v); d += k; }
      rule = `increments rising by ${k}`; break;
    }
    case 7: {
      const kind = int(0, 2), n0 = kind === 2 ? int(1, 4) : int(2, 8), c = kind === 1 ? (random() < 0.5 ? 1 : -1) * int(1, 9) : 0;
      for (let i = 0; i < 6; i++) { const n = n0 + i; T.push(kind === 2 ? n ** 3 : n * n + c); }
      rule = kind === 2 ? 'cubes' : c ? `squares ${c > 0 ? '+' : ''}${c}` : 'squares'; break;
    }
    case 8: {
      const a = int(2, 9); let b = -int(1, 8); if (random() < 0.4) b = int(2, 9); if (b === a) b = a + 3;
      const o = int(1, 15), e = int(10, 40);
      for (let i = 0; i < 6; i++) T.push(i % 2 === 0 ? o + a * (i / 2) : e + b * ((i - 1) / 2));
      rule = `interleaved +${a} / ${b >= 0 ? '+' : ''}${b}`; break;
    }
    case 9: {
      if (random() < 0.5) {
        let x = int(1, 9), y = int(x, 12); T.push(x, y);
        for (let i = 2; i < 6; i++) { const z = T[i - 1] + T[i - 2]; T.push(z); }
        rule = 'Fibonacci-like';
      } else {
        // second-order: the differences themselves double (d, 2d, 4d, 8d, 16d)
        const d = int(1, 4); let v = int(1, 15); T.push(v);
        for (let i = 0; i < 5; i++) { v += d * 2 ** i; T.push(v); }
        rule = `differences doubling from ${d}`;
      }
      break;
    }
    default: {
      level = 10;
      if (random() < 0.5) {
        const k = int(2, 3), c = int(1, 9); let v = int(1, k === 2 ? 6 : 4); T.push(v);
        for (let i = 1; i < 6; i++) { v = i % 2 ? v * k : v + c; T.push(v); }
        rule = `alternating x${k}, +${c}`;
      } else {
        // a_n = 2a_{n-1} - a_{n-2} + c with a falling start, so the series turns around
        const c = int(2, 5), d0 = -int(c * 2, c * 4); let a0 = int(40, 99), a1 = a0 + d0; T.push(a0, a1);
        for (let i = 2; i < 6; i++) { const z = 2 * T[i - 1] - T[i - 2] + c; T.push(z); }
        rule = `a(n) = 2a(n-1) - a(n-2) + ${c}`;
      }
    }
  }
  return { level, terms: T.slice(0, 5), answer: T[5], rule };
}

/** Constant-difference / constant-ratio checks so a simpler rule never gives a different answer. */
export function isUnambiguous(terms, answer) {
  const d = terms.slice(1).map((x, i) => x - terms[i]);
  if (d.every((x) => x === d[0]) && terms[4] + d[0] !== answer) return false;
  if (terms.every((x) => x !== 0)) {
    const r = terms.slice(1).map((x, i) => x / terms[i]);
    if (r.every((x) => Math.abs(x - r[0]) < 1e-9) && Math.abs(terms[4] * r[0] - answer) > 1e-9) return false;
  }
  return true;
}

export function generate(level, rng) {
  for (let tries = 0; tries < 50; tries++) {
    const g = build(level, rng);
    const ok = [...g.terms, g.answer].every(Number.isInteger) && Math.abs(g.answer) < 100000 &&
      new Set(g.terms).size >= 3 && isUnambiguous(g.terms, g.answer);
    if (ok) return { domain: 'P', level: g.level, terms: g.terms, answer: g.answer, rule: g.rule, text: g.terms.join(', ') + ', ?' };
  }
  const t = [2, 4, 6, 8, 10];
  return { domain: 'P', level, terms: t, answer: 12, rule: '+2 (fallback)', text: '2, 4, 6, 8, 10, ?' };
}

export const limitMs = () => LIMIT_MS;

/** Rapid guess: incorrect AND rt < 2000 ms. */
export const isRapid = (item, r) => !r.timedOut && !r.correct && r.rtMs < 2000;

export function mount(root, item, opts) {
  const row = document.createElement('div');
  row.className = 'p-series';
  row.setAttribute('aria-label', 'Series: ' + item.terms.join(', ') + ', what comes next?');
  item.terms.forEach((t, i) => {
    const s = document.createElement('span');
    s.className = 'p-term';
    s.style.setProperty('--i', i);
    s.textContent = String(t).replace('-', '−');
    row.appendChild(s);
  });
  const q = document.createElement('span');
  q.className = 'p-term p-next';
  q.style.setProperty('--i', 5);
  q.textContent = '?';
  row.appendChild(q);
  return numericTrial(root, row, item, opts, q);
}

export function exampleHTML() {
  return `<div class="demo demo-p" aria-hidden="true">${[2, 3, 5, 8, 13].map((x, i) => `<span class="p-term" style="--i:${i}">${x}</span>`).join('')}<span class="p-term p-next demo-p-ans" style="--i:5">21</span></div>`;
}
