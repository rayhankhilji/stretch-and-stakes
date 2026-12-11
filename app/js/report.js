// Results dashboard (spec 5): headline, curve, skill vs choice, timeline, flow, imagery, Big Five, quadrant, gaps, SBI.
import { esc, fmt, isNum, mean, signed } from './util.js';
import { TYPE_INFO, TYPE_KEYS, DOMAINS } from './analysis.js';
import { DOMAIN_INFO, IPIP_TRAITS, ENV_NAMES } from './items.js';
import * as CH from './charts.js';

const pct = (x) => (isNum(x) ? Math.round(x * 100) + '%' : '–');
const ZONES = [
  { from: -9, to: -0.25, label: 'Under-stretched', short: 'Under', fill: CH.BLUE },
  { from: -0.25, to: 0.75, label: 'Optimal band', short: 'Optimal', fill: CH.GREEN, opacity: 0.1 },
  { from: 0.75, to: 9, label: 'Over-stretched', short: 'Over', fill: CH.RED },
];

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

/** A dashboard panel: heading, one-line takeaway title, chart body, short explanation. */
function panel(parent, { title, takeaway, what, span2, id }) {
  const p = el('section', 'card panel' + (span2 ? ' span2' : ''));
  if (id) p.id = id;
  p.appendChild(el('h2', '', esc(title)));
  if (takeaway) p.appendChild(el('p', 'takeaway', esc(takeaway)));
  const body = el('div', 'panel-body');
  p.appendChild(body);
  if (what) p.appendChild(el('p', 'what', esc(what)));
  parent.appendChild(p);
  return body;
}

export function headlineType(A, model) {
  if (model?.result?.types) {
    const types = model.result.types;
    const top = TYPE_KEYS.slice().sort((a, b) => (types[b] ?? 0) - (types[a] ?? 0))[0];
    return { key: top, prob: types[top], source: 'model' };
  }
  return { key: A.ruleType, prob: null, source: 'rules' };
}

function leverRow(name, sub, value, opts = {}) {
  const v = Math.max(0, Math.min(100, value));
  const band = opts.band ? `<span class="lever-band" style="left:${opts.band[0]}%;width:${opts.band[1] - opts.band[0]}%" title="Optimal band"></span>` : '';
  const mark = opts.dot ? `<span class="lever-dot" style="left:${v}%"></span>` : `<span class="lever-fill" style="--w:${v}%"></span>`;
  return `<div class="lever" role="group" aria-label="${esc(name)}: ${Math.round(value)} of 100">
    <span class="lever-name">${esc(name)}<small>${esc(sub)}</small></span>
    <span class="lever-track">${band}${mark}</span>
    <span class="lever-val">${isNum(value) ? Math.round(value) : '–'}</span></div>`;
}

