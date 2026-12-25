import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterOf, insertBefore, placeOf, stepOf } from '../src/core/order';

const items = ['a', 'b', 'c'].map((id) => ({ id }));
const ids = (list: readonly { id: string }[]) => list.map((i) => i.id).join('');

test('insertBefore moves an item, and adds one that is new', () => {
  assert.deepEqual([ids(insertBefore(items, { id: 'c' }, 'a')), ids(insertBefore(items, { id: 'a' }, null)), ids(insertBefore(items, { id: 'n' }, 'b')), ids(insertBefore(items, { id: 'a' }, 'no'))], ['cab', 'bca', 'anbc', 'bca']);
});

test('placeOf takes the place of the one it is dropped on, from both sides', () => {
  const place = (id: string, target: string) => placeOf(items, { id, target });
  assert.deepEqual([place('c', 'a'), place('a', 'b'), place('a', 'c'), place('new', 'b')], ['a', 'c', null, 'b']);
  const result = (id: string, target: string) => ids(insertBefore(items, { id }, place(id, target)));
  assert.deepEqual([result('a', 'b'), result('b', 'a'), result('a', 'c'), result('c', 'b')], ['bac', 'bac', 'bca', 'acb']);
});

test('stepOf moves by one, and not over the edge', () => {
  assert.deepEqual([stepOf(items, 'b', 'up'), stepOf(items, 'a', 'down'), stepOf(items, 'b', 'down')], ['a', 'c', null]);
  assert.deepEqual([stepOf(items, 'a', 'up'), stepOf(items, 'c', 'down'), stepOf(items, 'no', 'up'), stepOf(items, 'no', 'down')], [undefined, undefined, undefined, undefined]);
  assert.deepEqual([afterOf(items, 'a'), afterOf(items, 'c')], ['b', null]);
});
