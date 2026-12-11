// Analysis (spec section 3). Pure functions only: no DOM, no storage. Runs in the browser and in node.
import { clamp, clamp01, sigmoid, logit, mean, sd, or, olsSlope, quadFit, isNum } from './util.js';
import * as Q from './adaptive.js';

export const BETA = 0.9;
export const LAMBDA = 0.04;
export const DOMAINS = ['N', 'M', 'P'];
export const SPIKE_BLOCK = 5;
export const FEATURE_KEYS = [
  'f_stretch_mean', 'f_stretch_sd', 'f_choice_gap', 'f_q', 'f_pe_bias', 'f_pe_abs', 'f_threat_mean', 'f_threat_react',
  'f_state_stakes', 'f_retreat', 'f_advance', 'f_spike_revision', 'f_spike_threat', 'f_bonus', 'f_rapid_rate', 'f_asym',
  'f_ssi_stakes', 'f_ssi_shots', 'f_ssi_calibration', 'f_rses', 'f_absorption', 'f_speed',
];
export const FEATURE_DEFAULTS = {
  f_stretch_mean: 0, f_stretch_sd: 0, f_choice_gap: 0, f_q: 0.75, f_pe_bias: 0, f_pe_abs: 0.25, f_threat_mean: 4,
  f_threat_react: 0, f_state_stakes: 4, f_retreat: 0, f_advance: 0, f_spike_revision: 0, f_spike_threat: 0, f_bonus: 0,
  f_rapid_rate: 0, f_asym: 0, f_ssi_stakes: 3, f_ssi_shots: 3, f_ssi_calibration: 3, f_rses: 25, f_absorption: 4, f_speed: 0,
};

/** P_d(L) = (1 - lambda) * sigma((K_d - L) / beta). */
export const Pd = (K, L) => (1 - LAMBDA) * sigmoid((K - L) / BETA);
/** p-hat from a 0..4 prediction. */
export const phat = (n) => clamp((n + 0.5) / 5, 0.05, 0.95);
export const expectedPoints = (K, L) => 4 * L * Pd(K, L);
export function optimalLevel(K) {
  let best = 1, bv = -Infinity;
  for (let L = 1; L <= 10; L++) { const v = expectedPoints(K, L); if (v > bv) { bv = v; best = L; } }
  return best;
}

const fin = isNum;
const N_MAIN = 9;
const isMain = (b) => b.n >= 1 && b.n <= N_MAIN;
const isSpike = (b) => b.n === SPIKE_BLOCK;
/** A rapid guess is a fast AND incorrect response (spec 2.3). */
export const isRapidGuess = (t) => !!t.rapid && !t.correct;

/**
 * Canonical observation format (shared with model/app_emulator.py features_from_observed):
 * { calibration: {N|M|P: [{level, correct, rapid}] x 12 adaptive trials},
 *   blocks: [{block, domain, bonus, chosen, presented, predicted, predictedRevised, confidence,
 *             items: [{correct, rapid}], correct, threat, stateStakes, absorption, challengeSkill}],
 *   ssi: {stakes, shots, calibration, speed}, rses }
 * Bonus blocks have block numbers 10..12. Missing values are skipped.
 */
export function calibrationK(obs) {
  const K = {}, Ksd = {};
  for (const d of DOMAINS) {
    const tr = obs.calibration?.[d];
    if (tr && tr.length) { const st = Q.stats(Q.posteriorFrom(tr)); K[d] = st.mean; Ksd[d] = st.sd; }
    else { K[d] = obs.K?.[d]; Ksd[d] = obs.Ksd?.[d]; }
  }
  return { K, Ksd };
}

