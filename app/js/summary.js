// Builds the anonymised `summary` sent to /api/teardown and /api/chat (spec 4).
// Contains no name, email, IP or user agent (none are collected), and keeps well under the 60 KB limit.
import { round, isNum } from './util.js';
import { ENV_NAMES, horizonPhrase } from './items.js';
import { TYPE_INFO } from './analysis.js';
import { APP_VERSION } from './state.js';

const r3 = (x) => round(x, 3);
const cut = (s, n) => (typeof s === 'string' ? (s.length > n ? s.slice(0, n) + '…' : s) : s ?? null);
const roundObj = (o) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, isNum(v) ? r3(v) : v])) : null);
const minutes = (a, b) => (a && b ? round((new Date(b) - new Date(a)) / 60000, 1) : null);

export function buildSummary(S, A, model) {
  const g = S.goal || {};
  const sc = S.profile?.scores || {};
  const C = S.challenge || {};
  const im = S.imagery || {};
  const B = S.bps || {};
  const blocks = A.blocks.map((b) => ({
    block: b.bonus ? `bonus ${b.bonusIndex ?? ''}`.trim() : b.n,
    domain: { N: 'numbers', M: 'memory', P: 'patterns' }[b.domain],
    spike: b.spike ? 1 : 0,
    chosen: b.chosen, presented: b.presented, predicted: b.predicted, revised: b.predictedRevised ?? null,
    confidence: b.confidence, correct: b.correct, delta: r3(b.delta), g: r3(b.g), pe: r3(b.pe), pSuccess: r3(b.Ppresented),
    absorption: b.absorption, challengeSkill: b.challengeSkill, threat: b.threat, stateStakes: b.stateStakes,
  }));
  const allTrials = [
    ...Object.values(S.calibration?.domains || {}).flatMap((d) => d.trials || []),
    ...(C.blocks || []).flatMap((b) => b.trials || []),
  ];
  const mt = S.meta.moduleTimes || {};
  const sbi = model?.result;
  return {
    instrument: `Stretch–Stakes Assessment v${APP_VERSION}`,
    goal: { text: cut(g.text, 200), category: g.category, horizon: g.horizon, horizonPhrase: horizonPhrase(g.horizon), importance: g.importance },
    environment: { answers: g.env || null, envType: g.envType, envName: ENV_NAMES[g.envType] || null, luckNoise_s: r3(g.s) },
    scores: {
      bigFive_1to5: roundObj(sc.ipip),
      ssi_1to5: roundObj({ stakes: sc.ssi?.stakes, shots: sc.ssi?.shots, speed: sc.ssi?.speed, calibration: sc.ssi?.calibration }),
      ssiItemP3: S.profile?.responses?.ssi?.P3?.v ?? null,
      attentionCheckPassed: sc.ssi?.attentionPass ?? null,
      rosenberg_10to40: sc.rses ?? null,
      imageryHabits_1to5: sc.im || null,
    },
    skill: Object.fromEntries(['N', 'M', 'P'].map((d) => {
      const cd = S.calibration?.domains?.[d] || {};
      return [{ N: 'numbers', M: 'memory', P: 'patterns' }[d], {
        K: r3(cd.K), sd: r3(cd.Ksd), bestPayingLevel: A.optimal[d], calibrationCorrect: cd.nCorrect ?? null,
        rapidGuesses: cd.nRapid ?? null, Kafter_challenge: r3(A.speed[d]?.Kpost), deltaK: r3(A.speed[d]?.dK),
      }];
    })),
    challenge: {
      blocks,
      totalPoints: C.totalPoints ?? null,
      bonusBlocksPlayed: A.features.f_bonus,
      bonusDecisions: (C.bonusDecisions || []).map((d) => ({ afterBlock: d.afterBlock, choice: d.choice, rtSeconds: round(d.rtMs / 1000, 1) })),
      pointsEfficiency: r3(A.efficiency),
      flow: { peakPSuccess: r3(A.flow.peak), fit: A.flow.fit ? roundObj(A.flow.fit) : null, absorptionByPSuccess: A.flow.bins.map((b) => ({ bin: b.label, n: b.n, mean: r3(b.mean) })) },
    },
    features: roundObj(A.features),
    levers_0to100: roundObj(A.levers),
    stretchZone: A.zone,
    sayDoGaps: A.gaps.map((x) => ({ area: x.title, flagged: x.flagged, statement: x.statement })),
    typeRuleBased: { key: A.ruleType, label: TYPE_INFO[A.ruleType]?.name },
    sbi: sbi ? {
      version: sbi.version ?? null, delta: roundObj(sbi.delta), S: roundObj(sbi.S), q: roundObj(sbi.q), a: roundObj(sbi.a),
      types: roundObj(sbi.types), topType: model.topType, note: sbi.note ?? null,
    } : null,
    deltaStar: model?.deltaStar != null ? { envType: g.envType, S: r3(model.Sest), s: r3(g.s), value: r3(model.deltaStar), userDelta: r3(model.userDelta) } : null,
    imagery: {
      condition: im.condition, assignment: im.assignment, pre: im.pre || null,
      post: im.post ? { ...im.post, description: cut(im.post.description, 400) } : null,
      scriptSeconds: im.script?.durationMs ? round(im.script.durationMs / 1000, 0) : null,
    },
    bestPossibleSelf: {
      pre: B.pre || null, post: B.post || null, text: cut(B.text, 3000),
      words: B.writing?.words ?? null, writingSeconds: B.writing?.seconds ?? null,
      woop: B.woop ? { obstacle: cut(B.woop.obstacle, 400), plan: cut(B.woop.plan, 400), nextStep: cut(B.woop.nextStep, 300) } : null,
    },
    probe: B.probe ? { source: B.probe.source, qa: (B.probe.qa || []).map((x) => ({ q: cut(x.q, 400), a: cut(x.a, 600) })) } : null,
    final: S.final ? { selfPercentile: { numbers: S.final.selfPctN, memory: S.final.selfPctM, patterns: S.final.selfPctP }, effort: S.final.effort, outsideHelp: S.final.outsideHelp, useMyData: S.final.honesty } : null,
    timing: {
      totalMinutes: minutes(S.meta.startedAt, S.meta.completedAt),
      moduleMinutes: Object.fromEntries(Object.entries(mt).map(([k, v]) => [k, minutes(v.start, v.end)])),
    },
    flags: {
      fastMode: !!S.meta.fast,
      attentionCheckFailed: sc.ssi?.attentionPass === false,
      rapidGuessRate: r3(A.features.f_rapid_rate),
      rapidGuessesTotal: allTrials.filter((t) => t.rapid).length,
      timeouts: allTrials.filter((t) => t.timedOut).length,
      lowEffort: isNum(S.final?.effort) && S.final.effort <= 3,
      outsideHelp: S.final?.outsideHelp === 'yes',
      participantSaysDoNotUse: S.final?.honesty === 'no',
      resumes: S.meta.resumes?.length || 0,
      blockRestarts: (C.blocks || []).reduce((s, b) => s + (b.restarts || 0), 0),
      singleSession: true,
    },
  };
}

/** Byte size of the JSON summary. */
export const summaryBytes = (sum) => new TextEncoder().encode(JSON.stringify(sum)).length;
