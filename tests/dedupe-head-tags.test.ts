import { test } from "node:test";
import assert from "node:assert/strict";
import { dedupeStaticHeadTags, headTagKey, type HeadTagLike } from "../src/lib/dedupeHeadTags.ts";

const make = (tagName: string, attrs: Record<string, string>, removed: string[]): HeadTagLike => ({
  tagName,
  getAttribute: (name) => attrs[name] ?? null,
  hasAttribute: (name) => name in attrs,
  remove: () => removed.push(`${tagName}:${attrs.name ?? attrs.property ?? attrs.rel}${"data-rh" in attrs ? ":rh" : ""}`),
});

test("static tags with a Helmet twin are removed, Helmet tags stay", () => {
  const removed: string[] = [];
  const tags = [
    make("META", { name: "description", content: "static" }, removed),
    make("LINK", { rel: "canonical", href: "https://creatives-takeover.com/" }, removed),
    make("META", { property: "og:title", content: "static" }, removed),
    make("META", { name: "description", content: "helmet", "data-rh": "true" }, removed),
    make("LINK", { rel: "canonical", href: "https://creatives-takeover.com/", "data-rh": "true" }, removed),
    make("META", { property: "og:title", content: "helmet", "data-rh": "true" }, removed),
  ];
  assert.equal(dedupeStaticHeadTags(tags), 3);
  assert.deepEqual(removed.sort(), ["LINK:canonical", "META:description", "META:og:title"]);
});

test("static tags without a Helmet twin are kept", () => {
  const removed: string[] = [];
  const tags = [
    make("META", { name: "viewport", content: "width=device-width" }, removed),
    make("META", { name: "twitter:card", content: "summary_large_image" }, removed),
    make("META", { charset: "utf-8" }, removed),
    make("LINK", { rel: "icon", href: "/favicon.ico" }, removed),
    make("META", { name: "description", content: "helmet", "data-rh": "true" }, removed),
  ];
  assert.equal(dedupeStaticHeadTags(tags), 0);
  assert.deepEqual(removed, []);
});

test("keys are case-insensitive and ignore tags we do not manage", () => {
  const noop: string[] = [];
  assert.equal(headTagKey(make("meta", { property: "OG:Title" }, noop)), "meta:property:og:title");
  assert.equal(headTagKey(make("link", { rel: "Canonical" }, noop)), "link:canonical");
  assert.equal(headTagKey(make("link", { rel: "stylesheet" }, noop)), null);
  assert.equal(headTagKey(make("meta", { charset: "utf-8" }, noop)), null);
});

test("a removed static tag comes back once Helmet drops its twin", async () => {
  const { restoreStaticHeadTags } = await import("../src/lib/dedupeHeadTags.ts");
  const removed: string[] = [];
  const staticDescription = make("META", { name: "description", content: "static" }, removed);
  const staticCanonical = make("LINK", { rel: "canonical", href: "https://creatives-takeover.com/" }, removed);
  const helmetDescription = make("META", { name: "description", content: "helmet", "data-rh": "true" }, removed);
  const helmetCanonical = make("LINK", { rel: "canonical", href: "https://creatives-takeover.com/", "data-rh": "true" }, removed);
  const stash = new Map<string, HeadTagLike>();

  assert.equal(dedupeStaticHeadTags([staticDescription, staticCanonical, helmetDescription, helmetCanonical], stash), 2);
  assert.equal(stash.size, 2);

  // Helmet still owns both: nothing to restore.
  assert.deepEqual(restoreStaticHeadTags([helmetDescription, helmetCanonical], stash), []);

  // The app crashed and Helmet removed its description: only that one comes back.
  assert.deepEqual(restoreStaticHeadTags([helmetCanonical], stash), [staticDescription]);
  assert.equal(stash.size, 1);
});