export function renderDashboard(root, S, A, model) {
  const ht = headlineType(A, model);
  const ti = TYPE_INFO[ht.key];
  const L = A.levers;
  const allChallenge = A.blocks.flatMap((b) => b.items || []);
  const acc = allChallenge.length ? allChallenge.filter((t) => t.correct).length / allChallenge.length : NaN;
  const zoneText = { under: 'below the optimal band', optimal: 'inside the optimal band', over: 'above the optimal band' }[A.zone];

  /* ---------- headline ---------- */
  const hero = el('section', 'card r-hero-card');
  hero.innerHTML = `
    <div class="r-hero">
      <div>
        <p class="eyebrow">Your results · ${esc(new Date(S.meta.completedAt || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}</p>
        <h1>Your Stretch–Stakes profile</h1>
        <p class="type-short">${esc(ti.short)}</p>
        <p class="type-name">${esc(ti.name)}</p>
        <p>${esc(ti.blurb)}</p>
        <p class="type-src">${ht.source === 'model' ? `Most likely of six types according to the simulation-trained model (${pct(ht.prob)}). See the breakdown below.` : 'Based on your Stretch and Stakes indices (the simulation model was not available).'}</p>
      </div>
      <div>
        <div class="levers">
          ${leverRow('Stretch', 'aim vs skill', L.stretch, { band: [45, 65], dot: true })}
          ${leverRow('Stakes', 'self-worth on the line', L.stakes)}
          ${leverRow('Shots', 'attempts, persistence', L.shots)}
          ${leverRow('Speed', 'learning, seeking stretch', L.speed)}
          ${leverRow('Calibration', 'prediction accuracy', L.calibration)}
        </div>
        <p class="small muted" style="margin-top:12px">All five on a 0–100 scale. Your Stretch (${Math.round(L.stretch)}) is ${zoneText} (45–65, dashed).</p>
      </div>
    </div>
    <div class="stat-row">
      <div class="stat"><div class="stat-v">${S.challenge?.totalPoints ?? '–'}</div><div class="stat-k">Challenge points</div></div>
      <div class="stat"><div class="stat-v">${pct(A.efficiency)}</div><div class="stat-k">of the points your skill could expect</div></div>
      <div class="stat"><div class="stat-v">${pct(acc)}</div><div class="stat-k">Challenge items correct</div></div>
    </div>
    <p class="caveat">This is a research instrument, not a diagnosis. Estimates come from one session and, where marked, from a model trained on simulated agents. Treat them as a starting point for reflection.</p>`;
  root.appendChild(hero);

  const grid = el('div', 'r-grid');
  root.appendChild(grid);

  /* ---------- Your curve ---------- */
  const envType = S.goal?.envType || 'steady';
  const envLabel = (ENV_NAMES[envType] || envType).toLowerCase();
  const userD = model?.userDelta ?? A.features.f_stretch_mean;
  if (model?.curve?.length) {
    const star = model.deltaStar;
    const rel = isNum(star) ? (Math.abs(userD - star) < 0.25 ? 'close to it' : userD < star ? `${fmt(star - userD)} below it` : `${fmt(userD - star)} above it`) : '';
    const body = panel(grid, {
      title: 'Your curve',
      span2: true,
      id: 'p-curve',
      takeaway: isNum(star) ? `For a goal like yours (${envLabel}), the best Stretch is about ${signed(star)}. You are at ${signed(userD)}, ${rel}.` : `Your Stretch is ${signed(userD)}.`,
      what: `Simulated achievement at each level of Stretch for an agent with your Stakes (S ≈ ${fmt(model.Sest)}) and your goal’s luck (s = ${fmt(S.goal?.s, 1)}). 1.0 is a calibrated person with low stakes in the same environment. Stretch is how far belief sits above skill. A theory illustration from simulated agents, not an individual prediction.`,
    });
    CH.curveChart(body, { curve: model.curve, user: userD, star, zones: ZONES, envLabel });
    CH.tableView(body, ['Stretch Δ', 'Relative achievement'], model.curve.filter((_, i) => i % 5 === 0).map((p) => [p.d.toFixed(2), p.y.toFixed(3)]));
  } else {
    const body = panel(grid, {
      title: 'Your Stretch',
      span2: true,
      id: 'p-curve',
      takeaway: `Your belief stretch is ${signed(userD)}: ${zoneText}.`,
      what: 'The achievement curve for your goal environment needs the simulation model, which did not load. Your position on the Stretch scale is shown instead.',
    });
    CH.stretchStrip(body, { user: userD, zones: ZONES });
  }

  /* ---------- skill vs choice ---------- */
  {
    const rows = DOMAINS.map((d) => ({
      name: DOMAIN_INFO[d].name, K: A.K[d], sd: A.Ksd[d], opt: A.optimal[d],
      choices: A.blocks.filter((b) => b.domain === d && !b.spike).map((b) => ({ level: b.chosen, label: b.bonus ? `B${b.bonusIndex || ''}` : b.n, correct: b.correct })),
    }));
    const gaps = A.blocks.filter((b) => !b.spike).map((b) => b.chosen - b.K);
    const mg = mean(gaps);
    const body = panel(grid, {
      title: 'Skill vs choice',
      id: 'p-skill',
      takeaway: isNum(mg) ? `You chose on average ${fmt(Math.abs(mg), 1)} levels ${mg >= 0 ? 'above' : 'below'} your measured skill.` : 'No choices recorded.',
      what: 'Measured skill comes from the adaptive skill games (level with about a 50% chance of success). Spike block excluded.',
    });
    CH.skillChoiceChart(body, rows);
    CH.tableView(body, ['Game', 'Skill K', 'SD', 'Best-paying level', 'Levels chosen'], rows.map((r) => [r.name, fmt(r.K), fmt(r.sd), r.opt, r.choices.map((c) => c.level).join(', ')]));
  }

  /* ---------- flow map ---------- */
  {
    const fl = A.flow;
    const pts = A.blocks.map((b) => ({ x: b.Ppresented, y: b.absorption, label: b.bonus ? `B${b.bonusIndex || ''}` : b.n }));
    const best = fl.bins.filter((b) => b.n).sort((a, b) => b.mean - a.mean)[0];
    const body = panel(grid, {
      title: 'Flow map',
      id: 'p-flow',
      takeaway: fl.flat ? 'Your absorption ratings hardly changed from block to block, so there is no flow peak to map.' : isNum(fl.peak) ? `You were most absorbed when your chance of success was about ${pct(fl.peak)}.` : best ? `No clear peak; absorption was highest at ${best.label} chance of success.` : 'Not enough blocks to map flow.',
      what: 'Each dot is a block. The theory expects flow where success is likely but not certain.',
    });
    CH.flowChart(body, { points: pts, fit: fl.fit, peak: fl.peak });
    CH.tableView(body, ['Chance of success', 'Blocks', 'Mean absorption'], fl.bins.map((b) => [b.label, b.n, fmt(b.mean, 1)]));
  }

  /* ---------- block timeline ---------- */
  {
    const bl = A.blocks.map((b) => ({ ...b, label: b.bonus ? `B${b.bonusIndex || ''}` : String(b.n), domainName: DOMAIN_INFO[b.domain].name }));
    const reactUp = A.features.f_threat_react;
    const body = panel(grid, {
      title: 'Block by block',
      span2: true,
      id: 'p-timeline',
      takeaway: `Your predictions missed by ${fmt(A.features.f_pe_abs * 4, 1)} items per block on average, and your worry ${reactUp > 0.5 ? 'rose clearly' : reactUp > 0 ? 'rose slightly' : 'did not rise'} after disappointing blocks.`,
      what: 'Top: the level you chose against your measured skill in that game. Middle: predicted and actual correct answers. Bottom: your ratings after each block.',
    });
    CH.timelineChart(body, bl);
    CH.tableView(body, ['Block', 'Game', 'Chosen', 'Played', 'Skill', 'Predicted', 'Revised', 'Correct', 'Stretch Δ', 'Absorption', 'Worry', 'Mattered'],
      bl.map((b) => [b.label, b.domainName, b.chosen, b.presented, fmt(b.K, 1), b.predicted, b.spike ? b.predictedRevised : '', b.correct, fmt(b.delta), b.absorption, b.threat, b.stateStakes]));
  }

  /* ---------- imagery effects ---------- */
  {
    const im = S.imagery || {}, B = S.bps || {};
    const condName = { outcome: 'result-focused', process: 'step-focused', control: 'neutral (route)' }[im.condition] || im.condition;
    const dE = im.post?.energy - im.pre?.energy;
    const dG = B.post?.goalExpectancy - B.pre?.goalExpectancy;
    const body = panel(grid, {
      title: 'Imagery effects',
      id: 'p-imagery',
      takeaway: `After ${condName} imagery your energy changed by ${isNum(dE) ? signed(dE, 0) : '–'}; after the Best Possible Self, your goal likelihood changed by ${isNum(dG) ? signed(dG, 0) : '–'} points.`,
      what: `You were randomly assigned the ${condName} script. Blue is before, orange after.`,
    });
    CH.legend(body, [{ label: 'Before', color: CH.BLUE, kind: 'dot' }, { label: 'After', color: CH.ORANGE, kind: 'dot' }]);
    CH.dumbbellChart(body, {
      title: 'Feelings (1–7)', min: 1, max: 7, ticks: [1, 4, 7], rows: [
        { label: 'Energy · imagery', pre: im.pre?.energy, post: im.post?.energy },
        { label: 'Calm · imagery', pre: im.pre?.calm, post: im.post?.calm },
        { label: 'Energy · BPS', pre: B.pre?.energy, post: B.post?.energy },
      ],
    });
    CH.dumbbellChart(body, {
      title: 'Expectations (0–100)', min: 0, max: 100, ticks: [0, 50, 100], rows: [
        { label: 'Expected rank', pre: im.pre?.expectPct, post: im.post?.expectPct },
        { label: 'Goal likelihood', pre: B.pre?.goalExpectancy, post: B.post?.goalExpectancy },
      ],
    });
    CH.tableView(body, ['Measure', 'Before', 'After'], [
      ['Energy (imagery)', im.pre?.energy, im.post?.energy], ['Calm (imagery)', im.pre?.calm, im.post?.calm], ['Expected rank (imagery)', im.pre?.expectPct, im.post?.expectPct],
      ['Energy (BPS)', B.pre?.energy, B.post?.energy], ['Goal likelihood (BPS)', B.pre?.goalExpectancy, B.post?.goalExpectancy],
      ['Felt already achieved (imagery)', '', im.post?.feltAchieved], ['Vividness (imagery)', '', im.post?.vividness],
    ]);
  }

  /* ---------- Big Five ---------- */
  {
    const ip = S.profile?.scores?.ipip || {};
    const rows = Object.entries(IPIP_TRAITS).map(([k, name]) => ({ label: name, value: ip[k], unit: 'mean of 4 items, 1–5' }));
    const valid = rows.filter((r) => isNum(r.value)).sort((a, b) => b.value - a.value);
    const top = valid[0];
    const tied = top ? valid.filter((r) => Math.abs(r.value - top.value) < 1e-9).map((r) => r.label.toLowerCase()) : [];
    const listText = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
    const body = panel(grid, {
      title: 'Big Five sketch',
      id: 'p-big5',
      takeaway: !top ? '' : tied.length > 1
        ? `Your highest traits are ${listText(tied)} (each ${fmt(top.value, 1)} of 5).`
        : `Your highest trait is ${top.label.toLowerCase()} (${fmt(top.value, 1)} of 5).`,
      what: 'Mini-IPIP, 4 items per trait. A broad sketch, not a full assessment. Dashed line marks the scale midpoint.',
    });
    CH.barChart(body, { rows, min: 1, max: 5, ticks: [1, 2, 3, 4, 5], fmt: (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)), ref: { value: 3 }, labelW: 165 });
    CH.tableView(body, ['Trait', 'Score (1–5)'], rows.map((r) => [r.label, fmt(r.value, 2)]));
  }

  /* ---------- self-esteem x contingency ---------- */
  {
    const rses = S.profile?.scores?.rses;
    const st = L.stakes;
    const q = rses >= 25 ? (st >= 50 ? 'Fragile high' : 'Secure') : (st >= 50 ? 'Vulnerable' : 'Low but steady');
    const desc = { Secure: 'you think well of yourself and that view does not hinge on results', 'Fragile high': 'you think well of yourself, but that view leans on how things go', Vulnerable: 'your self-regard is lower and moves with results', 'Low but steady': 'your self-regard is lower but does not swing much with results' }[q];
    const body = panel(grid, {
      title: 'Self-esteem × contingency',
      id: 'p-quadrant',
      takeaway: isNum(rses) ? `${q}: ${desc}.` : 'Self-esteem was not measured.',
      what: 'Secure self-esteem is high and not contingent on outcomes; fragile self-esteem is high but contingent (Kernis, 2003).',
    });
    if (isNum(rses)) {
      CH.quadrantChart(body, { x: rses, y: st, labels: { tl: 'Vulnerable', tr: 'Fragile high', bl: 'Low but steady', br: 'Secure' } });
      CH.tableView(body, ['Measure', 'Value'], [['Rosenberg self-esteem (10–40)', rses], ['Stakes index (0–100)', Math.round(st)], ['Quadrant', q]]);
    }
  }

  /* ---------- SBI types ---------- */
  if (model?.result?.types) {
    const r = model.result;
    const rows = TYPE_KEYS.map((k) => ({ label: TYPE_INFO[k].name, value: r.types[k], unit: TYPE_INFO[k].short }));
    const hi = TYPE_KEYS.indexOf(ht.key);
    const body = panel(grid, {
      title: 'Model estimate',
      id: 'p-sbi',
      takeaway: `Most likely: ${TYPE_INFO[ht.key].name} (${pct(ht.prob)}).`,
      what: r.note || 'Estimated by a neural network trained on simulated agents; not yet validated on human data.',
    });
    CH.barChart(body, { rows, min: 0, max: 1, ticks: [0, 0.5, 1], fmt: (v) => Math.round(v * 100) + '%', labelW: 175, highlight: hi });
    const est = el('div', 'sbi-est');
    const iv = (o) => (o && isNum(o.mean) ? `${fmt(o.mean)} <span class="muted small">(${fmt(o.lo)} to ${fmt(o.hi)})</span>` : '–');
    est.innerHTML = `<div class="stat"><div class="stat-k">Stretch Δ</div><div class="stat-v">${iv(r.delta)}</div></div>
      <div class="stat"><div class="stat-k">Stakes S (0–1)</div><div class="stat-v">${iv(r.S)}</div></div>
      <div class="stat"><div class="stat-k">Aim q (target success rate)</div><div class="stat-v">${iv(r.q)}</div></div>
      <div class="stat"><div class="stat-k">Good-news bias a${r.identifiable?.a === false ? ' · theory-implied, not measured' : ''}</div><div class="stat-v">${iv(r.a)}</div></div>`;
    body.appendChild(est);
    CH.tableView(body, ['Type', 'Probability'], rows.map((x) => [x.label, pct(x.value)]));
  }

  /* ---------- say-do gaps ---------- */
  {
    const flagged = A.gaps.filter((g) => g.flagged).length;
    const body = panel(grid, {
      title: 'Say–do gaps',
      span2: true,
      id: 'p-gaps',
      takeaway: flagged ? `${flagged} place${flagged === 1 ? '' : 's'} where what you said and what you did point in different directions.` : 'What you said about yourself broadly matched what you did.',
      what: 'Each line compares a questionnaire answer (said) with behaviour in the games (did), both on a 0–1 scale.',
    });
    CH.legend(body, [{ label: 'Said', color: CH.BLUE, kind: 'dot' }, { label: 'Did', color: CH.ORANGE, kind: 'dot' }]);
    const list = el('div', 'gaps');
    A.gaps.forEach((g) => {
      const it = el('div', 'gap' + (g.flagged ? ' flag' : ''));
      const sv = Math.max(0, Math.min(1, g.say)) * 100, dv = Math.max(0, Math.min(1, g.do)) * 100;
      it.innerHTML = `<span class="gap-ic" aria-hidden="true">${g.flagged ? '!' : '✓'}</span>
        <div><h3>${esc(g.title)}</h3><p>${esc(g.statement)}</p>
        <div class="gap-bar" aria-hidden="true"><span>0–1</span><span class="gap-track"><b style="left:${sv}%;background:${CH.BLUE}" title="Said ${fmt(g.say)}"></b><b style="left:${dv}%;background:${CH.ORANGE}" title="Did ${fmt(g.do)}"></b></span></div></div>`;
      list.appendChild(it);
    });
    body.appendChild(list);
    CH.tableView(body, ['Area', 'Said (0–1)', 'Did (0–1)', 'Flagged'], A.gaps.map((g) => [g.title, fmt(g.say), fmt(g.do), g.flagged ? 'yes' : 'no']));
  }
}

