import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restartQuestion, runQuestion } from '../src/core/confirm';

const run = (name: string, confirm: boolean, news = false) => ({ name, line: `./${name}.sh --env prod`, folder: '/app', confirm, news });

test('runQuestion asks nothing when no script wants it', () => {
  assert.equal(runQuestion([]), null);
  assert.equal(runQuestion([run('dev', false), run('test', false)]), null);
});

test('runQuestion shows the whole line of the one script', () => {
  assert.deepEqual(runQuestion([run('deploy', true)]), { message: 'Run "deploy"?', detail: './deploy.sh --env prod\n\nin /app', yes: 'Run' });
});

test('runQuestion asks once for many, and names only those that want it', () => {
  const question = runQuestion([run('dev', false), run('deploy', true), run('wipe', true)]);
  assert.equal(question?.message, 'Run all 3 scripts?');
  assert.equal(question?.detail, 'These are set to ask first:\n\ndeploy: ./deploy.sh --env prod\nwipe: ./wipe.sh --env prod');
  assert.match(runQuestion([run('dev', false), run('deploy', true)])?.detail ?? '', /^This one is set/);
});

test('runQuestion shows what the project shares before it runs for the first time', () => {
  assert.deepEqual(runQuestion([run('seed', false, true)]), { message: 'Run "seed"?', detail: 'This script comes with the project, and it is new or has changed since you ran it.\n\n./seed.sh --env prod\n\nin /app', yes: 'Run' });
  assert.equal(runQuestion([run('dev', false), run('seed', true, true), run('wipe', true)])?.detail, 'This one comes with the project, new or changed since you ran it:\n\nseed: ./seed.sh --env prod\nin /app\n\nThis one is set to ask first:\n\nwipe: ./wipe.sh --env prod');
});

test('restartQuestion shows the line that is typed again', () => {
  assert.match(restartQuestion(run('deploy', true)).detail, /types this again:\n\n\.\/deploy\.sh --env prod\n\nin \/app$/);
});
