# Knowledge v0 (ID-PLATFORM step A1, Doof DOOF-2004)
`v0.json` is a versioned taxon / photo / hazard-pair file built from the guide's species data. It is **not used by the app yet**.
- Build: `./scripts/build-knowledge-v0.sh`. Validate: `node scripts/validate-knowledge.mjs` (`--list-eating` lists copied look-alike text that mentions eating, for content review). Tests: `node scripts/test-knowledge.mjs`.
- **Taxa:** hazard only (`deadly`, `toxic`, `not_flagged`). **No edibility is stored or conveyed.** Group `fungi`; species-specific facts go in `ext` so the core works for any taxon.
- **Photos:** author, licence, source and the person-checked view where known. **Rights are tracked separately:** display (guide-published), evaluation (unreviewed) and training (not granted by default). Licensed does not mean owned.
- **Pairs:** a, b (or the external name), danger (at least the worse of the two hazards), keyDifferences, `noneAloneIsProof: true`, status `unreviewed`.
- **Never in this file:** user photos, observations, locations, emails.
