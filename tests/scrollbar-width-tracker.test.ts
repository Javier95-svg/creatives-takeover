import { test } from "node:test";
import assert from "node:assert/strict";
import { createScrollbarWidthTracker } from "../src/lib/scrollbarWidthTracker.ts";

test("first measurement applies, 1px rounding flips are ignored", () => {
  const next = createScrollbarWidthTracker();
  assert.equal(next(15, 0), 15);
  assert.equal(next(16, 10), null);
  assert.equal(next(14, 20), null);
  assert.equal(next(15, 30), null);
});

test("real changes apply: a scrollbar appearing or going away", () => {
  const next = createScrollbarWidthTracker();
  assert.equal(next(0, 0), 0);
  assert.equal(next(15, 5000), 15);
  assert.equal(next(0, 10000), 0);
});

test("a value that keeps flipping is frozen at the wider width", () => {
  const next = createScrollbarWidthTracker(2000, 3);
  assert.equal(next(15, 0), 15);
  assert.equal(next(0, 100), 0);
  assert.equal(next(15, 200), 15);
  assert.equal(next(0, 300), 0);
  // Fourth change inside the burst window: frozen, and a narrowing is refused.
  assert.equal(next(15, 400), 15);
  assert.equal(next(0, 500), null);
  assert.equal(next(0, 1500), null);
  // After the freeze, changes apply again.
  assert.equal(next(0, 2600), 0);
});
