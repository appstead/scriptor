import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClientMessage } from '../src/protocol';

test('parseClientMessage accepts the known messages', () => {
  assert.deepEqual(parseClientMessage({ type: 'ready' }), { type: 'ready' });
  assert.deepEqual(parseClientMessage({ type: 'import' }), { type: 'import' });
  assert.deepEqual(parseClientMessage({ type: 'scope', scope: 'project' }), { type: 'scope', scope: 'project' });
  assert.deepEqual(parseClientMessage({ type: 'run', id: 'a1', args: null }), { type: 'run', id: 'a1', args: null });
  assert.deepEqual(parseClientMessage({ type: 'run', id: 'a1', args: '--full' }), { type: 'run', id: 'a1', args: '--full' });
  assert.deepEqual(parseClientMessage({ type: 'runChoice', id: 'a1', name: 'env', value: 'dev' }), { type: 'runChoice', id: 'a1', name: 'env', value: 'dev' });
  assert.deepEqual(parseClientMessage({ type: 'copyKeybinding', id: 'a1' }), { type: 'copyKeybinding', id: 'a1' });
  assert.deepEqual(parseClientMessage({ type: 'favorite', id: 'a1', on: false }), { type: 'favorite', id: 'a1', on: false });
  assert.deepEqual(parseClientMessage({ type: 'moveScript', id: 'a1', groupId: null, before: 'b2' }), { type: 'moveScript', id: 'a1', groupId: null, before: 'b2' });
  assert.deepEqual(parseClientMessage({ type: 'duplicate', id: 'a1' }), { type: 'duplicate', id: 'a1' });
  assert.deepEqual(parseClientMessage({ type: 'moveGroup', id: 'g1', before: null }), { type: 'moveGroup', id: 'g1', before: null });
  assert.deepEqual(parseClientMessage({ type: 'forgetArgs', id: 'a1', args: '-x' }), { type: 'forgetArgs', id: 'a1', args: '-x' });
  assert.deepEqual(parseClientMessage({ type: 'pick', target: 'folder', from: '' }), { type: 'pick', target: 'folder', from: '' });
});

test('parseClientMessage rejects what is not a known message', () => {
  for (const bad of [null, 'run', [], {}, { type: 'run' }, { type: 'run', id: 'a1' }, { type: 'run', id: 3, args: null }, { type: 'run', id: 'a1', args: 3 }, { type: 'runChoice', id: 'a1', name: 'env' }, { type: 'forgetArgs', id: 'a1' }, { type: 'favorite', id: 'a1' }, { type: 'moveScript', id: 'a1', before: null }, { type: 'moveScript', id: 'a1', groupId: 'g1' }, { type: 'moveGroup', id: 'g1', before: 3 }, { type: 'pick', target: 'disk', from: '' }, { type: 'pick', target: 'file' }, { type: 'scope', scope: 'here' }, { type: 'nope' }]) {
    assert.equal(parseClientMessage(bad), null);
  }
});

test('parseClientMessage narrows a script draft and drops a malformed one', () => {
  const draft = { id: null, type: 'file', name: '', path: '/a/b.sh', command: '', description: '', groupId: null, interpreter: '', args: '', cwd: '', confirm: true };
  assert.deepEqual(parseClientMessage({ type: 'saveScript', draft }), { type: 'saveScript', draft });
  assert.equal(parseClientMessage({ type: 'saveScript', draft: { ...draft, path: 5 } }), null);
  assert.equal(parseClientMessage({ type: 'saveScript', draft: { ...draft, id: 7 } }), null);
  assert.equal(parseClientMessage({ type: 'saveScript' }), null);
  assert.equal(parseClientMessage({ type: 'saveScript', draft: { ...draft, type: 'url' } }), null);
  assert.equal(parseClientMessage({ type: 'saveScript', draft: { ...draft, confirm: 'yes' } }), null);
  const { command: _, ...noCommand } = draft;
  assert.equal(parseClientMessage({ type: 'saveScript', draft: noCommand }), null);
});

test('parseClientMessage takes the usable ones of what was found', () => {
  const draft = { id: null, type: 'command', name: 'dev', path: '', command: 'npm run dev', description: 'vite', groupId: null, interpreter: '', args: '', cwd: '/app', confirm: false };
  assert.deepEqual(parseClientMessage({ type: 'addFound', drafts: [draft, { ...draft, cwd: 1 }, null] }), { type: 'addFound', drafts: [draft] });
  for (const drafts of [undefined, [], 'x', [null]]) assert.equal(parseClientMessage({ type: 'addFound', drafts }), null);
  assert.deepEqual(parseClientMessage({ type: 'look' }), { type: 'look' });
});

test('parseClientMessage only takes a known hue for a group', () => {
  assert.deepEqual(parseClientMessage({ type: 'saveGroup', draft: { id: null, name: 'Dev', hue: 'green', order: 'sequence' } }), { type: 'saveGroup', draft: { id: null, name: 'Dev', hue: 'green', order: 'sequence' } });
  assert.equal(parseClientMessage({ type: 'saveGroup', draft: { id: null, name: 'Dev', hue: 'red', order: 'parallel' } }), null);
  assert.equal(parseClientMessage({ type: 'saveGroup', draft: { id: null, name: 'Dev', hue: 'green' } }), null);
});

test('parseClientMessage takes what is done to a run', () => {
  for (const type of ['stop', 'stopGroup', 'restart', 'showTerminal', 'undo']) {
    assert.deepEqual(parseClientMessage({ type, id: 'x' }), { type, id: 'x' });
    assert.equal(parseClientMessage({ type }), null);
  }
});

test('parseClientMessage opens the shared file with an id or without', () => {
  assert.deepEqual(parseClientMessage({ type: 'openShared', id: null }), { type: 'openShared', id: null });
  assert.deepEqual(parseClientMessage({ type: 'openShared', id: 'a' }), { type: 'openShared', id: 'a' });
  assert.equal(parseClientMessage({ type: 'openShared' }), null);
});
