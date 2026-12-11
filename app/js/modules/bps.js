// Module 6: Best Possible Self (King, 2001) + mental contrasting (WOOP) + AI probe questions.
import { form, mount } from '../ui.js';
import { esc, nowIso } from '../util.js';
import { horizonPhrase, PROBE_FALLBACK } from '../items.js';
import * as api from '../api.js';

const A7 = (lo, hi) => [lo, '', hi];

export async function run(ctx) {
  const S = ctx.session;
  S.bps ||= { stage: 'pre' };
  const B = S.bps;
  const goalText = S.goal?.text || 'your goal';
  const hz = horizonPhrase(S.goal?.horizon);

  if (B.stage === 'pre') {
    ctx.progress(0.05);
    B.pre = await form({
      eyebrow: 'Best Possible Self · Before',
      title: 'Back to your goal',
      leadHTML: `<p class="goal-quote">“${esc(goalText)}”</p>`,
      fields: [
        { id: 'energy', type: 'scale', n: 7, label: 'How energised do you feel right now?', anchors: A7('Not at all', 'Extremely') },
        { id: 'goalExpectancy', type: 'slider', min: 0, max: 100, label: 'How likely is it that you achieve your main goal?', anchors: ['Not at all', '50 : 50', 'Certain'], unit: '%' },
      ],
    });
    B.stage = 'write';
    ctx.save();
  }

  if (B.stage === 'write') {
    ctx.progress(0.2);
    const minMs = ctx.params.fast ? 3000 : 120000;
    await new Promise((resolve) => {
      const v = mount(`
        <p class="eyebrow">Best Possible Self · Writing</p>
        <h1>Your best possible self</h1>
        <p class="prompt">Imagine your life ${esc(hz)} from now. Everything has gone as well as it possibly could, and you achieved: <strong>${esc(goalText)}</strong>. Write what you see, in the present tense, as vividly as you can.</p>
        <div class="field field-text"><label class="sr-only" for="bps-text">Your writing</label>
          <textarea id="bps-text" rows="9" maxlength="4000" placeholder="It is ${esc(hz)} from now. I…"></textarea>
          <div class="write-meta"><span class="wm-words"><b id="wc">0</b> words</span><span class="wm-time"><span class="ring-timer" aria-hidden="true"><svg viewBox="0 0 36 36"><circle class="rt-bg" cx="18" cy="18" r="15"/><circle class="rt-fg" cx="18" cy="18" r="15"/></svg></span><span id="tleft"></span></span></div>
        </div>
        <p class="form-err" role="alert"></p>
        <div class="actions"><button class="btn primary" id="go" disabled>Keep writing…</button></div>`, { cls: 'write-card', focus: '#bps-text' });
      const ta = v.el.querySelector('textarea'), go = v.el.querySelector('#go'), wc = v.el.querySelector('#wc'), tl = v.el.querySelector('#tleft'), fg = v.el.querySelector('.rt-fg'), err = v.el.querySelector('.form-err');
      B.writing ||= { startedAt: nowIso(), keystrokes: 0 };
      if (B.draft) ta.value = B.draft;
      const t0 = performance.now() - Math.min(B.writing.elapsedMs || 0, minMs);
      const words = () => (ta.value.trim().match(/\S+/g) || []).length;
      let timeUp = false;
      const C = 2 * Math.PI * 15;
      fg.style.strokeDasharray = `${C}`;
      const tick = () => {
        const el = performance.now() - t0;
        B.writing.elapsedMs = Math.round(el);
        const rem = Math.max(0, minMs - el);
        fg.style.strokeDashoffset = `${C * (rem / minMs)}`;
        tl.textContent = rem > 0 ? `${Math.floor(rem / 60000)}:${String(Math.ceil((rem % 60000) / 1000) % 60).padStart(2, '0')} to go` : 'Take your time';
        if (rem <= 0 && !timeUp) { timeUp = true; go.disabled = false; go.textContent = 'I’m done writing'; }
      };
      tick();
      v.interval(tick, 500);
      v.interval(() => { B.draft = ta.value; ctx.save(); }, 4000);
      v.on(ta, 'input', () => { wc.textContent = words(); B.writing.keystrokes++; err.textContent = ''; });
      wc.textContent = words();
      v.on(go, 'click', () => {
        if (!timeUp) return;
        if (ta.value.trim().length < 10) { err.textContent = 'Please write at least a sentence or two.'; ta.focus(); return; }
        B.text = ta.value.trim();
        B.writing.endedAt = nowIso();
        B.writing.words = words();
        B.writing.seconds = Math.round((performance.now() - t0) / 1000);
        delete B.draft;
        resolve();
      });
    });
    B.stage = 'post';
    ctx.save();
  }

  if (B.stage === 'post') {
    ctx.progress(0.5);
    B.post = await form({
      eyebrow: 'Best Possible Self · Afterwards',
      title: 'How did that feel?',
      fields: [
        { id: 'vividness', type: 'scale', n: 7, label: 'How vivid was the picture you wrote?', anchors: A7('Not at all', 'Extremely vivid') },
        { id: 'feltAchieved', type: 'scale', n: 7, label: 'While writing, how much did it feel like you had already achieved it?', anchors: A7('Not at all', 'Completely') },
        { id: 'energy', type: 'scale', n: 7, label: 'How energised do you feel right now?', anchors: A7('Not at all', 'Extremely') },
        { id: 'realism', type: 'slider', min: 0, max: 100, label: 'How realistic is the future you described?', anchors: ['Fantasy', '', 'Entirely realistic'], unit: '%' },
        { id: 'goalExpectancy', type: 'slider', min: 0, max: 100, label: 'How likely is it that you achieve your main goal?', anchors: ['Not at all', '50 : 50', 'Certain'], unit: '%' },
        { id: 'goalStakes', type: 'scale', n: 7, label: 'If this goal failed, how much would it change how you feel about yourself?', anchors: A7('Not at all', 'Completely') },
      ],
    });
    B.stage = 'woop';
    ctx.save();
  }

  if (B.stage === 'woop') {
    ctx.progress(0.7);
    B.woop = await form({
      eyebrow: 'Best Possible Self · Mental contrasting',
      title: 'Now the honest part',
      leadHTML: '<p>Picturing success is only half the work. Contrasting it with what stands in the way is what turns a wish into a plan.</p>',
      fields: [
        { id: 'obstacle', type: 'textarea', rows: 2, max: 400, label: 'What is the main obstacle inside you that could stop this?' },
        { id: 'plan', type: 'textarea', rows: 2, max: 400, label: 'If that obstacle shows up, then I will…' },
        { id: 'nextStep', type: 'textarea', rows: 2, max: 300, label: 'One concrete step in the next 7 days' },
      ],
    });
    B.stage = 'probe';
    ctx.save();
  }

  if (B.stage === 'probe') {
    ctx.progress(0.85);
    if (!B.probe) {
      let questions = null, source = 'fixed', error = null;
      if (S.consent?.ai) {
        mount(`<p class="eyebrow">Best Possible Self · Two questions</p><h1>Reading what you wrote…</h1><div class="thinking"><span></span><span></span><span></span></div><p class="muted">Preparing two questions about your plan.</p>`, { cls: 'probe-wait' });
        const h = await api.health();
        if (h.ai) {
          try {
            questions = await api.probe({ goal: goalText, horizon: S.goal?.horizon || '', bps: B.text || '', obstacle: B.woop?.obstacle || '', plan: B.woop?.plan || '' });
            source = 'ai';
          } catch (e) { error = e.userMessage || String(e); }
        } else error = 'AI unavailable';
        if (!ctx.alive()) return;
      }
      B.probe = { source, questions: questions || PROBE_FALLBACK.slice(), error, qa: [] };
      ctx.save();
    }
    const qs = B.probe.questions;
    const a = await form({
      eyebrow: 'Best Possible Self · Two questions',
      title: 'Two questions about your plan',
      leadHTML: B.probe.source === 'ai' ? '<p class="muted small">Written for you by Claude from your answers.</p>' : '',
      fields: qs.map((q, i) => ({ id: 'a' + i, type: 'textarea', rows: 3, max: 600, label: q })),
    });
    B.probe.qa = qs.map((q, i) => ({ q, a: a['a' + i] }));
    B.stage = 'done';
    ctx.save();
  }
  ctx.progress(1);
}
