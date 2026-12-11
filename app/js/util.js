// Small pure helpers shared by the app and by node tests (no DOM access here).

export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const clamp01 = (x) => clamp(x, 0, 1);
export const sigmoid = (x) => 1 / (1 + Math.exp(-x));
export const logit = (p) => Math.log(p / (1 - p));
export const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** Mean of the finite numbers in xs; NaN when there are none. */
export function mean(xs) {
  let s = 0, n = 0;
  for (const x of xs) if (isNum(x)) { s += x; n++; }
  return n ? s / n : NaN;
}

/** Standard deviation of finite numbers (population SD by default, ddof = 0). */
export function sd(xs, ddof = 0) {
  const v = xs.filter(isNum);
  if (v.length - ddof <= 0) return NaN;
  const m = mean(v);
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - ddof));
}

/** Value or default when undefined / NaN / non-finite. */
export const or = (x, d) => (isNum(x) ? x : d);

/** OLS slope of y on x; NaN when x has no variance or fewer than 2 pairs. */
export function olsSlope(x, y) {
  const pts = x.map((xi, i) => [xi, y[i]]).filter(([a, b]) => isNum(a) && isNum(b));
  if (pts.length < 2) return NaN;
  const mx = mean(pts.map((p) => p[0])), my = mean(pts.map((p) => p[1]));
  let sxx = 0, sxy = 0;
  for (const [a, b] of pts) { sxx += (a - mx) ** 2; sxy += (a - mx) * (b - my); }
  return sxx > 1e-12 ? sxy / sxx : NaN;
}

/** Least-squares quadratic fit y = a + b x + c x^2. Returns null if singular. */
export function quadFit(x, y) {
  const pts = x.map((xi, i) => [xi, y[i]]).filter(([a, b]) => isNum(a) && isNum(b));
  if (pts.length < 3) return null;
  let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0;
  for (const [a, b] of pts) {
    const a2 = a * a;
    S0 += 1; S1 += a; S2 += a2; S3 += a2 * a; S4 += a2 * a2;
    T0 += b; T1 += a * b; T2 += a2 * b;
  }
  const M = [[S0, S1, S2, T0], [S1, S2, S3, T1], [S2, S3, S4, T2]];
  // Gaussian elimination with partial pivoting
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return { a: M[0][3] / M[0][0], b: M[1][3] / M[1][1], c: M[2][3] / M[2][2] };
}

export function round(x, d = 3) {
  if (!isNum(x)) return null;
  const f = 10 ** d;
  return Math.round(x * f) / f;
}

export function fmt(x, d = 2, fallback = '–') {
  return isNum(x) ? Number(x).toFixed(d) : fallback;
}

export function signed(x, d = 2) {
  if (!isNum(x)) return '–';
  const s = Number(x).toFixed(d);
  return x > 0 ? '+' + s : s.replace('-', '−');
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escape any value for safe interpolation into HTML text or attribute values. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

export const nowIso = () => new Date().toISOString();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const deepClone = (o) => JSON.parse(JSON.stringify(o));

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