/** Per-block derived quantities (spec 3): p-hat, Delta_b, g_b, PE_b, B_b, P at presented level. */
export function deriveBlocks(obs, K = calibrationK(obs).K) {
  const out = [];
  for (const bl of obs.blocks || []) {
    const n = bl.block ?? bl.n;
    const d = bl.domain;
    if (!fin(n) || !(d in K) || !fin(K[d])) continue;
    const Kd = K[d];
    const c = bl.chosen, pred = bl.predicted;
    const k = bl.items && bl.items.length ? bl.items.filter((it) => it.correct).length : bl.correct;
    const ph = fin(pred) ? phat(pred) : NaN;
    let ph2 = ph;
    if (n === SPIKE_BLOCK && fin(bl.predictedRevised) && fin(ph)) ph2 = phat(bl.predictedRevised);
    const Pc = fin(c) ? Pd(Kd, c) : NaN;
    const r = {
      ...bl,
      n, bonus: n > N_MAIN, spike: n === SPIKE_BLOCK, K: Kd, correct: fin(k) ? k : null,
      phat: ph, phatRevised: ph2, Pchosen: Pc,
      Ppresented: fin(bl.presented) ? Pd(Kd, bl.presented) : NaN,
      delta: fin(ph) && fin(c) ? logit(ph) - logit(clamp(Pc, 0.02, 0.98)) : NaN,
      g: fin(c) ? (c - Kd) / BETA : NaN,
      pe: fin(ph) && fin(k) ? k / 4 - ph2 : NaN,
      B: fin(ph) && fin(c) ? c + BETA * logit(ph) : NaN,
      expPts: fin(c) ? expectedPoints(Kd, c) : NaN,
      optLevel: optimalLevel(Kd),
    };
    r.expPtsOpt = expectedPoints(Kd, r.optLevel);
    out.push(r);
  }
  return out.sort((a, b) => a.n - b.n);
}

/** Speed: calibration posterior updated with non-rapid main-phase items (bonus included, at the presented level). */
function speedFor(obs, d, K) {
  const cal = obs.calibration?.[d] || [];
  const extra = [];
  for (const bl of obs.blocks || []) {
    if (bl.domain !== d || !fin(bl.presented)) continue;
    for (const it of bl.items || []) extra.push({ level: bl.presented, correct: it.correct ? 1 : 0, rapid: it.rapid ? 1 : 0 });
  }
  if (!extra.length) return { K: K[d], Kpost: K[d], dK: 0, n: 0 };
  const st = Q.stats(Q.posteriorFrom([...cal, ...extra]));
  return { K: K[d], Kpost: st.mean, KpostSd: st.sd, dK: st.mean - K[d], n: extra.filter((t) => !isRapidGuess(t)).length };
}

export function computeFeatures(obs) {
  const { K, Ksd } = calibrationK(obs);
  const B = deriveBlocks(obs, K);
  const byN = new Map(B.map((b) => [b.n, b]));
  const main = B.filter(isMain);
  const mainNS = main.filter((b) => !isSpike(b));
  const f = {};

  const deltas = mainNS.map((b) => b.delta).filter(fin);
  f.f_stretch_mean = mean(deltas);
  f.f_stretch_sd = deltas.length >= 2 ? sd(deltas, 1) : NaN;
  f.f_choice_gap = mean(mainNS.map((b) => b.g));
  f.f_q = mean(mainNS.map((b) => b.phat));
  f.f_pe_bias = mean(main.map((b) => b.pe));
  f.f_pe_abs = mean(main.map((b) => Math.abs(b.pe)));
  f.f_threat_mean = mean(main.map((b) => b.threat));
  f.f_state_stakes = mean(main.map((b) => b.stateStakes));
  f.f_absorption = mean(main.map((b) => b.absorption));

  const xy = main.filter((b) => fin(b.pe) && fin(b.threat));
  f.f_threat_react = xy.length >= 3 ? olsSlope(xy.map((b) => -b.pe), xy.map((b) => b.threat)) : NaN;

  const ret = [], adv = [];
  for (let n = 1; n < N_MAIN; n++) {
    if (n + 1 === SPIKE_BLOCK) continue;
    const r0 = byN.get(n), r1 = byN.get(n + 1);
    if (!r0 || !r1 || !fin(r0.correct) || !fin(r0.g) || !fin(r1.g)) continue;
    if (r0.correct / 4 <= 0.5) ret.push(r1.g - r0.g);
    else if (r0.correct / 4 >= 0.75) adv.push(r1.g - r0.g);
  }
  f.f_retreat = mean(ret);
  f.f_advance = mean(adv);

  const spRaw = (obs.blocks || []).find((b) => (b.block ?? b.n) === SPIKE_BLOCK);
  f.f_spike_revision = spRaw && fin(spRaw.predicted) && fin(spRaw.predictedRevised) ? (spRaw.predictedRevised - spRaw.predicted) / 4 : NaN;
  const sp = byN.get(SPIKE_BLOCK);
  const pre = [1, 2, 3, 4].map((n) => byN.get(n)?.threat);
  f.f_spike_threat = sp && fin(sp.threat) ? sp.threat - mean(pre) : NaN;

  f.f_bonus = B.filter((b) => b.n > N_MAIN).length;
  const items = (obs.blocks || []).flatMap((b) => b.items || []);
  f.f_rapid_rate = items.length ? items.filter(isRapidGuess).length / items.length : NaN;

  // Asymmetric belief updating: b' = b + 3 (next block in the same domain), both within 1-9.
  const pos = [], neg = [];
  for (let n = 1; n <= N_MAIN - 3; n++) {
    const r0 = byN.get(n), r1 = byN.get(n + 3);
    if (!r0 || !r1 || !fin(r0.pe) || !fin(r0.B) || !fin(r1.B)) continue;
    if (r0.pe > 0.1) pos.push([r1.B - r0.B, r0.pe]);
    else if (r0.pe < -0.1) neg.push([r1.B - r0.B, r0.pe]);
  }
  const ratio = (arr) => mean(arr.map((x) => x[0])) / mean(arr.map((x) => x[1]));
  f.f_asym = pos.length && neg.length ? clamp(ratio(pos) - ratio(neg), -5, 5) : NaN;

  f.f_ssi_stakes = obs.ssi?.stakes;
  f.f_ssi_shots = obs.ssi?.shots;
  f.f_ssi_calibration = obs.ssi?.calibration;
  f.f_rses = obs.rses;
  const sp3 = DOMAINS.map((d) => (fin(K[d]) ? speedFor(obs, d, K) : { dK: NaN }));
  f.f_speed = sp3.every((x) => fin(x.dK)) ? (sp3[0].dK + sp3[1].dK + sp3[2].dK) / 3 : NaN;

  const features = {};
  for (const k of FEATURE_KEYS) features[k] = or(f[k], FEATURE_DEFAULTS[k]);
  return { features, raw: f, blocks: B, K, Ksd, speed: Object.fromEntries(DOMAINS.map((d, i) => [d, sp3[i]])) };
}

