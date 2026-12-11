// Numbers (N): mental arithmetic, levels 1-10. Generator ported from the pilot prototype.
import { numericTrial } from './input.js';

export const id = 'N';
export const name = 'Numbers';
export const LIMIT_MS = 15000;
const MINUS = '−', TIMES = '×';

export const LEVEL_EXAMPLES = ['3 + 5', `47 ${MINUS} 6`, '38 + 45', `52 ${MINUS} 67`, `7 ${TIMES} 8`, `46 ${TIMES} 7`,
  `(6 ${TIMES} 9) + 37`, `(24 ${TIMES} 6) ${MINUS} 58`, `23 ${TIMES} 17`, `(34 ${TIMES} 21) + 46`];

/** Generate one item at `level` using the seeded rng ({int, random}). */
export function generate(level, rng) {
  const randInt = rng.int, rand = rng.random;
  let a, b, c, text, answer;
  switch (level) {
    case 1: a = randInt(1, 9); b = randInt(1, 9); text = `${a} + ${b}`; answer = a + b; break;
    case 2:
      a = randInt(11, 89); b = randInt(2, 9);
      if (rand() < 0.5) { text = `${a} + ${b}`; answer = a + b; } else { text = `${a} ${MINUS} ${b}`; answer = a - b; }
      break;
    case 3: a = randInt(12, 89); b = randInt(12, 89); text = `${a} + ${b}`; answer = a + b; break;
    case 4: a = randInt(12, 99); b = randInt(12, 99); text = `${a} ${MINUS} ${b}`; answer = a - b; break;
    case 5: a = randInt(3, 12); b = randInt(3, 12); text = `${a} ${TIMES} ${b}`; answer = a * b; break;
    case 6: a = randInt(13, 99); b = randInt(3, 9); text = `${a} ${TIMES} ${b}`; answer = a * b; break;
    case 7:
      a = randInt(3, 12); b = randInt(3, 12); c = randInt(11, 99);
      text = `(${a} ${TIMES} ${b}) + ${c}`; answer = a * b + c; break;
    case 8:
      a = randInt(12, 49); b = randInt(3, 9); c = randInt(11, 99);
      if (rand() < 0.5) { text = `(${a} ${TIMES} ${b}) + ${c}`; answer = a * b + c; }
      else { c = randInt(20, 99) + (rand() < 0.25 ? a * b : 0); text = `(${a} ${TIMES} ${b}) ${MINUS} ${c}`; answer = a * b - c; }
      break;
    case 9: a = randInt(11, 29); b = randInt(11, 19); text = `${a} ${TIMES} ${b}`; answer = a * b; break;
    default:
      a = randInt(13, 49); b = randInt(11, 29); c = randInt(11, 99);
      if (rand() < 0.5) { text = `(${a} ${TIMES} ${b}) + ${c}`; answer = a * b + c; }
      else { text = `(${a} ${TIMES} ${b}) ${MINUS} ${c}`; answer = a * b - c; }
      level = 10;
  }
  return { domain: 'N', level, text, answer };
}

export const limitMs = () => LIMIT_MS;

/** Rapid guess (spec 2.3, updated): incorrect AND rt < 1500 ms at level >= 3. */
export const isRapid = (item, r) => !r.timedOut && !r.correct && r.rtMs < 1500 && item.level >= 3;

export function mount(root, item, opts) {
  const prompt = document.createElement('div');
  prompt.className = 'n-problem';
  prompt.setAttribute('aria-label', 'Problem: ' + item.text.replace(/−/g, 'minus').replace(/×/g, 'times') + ' equals what?');
  prompt.textContent = `${item.text} = ?`;
  return numericTrial(root, prompt, item, opts);
}

export function exampleHTML() {
  return `<div class="demo demo-n" aria-hidden="true"><span class="demo-n-q">(6 × 9) + 37 = </span><span class="demo-n-a"><span>9</span><span>1</span></span></div>`;
}
