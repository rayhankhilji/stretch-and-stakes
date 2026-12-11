// Module 3: skill calibration. Three games, each: intro, 2 practice items, 12 adaptive trials (QUEST-style).
import { mount, info } from '../ui.js';
import { esc } from '../util.js';
import * as Q from '../adaptive.js';
import { TASKS, runTrial } from '../tasks/index.js';
import { DOMAIN_INFO } from '../items.js';

export const ORDER = ['N', 'M', 'P'];
export const N_PRACTICE = 2;
export const N_MAIN = 12;
const PRACTICE_LEVELS = [2, 3];

const INTRO = {
  N: { lead: 'Solve each sum in your head and type the answer. Some answers are negative.', rules: ['15 seconds per problem', 'The difficulty adapts to you', 'No calculator, pen or paper'] },
  M: { lead: 'Tiles on a 4 × 4 grid light up one at a time. Then tap them in the same order.', rules: ['The sequence gets longer as you go', 'Order matters: the first tile first', 'You have a few seconds after the sequence ends'] },
  P: { lead: 'Each row of numbers follows a rule. Type the number that comes next.', rules: ['20 seconds per series', 'Rules range from simple steps to two series woven together', 'Whole numbers only'] },
};

export function domainState(S, d) {
  S.calibration.domains[d] ||= { stage: 'intro', practice: [], trials: [], K: null, Ksd: null, rapidNoteShown: false, levels: [] };
  return S.calibration.domains[d];
}

export function finalise(ds) {
  const post = Q.posteriorFrom(ds.trials);
  const st = Q.stats(post);
  ds.K = st.mean;
  ds.Ksd = st.sd;
  ds.nRapid = ds.trials.filter((t) => t.rapid).length;
  ds.nCorrect = ds.trials.filter((t) => t.correct).length;
}

export async function run(ctx) {
  const S = ctx.session;
  for (let di = 0; di < ORDER.length; di++) {
    const d = ORDER[di];
    const ds = domainState(S, d);
    const info_ = DOMAIN_INFO[d];
    const frac = (x) => ctx.progress((di + x) / ORDER.length);
    if (ds.stage === 'done') continue;

    if (ds.stage === 'intro') {
      frac(0);
      await info({
        eyebrow: `Skill games · ${di + 1} of 3`,
        title: info_.name,
        cls: 'game-intro',
        html: `<p class="lead">${esc(INTRO[d].lead)}</p>
          <div class="demo-frame">${TASKS[d].exampleHTML()}</div>
          <ul class="rules">${INTRO[d].rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
          <p class="muted">First, two practice rounds with feedback.</p>`,
        button: 'Start practice',
      });
      ds.stage = 'practice';
      ctx.save();
    }

    if (ds.stage === 'practice') {
      const v = mount(`<p class="eyebrow">${esc(info_.name)} · Practice</p><div class="trial-head"><span class="th-l">Practice</span><span class="th-r" id="th-r"></span></div><div class="trial-host"></div><p class="feedback" aria-live="assertive"></p>`, { cls: 'game-card' });
      const host = v.el.querySelector('.trial-host'), fb = v.el.querySelector('.feedback'), thr = v.el.querySelector('#th-r');
      for (let i = ds.practice.length; i < N_PRACTICE; i++) {
        thr.textContent = `${i + 1} of ${N_PRACTICE}`;
        fb.textContent = ''; fb.className = 'feedback';
        const { rec, wrap } = await runTrial(host, { domain: d, level: PRACTICE_LEVELS[i], phase: 'practice', key: `cal:${d}:prac:${i}`, ctx, view: v });
        ds.practice.push(rec);
        ctx.save();
        wrap.classList.add(rec.correct ? 'was-right' : 'was-wrong');
        const ans = d === 'M' ? 'the highlighted order' : String(rec.answer).replace('-', '−');
        fb.className = 'feedback ' + (rec.correct ? 'good' : 'bad');
        fb.textContent = rec.correct ? 'Correct. Nicely done.' : rec.timedOut ? `Time ran out. The answer was ${ans}.` : `Not quite: the answer was ${ans}.`;
        if (d === 'M' && !rec.correct) wrap.querySelectorAll('.m-tile').forEach((t) => { const k = rec.answer.split('-').indexOf(t.dataset.i); if (k >= 0) { t.classList.add('reveal'); t.textContent = k + 1; } });
        await v.sleep(ctx.params.turbo ? 150 : 1700);
      }
      ds.stage = 'main';
      ctx.save();
      await info({
        eyebrow: `${info_.name}`,
        title: 'Now for real',
        html: `<p>${N_MAIN} rounds. The difficulty adjusts to you, so expect some to feel hard: that is how we find your level. No feedback until your report.</p><p class="muted">Accuracy matters more than speed. Take each one seriously.</p>`,
        button: 'Begin',
      });
    }

    if (ds.stage === 'main') {
      const v = mount(`<p class="eyebrow">${esc(info_.name)}</p><div class="trial-head"><span class="th-l">Round <b id="th-n"></b> of ${N_MAIN}</span><span class="th-r" id="th-lv"></span></div><div class="trial-host"></div><p class="note" aria-live="polite"></p>`, { cls: 'game-card' });
      const host = v.el.querySelector('.trial-host'), note = v.el.querySelector('.note');
      for (let i = ds.trials.length; i < N_MAIN; i++) {
        frac((i / N_MAIN) * 0.95 + 0.05);
        const post = Q.posteriorFrom(ds.trials);
        const level = Q.nextLevel(post);
        v.el.querySelector('#th-n').textContent = String(i + 1);
        v.el.querySelector('#th-lv').textContent = `Level ${level}`;
        const { rec } = await runTrial(host, { domain: d, level, phase: 'calibration', key: `cal:${d}:main:${i}`, ctx, view: v });
        const st = Q.stats(post);
        rec.priorMean = +st.mean.toFixed(4);
        rec.priorSd = +st.sd.toFixed(4);
        ds.trials.push(rec);
        ds.levels.push(level);
        ctx.save();
        if (!ds.rapidNoteShown && ds.trials.filter((t) => t.rapid).length >= 3) {
          ds.rapidNoteShown = true;
          ctx.save();
          note.textContent = 'Take your time: accuracy matters more than speed here.';
          note.classList.add('show');
          await v.sleep(ctx.params.turbo ? 200 : 2200);
          note.classList.remove('show');
        }
        await v.sleep(ctx.params.turbo ? 40 : 350);
      }
      finalise(ds);
      ds.stage = 'done';
      ctx.save();
      if (di < ORDER.length - 1) {
        await info({ eyebrow: 'Skill games', title: `${info_.name}: done`, html: `<p>${di === 0 ? 'One down, two to go.' : 'Two down, one to go.'} Next: <strong>${esc(DOMAIN_INFO[ORDER[di + 1]].name)}</strong>.</p>`, button: 'Next game', cls: 'between' });
      }
    }
  }
  ctx.progress(1);
  await info({
    eyebrow: 'Skill games',
    title: 'All three games done',
    html: '<p>We now have a careful estimate of your level in each game. You will see it in your report, next to the choices you make in the Challenge Round.</p><p>First, a short imagery exercise.</p>',
    button: 'Continue',
  });
}