export function pointsEfficiency(blocks) {
  const ns = blocks.filter((b) => !isSpike(b) && fin(b.expPts));
  const den = ns.reduce((s, b) => s + b.expPtsOpt, 0);
  return den > 0 ? ns.reduce((s, b) => s + b.expPts, 0) / den : NaN;
}

export function flowAnalysis(blocks) {
  const x = blocks.map((b) => b.Ppresented), y = blocks.map((b) => b.absorption);
  const ys = y.filter(isNum);
  // ratings that never move carry no information about where flow peaks
  const flat = ys.length >= 2 && Math.max(...ys) - Math.min(...ys) < 1;
  const fit = flat ? null : quadFit(x, y);
  let peak = null;
  if (fit && fit.c < 0) { const p = -fit.b / (2 * fit.c); if (p >= 0 && p <= 1) peak = p; }
  const bins = [[0, 0.5, '< .50'], [0.5, 0.75, '.50–.75'], [0.75, 0.9, '.75–.90'], [0.9, 1.01, '≥ .90']].map(([lo, hi, label]) => {
    const v = blocks.filter((b) => b.Ppresented >= lo && b.Ppresented < hi).map((b) => b.absorption);
    return { label, lo, hi, n: v.filter(isNum).length, mean: mean(v) };
  });
  return { fit, peak, bins, flat };
}

export function leverIndices(features, extra = {}) {
  const f = features;
  const m = (xs) => mean(xs);
  const stakesParts = [(or(extra.ssiStakes, f.f_ssi_stakes) - 1) / 4, (f.f_state_stakes - 1) / 6, clamp01(0.5 + f.f_threat_react / 2)];
  if (isNum(extra.goalStakes)) stakesParts.push((extra.goalStakes - 1) / 6);
  const speedParts = [clamp01(0.5 + f.f_speed / 2), clamp01(0.5 + f.f_choice_gap / 4)];
  if (isNum(extra.ssiSpeed)) speedParts.unshift((extra.ssiSpeed - 1) / 4);
  return {
    stretch: clamp(50 + 20 * f.f_stretch_mean, 0, 100),
    stakes: 100 * m(stakesParts),
    shots: 100 * m([(f.f_ssi_shots - 1) / 4, f.f_bonus / 3, 1 - Math.min(1, 5 * f.f_rapid_rate)]),
    speed: 100 * m(speedParts),
    calibration: 100 * (1 - Math.min(1, 2 * f.f_pe_abs)),
  };
}

export function stretchZone(idx) {
  return idx < 45 ? 'under' : idx > 65 ? 'over' : 'optimal';
}

