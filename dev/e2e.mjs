// End-to-end test (Playwright, chromium). Completes the whole study in fast mode on desktop and mobile with
// scripted answers, checks the report, streamed teardown, chat, exports, resume, and API failure handling.
//
//   node dev/e2e.mjs            all suites
//   node dev/e2e.mjs desktop    one suite: desktop | mobile | resume | apifail
// Screenshots go to dev/screens/.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createServer, cfg } from './server.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(HERE, 'screens');
await mkdir(SHOTS, { recursive: true });

const server = createServer({ quiet: true });
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;
const mock = async (body) => fetch(`${BASE}/__mock/config`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
const mockLog = async () => fetch(`${BASE}/__mock/log`).then((r) => r.json());
const mockReset = async () => fetch(`${BASE}/__mock/reset`, { method: 'POST' });

const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };

const results = [];
const only = process.argv[2];
let browser;

function watchConsole(page, { allowHttpErrors = false } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // Failed HTTP responses are logged by the browser itself; they are expected when we simulate API failures.
    if (allowHttpErrors && /Failed to load resource: the server responded with a status of (4|5)\d\d/.test(t)) return;
    errors.push('console.error: ' + t);
  });
  page.on('dialog', (d) => { errors.push('unexpected dialog: ' + d.message()); d.dismiss(); });
  return errors;
}

/* ------------------------------------------------------------------ */
/* Scripted participant                                                */
/* ------------------------------------------------------------------ */
const SKILL = { N: 6, M: 4, P: 5 }; // scripted "ability": correct when level <= skill

// Full-page screenshots under mobile emulation: Playwright's fullPage capture drops the touch
// emulation (pointer: coarse stops matching), so grow the viewport instead and restore it.
async function shot(page, file, full = false) {
  if (!full) return page.screenshot({ path: file });
  const vp = page.viewportSize();
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: vp.width, height: Math.max(vp.height, h) });
  await page.waitForTimeout(150);
  await page.screenshot({ path: file });
  await page.setViewportSize(vp);
}

class Participant {
  constructor(page, prefix, opts = {}) {
    this.page = page;
    this.prefix = prefix;
    this.opts = opts;
    this.shot = new Set();
    this.n = 0;
    this.stats = { rapidPlanned: 0, blocksSeen: 0, bonusPlayed: 0, spikeSeen: false, screens: [] };
    this.mobile = !!opts.mobile;
  }
  async snap(name, full = false) {
    if (this.shot.has(name)) return;
    this.shot.add(name);
    this.n++;
    await this.page.waitForTimeout(450); // let entry animations settle
    await shot(this.page, path.join(SHOTS, `${this.prefix}-${String(this.n).padStart(2, '0')}-${name}.png`), full);
  }
  async cardId() { return this.page.evaluate(() => { const c = document.querySelector('#main > section'); if (!c) return null; c.dataset.e2e ||= String(Math.random()); return c.dataset.e2e; }); }
  async waitNewCard(old, timeout = 20000) {
    await this.page.waitForFunction((o) => { const c = document.querySelector('#main > section'); return c && c.dataset.e2e !== o; }, old, { timeout });
  }
  async moduleName() { return this.page.evaluate(() => document.body.dataset.module); }

