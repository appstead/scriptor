import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keybindingOf } from '../src/core/keybinding';
import type { ScriptId } from '../src/core/types';

test('keybindingOf makes an entry for keybindings.json that says which script it is', () => {
  const [comment, ...lines] = keybindingOf({ id: 'ab12' as ScriptId, name: 'dev' }).trimEnd().split('\n');
  assert.equal(comment, '// Scriptor: dev');
  assert.equal(lines.at(-1), '},');
  assert.deepEqual(JSON.parse(lines.join('\n').slice(0, -1)), { key: '', command: 'scriptor.run', args: 'ab12' });
});

test('keybindingOf keeps the name on the line of the comment', () => {
  assert.match(keybindingOf({ id: 'a' as ScriptId, name: 'one\ntwo' }), /^\/\/ Scriptor: one two\n\{/);
});