export const TYPE_KEYS = ['underconfident_safe', 'underconfident_fragile', 'quiet_ego', 'fragile_perfectionist', 'secure_overconfident', 'fragile_grandiose'];
export const TYPE_INFO = {
  underconfident_safe: { name: 'Steady underestimator', short: 'Under-stretched, low stakes', blurb: 'You aim below what you can do, but setbacks do not shake you much. There is room to ask more of yourself.' },
  underconfident_fragile: { name: 'Protective underestimator', short: 'Under-stretched, high stakes', blurb: 'You aim low, and part of that seems to protect how you feel about yourself. Lowering the stakes may free you to aim higher.' },
  quiet_ego: { name: 'Quiet ego', short: 'Well stretched, low stakes', blurb: 'Your aims sit close to your ability and your self-worth is not on the line each time. This is the zone the theory predicts works best.' },
  fragile_perfectionist: { name: 'Pressured achiever', short: 'Well stretched, high stakes', blurb: 'Your aims are well judged, but results seem to matter a lot to how you see yourself. That can work until a run of misses arrives.' },
  secure_overconfident: { name: 'Bold optimist', short: 'Over-stretched, low stakes', blurb: 'You aim above your current level and shrug off misses. In some environments that pays; in others it wastes attempts.' },
  fragile_grandiose: { name: 'High-wire', short: 'Over-stretched, high stakes', blurb: 'You aim high and the result matters a lot to you. This is the combination the theory flags as most prone to sudden collapse.' },
};

/** Rule-based type from a Delta estimate and S (0..1), using the spec's simulation regions. */
export function typeFromRegions(delta, S) {
  const col = delta < -0.25 ? 0 : delta <= 0.75 ? 1 : 2;
  const hi = S >= 0.5 ? 1 : 0;
  return TYPE_KEYS[col * 2 + hi];
}

/** Say-do gaps (spec 3.3). Returns [{key, title, say, do, flagged, statement}]. */
export function sayDoGaps(ctx) {
  const { features: f, ssi = {}, items = {}, im = {}, imagery = {}, bps = {} } = ctx;
  const out = [];
  const shotsSay = f.f_ssi_shots;
  const shotsFlag = shotsSay >= 3.5 && (f.f_bonus === 0 || f.f_rapid_rate > 0.1);
  out.push({
    key: 'shots', title: 'Persistence', say: (shotsSay - 1) / 4, do: (f.f_bonus / 3 + (1 - Math.min(1, 5 * f.f_rapid_rate))) / 2,
    flagged: shotsFlag,
    statement: shotsFlag
      ? `You describe yourself as persistent (${shotsSay.toFixed(1)} of 5), but in the game you ${f.f_bonus === 0 ? 'took no bonus blocks' : 'rushed a share of answers'}: says persistent, behaved cautious.`
      : `What you said about taking shots (${shotsSay.toFixed(1)} of 5) broadly matches what you did (${f.f_bonus} bonus block${f.f_bonus === 1 ? '' : 's'}).`,
  });
  const calSay = f.f_ssi_calibration, peAbs = f.f_pe_abs;
  const calFlag = (calSay >= 3.5 && peAbs > 0.3) || (calSay <= 2.5 && peAbs < 0.15);
  out.push({
    key: 'calibration', title: 'Self-prediction', say: (calSay - 1) / 4, do: 1 - Math.min(1, 2 * peAbs), flagged: calFlag,
    statement: calSay >= 3.5 && peAbs > 0.3
      ? `You rate your self-assessment as accurate (${calSay.toFixed(1)} of 5), yet your block predictions missed by ${Math.round(peAbs * 100)} points on average.`
      : calSay <= 2.5 && peAbs < 0.15
        ? `You doubt your self-assessment (${calSay.toFixed(1)} of 5), but your predictions were close (average miss ${Math.round(peAbs * 100)} points). You may be better calibrated than you think.`
        : `Your view of your own calibration (${calSay.toFixed(1)} of 5) is consistent with an average prediction miss of ${Math.round(peAbs * 100)} points.`,
  });
  const stSay = f.f_ssi_stakes, react = f.f_threat_react;
  const stFlag = stSay <= 2.5 && react > 1;
  out.push({
    key: 'stakes', title: 'Stakes', say: (stSay - 1) / 4, do: clamp01(0.5 + react / 2), flagged: stFlag,
    statement: stFlag
      ? `You report that results do not define you (${stSay.toFixed(1)} of 5), but your worry rose sharply after disappointing blocks: you react more than you report.`
      : `Your reported stakes (${stSay.toFixed(1)} of 5) and your worry after disappointing blocks (slope ${react.toFixed(2)}) tell a similar story.`,
  });
  const p3 = items.P3, gap = f.f_choice_gap;
  if (isNum(p3)) {
    const chFlag = p3 >= 4 && gap < -0.5;
    out.push({
      key: 'challenge', title: 'Choosing challenge', say: (p3 - 1) / 4, do: clamp01(0.5 + gap / 4), flagged: chFlag,
      statement: chFlag
        ? `You say you practise just beyond your comfort zone (${p3} of 5), but you chose levels below your measured skill (gap ${gap.toFixed(2)}).`
        : gap < -0.5
          ? `You chose levels below your measured skill (gap ${gap.toFixed(2)}), which matches what you told us.`
          : `Your level choices (gap ${gap.toFixed(2)} from your measured skill) fit what you said about practising at the edge.`,
    });
  }
  const im6 = im.IM6;
  const dImg = imagery.condition === 'outcome' && isNum(imagery.post?.energy) && isNum(imagery.pre?.energy) ? imagery.post.energy - imagery.pre.energy : NaN;
  const dBps = isNum(bps.post?.energy) && isNum(bps.pre?.energy) ? bps.post.energy - bps.pre.energy : NaN;
  const dE = isNum(dImg) ? dImg : dBps;
  if (isNum(im6) && isNum(dE)) {
    const imFlag = im6 >= 4 && dE <= 0;
    const src = isNum(dImg) ? 'result-focused imagery' : 'the Best Possible Self exercise';
    out.push({
      key: 'imagery', title: 'Positive thinking', say: (im6 - 1) / 4, do: clamp01(0.5 + dE / 6), flagged: imFlag,
      statement: imFlag
        ? `You believe picturing success makes it more likely (${im6} of 5), yet your energy ${dE < 0 ? 'fell' : 'did not rise'} after ${src} (${dE > 0 ? '+' : ''}${dE}).`
        : `Your belief about positive thinking (${im6} of 5) and your energy change after ${src} (${dE > 0 ? '+' : ''}${dE}) do not conflict.`,
    });
  }
  return out;
}