  async fillForm() {
    const p = this.page;
    const fields = await p.$$eval('form.qform [data-field]', (els) => els.map((e) => ({ id: e.dataset.field, cls: e.className, n: e.querySelectorAll('.opt-btn').length, text: e.querySelector('.q-label')?.textContent || '' })));
    for (const f of fields) {
      const sel = `form.qform [data-field="${f.id}"]`;
      if (f.cls.includes('field-scale') || f.cls.includes('field-choice')) {
        let idx = Math.min(f.n - 1, Math.floor(f.n / 2) + (f.id === 'threat' ? 1 : 0));
        if (f.id === 'predicted') idx = 3;
        if (f.id === 'predictedRevised') idx = 1;
        if (f.id === 'G1') idx = 1;
        if (f.id === 'honesty' || f.id === 'outsideHelp') idx = f.id === 'honesty' ? 0 : 1;
        if (f.id === 'category') idx = 4;
        if (!this.mobile && f.cls.includes('field-scale') && f.n <= 9 && f.id !== 'predicted' && f.id !== 'predictedRevised') {
          // exercise keyboard shortcuts on desktop: focus nothing, press the digit (first unanswered scale)
          const v = await p.$eval(`${sel} .opt-btn:nth-child(${idx + 1})`, (b) => b.dataset.v);
          await p.evaluate(() => document.activeElement?.blur());
          await p.keyboard.press(String(v));
          assert.ok(await p.$(`${sel} .opt-btn.on[data-v="${v}"]`), `keyboard shortcut answered ${f.id}`);
        } else {
          await p.click(`${sel} .opt-btn:nth-child(${idx + 1})`);
        }
      } else if (f.cls.includes('field-slider')) {
        await p.$eval(`${sel} input[type=range]`, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f.id === 'confidence' ? '70' : '60');
      } else if (f.cls.includes('field-text')) {
        const text = f.id === 'text' ? 'Get promoted to <b>senior</b> designer & lead a team' : f.id === 'description' ? 'A score screen; "top" score.' : `Scripted answer for ${f.id}: keep going, then adjust.`;
        await p.fill(`${sel} input, ${sel} textarea`, text);
      }
    }
  }

  async answerNumeric(item, correct, fast) {
    const p = this.page;
    const val = correct ? item.answer : item.answer + 7;
    // a wrong answer is only a rapid guess when it is fast (< 1.5-2 s): deliberate wrong answers take longer
    await p.waitForTimeout(fast ? 0 : correct ? 40 : 2100);
    const s = String(val);
    if (this.mobile) {
      for (const ch of s) {
        if (ch === '-') await p.click('.keypad button[data-k="±"]');
        else await p.click(`.keypad button[data-k="${ch}"]`);
      }
      if (s.startsWith('-')) { /* sign toggled first; fine */ }
      await p.click('.answer-go');
    } else {
      await p.fill('#answer', s);
      await p.keyboard.press('Enter');
    }
  }

  async answerMemory(item, correct) {
    const p = this.page;
    await p.waitForFunction(() => window.__SSA_TEST__?.memoryReady === true, null, { timeout: 30000 });
    const seq = correct ? item.seq : item.seq.slice().reverse();
    for (const [k, i] of seq.entries()) {
      if (!correct && k === seq.length - 1) await p.waitForTimeout(300 * seq.length + 150);
      await p.click(`.m-tile[data-i="${i}"]`);
    }
  }

  async doTrial(phase, domain) {
    const p = this.page;
    await p.waitForFunction((s) => window.__SSA_TEST__?.trialSeq && window.__SSA_TEST__.trialSeq !== s, this.lastSeq ?? -1, { timeout: 20000 });
    const seq = await p.evaluate(() => window.__SSA_TEST__.trialSeq);
    this.lastSeq = seq;
    const item = await p.evaluate(() => window.__SSA_TEST__.item);
    if (domain !== 'M') await p.waitForSelector('#answer:not([readonly])');
    let correct = item.level <= SKILL[domain];
    let fast = false;
    if (this.plannedRapid > 0 && domain !== 'M' && item.level >= 3) { this.plannedRapid--; correct = false; fast = true; this.stats.rapidPlanned++; }
    if (domain === 'M') await this.answerMemory(item, correct);
    else await this.answerNumeric(item, correct, fast);
    await p.waitForFunction((s) => window.__SSA_TEST__.trialSeq !== s || !document.querySelector('.trial-host'), seq, { timeout: 4000 }).catch(() => {});
  }

