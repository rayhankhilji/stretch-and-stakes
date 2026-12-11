# Stretch & Stakes

**The Stretch–Stakes Assessment (SSA)** is a 30-minute research instrument for *Stretch–Stakes Theory* (SST). SST is a model of how self-belief turns into achievement.

**Live:** https://stretch-and-stakes.rayhankhilji.workers.dev

> Research software, for adults (18+). It is not a clinical or diagnostic tool. Results from one session are a snapshot, not a verdict.

## The idea in one paragraph

SST says four levers drive how belief becomes achievement:

| Lever | Meaning |
|---|---|
| **Stretch** (Δ) | How far your beliefs sit above or below your actual skill. |
| **Stakes** (S) | How much your self-worth rides on the outcome. |
| **Shots** | How many attempts you take. |
| **Speed** | How fast you revise your beliefs after feedback. |

The best Stretch depends on the environment:

- In **steady** worlds, calibration wins.
- In **threshold** and **convex** worlds, a moderate positive Stretch pays off, as long as Stakes stay low.
- High Stretch combined with high Stakes produces fragile, bistable behaviour: confidence that snaps under pressure, with hysteresis.

## What the assessment does

1. **Goal and environment.** You describe a real goal and classify its payoff structure (steady, threshold or convex).
2. **Personality modules.** These cover the Big Five (Mini-IPIP), the Stretch–Stakes Inventory, self-esteem (Rosenberg) and imagery habits, with interludes and a live mini-profile.
3. **Calibration games.** Numbers, Memory (spatial span) and Patterns. A Bayesian (QUEST-style) staircase estimates your skill in each domain.
4. **Imagery.** You do a guided outcome-, process- or control-imagery exercise, then answer a structured interrogation of what you imagined and how it felt.
5. **Choice blocks.** Nine blocks: you choose a difficulty, predict your score, then play. Block 5 has an unannounced stakes spike, and there are optional bonus blocks. This shows how you actually behave, not only what you report.
6. **Best Possible Self + WOOP.** You visualise your ideal life, then the AI asks two probing follow-up questions.
7. **Results.**
   - Lever scores, the say–do gaps between self-report and behaviour, and a block-by-block performance map.
   - Your environment-specific optimal Stretch.
   - A model-based profile type.
8. **AI teardown** (when enabled). Claude writes a long, theory-constrained teardown that cites the paper's evidence. You can then ask it follow-up questions in chat.

### The machine-learning part

`model/` trains a neural network by **amortised simulation-based inference** (Cranmer, Brehmer & Louppe, 2020):

- It simulates many thousands of SST agents doing *exactly this app's tasks*.
- It learns to map the full vector of 22 behavioural and self-report features back to each agent's latent parameters (Stretch, Stakes, learning rate, noise).
- The browser runs the trained network (`app/js/sbi.js`, weights in `app/data/sbi_weights.json`), so it uses your *whole combination* of answers, not each one in isolation.

**Honest caveat:** the network is trained on simulated agents, not on human data. Its outputs are model-based estimates with uncertainty intervals. They are only as valid as the model, and they should improve once real calibration data exists.

## Privacy

- Everything runs in your browser. No answers are stored on any server.
- If you request an AI teardown, a numeric summary is sent to the Worker and on to the Anthropic API, along with your goal text and imagery and Best Possible Self text. Nothing is kept after the response.
- You can export your own data as JSON.

## Run locally

```bash
npm install
npm run dev        # http://localhost:8787, with a mock AI endpoint
```

To run with the real Worker and AI, put `ANTHROPIC_API_KEY=...` in `.dev.vars` (this file is git-ignored), then:

```bash
npx wrangler dev
```

## Deploy (Cloudflare Workers)

```bash
npx wrangler deploy
```

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

The Worker serves `app/` as static assets and exposes these endpoints:

- `/api/health`
- `/api/teardown` (streamed)
- `/api/probe`
- `/api/chat` (streamed)

AI routes are rate-limited per IP and origin-checked. Without a key, the app still works and gives a full local report instead of the AI teardown.

**Cost control:** each teardown is one long Claude call. Set a monthly spend limit in the Anthropic Console.

## Repository layout

| Path | What |
|---|---|
| `app/` | The static single-page app (vanilla JS modules, no framework) |
| `worker/` | Cloudflare Worker: AI endpoints and prompts |
| `docs/SPEC.md` | Full measurement specification: items, tasks, features, scoring |
| `docs/knowledge_base.md` | The condensed theory and evidence base the AI reasons from |
| `model/` | SST simulation, app emulator, SBI training and validation |
| `dev/` | Local dev server, end-to-end tests |

## Citation

Khilji, R., & Muhamed, Y. (2026). *Stretch–Stakes Theory: How self-belief becomes achievement* [Manuscript in preparation].

## Licence

MIT. Scale items reproduced here are public-domain (IPIP) or freely usable (Rosenberg). See `docs/SPEC.md` for sources.
