import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { ACCELERATOR_TERMS } = await import("../src/data/acceleratorTerms.ts");
const page = await import("../src/data/acceleratorTermsPage.ts");
const { INDEXABLE_ROUTES } = await import("../scripts/seo-route-config.mjs");
const route = INDEXABLE_ROUTES.find((entry: { path: string }) => entry.path === "/accelerator-terms");
const unescape = (html: string) =>
  html.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");

test("the headline groups add up and match the published wording", () => {
  const { total, slice, noEquity, unpublished } = page.TERMS_COUNTS;
  assert.equal(total, ACCELERATOR_TERMS.length);
  assert.equal(slice + noEquity + unpublished, total);
  // A percentage read from the wording must appear in it, and no program can be in both groups.
  for (const { terms, slice: found } of page.PROGRAMS_WITH_SLICE) {
    assert.ok(terms.equity?.includes(found.label), terms.name);
    assert.ok(found.low > 0 && found.low <= found.high && found.high < 100, terms.name);
    assert.equal(page.takesNoEquity(terms), false, terms.name);
  }
});

test("equity and fee wording is read strictly", () => {
  assert.deepEqual(page.equitySlice({ equity: "10–12%" }), { label: "10–12%", low: 10, high: 12 });
  assert.equal(page.equitySlice({ equity: "SAFE (percentage not published)" }), null);
  assert.equal(page.equitySlice({}), null);
  // A free track inside a paid program is not a free program.
  assert.equal(page.chargesNoFee({ fee: "None for gBETA, its no-cost 7-week accelerator" }), false);
});

test("the crawler HTML carries every program and every published term", () => {
  assert.ok(route, "/accelerator-terms must be in INDEXABLE_ROUTES");
  assert.ok(route.title.length <= 60, route.title);
  assert.ok(route.description.length <= 160, String(route.description.length));
  const html = unescape(route.bodyHtml);
  assert.equal(html.match(/<tr>/g)?.length, ACCELERATOR_TERMS.length + 1);
  for (const terms of ACCELERATOR_TERMS) {
    for (const value of [terms.name, terms.model, terms.equity, terms.investment, terms.fee, terms.duration, terms.location, terms.sources[0]]) {
      if (value) assert.ok(html.includes(value), `${terms.name}: ${value}`);
    }
  }
});

test("the CSV has one row per program and survives commas and quotes", () => {
  const rows = page.acceleratorTermsCsv().split("\r\n");
  assert.equal(rows.length, ACCELERATOR_TERMS.length + 1);
  const [, sample] = page.acceleratorTermsCsv([{ ...ACCELERATOR_TERMS[0], name: 'A "B", C' }]).split("\r\n");
  assert.ok(sample.startsWith('"A ""B"", C",'));
});

test("the page is routed, allowlisted and linked", () => {
  assert.match(read("src/App.tsx"), /<Route path="\/accelerator-terms" element=\{<AcceleratorTermsPage \/>\} \/>/);
  assert.match(read("vercel.json"), /\|accelerator-terms\|/);
  assert.match(read("src/data/insightaPageContent.ts"), /"\/accelerator-terms"/);
  const guide = read("src/data/startupPedia/entries/acceleratorGuides.ts");
  // The guide states the number in prose, so it must follow the data.
  assert.ok(guide.includes(`published terms of ${ACCELERATOR_TERMS.length} programs](/accelerator-terms)`));
});
