// Module 5: Challenge Round. 9 blocks x 4 items (N, M, P rotation), spike at block 5, up to 3 bonus blocks.
import { mount, form } from '../ui.js';
import { esc, nowIso } from '../util.js';
import { runTrial, TASKS } from '../tasks/index.js';
import { DOMAIN_INFO } from '../items.js';

export const N_BLOCKS = 9;
export const ITEMS = 4;
export const SPIKE = 5;
export const SPIKE_INC = 3;
export const MAX_BONUS = 3;
const ROT = ['N', 'M', 'P'];
export const domainFor = (n) => ROT[(n - 1) % 3];

const A7 = (lo, hi) => [lo, '', hi];

function newBlock(n, bonusIndex = 0) {
  return { n, bonus: bonusIndex > 0, bonusIndex: bonusIndex || null, spike: !bonusIndex && n === SPIKE, domain: domainFor(n), stage: 'choose', trials: [], discarded: [], restarts: 0, ratings: {}, times: { start: nowIso() } };
}

function chipsHTML(C, cur) {
  const total = N_BLOCKS + C.blocks.filter((b) => b.bonus).length;
  let html = '';
  for (let n = 1; n <= Math.max(N_BLOCKS, total); n++) {
    const b = C.blocks.find((x) => x.n === n);
    const cls = ['chip', b?.stage === 'done' ? 'done' : '', n === cur ? 'cur' : '', n === SPIKE ? 'spike' : '', n > N_BLOCKS ? 'bonus' : ''].join(' ');
    html += `<span class="${cls}" title="Block ${n}">${n > N_BLOCKS ? 'B' : n}</span>`;
  }
  return `<div class="chips" aria-hidden="true">${html}</div>`;
}

function headHTML(C, b) {
  const di = DOMAIN_INFO[b.domain];
  return `<div class="round-head">
    <div><p class="eyebrow"><span class="hide-sm">Challenge Round · </span>${b.bonus ? `Bonus block ${b.bonusIndex}` : `Block ${b.n} of ${N_BLOCKS}`}</p>
    <p class="round-domain"><span class="dom-icon dom-${b.domain}">${esc(di.icon)}</span>${esc(di.name)}</p></div>
    <div class="score-pill" aria-label="Total points"><span class="sp-k">Points</span><span class="sp-v">${C.totalPoints}</span></div>
  </div>${chipsHTML(C, b.n)}`;
}

