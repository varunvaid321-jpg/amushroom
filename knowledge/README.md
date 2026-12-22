# Knowledge v0 (ID-PLATFORM step A1, Doof DOOF-2004 / DOOF-2033)
Versioned taxon, photo and hazard-pair data built from a **pinned guide commit**. **No app code reads it** (`consumers: []`; the validator scans the repo to enforce this).
- **Build** (deterministic, no downloads; needs the guide repo's installed deps): `GUIDE_SHA=<40-hex> node scripts/build-knowledge-v0.mjs`
- **Validate:** `node scripts/validate-knowledge.mjs`
- **Negative tests:** `node scripts/test-knowledge.mjs`
- **Taxa:** hazard is `deadly` / `toxic` / `unknown`. Every taxon the guide does not flag is `unknown` (unreviewed), never low risk. `guideFlag` keeps the raw internal fact, and `hazardReview` is `unreviewed` until evidence (ref, reviewer, date, sources) is added. No edibility is stored.
- **Pair targets:**
  - `resolved`: the guide's own slug, and the name must name that taxon.
  - `candidate` / `candidate_external`: a **proposed** alias in `aliases.json`, never shown as reviewed. External hazards are `candidate` with tertiary sources only; `verified` needs a primary source plus evidence.
  - `unresolved`
  Candidates are always at least `unknown`. Unresolved gives danger `unknown`. Every pair has `generalWarningRequired: true`, so unknown never suppresses the warning and never reads as safe.
- **Prose:** all look-alike text is **quarantined** in `quarantine/prose-v0.json`, unreviewed and never consumed. The machine file holds no prose.
- **Strict schema:** unknown fields and invalid statuses are rejected. Nothing can be `cleared`, `verified` or `reviewed` without evidence (ref, reviewer, date); rights clearance also needs an exact license version or a public-domain basis.
- **Photos:** published status is kept separate from rights. Display and evaluation rights are `unverified`, training is `not_granted`, plus license name/version, identity status, and view tag status (`tagged_not_independently_verified`).
- **Never stored here:** user photos, observations, locations, emails.
