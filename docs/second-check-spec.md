# Spec: Orangutany second check (deadly look-alike guard)

Status: **spec only, no integration.** Owner: Varun. Written 19 Dec 2026.

## Goal
Kindwise returns possible species. A second, independent check should catch the case that matters most: a **deadly or toxic species shown as, or near, an edible match**. The check never says a mushroom is safe. It can only (a) add a stronger warning or (b) abstain.

## What it does at runtime (target)
1. Input: the user's photos + Kindwise top-5 with scores.
2. For each edible or caution candidate, look up its known dangerous look-alikes (guide data: `lookAlikes` with edibility `toxic`/`deadly`).
3. Second model scores the photos against each danger look-alike.
4. Output one of:
   - `warn`: a dangerous look-alike scores within a margin of the edible match. Show a red "Could also be **Death Cap** (deadly). Compare before doing anything" panel with side-by-side reference photos.
   - `abstain`: photos too poor or scores too flat. Show "We can't tell from these photos" and the never-eat note; hide edibility labels.
   - `pass`: no dangerous look-alike is close. Normal result **plus the standing never-eat note** (pass is never "safe").

## Phases
| Phase | Work | Exit criteria |
|---|---|---|
| 0. Benchmark | Build a held-out set of ~1,000 photos: 20 deadly/toxic species + their edible look-alikes (chanterelle/Jack O'Lantern, morel/false morel, puffball/young Amanita, honey fungus/Galerina, field mushroom/destroying angel…). Photo-level licence (CC BY/BY-SA/CC0) and iNaturalist research-grade only; labels **reviewed by a qualified mycologist** (paid reviewer or club), not by us. | Set frozen; reviewer sign-off; licences logged |
| 1. Measure Kindwise alone | Run the benchmark through current flow. Record: how often a deadly species is ranked below an edible one, and how often it is missing from top-5. | Baseline report |
| 2. Candidate second model | Options, cheapest first: (a) rules on Kindwise top-5 + look-alike table (no new model); (b) a vision LLM asked one narrow question per danger pair; (c) a small fine-tuned classifier on the danger pairs. | Each option's miss rate on deadly cases, false-alarm rate, cost/scan, latency |
| 3. Shadow test | Run the chosen check on real scans **without showing users**; log what it would have said. 4 weeks minimum. | Deadly-miss rate below target; warn rate tolerable (<15% of edible results) |
| 4. Release behind a flag | Show `warn`/`abstain` to 10% → 50% → 100%. | No rise in complaints; scan completion steady |

## Targets (proposed, Varun to confirm)
- Deadly look-alike **missed** (dangerous species present, check says pass): **< 1%** on the benchmark.
- Abstain on photos the reviewer marks "not identifiable": **> 90%**.
- Added cost: < $0.01 per scan; added latency: < 1.5 s.

## Rules that never change
- No output ever says "safe", "edible confirmed", or similar.
- When unsure, abstain. A false alarm is acceptable; a missed deadly look-alike is not.
- Benchmark photos are never used for training the model they evaluate.

## Open decisions for Varun
1. Budget for a mycologist reviewer (estimate: a few hundred dollars for one pass over 1,000 photos).
2. Which option in phase 2 to try first (recommend (a) rules, then (b)).
3. Confirm targets above.
