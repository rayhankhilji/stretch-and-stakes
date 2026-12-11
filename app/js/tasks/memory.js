// Memory (M): spatial span on a 4x4 grid. Span = level + 1, no repeats, 650 ms on / 250 ms gap.
import { timerBar } from '../ui.js';

export const id = 'M';
export const name = 'Memory';
export const ON_MS = 650, GAP_MS = 250;

export const LEVEL_EXAMPLES = ['2 tiles', '3 tiles', '4 tiles', '5 tiles', '6 tiles', '7 tiles', '8 tiles', '9 tiles', '10 tiles', '11 tiles'];

export function generate(level, rng) {
  const span = Math.min(11, Math.max(2, level + 1));
  const seq = rng.shuffle([...Array(16).keys()]).slice(0, span);
  return { domain: 'M', level, span, seq, answer: seq.slice(), text: seq.join('-') };
}

/** Response limit after the sequence has played: 3 s + 1.2 s x span. */
export const limitMs = (item) => 3000 + 1200 * item.span;

/** Rapid guess: incorrect AND response time < 300 ms x span. */
export const isRapid = (item, r) => !r.timedOut && !r.correct && r.rtMs < 300 * item.span;

export function mount(root, item, opts) {
  const { view, limitMs: lim } = opts;
  const turbo = opts.turbo ? 0.25 : 1;
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'trial trial-memory';
    const tb = timerBar(lim);
    wrap.appendChild(tb.el);
    const status = document.createElement('p');
    status.className = 'm-status';
    status.setAttribute('aria-live', 'polite');
    status.textContent = 'Watch the sequence…';
    wrap.appendChild(status);
    const grid = document.createElement('div');
    grid.className = 'm-grid watching';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Memory grid, 4 by 4');
    const tiles = [];
    for (let i = 0; i < 16; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'm-tile';
      b.dataset.i = i;
      b.disabled = true;
      b.setAttribute('aria-label', `Row ${Math.floor(i / 4) + 1}, column ${(i % 4) + 1}`);
      tiles.push(b);
      grid.appendChild(b);
    }
    wrap.appendChild(grid);
    const dots = document.createElement('div');
    dots.className = 'm-dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML = item.seq.map(() => '<span></span>').join('');
    wrap.appendChild(dots);
    root.appendChild(wrap);

    const taps = [], tapTimes = [];
    let t0 = 0, done = false;
    const finish = (timedOut) => {
      if (done) return;
      done = true;
      tb.stop();
      tiles.forEach((t) => (t.disabled = true));
      grid.classList.add('finished');
      const correct = !timedOut && taps.length === item.seq.length && taps.every((x, i) => x === item.seq[i]) ? 1 : 0;
      const rtMs = timedOut ? lim : Math.round(tapTimes[tapTimes.length - 1] - t0);
      resolve({ response: taps.slice(), correct, rtMs, timedOut: timedOut ? 1 : 0,
        firstTapMs: tapTimes.length ? Math.round(tapTimes[0] - t0) : null, wrap });
    };
    const startResponse = () => {
      grid.classList.remove('watching');
      grid.classList.add('responding');
      status.textContent = `Now tap the ${item.span} tiles in the same order.`;
      tiles.forEach((t) => (t.disabled = false));
      t0 = performance.now();
      if (globalThis.__SSA_TEST__) globalThis.__SSA_TEST__.memoryReady = true;
      tb.start();
      view.timeout(() => finish(true), lim);
    };
    view.on(grid, 'click', (e) => {
      const b = e.target.closest('.m-tile');
      if (!b || done || b.disabled) return;
      const i = +b.dataset.i;
      taps.push(i);
      tapTimes.push(performance.now());
      b.classList.remove('tapped'); void b.offsetWidth; b.classList.add('tapped');
      dots.children[taps.length - 1]?.classList.add('on');
      if (taps.length >= item.seq.length) view.timeout(() => finish(false), 120);
    });
    // Play the sequence
    let k = 0;
    const lead = 500 * turbo;
    const step = () => {
      if (k >= item.seq.length) { view.timeout(startResponse, 250 * turbo); return; }
      const t = tiles[item.seq[k]];
      t.classList.add('lit');
      view.timeout(() => { t.classList.remove('lit'); k++; view.timeout(step, GAP_MS * turbo); }, ON_MS * turbo);
    };
    view.timeout(step, lead);
  });
}

export function exampleHTML() {
  return `<div class="demo demo-m" aria-hidden="true">${[...Array(16).keys()].map((i) => `<span class="m-tile ${[5, 2, 12].includes(i) ? 'demo-lit demo-lit-' + [5, 2, 12].indexOf(i) : ''}"></span>`).join('')}</div>`;
}
