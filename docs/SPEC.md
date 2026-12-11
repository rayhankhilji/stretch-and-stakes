# Stretch–Stakes Assessment (SSA) — build specification v1.0

Single source of truth for the app (`app/`), the inference model (`model/` + `app/js/sbi.js`), and the API (`worker/`).
Authors: Rayhan Khilji and Yusuf Muhamed. Theory: Stretch–Stakes Theory (SST), see `model/sst_model.py`.

## 0. Principles
- ~30 minutes, enjoyable, mobile-first, works offline except the AI parts.
- Research-grade logging: every trial, choice, rating and timestamp is stored in one `session` object (autosaved to localStorage under `ssa.session.v1`; resumable after reload).
- No server-side storage. The only network calls are to our own Worker (`/api/*`), which forwards an anonymised summary to the Claude API. Participants can skip AI analysis and still get the full local report.
- 18+ only. Not a diagnostic or clinical tool. Simulation-trained estimates are labelled as such.
- `?fast=1` shortens every timer (for testing); `?condition=outcome|process|control` forces the imagery condition; `?seed=N` fixes randomness.

## 1. Flow and timing (target ≈ 30 min)
| # | Module | Approx. |
|---|---|---|
| 0 | Welcome, consent (3 checkboxes: 18+, understands not diagnostic, understands AI analysis sends anonymised summary — this last one optional, controls `session.consent.ai`) | 1 min |
| 1 | Your goal: text, category, horizon, importance + 5 goal-environment questions | 1.5 min |
| 2 | Profile: Mini-IPIP (20), SSI (24 + 1 attention), Rosenberg (10), Imagery habits (8), with short interludes | 7 min |
| 3 | Skill calibration: three games (Numbers, Memory, Patterns), each 2 practice + 12 adaptive trials | 6 min |
| 4 | Imagery (randomised outcome/process/control), pre/post ratings and fixed post-imagery interrogation | 3.5 min |
| 5 | Challenge Round: 9 blocks × 4 items rotating N,M,P; spike at block 5; up to 3 bonus blocks | 8 min |
| 6 | Best Possible Self + mental contrasting (+ 2 AI follow-up questions when available) | 5 min |
| 7 | Final questions | 1 min |
| 8 | Results dashboard → AI teardown (streamed) → follow-up chat → export | — |

## 2. Module details

### 2.1 Goal (module 1)
- `goal.text` (≤ 200 chars), `goal.category` ∈ {career, education, business, money_home, health_fitness, creative, relationships, sport, other}, `goal.horizon` ∈ {3m, 6m, 1y, 3y, 5y+}, `goal.importance` 1–7.
- Domain phrase used in SSI items: career→"my career", education→"my studies", business→"my business", money_home→"my finances", health_fitness→"my health and fitness", creative→"my creative work", relationships→"my relationships", sport→"my sport", other→"the area of my main goal".
- Environment questions:
  - `env.G1` decided: "all_or_nothing" (threshold), "builds_steadily" (steady), "few_big_wins" (convex)
  - `env.G2` luck 1–7
  - `env.G3` attempts in next year: "1","2-3","4-10","11-50","50+"
  - `env.G4` cost of a failed attempt 1–7
  - `env.G5` feedback speed: "days","weeks","months","years"
- Mapping: envType from G1; noise `s = 0.4 + 0.2*(G2-1)` (0.4..1.6).

### 2.2 Profile (module 2) — one item per card, 5-point unless stated, keyboard 1–5, auto-advance, back button
- **Mini-IPIP** (Donnellan et al., 2006; public domain IPIP). Items (R = reverse):
  E: "Am the life of the party." / "Don't talk a lot." (R) / "Talk to a lot of different people at parties." / "Keep in the background." (R)
  A: "Sympathize with others' feelings." / "Am not interested in other people's problems." (R) / "Feel others' emotions." / "Am not really interested in others." (R)
  C: "Get chores done right away." / "Often forget to put things back in their proper place." (R) / "Like order." / "Make a mess of things." (R)
  N: "Have frequent mood swings." / "Am relaxed most of the time." (R) / "Get upset easily." / "Seldom feel blue." (R)
  I: "Have a vivid imagination." / "Am not interested in abstract ideas." (R) / "Have difficulty understanding abstract ideas." (R) / "Do not have a good imagination." (R)
  Stem: "I…" ; anchors Very inaccurate … Very accurate. Scores: mean 1–5 per trait.
