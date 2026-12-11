#!/usr/bin/env node
// Local dev server: serves ../app as static files and mocks the Worker API (/api/*).
//
//   node dev/server.mjs [--port=8787] [--fail=none|all|health|teardown|chat|probe|stream] [--ai=1|0] [--chunk-ms=25]
//
//   --fail=all       every /api call returns 500 (health too)
//   --fail=teardown  only that endpoint fails (likewise chat / probe / health)
//   --fail=stream    teardown and chat stream half their text, then the in-band [[SSA_ERROR]] marker
//   --ai=0           /api/health says {ok:true, ai:false}
// Runtime control (for tests): POST /__mock/config {"fail":"teardown","ai":true,"chunkMs":10}; GET /__mock/log; POST /__mock/reset
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app');
const arg = (k, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const cfg = { port: Number(arg('port', process.env.PORT || 8787)), fail: arg('fail', 'none'), ai: arg('ai', '1') !== '0', chunkMs: Number(arg('chunk-ms', 25)) };
let quiet = process.argv.includes('--quiet');
let log = [];

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (res, obj, status = 200) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
const fails = (what) => cfg.fail === 'all' || cfg.fail === what;

async function readBody(req, limit = 60000) {
  const chunks = [];
  let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) return { tooLarge: true }; chunks.push(c); }
  const text = Buffer.concat(chunks).toString('utf8');
  try { return { body: JSON.parse(text || '{}'), bytes: n }; } catch { return { bad: true }; }
}

function teardownText(summary) {
  const goal = summary?.goal?.text || 'your goal';
  const L = summary?.levers_0to100 || {};
  const r = (x) => (typeof x === 'number' ? Math.round(x) : '–');
  return `## The short version

You are working towards **${goal}**. Your profile reads as someone whose *Stretch* sits around ${r(L.stretch)} and whose *Stakes* sit around ${r(L.stakes)}.

> Confidence is a dial, not a virtue. The question is where to set it for *this* game.

## What the games showed

- Your level choices tracked your measured skill fairly closely.
- After disappointing blocks your worry rose, and your next choice **moved down**.
- You took ${summary?.challenge?.bonusBlocksPlayed ?? 0} bonus block(s).

| Lever | Score |
|---|---|
| Stretch | ${r(L.stretch)} |
| Stakes | ${r(L.stakes)} |
| Shots | ${r(L.shots)} |

<script>window.__XSS__ = 1</script><img src=x onerror="window.__XSS__=2">

## What to try this week

1. Pick one attempt that is *slightly* beyond comfortable.
2. Write a prediction first, then check it.
3. Treat a miss as data about the level, not a verdict on you.

*This is a mock teardown from the local dev server.*
`;
}

async function streamOut(res, text, { breakHalf = false } = {}) {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  await sleep(Math.max(150, cfg.chunkMs * 6)); // "thinking"
  const out = breakHalf ? text.slice(0, Math.floor(text.length / 2)) : text;
  for (let i = 0; i < out.length; i += 24) {
    if (res.destroyed) return;
    res.write(out.slice(i, i + 24));
    await sleep(cfg.chunkMs);
  }
  if (breakHalf) res.write('\n\n[[SSA_ERROR]] The AI service returned an error (529).');
  res.end();
}

async function api(req, res, url) {
  const p = url.pathname;
  const entry = { at: new Date().toISOString(), method: req.method, path: p };
  log.push(entry);
  if (p === '/api/health' && req.method === 'GET') {
    if (fails('health')) return json(res, { error: 'Health failed (mock).' }, 500);
    return json(res, { ok: true, ai: cfg.ai, model: 'mock' });
  }
  if (req.method !== 'POST') return json(res, { error: 'Method not allowed.' }, 405);
  const { body, bytes, tooLarge, bad } = await readBody(req);
  entry.bytes = bytes;
  if (tooLarge) return json(res, { error: 'Request too large.' }, 413);
  if (bad) return json(res, { error: 'Invalid JSON.' }, 400);
  entry.body = body;
  if (!cfg.ai) return json(res, { error: 'AI analysis is not configured.' }, 503);
  if (p === '/api/teardown') {
    if (fails('teardown')) return json(res, { error: 'The AI service returned an error.' }, 502);
    if (!body || typeof body.summary !== 'object') return json(res, { error: 'Missing summary.' }, 400);
    return streamOut(res, teardownText(body.summary), { breakHalf: cfg.fail === 'stream' });
  }
  if (p === '/api/chat') {
    if (fails('chat')) return json(res, { error: 'The AI service returned an error.' }, 502);
    const msgs = Array.isArray(body?.messages) ? body.messages : null;
    if (!body || typeof body.summary !== 'object' || !msgs) return json(res, { error: 'Missing summary or messages.' }, 400);
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json(res, { error: 'Last message must be from the user.' }, 400);
    if (msgs.filter((m) => m.role === 'user').length > 10) return json(res, { error: 'Chat limit reached for this session.' }, 429);
    const q = String(msgs[msgs.length - 1].content).slice(0, 120);
    return streamOut(res, `Good question: *“${q.replace(/[*_`]/g, '')}”*.\n\nIn short: **start with Stakes**. Lowering how much rides on each attempt makes it safer to stretch.\n\n- Mock reply ${msgs.filter((m) => m.role === 'user').length} of 10.`, { breakHalf: cfg.fail === 'stream' });
  }
  if (p === '/api/probe') {
    if (fails('probe')) return json(res, { error: 'No questions available.' }, 502);
    await sleep(200);
    return json(res, { questions: ['When the obstacle you named shows up, what does it usually sound like in your head?', 'What is the smallest version of your next step that you would still count as progress?'] });
  }
  return json(res, { error: 'Not found.' }, 404);
}

async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(ROOT, '.' + rel);
  if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { res.writeHead(403); return res.end('Forbidden'); }
  try {
    const st = await stat(file);
    if (st.isDirectory()) throw new Error('dir');
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    return res.end(data);
  } catch {
    const navigate = (req.headers['sec-fetch-mode'] === 'navigate') || (req.headers.accept || '').includes('text/html');
    if (navigate && !path.extname(rel)) {
      const data = await readFile(path.join(ROOT, 'index.html'));
      res.writeHead(200, { 'content-type': TYPES['.html'] });
      return res.end(data);
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('Not found');
  }
}

export function createServer(opts = {}) {
  if (opts.quiet) quiet = true;
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/__mock/config' && req.method === 'POST') {
        const { body } = await readBody(req);
        Object.assign(cfg, body || {});
        return json(res, cfg);
      }
      if (url.pathname === '/__mock/log') return json(res, log.map(({ body, ...rest }) => ({ ...rest, body })));
      if (url.pathname === '/__mock/reset' && req.method === 'POST') { log = []; Object.assign(cfg, { fail: 'none', ai: true }); return json(res, cfg); }
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      return await serveStatic(req, res, url);
    } catch (e) {
      if (!quiet) console.error(e);
      if (!res.headersSent) json(res, { error: 'Server error.' }, 500);
    } finally {
      if (!quiet && !url.pathname.startsWith('/__mock')) console.log(`${req.method} ${url.pathname} ${res.statusCode}`);
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer().listen(cfg.port, () => console.log(`SSA dev server on http://localhost:${cfg.port}  (fail=${cfg.fail}, ai=${cfg.ai})`));
}
export { cfg };
