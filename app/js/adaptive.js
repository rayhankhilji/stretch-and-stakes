// QUEST-style Bayesian adaptive estimation on a grid (spec 2.3).
import { clamp, sigmoid } from './util.js';

export const BETA = 0.9;
export const LAPSE = 0.04;
export const GUESS = 0.0;
export const PRIOR_MU = 5;
export const PRIOR_SD = 2.5;
export const GRID = Array.from({ length: 221 }, (_, i) => Math.round(i * 5) / 100); // 0..11 step .05

/** p(correct | level L, ability theta) = guess + (1 - lapse) * sigma((theta - L) / beta), guess = 0. */
export function pCorrect(theta, L) {
  return LAPSE * GUESS + (1 - LAPSE) * sigmoid((theta - L) / BETA);
}

export function prior() {
  const w = GRID.map((t) => Math.exp(-0.5 * ((t - PRIOR_MU) / PRIOR_SD) ** 2));
  return normalise(w);
}

function normalise(w) {
  const s = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / s);
}

/** Bayesian update with one (non-rapid) trial. Returns a new array. */
export function update(post, L, correct) {
  return normalise(post.map((w, i) => {
    const p = pCorrect(GRID[i], L);
    return w * (correct ? p : 1 - p);
  }));
}

export function stats(post) {
  let m = 0;
  for (let i = 0; i < GRID.length; i++) m += post[i] * GRID[i];
  let v = 0;
  for (let i = 0; i < GRID.length; i++) v += post[i] * (GRID[i] - m) ** 2;
  return { mean: m, sd: Math.sqrt(v) };
}

export function nextLevel(post) {
  return clamp(Math.round(stats(post).mean - 1.0), 1, 10);
}

/**
 * Posterior after a list of trials [{level, correct, rapid}]. Rapid guesses (rapid AND incorrect, spec 2.3)
 * are skipped, as are trials with missing values. Timeouts are simply incorrect trials (rapid = 0).
 * Computed in log space for accuracy, then normalised.
 */
export function posteriorFrom(trials, start = null) {
  const lp = start ? start.map((w) => Math.log(Math.max(w, 1e-300))) : GRID.map((t) => -0.5 * ((t - PRIOR_MU) / PRIOR_SD) ** 2);
  for (const t of trials) {
    if (!Number.isFinite(t.level) || !Number.isFinite(Number(t.correct)) || t.correct === null) continue;
    if (t.rapid && !t.correct) continue;
    for (let i = 0; i < GRID.length; i++) {
      const p = pCorrect(GRID[i], t.level);
      lp[i] += t.correct ? Math.log(p) : Math.log(1 - p);
    }
  }
  const mx = Math.max(...lp);
  return normalise(lp.map((v) => Math.exp(v - mx)));
}