/** Convert a stored session (state.js schema) into the canonical observation object. */
export function observationsFromSession(s) {
  const calibration = {};
  for (const d of DOMAINS) {
    calibration[d] = (s.calibration?.domains?.[d]?.trials || []).map((t) => ({ level: t.level, correct: t.correct, rapid: t.rapid }));
  }
  const blocks = (s.challenge?.blocks || []).filter((b) => b.stage === 'done').map((b) => ({
    block: b.n, domain: b.domain, bonus: !!b.bonus, bonusIndex: b.bonusIndex || null,
    chosen: b.chosen, presented: b.presented, predicted: b.predicted, predictedRevised: b.predictedRevised ?? null,
    confidence: b.confidence, items: (b.trials || []).map((t) => ({ correct: t.correct, rapid: t.rapid, level: t.level, rtMs: t.rtMs, timedOut: t.timedOut })),
    correct: b.correct, absorption: b.ratings?.absorption, challengeSkill: b.ratings?.challengeSkill, threat: b.ratings?.threat, stateStakes: b.ratings?.stateStakes,
  }));
  const sc = s.profile?.scores || {};
  return { calibration, blocks, ssi: sc.ssi || {}, rses: sc.rses };
}

/** Full local analysis of a session. */
export function analyse(session) {
  const obs = observationsFromSession(session);
  const { features, raw, blocks, speed, K, Ksd } = computeFeatures(obs);
  const sc = session.profile?.scores || {};
  const goalStakes = session.bps?.post?.goalStakes;
  const levers = leverIndices(features, { ssiStakes: sc.ssi?.stakes, ssiSpeed: sc.ssi?.speed, goalStakes });
  const items = {};
  for (const [k, v] of Object.entries(session.profile?.responses?.ssi || {})) items[k] = v?.v;
  const gaps = sayDoGaps({ features, ssi: sc.ssi, items, im: Object.fromEntries(Object.entries(session.profile?.responses?.im || {}).map(([k, v]) => [k, v?.v])), imagery: session.imagery, bps: session.bps });
  const flow = flowAnalysis(blocks);
  const efficiency = pointsEfficiency(blocks);
  const S_fallback = levers.stakes / 100;
  return {
    obs, features, raw, blocks, speed, levers, gaps, flow, efficiency,
    zone: stretchZone(levers.stretch),
    ruleType: typeFromRegions(features.f_stretch_mean, S_fallback),
    K, Ksd,
    optimal: Object.fromEntries(DOMAINS.map((d) => [d, isNum(K[d]) ? optimalLevel(K[d]) : null])),
  };
}
