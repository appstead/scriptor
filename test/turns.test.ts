import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Outcome } from '../src/core/runs';
import { haltAt } from '../src/core/turns';

const at = (outcome: Outcome, code: number | null, left = ['deploy']) => haltAt({ name: 'build', state: { kind: 'ended', outcome, code, at: 1 }, left });

test('the queue goes on only after a script that ended well', () => {
  assert.equal(at('ok', 0), null);
  assert.deepEqual(at('failed', 2), { kind: 'error', text: '"build" failed with exit code 2, so "deploy" did not run.' });
  assert.deepEqual(at('stopped', 130), { kind: 'info', text: '"build" was stopped, so "deploy" did not run.' });
  assert.deepEqual(at('unknown', null), { kind: 'error', text: 'The shell did not say how "build" ended, so "deploy" did not run.' });
});

test('a shell that tells nothing ends the queue, and says why', () => {
  assert.match(haltAt({ name: 'build', state: { kind: 'silent' }, left: ['deploy'] })?.text ?? '', /^The shell does not tell when "build" ends, so "deploy" did not run\. .*shell integration/);
});

test('what did not run is named, unless it is a lot', () => {
  assert.match(at('failed', 1, ['a', 'b'])?.text ?? '', /so "a" and "b" did not run/);
  assert.match(at('failed', 1, ['a', 'b', 'c'])?.text ?? '', /so "a", "b", and "c" did not run/);
  assert.match(at('failed', 1, ['a', 'b', 'c', 'd'])?.text ?? '', /so the other 4 did not run/);
});

test('nothing is said about the last script', () => {
  assert.equal(at('failed', 1, []), null);
  assert.equal(haltAt({ name: 'build', state: { kind: 'silent' }, left: [] }), null);
});
