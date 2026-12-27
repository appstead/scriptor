import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { FileState } from '../src/state';

const place = async (): Promise<string> => path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'scriptor-')), 'deep', 'state.json');
const add = (item: string) => (saved: unknown): unknown[] => [...(Array.isArray(saved) ? saved : []), item];

test('FileState starts empty and keeps what is saved', async () => {
  const file = await place();
  const state = await FileState.open(file);
  assert.equal(state.get('a'), undefined);
  assert.deepEqual(await state.update('a', add('x')), ['x']);
  await state.update('b', () => 1);
  assert.deepEqual([state.get('a'), state.get('b')], [['x'], 1]);
  const again = await FileState.open(file);
  assert.deepEqual([again.get('a'), again.get('b')], [['x'], 1]);
  assert.deepEqual(await fs.readdir(path.dirname(file)), ['state.json']);
});

test('one window does not undo the changes of another', async () => {
  const file = await place();
  const [one, two] = [await FileState.open(file), await FileState.open(file)];
  await one.update('a', add('1'));
  await two.update('a', add('2'));
  assert.deepEqual([one.get('a'), two.get('a')], [['1'], ['1', '2']]);
  await one.refresh();
  assert.deepEqual(one.get('a'), ['1', '2']);
});

test('changes at the same time do not lose each other', async () => {
  const state = await FileState.open(await place());
  await Promise.all(['1', '2', '3'].map((n) => state.update('a', add(n))));
  assert.deepEqual(state.get('a'), ['1', '2', '3']);
});

test('a file that cannot be read is not written over', async () => {
  const file = await place();
  const state = await FileState.open(file);
  await state.update('a', () => 1);
  for (const broken of ['{ "a": ', '[]']) {
    await fs.writeFile(file, broken);
    await assert.rejects(state.update('a', () => 2), /cannot read .*state\.json/);
    await assert.rejects(FileState.open(file), /cannot read/);
    assert.equal(await fs.readFile(file, 'utf8'), broken);
  }
  await fs.writeFile(file, '{"a":3}');
  await state.refresh();
  assert.equal(state.get('a'), 3);
});
