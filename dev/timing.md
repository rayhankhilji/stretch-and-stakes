# Timing estimate

Target in SPEC section 1: about 30 minutes. These are desk estimates for a typical adult
on a phone, built from the item counts in the app and per-step durations taken from the
pilot (study-prototype) and common survey norms (about 4–5 s per Likert item answered one
per card with auto-advance). They are not measured on participants: re-check them against
`meta.moduleTimes` in the first pilot exports (the app records the start and end time of
every module).

| # | Module | What the participant does | Estimate |
|---|--------|---------------------------|----------|
| 0 | Welcome, consent | read about 250 words, tick 3 boxes | 1–1.5 min |
| 1 | Goal | 2 short forms (text, category, horizon, importance, 5 environment items) | 1.5 min |
| 2 | Profile | 63 one-tap items × ~4.5 s ≈ 4.7 min + 3 interludes × ~15 s | 5–6 min |
| 3 | Skill games | per game: intro ~20 s, 2 practice ~25 s, 12 adaptive trials (Numbers ~9 s, Memory ~11 s incl. the sequence display, Patterns ~10 s, each incl. ~1 s feedback); 3 games | 7–8 min |
| 4 | Imagery | pre-ratings ~20 s, 90 s script, 2 post forms ~45 s, intro ~15 s | 3 min |
| 5 | Challenge Round | intro ~30 s; per block: pick level ~8 s, predict ~5 s, 4 items ~36 s, feedback ~5 s, 4 ratings ~12 s ≈ 66 s; 9 blocks + spike re-predict + 3 bonus offers; each accepted bonus adds ~66 s | 10–11 min (1 bonus) |
| 6 | Best Possible Self | pre-ratings ~30 s, writing (minimum 120 s, most write 2.5–3 min), post ratings, WOOP ~60 s, 2 probe questions ~60 s | 5.5–6.5 min |
| 7 | Final questions | 1 short form | 0.75–1 min |
|   | **Total** | | **≈ 34–37 min** (≈ 33 with no bonus blocks) |

## Decision

The total is a few minutes over the 30-minute target, so I did **not** cut any counts:

- **Skill games (12 adaptive trials per game)** and **Challenge Round (9 blocks × 4 items)**
  are what the SBI network and the feature definitions (SPEC section 3, `model/`) were
  trained on. Fewer trials would put real participants outside the training
  distribution (e.g. wider K posteriors, fewer PE/retreat events).
- **Profile scales** (Mini-IPIP, SSI, Rosenberg) are standard instruments; dropping items
  breaks their scoring and comparability.

Instead the copy is honest: the welcome screen says "about 30–35 minutes", the per-part
list shows realistic ranges, and the progress bar's "about N min left" uses the
estimates above (`MODULES[].min` in `app/js/main.js`: 1, 1.5, 6, 7.5, 3, 10, 6, 1 = 36 min).

If the pilot confirms >35 min, the cheapest cuts with the least modelling cost are, in
order: (1) shorten the imagery script from 90 s to 60 s; (2) cap bonus blocks at 2;
(3) drop the 2 practice trials to 1 per game for participants who get the first one right.
Each saves about 0.5–1 minute.
