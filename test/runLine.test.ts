import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closestTo, looksLikeFile, matchLine } from '../src/core/runLine';

const script = (id: string, name: string, about: { description?: string; command?: string } = {}) => ({ id, name, description: '', path: '', command: '', cwd: '', ...about });
const scripts = [script('1', 'docker'), script('2', 'docker up'), script('3', 'deploy', { description: 'Ships it to staging' }), script('4', 'Test'), script('5', 'test:unit'), script('6', 'dev'), script('7', 'dev')];
const match = (typed: string, preferred: string | null = null) => matchLine({ scripts, typed, preferred }).map((m) => [m.script.id, m.args, m.exact]);

test('matchLine takes what follows the whole name as arguments', () => {
  assert.deepEqual(match('deploy --env "a b"  --dry-run'), [['3', '--env "a b"  --dry-run', true]]);
  assert.deepEqual(match('  test '), [['4', '', true], ['5', '', false]]);
  assert.deepEqual(match('   '), []);
});

test('matchLine puts the longer name first', () => {
  assert.deepEqual(match('docker up -d'), [['2', '-d', true], ['1', 'up -d', true]]);
});

test('matchLine finds a part of a name, and what a script is about', () => {
  assert.deepEqual(match('unit'), [['5', '', false]]);
  assert.deepEqual(match('staging'), [['3', '', false]]);
  assert.deepEqual(match('dep --env dev'), [['3', '--env dev', false]]);
});

test('matchLine lets the preferred script win over one of the same name', () => {
  assert.deepEqual(match('dev'), [['6', '', true], ['7', '', true]]);
  assert.deepEqual(match('dev', '7'), [['7', '', true], ['6', '', true]]);
});

test('closestTo guesses a mistyped name and keeps the arguments', () => {
  const guess = (typed: string) => {
    const closest = closestTo(scripts, typed);
    return closest && [closest.script.id, closest.args];
  };
  assert.deepEqual(guess('dpeloy --dry-run'), ['3', '--dry-run']);
  assert.deepEqual(guess('dokcer up -d'), ['2', '-d']);
  assert.deepEqual(guess('tset'), ['4', '']);
  assert.equal(guess('npm run something'), null);
  assert.equal(closestTo([], 'dev'), null);
});

test('looksLikeFile tells a path from a command', () => {
  for (const file of ['/x/a.sh', '~/bin/tool', '~\\a.ps1', 'C:\\x\\a.bat', '/Users/A B/my script.py', '\\\\host\\a.cmd', '/usr/local/bin/tool']) assert.equal(looksLikeFile(file), true, file);
  for (const command of ['', '~', 'npm run dev', 'make', './a.sh', '/x/a.sh --env prod', 'node /x/a.js']) assert.equal(looksLikeFile(command), false, command);
});
