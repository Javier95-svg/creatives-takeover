import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));
const cards = read('src/components/home/nutshellCards.ts').toString();
const section = read('src/components/ValuePropositionCards.tsx').toString();

/** The six approved images, in the order the cards show them. */
const APPROVED: [string, string][] = [
  ['workspace.webp', '31ac63510a9526116aa9ebdc5f4f605e49e53291f1a8a86e6b102a2feb7c8e87'],
  ['pulse.webp', '71d3323e908e249c5d9b81a8b14e3ac4bf07f4fef4e00defda4afa86bfa5d34f'],
  ['people.webp', '9a899ca382395a3569756ca3d2b007ce0aa1af634295f888bb455ef20446d0c8'],
  ['founder-id.jpg', '36f46fba20e1045ea3316848f30c5a60530a687bd61f04b5e663534677e715bc'],
  ['insighta.webp', '5435653d96d209d6883dacef33ff1032291ec24382745448de6ae30dc4e7359b'],
  ['startup-pedia.webp', 'f724030bf9d5708198511221441acc8605fb99bb60ba04f6a3f81b029fa8f1d6'],
];

test('the Nutshell section ships exactly the six approved images', () => {
  assert.deepEqual(readdirSync(new URL('../src/assets/nutshell', import.meta.url)).sort(), APPROVED.map(([name]) => name).sort());
  for (const [name, hash] of APPROVED) {
    assert.equal(createHash('sha256').update(read(`src/assets/nutshell/${name}`)).digest('hex'), hash, `${name} changed`);
  }
});

test('the six cards keep their order', () => {
  const file = Object.fromEntries([...cards.matchAll(/import (\w+) from '@\/assets\/nutshell\/([\w.-]+)'/g)].map((match) => [match[1], match[2]]));
  assert.deepEqual([...cards.matchAll(/^ +image: (\w+),/gm)].map((match) => file[match[1]]), APPROVED.map(([name]) => name));
});

test('no other image source can reach the section', () => {
  for (const source of [cards, section]) {
    assert.doesNotMatch(source, /https?:\/\/|supabase|localStorage|Math\.random|image_url/i);
  }
  assert.match(section, /src=\{card\.image\}/);
});
