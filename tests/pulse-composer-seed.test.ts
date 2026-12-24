import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import {
  ICP_DRAFT_PULSE_QUESTION,
  PULSE_COMPOSER_SEED_TTL_MS,
  pulseComposerSeedKey,
  takePulseComposerSeed,
  writePulseComposerSeed,
} from "../src/lib/pulseComposerSeed.ts";

const values = new Map<string, string>();
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, String(value)); },
    removeItem: (key: string) => { values.delete(key); },
  },
});

beforeEach(() => values.clear());

test("a seed is read once, for the user who wrote it", () => {
  writePulseComposerSeed("user-a", ICP_DRAFT_PULSE_QUESTION, 1_000);
  assert.equal(takePulseComposerSeed("user-b", 1_000), null);
  assert.equal(takePulseComposerSeed("user-a", 1_001), ICP_DRAFT_PULSE_QUESTION);
  assert.equal(takePulseComposerSeed("user-a", 1_002), null);
});

test("an expired or malformed seed is dropped, not shown", () => {
  writePulseComposerSeed("user-a", "Old question", 0);
  assert.equal(takePulseComposerSeed("user-a", PULSE_COMPOSER_SEED_TTL_MS + 1), null);
  assert.equal(values.size, 0);
  values.set(pulseComposerSeedKey("user-a"), "{not json");
  assert.equal(takePulseComposerSeed("user-a"), null);
  values.set(pulseComposerSeedKey("user-a"), JSON.stringify({ text: 42, expiresAt: Date.now() + 1_000 }));
  assert.equal(takePulseComposerSeed("user-a"), null);
});

test("blank text writes nothing", () => {
  writePulseComposerSeed("user-a", "   ");
  assert.equal(values.size, 0);
});

test("Pulse Home places the seed in the composer and never sends it", () => {
  const live = readFileSync(new URL("../src/components/pulse/PulseHomeLive.tsx", import.meta.url), "utf8");
  const view = readFileSync(new URL("../src/components/pulse/PulseHomeView.tsx", import.meta.url), "utf8");
  assert.match(live, /takePulseComposerSeed\(userId\)/);
  assert.match(live, /composerSeed=\{composerSeed\}/);
  const effect = view.slice(view.indexOf("if (!composerSeed) return;"), view.indexOf("}, [composerSeed]);"));
  assert.match(effect, /setInput\(current => current \|\| composerSeed\)/);
  assert.doesNotMatch(effect, /send\(|onSend/);
});
