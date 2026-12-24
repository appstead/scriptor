import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLibrary } from '../src/core/library';
import { pickSections } from '../src/core/pick';

const scripts = (entries: Record<string, unknown>[]) => parseLibrary({ scripts: entries.map((e) => ({ path: `/x/${String(e['id'])}.sh`, ...e })) }).scripts;
const ids = (entries: Record<string, unknown>[]) => pickSections(scripts(entries)).map(({ title, scripts: list }) => [title, list.map((s) => s.id).join(' ')]);

test('pickSections offers favorites, then the last runs, then the others', () => {
  assert.deepEqual(ids([{ id: 'a' }, { id: 'b', lastRunAt: 1 }, { id: 'c', favorite: true, lastRunAt: 9 }, { id: 'd', lastRunAt: 5 }, { id: 'e', favorite: true }]), [
    ['Favorites', 'c e'],
    ['Recent', 'd b'],
    ['Others', 'a'],
  ]);
});

test('pickSections leaves out what has nothing, and keeps every script once', () => {
  assert.deepEqual(ids([]), []);
  assert.deepEqual(ids([{ id: 'a' }]), [['Others', 'a']]);
  assert.deepEqual(ids([1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: `s${n}`, lastRunAt: n }))), [['Recent', 's7 s6 s5 s4 s3'], ['Others', 's1 s2']]);
});
