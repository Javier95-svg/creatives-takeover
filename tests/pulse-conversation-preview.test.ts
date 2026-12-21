import test from 'node:test';
import assert from 'node:assert/strict';
import { briefPreview } from '../src/lib/pulseConversationPreview.ts';

const LONG = `Right now, your saved positioning targets "aspiring entrepreneurs who haven't validated their business ideas," while your recent market research pulled 80 "Early-Stage Startup Incubators." The single weakest assumption behind outreach right now is assuming "aspiring entrepreneurs" share a single budget. ## How to Flesh Out the Persona
The Dashboard's recommendation is to **Define highest-value segment**. 1. Pick your mode.`;

test('a long answer becomes a short description of whole sentences', () => {
  const brief = briefPreview(LONG);
  assert.ok(brief.length <= 160, brief);
  assert.ok(brief.length >= 40, brief);
  assert.doesNotMatch(brief, /#|\*\*/);
});

test('whole sentences are kept when they fit', () => {
  const brief = briefPreview('Start with one segment. Then test it with five calls. ' + 'More detail follows here. '.repeat(10));
  assert.ok(brief.startsWith('Start with one segment. Then test it with five calls.'));
  assert.ok(brief.endsWith('here.') && brief.length <= 160, brief);
});

test('a sentence ending in a closing quote still counts as a sentence', () => {
  const answer = 'Your research pulled 80 "Early-Stage Startup Incubators." Pick one segment first. ' + 'Then more. '.repeat(20);
  assert.match(briefPreview(answer), /^Your research pulled 80 "Early-Stage Startup Incubators\." Pick one segment first\./);
});

test('one very long sentence is cut at a word with an ellipsis', () => {
  const brief = briefPreview('word '.repeat(80));
  assert.ok(brief.endsWith('…'));
  assert.ok(brief.length <= 160);
  assert.doesNotMatch(brief, /\s…$/);
});

test('a short answer is shown as it is, in plain text', () => {
  assert.equal(briefPreview('**Yes.** Open [ICP Builder](/icp).'), 'Yes. Open ICP Builder.');
  assert.equal(briefPreview(''), '');
});

test('a chat name is one trimmed line of at most 80 characters', async () => {
  const { cleanChatName, defaultChatName, savedChatName } = await import('../src/lib/pulseConversationPreview.ts');
  assert.equal(cleanChatName('  Buyer\n persona   plan '), 'Buyer persona plan');
  assert.equal(cleanChatName('x'.repeat(120)).length, 80);
  assert.equal(defaultChatName('Which channel brought my best users?'), 'Which channel brought my best users?');
  const long = defaultChatName('How should we flesh out our target buyer persona before running outreach to incubators?');
  assert.ok(long.endsWith('…') && long.length <= 61, long);
  assert.equal(savedChatName({ savedTitle: '  Persona plan ' }), 'Persona plan');
  assert.equal(savedChatName({ savedTitle: '   ' }), null);
  assert.equal(savedChatName({ savedAt: '2026-12-21' }), null);
  assert.equal(savedChatName(null), null);
});
