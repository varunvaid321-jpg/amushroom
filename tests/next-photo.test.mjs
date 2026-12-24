// Unit tests for the evidence-gated next-photo suggestion (synthetic evidence only).
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextPhoto, photoEvidence } from "../frontend/lib/next-photo.ts"; // Node 22.18 or newer reads TypeScript itself

const v = (cap, underside, stem, context, unknown = 0) => ({ cap, underside, stem, context, unknown });
const filled = (...i) => [0, 1, 2, 3, 4].map((k) => i.includes(k));

test("no evidence (no model) shows nothing", () => {
  assert.equal(nextPhoto(null, filled(0)), null);
  assert.equal(nextPhoto(undefined, filled(0)), null);
  assert.equal(nextPhoto([null, null, null, null, null], filled()), null);
});
test("clear cap-only photo suggests the underside, in the underside slot", () => {
  assert.deepEqual(nextPhoto([v(0.95, 0.05, 0.3, 0.2)], filled(0)), { view: "underside", slot: 1, action: "Add an underside photo", why: "the gills, pores or teeth under the cap" });
});
test("underside photo placed in the top slot does NOT get an underside suggestion", () => {
  const r = nextPhoto([v(0.1, 0.92, 0.2, 0.1)], filled(0));
  assert.notEqual(r?.view, "underside");
  assert.equal(r.view, "stem");
});
test("any uncertain photo shows nothing", () => {
  assert.equal(nextPhoto([v(0.6, 0.1, 0.1, 0.1)], filled(0)), null); // best view below CERTAIN
  assert.equal(nextPhoto([v(0.95, 0.1, 0.1, 0.1, 0.3)], filled(0)), null); // model says unknown
  assert.equal(nextPhoto([v(0.95, 0.1, 0.1, 0.1), v(0.5, 0.5, 0.1, 0.1)], filled(0, 1)), null);
});
test("all useful views already visible shows nothing", () => {
  assert.equal(nextPhoto([v(0.9, 0.85, 0.8, 0.9)], filled(0)), null);
});
test("role slot taken by a mislabelled photo uses the first empty slot", () => {
  const r = nextPhoto([v(0.95, 0.1, 0.1, 0.1), v(0.95, 0.1, 0.1, 0.1)], filled(0, 1));
  assert.equal(r.view, "underside"); assert.equal(r.slot, 2);
});
test("no empty slot shows nothing", () => {
  assert.equal(nextPhoto([v(0.95, 0.1, 0.1, 0.1), null, null, null, null], filled(0, 1, 2, 3, 4)), null);
});
test("a photo nobody has read yet shows nothing", () => {
  assert.equal(nextPhoto([v(0.95, 0.05, 0.1, 0.1)], filled(0, 1)), null);
});
test("a phone's first photo (Any view, slot 4) is judged by what it shows", () => {
  assert.equal(nextPhoto([null, null, null, null, v(0.95, 0.05, 0.1, 0.1)], filled(4)).slot, 1);
  assert.equal(nextPhoto([null, null, null, null, v(0.1, 0.95, 0.1, 0.1)], filled(4)).view, "stem");
  assert.equal(nextPhoto(null, filled(4)), null);
});
test("without the test flag there is never any evidence", () => {
  assert.equal(photoEvidence(), null);
});