  /** One step of the state machine. Returns false when the report is reached. */
  async step() {
    const p = this.page;
    await p.waitForSelector('#main > section', { timeout: 20000 });
    const mod = await this.moduleName();
    const old = await this.cardId();
    const has = async (sel) => (await p.$(sel)) !== null;

    if (mod === 'results') return false;
    if (await has('.welcome')) {
      await this.snap('welcome', true);
      await p.check('#c-adult'); await p.check('#c-diag');
      if (this.opts.ai !== false) await p.check('#c-ai');
      await p.click('#begin');
    } else if (await has('.item-card')) {
      const eyebrow = await p.textContent('.eyebrow');
      const text = await p.textContent('.item-text');
      if (/1 \/ 20/.test(eyebrow)) await this.snap('profile-item');
      const nOpts = await p.$$eval('.likert-btn', (b) => b.length);
      let v = 2 + ((this.itemCount = (this.itemCount || 0) + 1) % 3);
      if (/select ‘Agree’/.test(text)) v = 4;
      if (v > nOpts) v = nOpts;
      if (this.mobile) await p.click(`.likert-btn[data-v="${v}"]`);
      else await p.keyboard.press(String(v));
      // exercise Back once: go back after the 3rd item, then re-answer
      if (this.itemCount === 3 && !this.backDone) {
        this.backDone = true;
        await this.waitNewCard(old);
        const before = await p.textContent('.eyebrow');
        await p.click('.back-btn');
        await p.waitForFunction((b) => document.querySelector('.eyebrow')?.textContent !== b, before);
        assert.match(await p.textContent('.eyebrow'), /3 \/ 20/, 'Back returns to the previous item');
        assert.ok(await has('.likert-btn.on'), 'previous answer is shown');
        return true;
      }
    } else if (await has('.interlude')) {
      await this.snap(await has('.mini-profile') ? 'interlude-mini-profile' : 'interlude');
      await p.click('.go-btn');
    } else if (await has('.ladder-card')) {
      this.stats.blocksSeen++;
      await this.snap('challenge-ladder');
      const dom = await p.evaluate(() => [...document.querySelectorAll('.round-domain')].map((e) => e.textContent)[0]);
      const d = dom.includes('Numbers') ? 'N' : dom.includes('Memory') ? 'M' : 'P';
      const blockLbl = await p.textContent('.round-head .eyebrow');
      const level = Math.max(1, SKILL[d] - (this.stats.blocksSeen % 3 === 0 ? 1 : 0));
      if (/Block 1 of/.test(blockLbl)) this.plannedRapid = 2; // rapid guesses in block 1 (Numbers)
      if (this.mobile) await p.click(`.rung[data-l="${level}"]`);
      else await p.keyboard.press(level === 10 ? '0' : String(level));
      await p.click('#go');
    } else if (await has('.spike-card')) {
      this.stats.spikeSeen = true;
      const txt = await p.textContent('.spike-text');
      assert.match(txt, /3 levels harder than you chose \(level \d+\)|level 10/, 'spike announcement text');
      await this.fillForm();
      await this.snap('challenge-spike');
      await p.click('form.qform button[type=submit]');
    } else if (await has('.feedback-card')) {
      const banner = await p.$('.banner.calm');
      if (banner) { assert.match(await banner.textContent(), /The spike is over/); await this.snap('challenge-feedback-spike-over'); }
      else await this.snap('challenge-feedback');
      await p.click('#go');
    } else if (await has('.bonus-card')) {
      await this.snap('challenge-bonus-offer');
      if (this.stats.bonusPlayed < 1) { this.stats.bonusPlayed++; await p.click('#play'); } else await p.click('#stop');
    } else if (await has('.write-card')) {
      await p.fill('#bps-text', 'It is a year from now. I lead a small design team, and my work is calm and careful. I said yes to the hard project and it went well.');
      await this.snap('bps-writing');
      await p.waitForSelector('#go:not([disabled])', { timeout: 15000 });
      await p.click('#go');
    } else if (await has('.imagery-card')) {
      await this.snap('imagery-script');
      await p.waitForSelector('#go:not([disabled])', { timeout: 15000 });
      await p.click('#go');
    } else if (await has('.probe-wait')) {
      await this.snap('bps-probe-thinking');
      await p.waitForSelector('form.qform', { timeout: 30000 });
      return true;
    } else if (await has('form.qform')) {
      const title = (await p.textContent('h1')) || '';
      const slug = title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
      await this.fillForm();
      await this.snap(`form-${mod}-${slug}`);
      await p.click('form.qform button[type=submit]');
    } else if (await has('.trial-host')) {
      const label = await p.textContent('.eyebrow');
      const d = label.includes('Numbers') ? 'N' : label.includes('Memory') ? 'M' : label.includes('Patterns') ? 'P' : (await p.textContent('.round-domain')).includes('Numbers') ? 'N' : (await p.textContent('.round-domain')).includes('Memory') ? 'M' : 'P';
      const phase = mod === 'challenge' ? 'challenge' : /Practice/.test(label) ? 'practice' : 'calibration';
      await p.waitForFunction(() => document.querySelector('.trial-host')?.children.length > 0);
      if (phase === 'calibration' && d === 'N' && !this.calRapidDone) { this.calRapidDone = true; this.plannedRapid = 1; }
      await this.snap(`${phase}-${d}-trial`);
      if (d === 'M' && !this.shot.has('memory-watching')) { this.shot.add('memory-watching'); }
      await this.doTrial(phase, d);
      return true;
    } else if (await has('.go-btn')) {
      const title = (await p.textContent('h1')) || '';
      const slug = title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
      await this.snap(`info-${slug}`);
      await p.click('.go-btn');
    } else if (await has('#go')) {
      await this.snap(`screen-${mod}`);
      await p.click('#go');
    } else {
      await p.waitForTimeout(300);
      return true;
    }
    await this.waitNewCard(old).catch(() => {});
    return true;
  }

