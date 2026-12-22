// Only a short code from a fixed list may describe where a visitor came from.
import assert from "node:assert"; import { test } from "node:test"; import { readFileSync } from "node:fs"; import { createRequire } from "node:module";
const require = createRequire(new URL("../frontend/package.json", import.meta.url)); const ts = require("typescript");
const js = ts.transpileModule(readFileSync(new URL("../frontend/lib/came-from.ts", import.meta.url), "utf8"), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const { siteName } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const { SOURCES } = createRequire(import.meta.url)("../src/audience.js");
test("known sites become codes, anything else is only 'other'", () => {
  for (const [from, want] of [["https://www.google.co.uk/search?q=private", "google"], ["https://www.google.com/", "google"], ["android-app://com.google.android.googlequicksearchbox/", "google"], ["https://gemini.google.com/app/1", "ai"], ["https://chatgpt.com/c/abc", "ai"], ["https://l.facebook.com/", "facebook"], ["https://out.reddit.com/", "reddit"], ["https://t.co/x", "x"], ["https://uk.search.yahoo.com/", "yahoo"], ["https://jane-doe-id42.mailer.example/", "other"], ["https://notgoogle.com/", "other"], ["https://google.com.evil.example/", "other"], ["https://guide.orangutany.com/", null], ["https://orangutany.com/", null], ["", "direct"], ["not a url", null]]) {
    assert.equal(siteName(from), want, from); if (want) assert.ok(want in SOURCES, want);
  }
});
