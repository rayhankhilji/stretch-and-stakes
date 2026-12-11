// Module 0: welcome and consent.
import { mount } from '../ui.js';
import { nowIso } from '../util.js';

const STEPS = [
  ['Your goal', '1–2 min'], ['Profile questions', '5–7 min'], ['Three skill games', '7–8 min'], ['A short imagery exercise', '3 min'],
  ['The Challenge Round', '9–11 min'], ['Best Possible Self', '5–6 min'], ['Your results', 'as long as you like'],
];

export function run(ctx) {
  return new Promise((resolve) => {
    const v = mount(`
      <p class="eyebrow">A research study by Rayhan Khilji &amp; Yusuf Muhamed</p>
      <h1 class="display">The Stretch–Stakes Assessment</h1>
      <p class="lead">How far do you aim beyond what you can do now, and how much of you rides on the result? In about 30–35 minutes you will answer questions, play three short games and take on a Challenge Round. At the end you get a detailed, private report.</p>
      <ol class="journey">${STEPS.map(([a, b], i) => `<li><span class="j-n">${i + 1}</span><span class="j-t">${a}</span><span class="j-m">${b}</span></li>`).join('')}</ol>
      <div class="consent-info">
        <h2>Before you start</h2>
        <h3>What we collect</h3>
        <p>Your answers and ratings, your responses and response times in the games, and the text you write. These are kept <strong>only in this browser</strong> so you can pause and resume. <strong>Nothing is stored on our server.</strong> You can download your data at the end and clear it whenever you like.</p>
        <h3>Optional AI analysis</h3>
        <p>If you choose it, an <strong>anonymised summary</strong> of your results (scores, game data and the text you write, but no name or email, which we never ask for) is sent through our server to <strong>Anthropic’s Claude API</strong>, which writes a personal teardown of your results. Please leave names and identifying details out of your written answers.</p>
        <h3>Please note</h3>
        <ul class="clean">
          <li>This is for adults aged <strong>18 or over</strong>.</li>
          <li>It is a research instrument, <strong>not a diagnostic or clinical test</strong>. The estimates come from a model trained on simulated data and from a single session.</li>
          <li>You can stop at any time by closing the page.</li>
          <li>Questions or concerns: <a href="https://github.com/rayhankhilji/stretch-and-stakes/issues" target="_blank" rel="noopener">open an issue on the project's GitHub page</a></li>
        </ul>
      </div>
      <div class="checks">
        <label class="check"><input type="checkbox" id="c-adult"><span>I am 18 or over and I agree to take part.</span></label>
        <label class="check"><input type="checkbox" id="c-diag"><span>I understand this is a research tool, not a diagnosis, and that the results are estimates.</span></label>
        <label class="check optional"><input type="checkbox" id="c-ai"><span><strong>Optional:</strong> I would like an AI analysis. I understand an anonymised summary of my results will be sent through the researchers’ server to Anthropic’s Claude API.</span></label>
      </div>
      <div class="actions"><button class="btn primary" id="begin" disabled>Begin<span class="kbd-hint" aria-hidden="true">Enter ↵</span></button></div>
      <p class="fine">Takes about 30–35 minutes. Best on a phone held upright or on a computer. Please work without a calculator, pen or paper.</p>
    `, { cls: 'welcome' });
    const el = v.el;
    const adult = el.querySelector('#c-adult'), diag = el.querySelector('#c-diag'), ai = el.querySelector('#c-ai'), btn = el.querySelector('#begin');
    const upd = () => { btn.disabled = !(adult.checked && diag.checked); };
    [adult, diag].forEach((c) => v.on(c, 'change', upd));
    const go = () => {
      if (btn.disabled) return;
      ctx.session.consent = { adult: true, notDiagnostic: true, ai: ai.checked, at: nowIso() };
      ctx.save();
      resolve();
    };
    v.on(btn, 'click', go);
    v.keys((e) => { if (e.key === 'Enter' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'BUTTON') go(); });
  });
}
