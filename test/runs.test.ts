import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFree, isLive, nextState, shownRun } from '../src/core/runs';
import type { RunEvent, RunState } from '../src/core/runs';

const after = (...events: RunEvent[]): RunState => events.reduce(nextState, { kind: 'starting' });
const started: RunEvent = { type: 'started', same: true, at: 1 };
const ended = (code: number | null): RunEvent => ({ type: 'ended', code, at: 2 });
const outcome = (state: RunState) => (state.kind === 'ended' ? [state.outcome, state.code] : state.kind);

test('a run starts, runs and ends by its exit code', () => {
  assert.deepEqual(after(started), { kind: 'running', since: 1, stopping: false });
  assert.deepEqual(after(started, ended(0)), { kind: 'ended', outcome: 'ok', code: 0, at: 2 });
  assert.deepEqual(outcome(after(started, ended(3))), ['failed', 3]);
  assert.deepEqual(outcome(after(started, ended(null))), ['unknown', null]);
});

test('a run that was stopped has not failed', () => {
  assert.deepEqual(after(started, { type: 'stopping' }), { kind: 'running', since: 1, stopping: true });
  assert.deepEqual(outcome(after(started, { type: 'stopping' }, ended(1))), ['stopped', 1]);
  for (const code of [130, 3221225786, -1073741510]) assert.deepEqual(outcome(after(started, ended(code))), ['stopped', code]);
});

test('a closed terminal ends the run', () => {
  assert.deepEqual(outcome(after(started, { type: 'closed', code: null, at: 2 })), ['stopped', null]);
  assert.deepEqual(outcome(after(started, { type: 'closed', code: 5, at: 2 })), ['failed', 5]);
  assert.deepEqual(outcome(after({ type: 'closed', code: null, at: 2 })), ['stopped', null]);
  assert.deepEqual(outcome(after(started, ended(0), { type: 'closed', code: null, at: 3 })), ['ok', 0]);
});

test('a shell that tells nothing is not taken for a run', () => {
  assert.deepEqual(after({ type: 'silent' }), { kind: 'silent' });
  assert.equal(isLive(after({ type: 'silent' })), false);
  assert.deepEqual(outcome(after({ type: 'silent' }, { type: 'closed', code: null, at: 2 })), ['unknown', null]);
  assert.equal(after({ type: 'silent' }, started).kind, 'running');
  assert.equal(after(started, { type: 'silent' }).kind, 'running');
});

test('after the end only the same line is the run again', () => {
  assert.deepEqual(outcome(after(started, ended(1), { type: 'started', same: false, at: 5 }, ended(0))), ['failed', 1]);
  assert.deepEqual(after(started, ended(1), { type: 'started', same: true, at: 5 }), { kind: 'running', since: 5, stopping: false });
});

test('shownRun prefers the last run that is live', () => {
  const run = (id: string, state: RunState) => ({ id, state });
  const live = after(started);
  const over = after(started, ended(0));
  assert.equal(shownRun([run('a', live), run('b', live), run('c', over)])?.id, 'b');
  assert.equal(shownRun([run('a', over), run('b', over)])?.id, 'b');
  assert.equal(shownRun([]), undefined);
});

test('only the terminal of a run that is surely over can be used again', () => {
  const free = (state: RunState, busy = false) => isFree({ state, busy });
  for (const over of [after(started, ended(0)), after(started, ended(1)), after(started, ended(130))]) assert.equal(free(over), true);
  assert.equal(free(after(started, ended(0)), true), false);
  for (const other of [after(), after(started), after({ type: 'silent' }), after(started, ended(null))]) assert.equal(free(other), false);
});
