// Shared numeric-answer trial UI (Numbers and Patterns): prompt, timer bar, answer field and keypad.
import { timerBar } from '../ui.js';

const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const norm = (s) => String(s).replace(/[−–—]/g, '-').replace(/\s+/g, '');

/**
 * Show `promptEl` and collect a whole-number answer.
 * Resolves {response, correct, rtMs, timedOut}. `answerEcho` (optional) mirrors the typed value.
 */
export function numericTrial(root, promptEl, item, opts, answerEcho) {
  const { view, limitMs } = opts;
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'trial trial-numeric';
    const tb = timerBar(limitMs);
    wrap.appendChild(tb.el);
    const stage = document.createElement('div');
    stage.className = 'trial-stage';
    stage.appendChild(promptEl);
    wrap.appendChild(stage);

    const form = document.createElement('form');
    form.className = 'answer-row';
    form.setAttribute('autocomplete', 'off');
    form.innerHTML = `
      <label class="sr-only" for="answer">Your answer</label>
      <input id="answer" class="answer-input" type="text" autocomplete="off" autocorrect="off" spellcheck="false"
        maxlength="8" enterkeyhint="done" inputmode="${coarse() ? 'none' : 'numeric'}" placeholder="Answer">
      <button type="submit" class="btn primary answer-go" aria-label="Submit answer">Enter</button>`;
    wrap.appendChild(form);
    const pad = document.createElement('div');
    pad.className = 'keypad';
    pad.setAttribute('aria-hidden', 'true');
    pad.innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '±', '0', '⌫']
      .map((k) => `<button type="button" tabindex="-1" data-k="${k}">${k === '⌫' ? '<span>⌫</span>' : k === '±' ? '−/+' : k}</button>`).join('');
    wrap.appendChild(pad);
    const msg = document.createElement('p');
    msg.className = 'trial-msg';
    msg.setAttribute('aria-live', 'polite');
    wrap.appendChild(msg);
    const hint = document.createElement('p');
    hint.className = 'trial-hint hide-coarse';
    hint.innerHTML = 'Type your answer and press <kbd>Enter</kbd>. Negative answers are allowed.';
    wrap.appendChild(hint);
    root.appendChild(wrap);

    const input = form.querySelector('input');
    const t0 = performance.now();
    let done = false;
    const sync = () => {
      const v = norm(input.value).replace(/[^\d-]/g, '').replace(/(?!^)-/g, '');
      if (v !== input.value) input.value = v;
      if (answerEcho) { answerEcho.textContent = v ? v.replace('-', '−') : '?'; answerEcho.classList.toggle('typed', !!v); }
      msg.textContent = '';
    };
    const finish = (timedOut) => {
      if (done) return;
      const v = norm(input.value);
      const valid = /^-?\d+$/.test(v);
      if (!timedOut && !valid) { msg.textContent = 'Type a whole number, then press Enter.'; input.focus(); return; }
      done = true;
      tb.stop();
      input.readOnly = true;
      const rtMs = timedOut ? limitMs : Math.round(performance.now() - t0);
      const response = valid ? parseInt(v, 10) : (input.value || '');
      const correct = valid && !timedOut && parseInt(v, 10) === item.answer ? 1 : 0;
      resolve({ response, correct, rtMs, timedOut: timedOut ? 1 : 0, wrap });
    };
    view.on(input, 'input', sync);
    view.on(form, 'submit', (e) => { e.preventDefault(); finish(false); });
    view.on(pad, 'pointerdown', (e) => e.preventDefault()); // keep focus in the field
    view.on(pad, 'click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (!b || done) return;
      const k = b.dataset.k;
      b.classList.remove('tap'); void b.offsetWidth; b.classList.add('tap');
      if (k === '⌫') input.value = input.value.slice(0, -1);
      else if (k === '±') input.value = input.value.startsWith('-') ? input.value.slice(1) : '-' + input.value;
      else if (input.value.replace('-', '').length < 7) input.value += k;
      sync();
    });
    view.timeout(() => finish(true), limitMs);
    tb.start();
    input.focus({ preventScroll: true });
  });
}