  async runToResults(maxSteps = 900) {
    for (let i = 0; i < maxSteps; i++) {
      if (!(await this.step())) return;
    }
    throw new Error('did not reach the results page');
  }
}

/* ------------------------------------------------------------------ */
async function checkReport(page, prefix, { expectAI = true, expectModel = true } = {}) {
  await page.waitForSelector('#report .r-hero-card', { timeout: 20000 });
  const panels = ['#p-curve', '#p-skill', '#p-flow', '#p-timeline', '#p-imagery', '#p-big5', '#p-quadrant', '#p-gaps'];
  if (expectModel) panels.push('#p-sbi');
  for (const id of panels) {
    await page.waitForSelector(id, { timeout: 10000 });
    if (id !== '#p-gaps') assert.ok(await page.$(`${id} svg`), `${id} has a chart`);
    assert.ok(await page.$(`${id} details.table-view`), `${id} has a table fallback`);
  }
  // hover tooltip works
  const hit = await page.$('#p-skill .hit');
  if (hit) { await hit.hover(); await page.waitForSelector('#tip.show', { timeout: 3000 }); }
  // charts must not overflow their panels
  const overflow = await page.evaluate(() => [...document.querySelectorAll('.panel')].filter((p) => p.scrollWidth > p.clientWidth + 1).map((p) => p.id));
  assert.deepEqual(overflow, [], 'no horizontal overflow in panels');
  const docOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  assert.equal(docOverflow, false, 'no page-level horizontal overflow');
  if (expectAI) {
    await page.waitForSelector('.ai-card .md h2', { timeout: 20000 });
    await page.waitForFunction(() => { const m = document.querySelector('.ai-card .md'); return m && !m.classList.contains('streaming') && /mock teardown/.test(m.textContent); }, null, { timeout: 30000 });
    assert.equal(await page.$('.ai-card .md script'), null, 'no script elements in rendered markdown');
    assert.equal(await page.$('.ai-card .md img'), null, 'no images in rendered markdown');
    assert.equal(await page.evaluate(() => window.__XSS__), undefined, 'sanitised markdown cannot run code');
  }
}

async function exportsCheck(page) {
  const [dj] = await Promise.all([page.waitForEvent('download'), page.click('#x-json')]);
  const json = JSON.parse(await readFile(await dj.path(), 'utf8'));
  assert.ok(json.session && json.analysis && json.analysis.features, 'JSON export has session + analysis');
  const [dc] = await Promise.all([page.waitForEvent('download'), page.click('#x-csv')]);
  const csv = (await readFile(await dc.path(), 'utf8')).replace(/^﻿/, '');
  const lines = csv.trim().split(/\r\n/);
  const header = lines[0].split(',');
  assert.ok(header.includes('rapid') && header.includes('rt_ms') && header.includes('presented_level'), 'CSV header');
  // a simple quoted-CSV column counter
  const cols = (line) => { let n = 1, q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) n++; } return n; };
  for (const l of lines.slice(1)) assert.equal(cols(l), header.length, 'CSV row width');
  await page.click('#x-copy');
  await page.waitForFunction(() => /copied|blocked/.test(document.querySelector('.export-card .status-line')?.textContent || ''));
  return { json, csvRows: lines.length - 1, header };
}