- **SSI** — the 24 items + attention check from `/home/user/stretch-stakes/study-prototype/index.html` (subscales stakes S1–S6, shots H1–H6, speed P1–P6, calibration C1–C6, reverse flags as there), with the domain phrase from 2.1. Shuffled. Scores: mean 1–5 per subscale after reversal. Attention item must equal 4.
- **Rosenberg Self-Esteem Scale** (public domain), 4-point Strongly disagree(1)…Strongly agree(4); reverse items 2,5,6,8,9. Total 10–40.
  1 On the whole, I am satisfied with myself. 2 At times I think I am no good at all. 3 I feel that I have a number of good qualities. 4 I am able to do things as well as most other people. 5 I feel I do not have much to be proud of. 6 I certainly feel useless at times. 7 I feel that I'm a person of worth, at least on an equal plane with others. 8 I wish I could have more respect for myself. 9 All in all, I am inclined to feel that I am a failure. 10 I take a positive attitude toward myself.
- **Imagery & mindset habits** (ours, 5-point):
  IM1 When I think about my goals, I picture the end result in vivid detail.
  IM2 When I picture my goals, I picture the specific steps I will take.
  IM3 I deliberately imagine what could go wrong and plan for it.
  IM4 After daydreaming about success, I sometimes feel as if I have already achieved it.
  IM5 I can form clear, vivid mental images.
  IM6 I believe that thinking positively about an outcome makes it more likely to happen.
  IM7 When I visualise, I see the scene through my own eyes rather than watching myself.
  IM8 My best work happens when I lose track of time.
- Interludes (between parts, one card each, ≤ 40 words, from the theory): e.g. "The same confidence boost that triples one person's results can wreck another's. The difference is Stakes: how much your self-worth rides on the outcome." After Mini-IPIP show a mini 5-bar profile.

### 2.3 Skill calibration (module 3)
Three domains, levels 1–10. Points per correct item = level (main phase only).
- **Numbers (N)**: reuse the arithmetic generator of the prototype. Free numeric input. Limit 15 s.
- **Memory (M)**: spatial span on a 4×4 grid. Span = level + 1 (2..11), no tile repeats within a sequence. Each tile lights 650 ms, 250 ms gap. Then tap tiles in order; the trial ends when span taps are made. Response limit = 3 s + 1.2 s × span. Correct iff exact order.
- **Patterns (P)**: number series, 5 terms shown, type the next. Free numeric input. Limit 20 s. Rule families by level:
  1 +k (k 1–5, small start); 2 −k; 3 ×2 or ×3 from small start; 4 +k with 2–3 digit numbers; 5 alternating +a,−b; 6 increments rising by 1 (+1,+2,+3…) or by k; 7 squares/cubes ± c (n², n²+c, n³); 8 two interleaved series (odd positions +a, even positions +b); 9 Fibonacci-like (a_n = a_{n-1}+a_{n-2}) or second-order differences; 10 alternating ×k then +c (e.g. ×2,+3,×2,+3) or a_n = 2a_{n-1}−a_{n-2}+c. Answers must be unique integers with |answer| < 100000.
- Per domain: intro card with an animated example, 2 practice items (levels 2 and 3, with correctness feedback), then 12 adaptive trials, no feedback.
- **Bayesian adaptive estimation (QUEST-style)**: grid θ ∈ [0, 11] step 0.05; prior Normal(5, 2.5²). Likelihood p(correct | L, θ) = 0.04·0.0 + (1−0.04)·σ((θ − L)/β), β = 0.9 (lapse 0.04, guess 0). Next level = clamp(round(E[θ] − 1.0), 1, 10). K_d = posterior mean, K_sd = posterior SD.
- **Rapid-guess flag** (response-time effort, Wise & Kong, 2005): the response is INCORRECT and too fast to be a real attempt: N: rt < 1500 ms and level ≥ 3; P: rt < 2000 ms; M: response time < 300 ms × span. (Fast correct answers are fluency, not guessing: in the pilot, 5 × 11 answered correctly in 1.3 s must not be flagged.) Rapid trials do NOT update the posterior; they are logged with `rapid: 1`. If ≥ 3 rapid trials in a domain, show a kind "take your time — accuracy matters" note once.
- Timeouts count as incorrect (not rapid).

