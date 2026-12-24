import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restartQuestion, runQuestion } from '../src/core/confirm';

const run = (name: string, confirm: boolean) => ({ name, line: `./${name}.sh --env prod`, folder: '/app', confirm });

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

test('restartQuestion shows the line that is typed again', () => {
  assert.match(restartQuestion(run('deploy', true)).detail, /types this again:\n\n\.\/deploy\.sh --env prod\n\nin \/app$/);
});
