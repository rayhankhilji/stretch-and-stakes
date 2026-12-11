// Unit tests (node, no deps): generators, adaptive estimator, analysis basics.
import assert from 'node:assert/strict';
import { makeRng } from '../app/js/rng.js';
import * as N from '../app/js/tasks/numbers.js';
import * as P from '../app/js/tasks/patterns.js';
import * as M from '../app/js/tasks/memory.js';
import * as Q from '../app/js/adaptive.js';
import { computeFeatures, FEATURE_KEYS, leverIndices, Pd, phat } from '../app/js/analysis.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('numbers: integer answers at every level', () => {
  for (let L = 1; L <= 10; L++) for (let i = 0; i < 300; i++) {
    const it = N.generate(L, makeRng(1, `n${L}:${i}`));
    assert.ok(Number.isInteger(it.answer)); assert.equal(it.level, L);
  }
});
ok('patterns: integer, |ans| < 1e5, unambiguous, 5 terms', () => {
  for (let L = 1; L <= 10; L++) for (let i = 0; i < 500; i++) {
    const it = P.generate(L, makeRng(2, `p${L}:${i}`));
    assert.equal(it.terms.length, 5);
    assert.ok(Number.isInteger(it.answer) && Math.abs(it.answer) < 100000, JSON.stringify(it));
    assert.ok(P.isUnambiguous(it.terms, it.answer));
    assert.ok(!it.rule.includes('fallback'), `fallback used at level ${L}`);
  }
});
ok('memory: span = level + 1, no repeats', () => {
  for (let L = 1; L <= 10; L++) {
    const it = M.generate(L, makeRng(3, `m${L}`));
    assert.equal(it.seq.length, L + 1);
    assert.equal(new Set(it.seq).size, it.seq.length);
    assert.ok(it.seq.every((x) => x >= 0 && x < 16));
  }
});
ok('rapid: incorrect AND fast only', () => {
  const item = { level: 5 };
  assert.equal(N.isRapid(item, { correct: 1, rtMs: 900, timedOut: 0 }), false);
  assert.equal(N.isRapid(item, { correct: 0, rtMs: 900, timedOut: 0 }), true);
  assert.equal(N.isRapid({ level: 2 }, { correct: 0, rtMs: 900, timedOut: 0 }), false);
  assert.equal(N.isRapid(item, { correct: 0, rtMs: 15000, timedOut: 1 }), false);
  assert.equal(P.isRapid(item, { correct: 0, rtMs: 1999, timedOut: 0 }), true);
  assert.equal(M.isRapid({ span: 5 }, { correct: 0, rtMs: 1400, timedOut: 0 }), true);
  assert.equal(M.isRapid({ span: 5 }, { correct: 1, rtMs: 1400, timedOut: 0 }), false);
});
ok('adaptive: grid, prior, first level 4, convergence', () => {
  assert.equal(Q.GRID.length, 221);
  assert.equal(Q.GRID[220], 11);
  const p0 = Q.prior();
  assert.ok(Math.abs(Q.stats(p0).mean - 5) < 0.2); // truncated to [0, 11]
  assert.equal(Q.nextLevel(p0), 4);
  const rng = makeRng(9, 'sim');
  let trials = [];
  for (let i = 0; i < 40; i++) { const L = Q.nextLevel(Q.posteriorFrom(trials)); trials.push({ level: L, correct: rng.random() < Q.pCorrect(7, L) ? 1 : 0 }); }
  const st = Q.stats(Q.posteriorFrom(trials));
  assert.ok(Math.abs(st.mean - 7) < 1.2, `K=${st.mean}`);
  // rapid trials ignored
  assert.deepEqual(Q.posteriorFrom([{ level: 3, correct: 0, rapid: 1 }]), Q.posteriorFrom([]));
});
ok('analysis: features complete and finite with defaults', () => {
  const f = computeFeatures({ K: { N: 5, M: 5, P: 5 }, blocks: [], ssi: {}, rses: undefined }).features;
  assert.deepEqual(Object.keys(f), FEATURE_KEYS);
  assert.equal(f.f_q, 0.75); assert.equal(f.f_pe_abs, 0.25); assert.equal(f.f_rses, 25);
  assert.ok(Object.values(f).every(Number.isFinite));
  assert.ok(Math.abs(Pd(5, 5) - 0.48) < 1e-12);
  assert.equal(phat(4), 0.9); assert.equal(phat(0), 0.1);
  const L = leverIndices(f, {});
  assert.equal(L.stretch, 50); assert.equal(L.calibration, 50);
});
ok('analysis: retreat/advance by outcome, spike handling', () => {
  const K = { N: 5, M: 5, P: 5 };
  const blocks = [];
  const corr = [1, 4, 2, 3, 0, 4, 1, 3, 2];
  for (let n = 1; n <= 9; n++) blocks.push({ n, bonus: false, spike: n === 5, domain: ['N', 'M', 'P'][(n - 1) % 3], chosen: n, presented: n === 5 ? 8 : n, predicted: 2, predictedRevised: n === 5 ? 1 : undefined, correct: corr[n - 1], threat: n, stateStakes: 3, absorption: 4, trials: [] });
  const { features: f } = computeFeatures({ K, blocks, ssi: {} });
  // g_{b+1} - g_b = 1/0.9 for every transition; failures (k<=2): b=1,3,5,7,9 -> next b+1 (not 5): b=1,3(->4),5(->6),7(->8) ; b=4->5 excluded
  assert.ok(Math.abs(f.f_retreat - 1 / 0.9) < 1e-9);
  assert.ok(Math.abs(f.f_advance - 1 / 0.9) < 1e-9);
  assert.equal(f.f_spike_revision, -0.25);
  assert.equal(f.f_spike_threat, 5 - 2.5);
});
console.log(`\n${n} unit tests passed`);