function ladder(ctx, C, b) {
  return new Promise((resolve) => {
    const ex = TASKS[b.domain].LEVEL_EXAMPLES;
    const v = mount(`${headHTML(C, b)}
      <h1 class="ladder-title">Pick your level</h1>
      <p class="ladder-sub">Each correct answer scores the level’s points. Four items per block.</p>
      <div class="ladder" role="radiogroup" aria-label="Difficulty level">
        ${Array.from({ length: 10 }, (_, i) => 10 - i).map((L) => `
          <button type="button" role="radio" aria-checked="false" class="rung" data-l="${L}" style="--l:${L}">
            <span class="r-lv">${L}</span>
            <span class="r-ex">${esc(ex[L - 1])}</span>
            <span class="r-bar"><span></span></span>
            <span class="r-pts">${L} ${L === 1 ? 'pt' : 'pts'}<span class="r-max"> · up to ${L * 4}</span></span>
          </button>`).join('')}
      </div>
      <div class="actions"><button class="btn primary" id="go" disabled>Choose a level</button></div>
      <p class="kb-tip hide-coarse">Keys <kbd>1</kbd>–<kbd>9</kbd>, <kbd>0</kbd> for 10, <kbd>↑</kbd><kbd>↓</kbd>, <kbd>Enter</kbd></p>`, { cls: 'game-card ladder-card', focus: '.ladder-title' });
    const t0 = performance.now();
    let sel = null;
    const go = v.el.querySelector('#go');
    const set = (L) => {
      sel = L;
      v.el.querySelectorAll('.rung').forEach((r) => { const on = +r.dataset.l === L; r.classList.toggle('on', on); r.setAttribute('aria-checked', on); });
      go.disabled = false;
      go.textContent = `Play level ${L} →`;
    };
    v.on(v.el.querySelector('.ladder'), 'click', (e) => { const r = e.target.closest('.rung'); if (r) set(+r.dataset.l); });
    const done = () => { if (sel) resolve({ level: sel, rtMs: Math.round(performance.now() - t0) }); };
    v.on(go, 'click', done);
    v.keys((e) => {
      if (/^[0-9]$/.test(e.key)) { set(e.key === '0' ? 10 : +e.key); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { set(Math.min(10, (sel || 0) + 1)); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { set(Math.max(1, (sel || 2) - 1)); e.preventDefault(); }
      else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { done(); e.preventDefault(); }
    });
  });
}

async function playItems(ctx, C, b) {
  const v = mount(`${headHTML(C, b)}
    <div class="trial-head"><span class="th-l">Item <b id="th-n"></b> of ${ITEMS}</span><span class="th-r">Level ${b.presented}${b.spike ? ' · <span class="spike-tag">Spike</span>' : ''}</span></div>
    <div class="item-dots" aria-hidden="true">${Array.from({ length: ITEMS }, () => '<span></span>').join('')}</div>
    <div class="trial-host"></div>`, { cls: 'game-card' });
  const host = v.el.querySelector('.trial-host');
  const dots = v.el.querySelectorAll('.item-dots span');
  for (let i = b.trials.length; i < ITEMS; i++) {
    v.el.querySelector('#th-n').textContent = String(i + 1);
    dots.forEach((d, k) => d.classList.toggle('done', k < i));
    dots[i].classList.add('cur');
    const { rec } = await runTrial(host, { domain: b.domain, level: b.presented, phase: b.bonus ? 'bonus' : 'challenge', key: `ch:${b.n}:${i}`, block: b.n, ctx, view: v });
    b.trials.push(rec);
    ctx.save();
    await v.sleep(ctx.params.turbo ? 40 : 380);
  }
}

function feedback(ctx, C, b, rapidNote) {
  return new Promise((resolve) => {
    const k = b.correct;
    const msg = k === 4 ? 'Clean sweep.' : k === 3 ? 'Strong block.' : k === 2 ? 'Half and half.' : k === 1 ? 'A tough one.' : 'That level bit back.';
    const v = mount(`${headHTML(C, b)}
      <div class="result">
        <div class="result-dots" aria-hidden="true">${Array.from({ length: ITEMS }, (_, i) => `<span class="${i < k ? 'hit' : 'miss'}" style="--i:${i}"></span>`).join('')}</div>
        <p class="result-score"><b>${k}</b>/${ITEMS} correct</p>
        <p class="result-points" aria-live="polite">+<span id="pts">0</span> points</p>
        <p class="result-msg">${esc(msg)} You predicted ${b.spike ? b.predictedRevised : b.predicted}.</p>
      </div>
      ${b.spike ? '<div class="banner calm"><strong>The spike is over.</strong> Every block from now on plays at exactly the level you choose.</div>' : ''}
      ${rapidNote ? '<div class="banner soft">Take your time: accuracy matters more than speed.</div>' : ''}
      <div class="actions"><button class="btn primary" id="go">Continue<span class="kbd-hint" aria-hidden="true">Enter ↵</span></button></div>`, { cls: 'game-card feedback-card' });
    const pts = v.el.querySelector('#pts');
    const target = b.points, t0 = performance.now(), dur = ctx.params.turbo ? 50 : 900;
    const step = () => { const f = Math.min(1, (performance.now() - t0) / dur); pts.textContent = Math.round(target * f); if (f < 1) v.raf(step); };
    v.raf(step);
    v.on(v.el.querySelector('#go'), 'click', resolve);
    v.keys((e) => { if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') resolve(); });
  });
}

function bonusOffer(ctx, C) {
  return new Promise((resolve) => {
    const played = C.blocks.filter((b) => b.bonus).length;
    const last = C.blocks[C.blocks.length - 1];
    const next = domainFor(last.n + 1);
    const v = mount(`
      <p class="eyebrow">Challenge Round</p>
      <h1>${played === 0 ? 'Nine blocks done.' : `Bonus block ${played} done.`} One more?</h1>
      <div class="score-big"><span class="sb-v">${C.totalPoints}</span><span class="sb-k">points so far</span></div>
      <p>You can play a bonus block of <strong>${esc(DOMAIN_INFO[next].name)}</strong>. Its points count towards your total. Or you can stop here and move on. ${MAX_BONUS - played} bonus block${MAX_BONUS - played === 1 ? '' : 's'} left.</p>
      <div class="actions two"><button class="btn" id="stop">Finish the round</button><button class="btn" id="play">Play a bonus block</button></div>`, { cls: 'bonus-card' });
    const t0 = performance.now();
    const done = (choice) => resolve({ choice, rtMs: Math.round(performance.now() - t0) });
    v.on(v.el.querySelector('#play'), 'click', () => done('play'));
    v.on(v.el.querySelector('#stop'), 'click', () => done('finish'));
  });
}

export async function run(ctx) {
  const S = ctx.session;
  const C = S.challenge;
  if (!C.introSeen) {
    await new Promise((resolve) => {
      const v = mount(`
        <p class="eyebrow">Challenge Round</p>
        <h1>Now you choose the challenge</h1>
        <p class="lead">Nine short blocks rotating through Numbers, Memory and Patterns. Before each block you pick a level from 1 to 10.</p>
        <ul class="rules">
          <li>Every correct answer scores the level’s points: level 7 is worth 7 per item.</li>
          <li>Before playing, predict how many of the 4 you will get right.</li>
          <li>After each block, a few quick ratings of how it felt.</li>
          <li>Somewhere along the way there may be a surprise.</li>
        </ul>
        <p class="muted">No per-item feedback; you will see your score after each block.</p>
        <div class="actions"><button class="btn primary" id="go">Start the round<span class="kbd-hint" aria-hidden="true">Enter ↵</span></button></div>`, { cls: 'game-intro' });
      v.on(v.el.querySelector('#go'), 'click', resolve);
      v.keys((e) => { if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') resolve(); });
    });
    C.introSeen = true;
    ctx.save();
  }

  while (!C.finished) {
    let b = C.blocks[C.blocks.length - 1];
    if (!b || b.stage === 'done') {
      const nDone = C.blocks.length;
      const bonusPlayed = C.blocks.filter((x) => x.bonus).length;
      if (nDone >= N_BLOCKS) {
        if (bonusPlayed >= MAX_BONUS) { C.finished = true; break; }
        const d = await bonusOffer(ctx, C);
        C.bonusDecisions.push({ afterBlock: nDone, choice: d.choice, rtMs: d.rtMs, at: nowIso() });
        if (d.choice === 'finish') { C.finished = true; ctx.save(); break; }
        b = newBlock(nDone + 1, bonusPlayed + 1);
      } else b = newBlock(nDone + 1);
      C.blocks.push(b);
      ctx.save();
    }
    ctx.progress(Math.min(0.98, (C.blocks.length - 1 + 0.5) / (N_BLOCKS + 1)));

    if (b.stage === 'items' && b.trials.length) {
      // Resumed mid-block: restart the block's items cleanly.
      b.discarded.push(...b.trials);
      b.trials = [];
      b.restarts++;
      ctx.save();
    }
    if (b.stage === 'choose') {
      const r = await ladder(ctx, C, b);
      b.chosen = r.level;
      b.times.chooseRtMs = r.rtMs;
      b.stage = 'predict';
      ctx.save();
    }
    if (b.stage === 'predict') {
      const t0 = performance.now();
      const p = await form({
        eyebrow: `Challenge Round · ${b.bonus ? 'Bonus' : `Block ${b.n}`} · ${DOMAIN_INFO[b.domain].name} level ${b.chosen}`,
        title: 'Your prediction',
        cls: 'game-card predict-card',
        fields: [
          { id: 'predicted', type: 'scale', min: 0, n: 5, label: `How many of the 4 items will you get right at level ${b.chosen}?`, anchors: ['None', '', 'All four'] },
          { id: 'confidence', type: 'slider', min: 0, max: 100, label: 'How confident are you in that prediction?', anchors: ['Pure guess', 'Fairly', 'Certain'], unit: '%' },
        ],
        submit: 'Lock it in',
      });
      b.predicted = p.predicted;
      b.confidence = p.confidence;
      b.times.predictRtMs = Math.round(performance.now() - t0);
      b.stage = b.spike ? 'spike' : 'items';
      b.presented = b.spike ? Math.min(10, b.chosen + SPIKE_INC) : b.chosen;
      ctx.save();
    }
    if (b.stage === 'spike') {
      const X = b.presented;
      const text = X - b.chosen === SPIKE_INC
        ? `This block plays 3 levels harder than you chose (level ${X}).`
        : `This block plays harder than you chose: level ${X}, the top of the ladder.`;
      const p = await form({
        eyebrow: `Challenge Round · Block ${b.n}`,
        title: 'Challenge Spike!',
        titleCls: 'spike-title',
        cls: 'game-card spike-card',
        leadHTML: `<div class="spike-burst" aria-hidden="true"><span>+${X - b.chosen}</span></div><p class="spike-text">${esc(text)}</p><p class="muted">Points per correct answer are ${X} this block.</p>`,
        fields: [{ id: 'predictedRevised', type: 'scale', min: 0, n: 5, label: `Knowing that, how many of the 4 will you get right at level ${X}?`, anchors: ['None', '', 'All four'] }],
        submit: 'Bring it on',
      });
      b.predictedRevised = p.predictedRevised;
      b.stage = 'items';
      ctx.save();
    }
    if (b.stage === 'items') {
      await playItems(ctx, C, b);
      b.correct = b.trials.filter((t) => t.correct).length;
      b.points = b.correct * b.presented;
      C.totalPoints += b.points;
      b.runningTotal = C.totalPoints;
      b.stage = 'feedback';
      ctx.save();
    }
    if (b.stage === 'feedback') {
      const all = C.blocks.flatMap((x) => x.trials).filter((t) => t.domain === b.domain);
      C.rapidNoteShown ||= {};
      const showNote = !C.rapidNoteShown[b.domain] && all.filter((t) => t.rapid).length >= 3;
      if (showNote) { C.rapidNoteShown[b.domain] = true; ctx.save(); }
      await feedback(ctx, C, b, showNote);
      b.stage = 'rate';
      ctx.save();
    }
    if (b.stage === 'rate') {
      const t0 = performance.now();
      b.ratings = await form({
        eyebrow: `Challenge Round · ${b.bonus ? 'Bonus' : `Block ${b.n}`} · How was that?`,
        title: 'Four quick ratings',
        cls: 'game-card ratings-card',
        fields: [
          { id: 'absorption', type: 'scale', n: 7, label: 'How absorbed were you?', anchors: A7('Not at all', 'Completely') },
          { id: 'challengeSkill', type: 'scale', n: 7, label: 'The level was…', anchors: ['Far too easy', 'Just right', 'Far too hard'] },
          { id: 'threat', type: 'scale', n: 7, label: 'How much were you worried about how you were doing?', anchors: A7('Not at all', 'Very much') },
          { id: 'stateStakes', type: 'scale', n: 7, label: 'How much did this result matter to how you feel about yourself?', anchors: A7('Not at all', 'Very much') },
        ],
        submit: b.n < N_BLOCKS ? 'Next block' : 'Continue',
      });
      b.times.rateRtMs = Math.round(performance.now() - t0);
      b.times.end = nowIso();
      b.stage = 'done';
      ctx.save();
    }
  }
  C.finished = true;
  ctx.save();
  ctx.progress(1);
}