### 2.4 Imagery (module 4)
- Random condition (unless forced): outcome / process / control (stored `imagery.condition`, `assignment`).
- Pre: `energy` 1–7 ("How energised do you feel right now?"), `calm` 1–7, `expectPct` 0–100 ("Compared with other people, how well do you expect to do in the Challenge Round?").
- 90 s guided script with a breathing-circle animation and a timer (fast mode 3 s). Scripts are about the upcoming Challenge Round:
  - outcome: having already finished with a top score, the number on screen, feeling proud, telling someone.
  - process: reading each problem carefully, holding numbers and tile positions in mind, checking, recovering calmly after a miss, picking a level that stretches you.
  - control: a familiar walk or route in neutral detail.
- **Post-imagery interrogation** (fixed): `vividness` 1–7; `perspective` own_eyes / observer / mixed; `focus` 1 (only the result) … 7 (only the steps); `obstacles` none / briefly / in_detail; `feltAchieved` 1–7 ("While imagining, how much did it feel like you had already succeeded?"); `energy` 1–7; `calm` 1–7; `mindWandering` 1–7; `expectPct` 0–100; `description` free text (optional, ≤ 400 chars).

### 2.5 Challenge Round (module 5)
- 9 blocks × 4 items, domains in order N,M,P,N,M,P,N,M,P. Bonus blocks continue the rotation (max 3).
- Each block:
  1. Choose level 1–10 (ladder UI showing points per correct = level, running total).
  2. Predict correct 0–4 (`predicted`) and confidence in that prediction 0–100 (`confidence`).
  3. **Spike (block 5 only)**: after choice and prediction, announce: "Challenge Spike! This block plays 3 levels harder than you chose (level X)." Then re-predict (`predictedRevised`). Presented level = min(10, chosen + 3). After the block: "The spike is over. Every block from now on plays at exactly the level you choose." (This fixes the pilot's ambiguity; the spike can no longer be gamed because it is announced after the choice.)
  4. Four items at the presented level, no per-item feedback.
  5. Feedback: "k/4 correct, +points".
  6. Ratings 1–7: `absorption` ("How absorbed were you?"), `challengeSkill` bipolar (1 far too easy, 4 just right, 7 far too hard), `threat` ("How much were you worried about how you were doing?"), `stateStakes` ("How much did this result matter to how you feel about yourself?").
- After block 9: offer bonus block (points count) or finish, up to 3 times. Record each decision with RT.
- Rapid-guess flags as in 2.3. Item time limits as in 2.3.

### 2.6 Best Possible Self + mental contrasting (module 6)
- Pre: `energy` 1–7, `goalExpectancy` 0–100 ("How likely is it that you achieve your main goal?").
- Writing (King, 2001): "Imagine your life {horizon} from now. Everything has gone as well as it possibly could, and you achieved: {goal}. Write what you see, in the present tense, as vividly as you can." Minimum 120 s (fast mode 3 s), textarea, live timer.
- Post-interrogation: `vividness` 1–7, `feltAchieved` 1–7, `energy` 1–7, `realism` 0–100, `goalExpectancy` 0–100, `goalStakes` 1–7 ("If this goal failed, how much would it change how you feel about yourself?").
- Mental contrasting / WOOP: `obstacle` (text: "What is the main obstacle inside you that could stop this?"), `plan` (text: "If that obstacle shows up, then I will…"), `nextStep` (text: "One concrete step in the next 7 days").
- AI probe: POST `/api/probe` `{goal, horizon, bps, obstacle, plan}` → `{questions:[string,string]}`; show both, collect answers (`probe.qa`). If the API fails or consent.ai is false, use fixed questions: "What would you need to believe about yourself to take that step?" and "What will you do if the first attempt does not work?".

### 2.7 Final (module 7)
- Self-placement percentile 0–100 for Numbers, Memory, Patterns; `effort` 1–7; `outsideHelp` yes/no; `honesty` "Should we use your data?" yes/no.

## 3. Analysis (app/js/analysis.js) — exact definitions
Notation: σ = logistic, β = 0.9, lapse λ = 0.04. For domain d: K_d (posterior mean). P_d(L) = (1−λ)·σ((K_d − L)/β).
For main block b (bonus blocks included unless stated): domain d_b, chosen c_b, presented L_b, predicted n̂_b (initial), correct k_b ∈ 0..4.
- p̂_b = clamp((n̂_b + 0.5)/5, 0.05, 0.95).
- **Belief Stretch** Δ_b = logit(p̂_b) − logit(clamp(P_d(c_b), 0.02, 0.98)) (uses the chosen level, also on the spike block, because the prediction was made before the announcement).
- **Choice gap** g_b = (c_b − K_d)/β.
- **Prediction error** PE_b = k_b/4 − p̂_b' where p̂_b' uses predictedRevised on the spike block, else p̂_b.
- Believed skill B_b = c_b + β·logit(p̂_b).
- Expected points at level L: 4·L·P_d(L). Optimal level L*_d = argmax_L. **Points efficiency** = Σ_b E[points at c_b] / Σ_b E[points at L*_{d_b}] over non-spike blocks.
- **Flow peak**: fit absorption ~ a + b·x + c·x² by least squares, x = P_d(L_b), all blocks; if c < 0 and peak in [0,1], flowPeak = −b/(2c), else null. Also mean absorption in bins x < .5, .5–.75, .75–.9, ≥ .9.
- **Speed**: for each domain, update the calibration posterior with main-phase trials (non-rapid) → K_d^post; ΔK_d = K_d^post − K_d.

### 3.1 Feature vector for the inference model (keys are fixed; NaN-safe: use the stated default when undefined)
| key | definition | default |
|---|---|---|
| f_stretch_mean | mean Δ_b over non-spike main blocks (1–9 excl. 5) | 0 |
| f_stretch_sd | SD of those Δ_b | 0 |
| f_choice_gap | mean g_b over non-spike main blocks | 0 |
| f_q | mean p̂_b over non-spike main blocks | 0.75 |
| f_pe_bias | mean PE_b over main blocks 1–9 | 0 |
| f_pe_abs | mean abs PE_b over main blocks 1–9 | 0.25 |
| f_threat_mean | mean threat rating (1–7) blocks 1–9 | 4 |
| f_threat_react | OLS slope of threat on (−PE_b), blocks 1–9 | 0 |
| f_state_stakes | mean stateStakes blocks 1–9 | 4 |
| f_retreat | mean (g_{b+1} − g_b) after failure blocks, k_b/4 ≤ 0.5 (b, b+1 within 1–9, b+1 not the spike). SST threat is driven by outcome vs aim, not by the prediction: the pilot participant predicted 1/6 at level 10, scored 0/6, then dropped to level 1 | 0 |
| f_advance | mean (g_{b+1} − g_b) after success blocks, k_b/4 ≥ 0.75 (same rules) | 0 |
| f_spike_revision | (predictedRevised − predicted)/4 on block 5 | 0 |
| f_spike_threat | threat(block 5) − mean threat(blocks 1–4) | 0 |
| f_bonus | number of bonus blocks played (0–3) | 0 |
| f_rapid_rate | rapid trials / all trials in the main phase | 0 |
| f_asym | mean ΔB after PE>0.1 divided by mean PE over those, minus the same after PE<−0.1 (ΔB_b = B_{b'} − B_b, b' = next block in the same domain); clip to [−5, 5] | 0 |
| f_ssi_stakes | SSI stakes mean 1–5 | 3 |
| f_ssi_shots | SSI shots mean | 3 |
| f_ssi_calibration | SSI calibration mean | 3 |
| f_rses | Rosenberg total 10–40 | 25 |
| f_absorption | mean absorption blocks 1–9 | 4 |
| f_speed | mean ΔK_d over the three domains | 0 |

`app/js/sbi.js` (written by the model team) exports `async function loadSBI(url)` and `infer(features)` returning
```
{ version, delta:{mean,lo,hi}, S:{mean,lo,hi}, q:{mean,lo,hi}, a:{mean,lo,hi},
  types:{ underconfident_safe, underconfident_fragile, quiet_ego, fragile_perfectionist, secure_overconfident, fragile_grandiose }, // probabilities summing to 1
  note: "Estimated by a neural network trained on 200k simulated SST agents; not yet validated on human data." }
```
Type regions (ground truth in simulation): Δ < −0.25 / −0.25 ≤ Δ ≤ 0.75 / Δ > 0.75 × S < 0.5 / S ≥ 0.5 →
under&low = underconfident_safe, under&high = underconfident_fragile, mid&low = quiet_ego, mid&high = fragile_perfectionist, over&low = secure_overconfident, over&high = fragile_grandiose.

`app/data/delta_star.json` (model team): Δ* and relative achievement curves by envType × S (0,0.1..1) × s (0.4,0.8,1.2,1.6) computed with the SST simulator, plus helper `deltaStar(envType, S, s)` and `relAchievement(envType, S, s, delta)` in `sbi.js`.

### 3.2 Lever indices (0–100, shown on dashboard)
- Stretch (RCI) = clamp(50 + 20·f_stretch_mean). Zones: < 45 under, 45–65 optimal band, > 65 over (the original sketch's zones).
- Stakes = 100 × mean of [(ssi_stakes−1)/4, (state_stakes−1)/6, clamp01(0.5 + f_threat_react/2), (goalStakes−1)/6].
- Shots = 100 × mean of [(ssi_shots−1)/4, f_bonus/3, 1 − min(1, 5·f_rapid_rate)].
- Speed = 100 × mean of [(ssi_speed−1)/4, clamp01(0.5 + f_speed/2), clamp01(0.5 + f_choice_gap/4)].
- Calibration accuracy = 100 × (1 − min(1, 2·f_pe_abs)).

### 3.3 Say–do gaps (z-like, shown as statements)
- Shots: high SSI shots (≥ 3.5) but 0 bonus blocks or rapid rate > .1 → "says persistent, behaved cautious".
- Calibration: SSI calibration vs f_pe_abs.
- Stakes: SSI stakes low (≤ 2.5) but threat reactivity > 1 → "reacts more than reports".
- Challenge: SSI item P3 ("I practise at a level just beyond…") ≥ 4 but f_choice_gap < −0.5.
- Imagery: IM6 (manifestation belief) vs measured energy change after outcome-focused imagery.

## 4. API (worker)
- `GET /api/health` → `{ok:true, ai:boolean}`.
- `POST /api/teardown` body `{summary}` (≤ 60 KB) → `text/plain; charset=utf-8` streamed markdown.
- `POST /api/probe` body `{goal, horizon, bps, obstacle, plan}` → JSON `{questions:[q1,q2]}`.
- `POST /api/chat` body `{summary, teardown, messages:[{role,content}...]}` (≤ 12 turns) → streamed markdown.
- Errors: JSON `{error}` with status 4xx/5xx; 429 when rate limited. The client must handle every failure gracefully (local report still works).

`summary` (built by `app/js/summary.js`): goal, env answers, all scores, K per domain ± sd, block table (domain, chosen, presented, predicted, revised, confidence, correct, Δ_b, g_b, PE_b, ratings), features, lever indices, say–do gaps, SBI output, deltaStar for the user's goal environment and estimated S, imagery pre/post + interrogation, BPS ratings and texts, probe Q&A, final self-placements, timing, flags. No name, email, IP or user agent.

## 5. Results page
Dashboard (client-side): headline card (type + lever indices), "Your curve" (relative achievement vs Stretch for their goal environment at their estimated S, with their position and Δ*, plus the RCI zones), per-domain skill vs choice chart, block timeline (chosen vs K, prediction vs result, threat & absorption), flow map (absorption vs success probability with fitted curve), imagery effects (pre→post energy/expectation), Big Five bars, self-esteem × contingency quadrant (secure / fragile / etc.), say–do gaps, SBI type probabilities with the simulation caveat. Then the streamed AI teardown, then the follow-up chat, then export (JSON, CSV of trials, copy report) and a citation for the paper.
