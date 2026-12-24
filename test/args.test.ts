import { test } from 'node:test';
import assert from 'node:assert/strict';
import { argsChoices, needsDashes } from '../src/core/args';

const script = (extra: { command?: string; args?: string; recentArgs?: string[] } = {}) => ({ command: '', args: '', recentArgs: [], ...extra });
const list = (...options: Parameters<typeof argsChoices>) => argsChoices(...options).map((c) => [c.kind, c.args]);

test('argsChoices offers the last arguments, the default ones and none', () => {
  assert.deepEqual(list({ script: script(), typed: '' }), [['none', '']]);
  assert.deepEqual(list({ script: script({ args: '-d', recentArgs: ['-a', '-b'] }), typed: '' }), [['recent', '-a'], ['recent', '-b'], ['default', '-d'], ['none', '']]);
});

test('argsChoices offers only what is typed, and the default arguments once', () => {
  assert.deepEqual(list({ script: script({ recentArgs: ['-a', '-b'] }), typed: ' -b ' }), [['typed', '-b']]);
  assert.deepEqual(list({ script: script({ args: '-d', recentArgs: ['-d'] }), typed: '  ' }), [['default', '-d'], ['none', '']]);
});

test('argsChoices says when npm would keep what is typed', () => {
  const kept = (command: string, typed: string) => argsChoices({ script: script({ command }), typed })[0]?.keptByNpm;
  assert.equal(kept('npm run dev', '--port 1'), true);
  assert.equal(kept('npm run dev', '-- --port 1'), false);
  assert.equal(kept('npm run dev', ''), false);
  assert.equal(kept('make', 'all'), false);
});

test('needsDashes is about npm scripts that have no -- yet', () => {
  for (const c of ['npm run dev', ' npm  test', 'npm start']) assert.equal(needsDashes(c), true, c);
  for (const c of ['npm run dev -- --port 1', 'npm run dev --', 'npm install', 'pnpm run dev', 'yarn dev', 'make', '']) assert.equal(needsDashes(c), false, c);
});
