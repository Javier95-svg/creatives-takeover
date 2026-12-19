import { test } from "node:test";
import assert from "node:assert/strict";
import { createErrorReportThrottle, isBenignErrorMessage } from "../src/lib/errorReportThrottle.ts";

test("a repeating error is sent once a minute", () => {
  const shouldSend = createErrorReportThrottle(60_000, 10);
  assert.equal(shouldSend("window_error:boom", 0), true);
  assert.equal(shouldSend("window_error:boom", 250), false);
  assert.equal(shouldSend("window_error:boom", 59_999), false);
  assert.equal(shouldSend("window_error:boom", 60_000), true);
});

test("no more than the cap in any minute, whatever the messages", () => {
  const shouldSend = createErrorReportThrottle(60_000, 3);
  assert.equal(shouldSend("a", 0), true);
  assert.equal(shouldSend("b", 1), true);
  assert.equal(shouldSend("c", 2), true);
  assert.equal(shouldSend("d", 3), false);
  assert.equal(shouldSend("d", 60_001), true);
});

test("browser noise is recognised, real errors are not", () => {
  assert.equal(isBenignErrorMessage("ResizeObserver loop completed with undelivered notifications."), true);
  assert.equal(isBenignErrorMessage("ResizeObserver loop limit exceeded"), true);
  assert.equal(isBenignErrorMessage("Script error."), true);
  assert.equal(isBenignErrorMessage("Cannot read properties of undefined (reading 'default')"), false);
  assert.equal(isBenignErrorMessage(undefined), false);
});