async function chatCheck(page) {
  try { await chatCheckInner(page); } catch (e) { console.error('chat log HTML:', await page.innerHTML('#chat').catch(() => '(none)')); throw e; }
}
async function chatCheckInner(page) {
  await page.waitForSelector('#chat:not([hidden]) textarea', { timeout: 10000 });
  await page.click('#chat .suggest button');
  await page.waitForFunction(() => /Mock reply 1 of 10/.test(document.querySelector('#chat .msg.assistant:last-child')?.textContent || ''), null, { timeout: 20000 });
  await page.waitForSelector('#chat button[type=submit]:not([disabled])');
  await page.fill('#chat textarea', 'And what about <script>alert(1)</script> my Shots?');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /Mock reply 2 of 10/.test(document.querySelector('#chat .msg.assistant:last-child')?.textContent || ''), null, { timeout: 20000 });
  assert.equal(await page.$('#chat script'), null);
  assert.match(await page.textContent('#chat .chat-meta'), /8 questions left/);
}

/* ------------------------------------------------------------------ */
async function fullRun(name, device) {
  await mockReset();
  const ctx = await browser.newContext({ ...device, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors = watchConsole(page);
  const t0 = Date.now();
  await page.goto(`${BASE}/?fresh=1&fast=2&seed=42&condition=outcome`);
  const P = new Participant(page, name, { mobile: !!device.isMobile });
  await P.runToResults();
  await checkReport(page, name);
  await shot(page, path.join(SHOTS, `${name}-99-report-full.png`), true);
  await page.screenshot({ path: path.join(SHOTS, `${name}-98-report-top.png`) });
  await chatCheck(page);
  const ex = await exportsCheck(page);
  const S = ex.json.session;
  // data assertions
  const blocks = S.challenge.blocks;
  assert.equal(blocks.filter((b) => !b.bonus).length, 9, '9 main blocks');
  assert.equal(blocks.filter((b) => b.bonus).length, 1, 'one bonus block');
  const spike = blocks.find((b) => b.spike);
  assert.equal(spike.n, 5);
  assert.equal(spike.presented, Math.min(10, spike.chosen + 3));
  assert.ok(Number.isInteger(spike.predictedRevised), 'revised prediction stored');
  assert.ok(blocks.filter((b) => !b.spike).every((b) => b.presented === b.chosen), 'non-spike blocks play at the chosen level');
  const chRapid = blocks.flatMap((b) => b.trials).filter((t) => t.rapid);
  assert.ok(chRapid.length >= 2, 'rapid guesses flagged in the challenge round');
  assert.ok(chRapid.every((t) => !t.correct), 'rapid flags only on incorrect answers');
  const calN = S.calibration.domains.N;
  assert.equal(calN.trials.length, 12); assert.equal(calN.practice.length, 2);
  assert.ok(calN.trials.some((t) => t.rapid), 'calibration rapid guess flagged');
  assert.ok(ex.json.analysis.features.f_rapid_rate > 0, 'f_rapid_rate > 0');
  assert.equal(S.bonusDecisions, undefined);
  assert.equal(S.challenge.bonusDecisions.length, 2);
  assert.equal(S.imagery.condition, 'outcome'); assert.equal(S.imagery.assignment, 'url_override');
  assert.equal(S.bps.probe.source, 'ai', 'AI probe questions used');
  assert.equal(S.profile.scores.ssi.attentionPass, true, 'attention check passed');
  assert.equal(S.goal.text, 'Get promoted to <b>senior</b> designer & lead a team');
  // the goal text is shown escaped, never as HTML
  const log = await mockLog();
  const td = log.find((e) => e.path === '/api/teardown');
  assert.ok(td && td.bytes < 60000, 'teardown request under 60 KB');
  const sumStr = JSON.stringify(td.body.summary);
  assert.ok(!/userAgent|"email"|"name"\s*:|"ip"/i.test(sumStr), 'summary has no identifiers');
  assert.ok(log.some((e) => e.path === '/api/probe'), 'probe called');
  assert.ok(log.filter((e) => e.path === '/api/chat').length === 2, 'two chat calls');
  assert.deepEqual(errors, [], 'no console errors');
  results.push({ suite: name, ok: true, seconds: Math.round((Date.now() - t0) / 1000), summaryKB: +(td.bytes / 1024).toFixed(1), csvRows: ex.csvRows, rapid: chRapid.length });
  await ctx.close();
}

async function resumeRun() {
  await mockReset();
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const errors = watchConsole(page);
  await page.goto(`${BASE}/?fresh=1&fast=2&seed=5`);
  const P = new Participant(page, 'resume', {});
  // advance into the profile and answer 5 items
  while (!(await page.$('.item-card')) || !/6 \/ 20/.test((await page.textContent('.eyebrow')) || '')) await P.step();
  await page.goto(`${BASE}/?fast=2&seed=5`);
  await page.waitForSelector('text=Pick up where you left off?');
  await page.screenshot({ path: path.join(SHOTS, 'resume-01-welcome-back.png') });
  await page.click('.go-btn');
  await page.waitForSelector('.item-card');
  assert.match(await page.textContent('.eyebrow'), /6 \/ 20/, 'resumed at the same questionnaire item');
  // browser Back steps back one item
  await page.goBack();
  await page.waitForFunction(() => /5 \/ 20/.test(document.querySelector('.eyebrow')?.textContent || ''));
  // mid-block resume in the Challenge Round (debug jump fills earlier modules with synthetic data)
  await page.goto(`${BASE}/?fast=2&seed=5&debug=1`);
  await page.click('.go-btn'); // resume
  await page.click('.debug-menu summary');
  await page.click('.debug-list button[data-m="challenge"]');
  await page.waitForSelector('#go'); await page.click('#go'); // intro
  await page.waitForSelector('.ladder-card'); await page.keyboard.press('3'); await page.click('#go');
  await page.waitForSelector('form.qform'); await P.fillForm(); await page.click('form.qform button[type=submit]');
  await page.waitForSelector('.trial-host .trial');
  await P.doTrial('challenge', 'N');
  await page.waitForFunction(() => window.__SSA__.session.challenge.blocks[0].trials.length === 1);
  await page.goto(`${BASE}/?fast=2&seed=5&debug=1`);
  await page.click('.go-btn');
  await page.waitForSelector('.trial-host .trial');
  const b0 = await page.evaluate(() => window.__SSA__.session.challenge.blocks[0]);
  assert.equal(b0.restarts, 1, 'block restarted');
  assert.equal(b0.trials.length, 0); assert.equal(b0.discarded.length, 1);
  assert.equal(b0.chosen, 3, 'choice kept across reload');
  assert.match(await page.textContent('.trial-head'), /Item 1 of 4/);
  P.lastSeq = null; // new page: the trial counter restarted
  for (let i = 0; i < 4; i++) await P.doTrial('challenge', 'N');
  await page.waitForSelector('.feedback-card');
  // the report survives a reload
  await page.click('.debug-menu summary');
  await page.click('.debug-list button[data-m="results"]');
  await page.waitForSelector('#report .r-hero-card');
  await page.reload();
  await page.waitForSelector('#report .r-hero-card');
  assert.deepEqual(errors, [], 'no console errors');
  results.push({ suite: 'resume', ok: true });
  await ctx.close();
}

async function apiFailRun() {
  await mockReset();
  await mock({ fail: 'all' });
  const ctx = await browser.newContext(MOBILE);
  const page = await ctx.newPage();
  const errors = watchConsole(page, { allowHttpErrors: true });
  await page.goto(`${BASE}/?fresh=1&fast=2&seed=11&debug=1`);
  // consent with AI, then jump to the Best Possible Self module with synthetic earlier data
  await page.check('#c-adult'); await page.check('#c-diag'); await page.check('#c-ai'); await page.click('#begin');
  await page.waitForSelector('form.qform');
  await page.click('.debug-menu summary');
  await page.click('.debug-list button[data-m="bps"]');
  const P = new Participant(page, 'apifail', { mobile: true });
  await P.runToResults();
  const S = await page.evaluate(() => window.__SSA__.session);
  assert.equal(S.bps.probe.source, 'fixed', 'fallback probe questions');
  assert.match(S.bps.probe.questions[0], /What would you need to believe/);
  await checkReport(page, 'apifail', { expectAI: false });
  await page.waitForSelector('.ai-card .ai-error', { timeout: 15000 });
  await shot(page, path.join(SHOTS, 'apifail-99-report-ai-unavailable.png'), true);
  assert.equal(await page.isHidden('#chat'), true, 'chat hidden without a teardown');
  // stream breaks half-way: partial teardown + error note, chat still offered
  await mock({ fail: 'stream' });
  await page.click('.ai-card #retry');
  await page.waitForSelector('.ai-card .md', { timeout: 15000 });
  await page.waitForFunction(() => /stopped early/.test(document.querySelector('.ai-card')?.textContent || ''), null, { timeout: 20000 });
  const partial = await page.textContent('.ai-card .md');
  assert.ok(!/SSA_ERROR/.test(partial), 'error marker never shown');
  // rate limit on chat is reported kindly
  await mock({ fail: 'chat' });
  await page.fill('#chat textarea', 'Hello?');
  await page.click('#chat button[type=submit]');
  await page.waitForSelector('#chat .ai-error', { timeout: 15000 });
  await page.screenshot({ path: path.join(SHOTS, 'apifail-98-stream-and-chat-errors.png'), fullPage: false });
  // AI declined at consent: nothing is sent
  await mockReset();
  const ctx2 = await browser.newContext(DESKTOP);
  const p2 = await ctx2.newPage();
  const e2 = watchConsole(p2);
  await p2.goto(`${BASE}/?fresh=1&fast=2&seed=12&debug=1`);
  await p2.check('#c-adult'); await p2.check('#c-diag'); await p2.click('#begin');
  await p2.waitForSelector('form.qform');
  await p2.click('.debug-menu summary');
  await p2.click('.debug-list button[data-m="final"]');
  const P2 = new Participant(p2, 'noai', {});
  await P2.runToResults();
  await p2.waitForSelector('#optin');
  const log = await mockLog();
  assert.ok(!log.some((x) => x.path !== '/api/health' && x.path.startsWith('/api/')), 'no AI calls without consent');
  assert.deepEqual(e2, []);
  await ctx2.close();
  assert.deepEqual(errors, [], 'no JavaScript errors when the API fails');
  results.push({ suite: 'apifail', ok: true });
  await ctx.close();
}

/* ------------------------------------------------------------------ */
async function reportRun() {
  await mockReset();
  const ctx = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = watchConsole(page);
  await page.goto(`${BASE}/?fresh=1&fast=2&seed=3&debug=1`);
  await page.click('.debug-menu summary');
  await page.click('.debug-list button[data-m="results"]');
  await checkReport(page, 'report');
  await chatCheck(page);
  await exportsCheck(page);
  assert.deepEqual(errors, [], 'no console errors');
  results.push({ suite: 'report', ok: true });
  await ctx.close();
}

const suites = { report: reportRun, desktop: () => fullRun('desktop', DESKTOP), mobile: () => fullRun('mobile', MOBILE), resume: resumeRun, apifail: apiFailRun };
browser = await chromium.launch();
let failed = 0;
for (const [k, fn] of Object.entries(suites)) {
  if (only && only !== k) continue;
  const t = Date.now();
  try { await fn(); console.log(`PASS ${k} (${Math.round((Date.now() - t) / 1000)} s)`); }
  catch (e) { failed++; console.error(`FAIL ${k}:`, e); results.push({ suite: k, ok: false, error: e.message }); }
}
await browser.close();
server.close();
console.table(results);
void cfg;
process.exit(failed ? 1 : 0);