/** Plain-text version of the report for "copy report text". */
export function plainTextReport(S, A, model, teardown) {
  const ht = headlineType(A, model);
  const L = A.levers;
  const lines = [
    'STRETCH–STAKES ASSESSMENT — PERSONAL REPORT',
    `Date: ${new Date(S.meta.completedAt || Date.now()).toLocaleDateString('en-GB')}`,
    `Goal: ${S.goal?.text || ''} (${S.goal?.category || ''}, ${S.goal?.horizon || ''})`,
    '',
    `Type: ${TYPE_INFO[ht.key].name} — ${TYPE_INFO[ht.key].short}${ht.prob ? ` (model probability ${pct(ht.prob)})` : ' (rule-based)'}`,
    `Levers (0–100): Stretch ${Math.round(L.stretch)} · Stakes ${Math.round(L.stakes)} · Shots ${Math.round(L.shots)} · Speed ${Math.round(L.speed)} · Calibration ${Math.round(L.calibration)}`,
    `Skill (K ± SD): ${DOMAINS.map((d) => `${DOMAIN_INFO[d].name} ${fmt(A.K[d], 1)} ± ${fmt(A.Ksd[d], 1)}`).join('; ')}`,
    `Challenge points: ${S.challenge?.totalPoints ?? '–'}; points efficiency ${pct(A.efficiency)}; bonus blocks ${A.features.f_bonus}`,
    model?.deltaStar != null ? `Best Stretch for your goal environment (Δ*): ${signed(model.deltaStar)}; yours: ${signed(model.userDelta)}` : `Belief stretch: ${signed(A.features.f_stretch_mean)}`,
    isNum(A.flow.peak) ? `Flow peak at ${pct(A.flow.peak)} chance of success` : 'No clear flow peak',
    '',
    'Say–do gaps:',
    ...A.gaps.map((g) => `- ${g.title}${g.flagged ? ' (flagged)' : ''}: ${g.statement}`),
    '',
  ];
  if (teardown) lines.push('AI TEARDOWN (Claude)', '', teardown.trim(), '');
  lines.push('Not a diagnostic or clinical tool. Single-session estimates; model estimates are trained on simulated agents.');
  lines.push(CITATION_TEXT);
  return lines.join('\n');
}

export const CITATION_TEXT = 'Khilji, R., & Muhamed, Y. (2026). Stretch and stakes: A computational catastrophe theory of self-belief, flow, and achievement across domains [Manuscript in preparation].';
