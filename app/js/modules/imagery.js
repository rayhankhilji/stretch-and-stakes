// Module 4: imagery manipulation (outcome / process / control) with pre/post ratings and interrogation.
import { form, mount } from '../ui.js';
import { esc, nowIso, ordinal } from '../util.js';
import { IMAGERY_SCRIPTS } from '../items.js';
import { CONDITIONS } from '../state.js';

const A7 = (lo, hi) => [lo, '', hi];

export async function run(ctx) {
  const S = ctx.session;
  if (!S.imagery) {
    const forced = ctx.params.condition || S.meta.conditionForced;
    S.imagery = forced
      ? { condition: forced, assignment: 'url_override' }
      : { condition: ctx.rng('condition').pick(CONDITIONS), assignment: 'random' };
    S.imagery.stage = 'pre';
    ctx.save();
  }
  const im = S.imagery;
  const script = IMAGERY_SCRIPTS[im.condition];

  if (im.stage === 'pre') {
    ctx.progress(0.05);
    im.pre = await form({
      eyebrow: 'Imagery · Before',
      title: 'How are you right now?',
      leadHTML: '<p>Three quick check-ins before a short guided exercise.</p>',
      fields: [
        { id: 'energy', type: 'scale', n: 7, label: 'How energised do you feel right now?', anchors: A7('Not at all', 'Extremely') },
        { id: 'calm', type: 'scale', n: 7, label: 'How calm do you feel right now?', anchors: A7('Not at all', 'Extremely') },
        { id: 'expectPct', type: 'slider', min: 0, max: 100, label: 'Compared with other people, how well do you expect to do in the Challenge Round?', anchors: ['Bottom', 'Average', 'Top'], format: ordinal },
      ],
    });
    im.stage = 'script';
    ctx.save();
  }

  if (im.stage === 'script') {
    ctx.progress(0.25);
    const durMs = ctx.params.fast ? 3000 : 90000;
    await new Promise((resolve) => {
      const v = mount(`
        <p class="eyebrow">Imagery · ${Math.round(durMs / 1000)} seconds</p>
        <h1>${esc(script.title)}</h1>
        <div class="breath" aria-hidden="true"><div class="breath-ring"></div><div class="breath-core"><span class="breath-word">Breathe in</span></div></div>
        <div class="script" aria-live="polite">${script.paras.map((p, i) => `<p class="script-line" data-i="${i}">${esc(p)}</p>`).join('')}</div>
        <div class="imagery-clock"><span id="clock"></span></div>
        <div class="actions center"><button class="btn primary" id="go" disabled>Keep imagining…</button></div>`, { cls: 'imagery-card' });
      im.script = { startedAt: nowIso(), plannedMs: durMs };
      ctx.save();
      const t0 = performance.now();
      const lines = [...v.el.querySelectorAll('.script-line')];
      const clock = v.el.querySelector('#clock'), btn = v.el.querySelector('#go'), word = v.el.querySelector('.breath-word');
      const per = durMs / lines.length;
      let finished = false;
      const tick = () => {
        const el = performance.now() - t0;
        const rem = Math.max(0, Math.ceil((durMs - el) / 1000));
        clock.textContent = `${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}`;
        lines.forEach((l, i) => l.classList.toggle('shown', el >= i * per * 0.85));
        word.textContent = Math.floor(el / 4000) % 2 === 0 ? 'Breathe in' : 'Breathe out';
        if (!finished && el >= durMs) {
          finished = true;
          btn.disabled = false;
          btn.textContent = 'Continue';
          im.script.endedAt = nowIso();
          im.script.durationMs = Math.round(el);
          ctx.save();
          btn.focus();
        }
      };
      tick();
      v.interval(tick, 250);
      v.on(btn, 'click', () => { if (!btn.disabled) resolve(); });
      v.keys((e) => { if (e.key === 'Enter' && !btn.disabled) resolve(); });
    });
    im.stage = 'post1';
    ctx.save();
  }

  if (im.stage === 'post1') {
    ctx.progress(0.55);
    const a = await form({
      eyebrow: 'Imagery · Afterwards (1 of 2)',
      title: 'What was that like?',
      fields: [
        { id: 'vividness', type: 'scale', n: 7, label: 'How vivid was what you imagined?', anchors: A7('Not at all', 'Extremely vivid') },
        { id: 'perspective', type: 'choice', layout: 'row', label: 'Did you see it…', options: [{ value: 'own_eyes', label: 'Through my own eyes' }, { value: 'observer', label: 'As an observer' }, { value: 'mixed', label: 'Mixed' }] },
        { id: 'focus', type: 'scale', n: 7, label: 'What did your imagining focus on?', anchors: ['Only the result', 'Both', 'Only the steps'] },
        { id: 'obstacles', type: 'choice', layout: 'row', label: 'Did you imagine any obstacles or problems?', options: [{ value: 'none', label: 'None' }, { value: 'briefly', label: 'Briefly' }, { value: 'in_detail', label: 'In detail' }] },
        { id: 'feltAchieved', type: 'scale', n: 7, label: 'While imagining, how much did it feel like you had already succeeded?', anchors: A7('Not at all', 'Completely') },
      ],
    });
    im.post = Object.assign(im.post || {}, a);
    im.stage = 'post2';
    ctx.save();
  }

  if (im.stage === 'post2') {
    ctx.progress(0.8);
    const b = await form({
      eyebrow: 'Imagery · Afterwards (2 of 2)',
      title: 'And now?',
      fields: [
        { id: 'energy', type: 'scale', n: 7, label: 'How energised do you feel right now?', anchors: A7('Not at all', 'Extremely') },
        { id: 'calm', type: 'scale', n: 7, label: 'How calm do you feel right now?', anchors: A7('Not at all', 'Extremely') },
        { id: 'mindWandering', type: 'scale', n: 7, label: 'How much did your mind wander during the exercise?', anchors: A7('Not at all', 'Constantly') },
        { id: 'expectPct', type: 'slider', min: 0, max: 100, label: 'Compared with other people, how well do you expect to do in the Challenge Round?', anchors: ['Bottom', 'Average', 'Top'], format: ordinal },
        { id: 'description', type: 'textarea', optional: true, max: 400, rows: 3, label: 'In a sentence or two, what did you picture?' },
      ],
    });
    im.post = Object.assign(im.post || {}, b);
    im.stage = 'done';
    ctx.save();
  }
  ctx.progress(1);
}
