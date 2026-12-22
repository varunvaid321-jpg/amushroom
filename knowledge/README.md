# Knowledge v0 (ID-PLATFORM step A1, Doof DOOF-2004 / DOOF-2033)
Versioned taxon, photo and hazard-pair data built from a **pinned guide commit**. **No app code reads it** (`consumers: []`; the validator scans the repo to enforce this).
- **Build** (deterministic, no downloads; needs the guide repo's installed deps): `GUIDE_SHA=<40-hex> node scripts/build-knowledge-v0.mjs`
- **Validate:** `node scripts/validate-knowledge.mjs`
- **Negative tests:** `node scripts/test-knowledge.mjs`
- **Taxa:** hazard only, `deadly` / `toxic` / `not_flagged_internal`. `not_flagged_internal` means only "the guide does not flag it"; it is **not** low risk and is never shown. No edibility is stored.
- **Pair targets** are `resolved` (guide taxon, by slug or by reviewed alias in `aliases.json`), `external` (source-backed hazard in `external-hazards.json`, still `proposed`) or `unresolved`. Unresolved gives danger `unknown`. Every pair has `generalWarningRequired: true`, so unknown never suppresses the warning and never reads as safe.
- **Prose:** all look-alike text is **quarantined** in `quarantine/prose-v0.json`, unreviewed and never consumed. The machine file holds no prose.
- **Photos:** published status is kept separate from rights. Display and evaluation rights are `unverified`, training is `not_granted`, plus license name/version, identity status, and view tag status (`tagged_not_independently_verified`).
- **Never stored here:** user photos, observations, locations, emails.
