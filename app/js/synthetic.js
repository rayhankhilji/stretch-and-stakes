// Debug helper (?debug=1): fill every module before a target with plausible synthetic data.
import { makeRng } from './rng.js';
import { nowIso, sigmoid } from './util.js';
import * as Q from './adaptive.js';
import { buildSteps, scoreProfile } from './modules/profile.js';
import { finalise, domainState, N_MAIN } from './modules/calibration.js';
import { domainFor, N_BLOCKS, SPIKE, SPIKE_INC } from './modules/challenge.js';
import { envTypeFromG1, noiseFromG2, domainPhrase, IPIP, SSI, SSI_ATTENTION, RSES, IM } from './items.js';
import { TASKS } from './tasks/index.js';

const FILL = {
  welcome(S) { S.consent ||= { adult: true, notDiagnostic: true, ai: true, at: nowIso(), synthetic: true }; },
  goal(S) {
    if (S.goal?.env) return;
    const env = { G1: 'builds_steadily', G2: 3, G3: '11-50', G4: 3, G5: 'weeks' };
    S.goal = { text: 'Run a half marathon in under 1 hour 50 minutes', category: 'health_fitness', horizon: '1y', importance: 6, domainPhrase: domainPhrase('health_fitness'), env, envType: envTypeFromG1(env.G1), s: noiseFromG2(env.G2) };
  },
  profile(S, rng) {
    const steps = buildSteps(S, makeRng(S.meta.seed, 'ssi-order'));
    const R = S.profile.responses;
    const put = (part, id, v) => { R[part][id] ||= { v, rtMs: 2000 + rng.int(0, 3000), at: nowIso(), changes: 0 }; };
    IPIP.forEach((it) => put('ipip', it.id, rng.int(2, 5)));
    SSI.forEach((it) => put('ssi', it.id, rng.int(it.sub === 'stakes' ? 3 : 2, 5)));
    put('ssi', SSI_ATTENTION.id, 4);
    RSES.forEach((it) => put('rses', it.id, it.rev ? rng.int(1, 2) : rng.int(3, 4)));
    IM.forEach((it) => put('im', it.id, rng.int(2, 5)));
    S.profile.idx = steps.length;
    S.profile.scores = scoreProfile(R);
  },
  calibration(S, rng) {
    const theta = { N: 6.2, M: 4.8, P: 5.4 };
    for (const d of ['N', 'M', 'P']) {
      const ds = domainState(S, d);
      if (ds.stage === 'done') continue;
      ds.practice = [];
      ds.trials = [];
      for (let i = 0; i < N_MAIN; i++) {
        const L = Q.nextLevel(Q.posteriorFrom(ds.trials));
        const item = TASKS[d].generate(L, makeRng(S.meta.seed, `syn:${d}:${i}`));
        const correct = rng.random() < Q.pCorrect(theta[d], L) ? 1 : 0;
        const rapid = !correct && rng.random() < 0.05 ? 1 : 0;
        ds.trials.push({ id: ++S.meta.trialCounter, phase: 'calibration', domain: d, level: L, item: item.text, answer: Array.isArray(item.answer) ? item.answer.join('-') : item.answer, response: correct ? item.answer : 0, correct, rtMs: rapid ? 800 : 4000 + rng.int(0, 5000), timedOut: 0, rapid, limitMs: TASKS[d].limitMs(item), shownAt: nowIso(), synthetic: 1 });
        ds.levels.push(L);
      }
      finalise(ds);
      ds.stage = 'done';
    }
  },
  imagery(S, rng) {
    if (S.imagery?.stage === 'done') return;
    const condition = S.meta.conditionForced || rng.pick(['outcome', 'process', 'control']);
    S.imagery = {
      condition, assignment: S.meta.conditionForced ? 'url_override' : 'random', stage: 'done',
      pre: { energy: 4, calm: 4, expectPct: 55 },
      script: { startedAt: nowIso(), endedAt: nowIso(), durationMs: 90000 },
      post: { vividness: 5, perspective: 'own_eyes', focus: condition === 'process' ? 6 : 2, obstacles: 'briefly', feltAchieved: condition === 'outcome' ? 5 : 3, energy: 5, calm: 5, mindWandering: 3, expectPct: 62, description: 'Seeing the score screen and feeling pleased.' },
    };
  },
  challenge(S, rng) {
    const C = S.challenge;
    if (C.finished) return;
    C.blocks = [];
    C.totalPoints = 0;
    C.introSeen = true;
    const K = (d) => S.calibration.domains[d]?.K ?? 5;
    const total = N_BLOCKS + 1;
    for (let n = 1; n <= total; n++) {
      const d = domainFor(n), bonus = n > N_BLOCKS, spike = !bonus && n === SPIKE;
      const chosen = Math.max(1, Math.min(10, Math.round(K(d) + rng.normal(0.3, 1))));
      const presented = spike ? Math.min(10, chosen + SPIKE_INC) : chosen;
      const p = 0.96 * sigmoid((K(d) - presented) / 0.9);
      const trials = [];
      for (let i = 0; i < 4; i++) {
        const item = TASKS[d].generate(presented, makeRng(S.meta.seed, `syn:ch:${n}:${i}`));
        const correct = rng.random() < p ? 1 : 0;
        const rapid = !correct && rng.random() < 0.06 ? 1 : 0;
        trials.push({ id: ++S.meta.trialCounter, phase: bonus ? 'bonus' : 'challenge', domain: d, block: n, level: presented, item: item.text, answer: Array.isArray(item.answer) ? item.answer.join('-') : item.answer, response: correct ? item.answer : 0, correct, rtMs: rapid ? 700 : 5000 + rng.int(0, 4000), timedOut: 0, rapid, limitMs: TASKS[d].limitMs(item), shownAt: nowIso(), synthetic: 1 });
      }
      const correct = trials.filter((t) => t.correct).length;
      const predicted = Math.max(0, Math.min(4, Math.round(4 * 0.96 * sigmoid((K(d) - chosen) / 0.9) + rng.normal(0.6, 0.6))));
      C.totalPoints += correct * presented;
      const threat = Math.max(1, Math.min(7, Math.round(3 + (predicted - correct) * 0.8 + rng.normal(0, 0.7))));
      C.blocks.push({
        n, bonus, bonusIndex: bonus ? n - N_BLOCKS : null, spike, domain: d, stage: 'done', chosen, presented, predicted,
        predictedRevised: spike ? Math.max(0, predicted - 2) : undefined, confidence: 40 + rng.int(0, 50), trials, discarded: [], restarts: 0,
        correct, points: correct * presented, runningTotal: C.totalPoints,
        ratings: { absorption: Math.max(1, Math.min(7, Math.round(6 - Math.abs(p - 0.75) * 6 + rng.normal(0, 0.6)))), challengeSkill: Math.max(1, Math.min(7, Math.round(4 + (0.75 - p) * 5))), threat, stateStakes: Math.max(1, Math.min(7, threat + rng.int(-1, 1))) },
        times: { start: nowIso(), end: nowIso() }, synthetic: 1,
      });
    }
    C.bonusDecisions = [{ afterBlock: 9, choice: 'play', rtMs: 2400, at: nowIso() }, { afterBlock: 10, choice: 'finish', rtMs: 1900, at: nowIso() }];
    C.finished = true;
  },
  bps(S) {
    if (S.bps?.stage === 'done') return;
    S.bps = {
      stage: 'done', pre: { energy: 4, goalExpectancy: 60 },
      text: 'It is a year from now. I cross the line in 1:48, legs heavy but steady, and my sister is at the finish. Training became part of my week rather than a chore.',
      writing: { startedAt: nowIso(), endedAt: nowIso(), seconds: 130, words: 34, keystrokes: 180 },
      post: { vividness: 6, feltAchieved: 4, energy: 5, realism: 70, goalExpectancy: 68, goalStakes: 5 },
      woop: { obstacle: 'I skip runs when work gets busy and then feel I have failed.', plan: 'If I miss a run, then I will do a 20-minute easy run the next morning.', nextStep: 'Book three runs into my calendar for next week.' },
      probe: { source: 'fixed', questions: ['What would you need to believe about yourself to take that step?', 'What will you do if the first attempt does not work?'], qa: [{ q: 'What would you need to believe about yourself to take that step?', a: 'That a missed run is not a verdict.' }, { q: 'What will you do if the first attempt does not work?', a: 'Shorten the plan and try again.' }] },
    };
  },
  final(S) { S.final ||= { selfPctN: 60, selfPctM: 50, selfPctP: 55, effort: 6, outsideHelp: 'no', honesty: 'yes' }; S.meta.completedAt ||= nowIso(); },
};

const RESET = {
  goal: (S) => { S.goal = null; }, profile: (S) => { S.profile = { idx: 0, responses: { ipip: {}, ssi: {}, rses: {}, im: {} }, order: null, scores: null }; },
  calibration: (S) => { S.calibration = { domains: {} }; }, imagery: (S) => { S.imagery = null; },
  challenge: (S) => { S.challenge = { blocks: [], totalPoints: 0, bonusDecisions: [], finished: false }; }, bps: (S) => { S.bps = null; },
  final: (S) => { S.final = null; S.meta.completedAt = null; }, results: (S) => { S.results = { teardown: null, chat: [] }; },
};

export function fillBefore(S, target, order) {
  const rng = makeRng(S.meta.seed, 'synthetic');
  const ti = order.indexOf(target);
  order.forEach((id, i) => {
    if (i < ti) FILL[id]?.(S, rng);
    else RESET[id]?.(S);
  });
  S.meta.debugJump = { to: target, at: nowIso() };
}
