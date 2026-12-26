import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addScripts, draftOf, duplicateScript, findSame, forgetAllArgs, forgetArgs, groupNamed, importScripts, markRun, moveGroup, moveScript, parseLibrary, rememberArgs, removeGroup, removeScript, saveGroup, saveScript, setFavorite, undoRemoval, validateGroup, validateScript } from '../src/core/library';
import type { GroupId, ScriptDraft, ScriptId } from '../src/core/types';

const draft = (extra: Partial<ScriptDraft> = {}): ScriptDraft => ({ id: null, type: 'file', name: '', path: '/x/deploy.sh', command: '', description: '', groupId: null, interpreter: '', args: '', cwd: '', confirm: false, ...extra });
let n = 0;
const ids = () => `id${++n}`;

test('parseLibrary survives anything and keeps only usable entries', () => {
  assert.deepEqual(parseLibrary(undefined), { groups: [], scripts: [] });
  assert.deepEqual(parseLibrary('x'), { groups: [], scripts: [] });
  const lib = parseLibrary({
    groups: [{ id: 'g1', name: 'Deploy', hue: 'nope' }, { id: 'g1', name: 'Dup' }, { name: 'no id' }],
    scripts: [
      { id: 's1', path: '/a/b.sh', groupId: 'gone', lastRunAt: 'x' },
      { id: 's1', path: '/dup.sh' },
      { id: 's2', name: 'N', path: '/a/c.py', groupId: 'g1', lastRunAt: 5 },
      { id: 's3' },
    ],
  });
  assert.deepEqual(lib.groups, [{ id: 'g1', name: 'Deploy', hue: 'violet', order: 'parallel' }]);
  assert.deepEqual(parseLibrary({ groups: [{ id: 'a', name: 'A', order: 'sequence' }, { id: 'b', name: 'B', order: 'random' }] }).groups.map((g) => g.order), ['sequence', 'parallel']);
  assert.deepEqual(lib.scripts.map((s) => [s.id, s.name, s.groupId, s.lastRunAt]), [['s1', 'b.sh', null, 0], ['s2', 'N', 'g1', 5]]);
});

test('validateScript wants an absolute path', () => {
  assert.match(validateScript(draft({ path: ' ' })) ?? '', /Choose/);
  assert.match(validateScript(draft({ path: 'rel/a.sh' })) ?? '', /absolute/);
  assert.match(validateScript(draft({ cwd: 'rel' })) ?? '', /working directory/);
  assert.equal(validateScript(draft()), null);
  assert.match(validateGroup({ id: null, name: ' ', hue: 'blue', order: 'parallel' }) ?? '', /name/);
});

test('validateScript wants a command and an absolute folder for a command', () => {
  const cmd = (extra: Partial<ScriptDraft>) => draft({ type: 'command', path: '', command: 'npm run dev', cwd: '/app', ...extra });
  assert.equal(validateScript(cmd({})), null);
  assert.match(validateScript(cmd({ command: '  ' })) ?? '', /command/);
  assert.match(validateScript(cmd({ cwd: '' })) ?? '', /folder/);
  assert.match(validateScript(cmd({ cwd: 'app' })) ?? '', /absolute/);
});

test('saveScript keeps only what a command uses and names it after the command', () => {
  const lib = saveScript({ groups: [], scripts: [] }, draft({ type: 'command', path: '/x/left.sh', command: ' npm run dev ', interpreter: 'node', args: '-v', cwd: '/app' }), ids);
  const s = lib.scripts[0];
  assert.deepEqual([s?.type, s?.name, s?.path, s?.command, s?.interpreter, s?.args, s?.cwd], ['command', 'npm run dev', '', 'npm run dev', '', '-v', '/app']);
});

test('parseLibrary reads old entries as files and drops a command without a folder', () => {
  const lib = parseLibrary({
    scripts: [
      { id: 'a', path: '/a/b.sh' },
      { id: 'b', type: 'command', command: 'npm test', cwd: '/app' },
      { id: 'c', type: 'command', command: 'npm test' },
      { id: 'd', type: 'command', command: 'make', cwd: '/app', args: 'all' },
    ],
  });
  assert.deepEqual(lib.scripts.map((s) => [s.id, s.type, s.name, s.args]), [['a', 'file', 'b.sh', ''], ['b', 'command', 'npm test', ''], ['d', 'command', 'make', 'all']]);
});

test('a favorite stays one when it is edited, and old libraries have none', () => {
  const old = parseLibrary({ scripts: [{ id: 'a', path: '/a.sh' }, { id: 'b', path: '/b.sh', favorite: 'yes' }] });
  assert.deepEqual(old.scripts.map((s) => s.favorite), [false, false]);
  const lib = setFavorite(old, 'a' as ScriptId, true);
  assert.deepEqual(lib.scripts.map((s) => s.favorite), [true, false]);
  assert.deepEqual(saveScript(lib, draft({ id: 'a', path: '/c.sh' })).scripts.map((s) => [s.path, s.favorite]), [['/c.sh', true], ['/b.sh', false]]);
  assert.deepEqual(parseLibrary(JSON.parse(JSON.stringify(lib))), lib);
  assert.equal(setFavorite(lib, 'a' as ScriptId, false).scripts[0]?.favorite, false);
});

test('a script asks before it runs only when it was told to', () => {
  const old = parseLibrary({ scripts: [{ id: 'a', path: '/a.sh' }, { id: 'b', path: '/b.sh', confirm: 1 }, { id: 'c', path: '/c.sh', confirm: true }] });
  assert.deepEqual(old.scripts.map((s) => s.confirm), [false, false, true]);
  assert.equal(saveScript(old, draft({ id: 'a', confirm: true })).scripts[0]?.confirm, true);
  assert.equal(saveScript(old, draft({ id: 'c', confirm: false })).scripts[2]?.confirm, false);
});

test('saveScript names the script after its file when no name is given', () => {
  const lib = saveScript({ groups: [], scripts: [] }, draft(), ids);
  assert.equal(lib.scripts[0]?.name, 'deploy.sh');
});

test('saveScript edits in place, keeps lastRunAt and drops an unknown group', () => {
  let lib = saveScript({ groups: [], scripts: [] }, draft(), ids);
  const id = lib.scripts[0]!.id;
  lib = markRun(lib, [id], 99);
  lib = saveScript(lib, draft({ id, name: 'Deploy', groupId: 'missing', args: ' -v ' }), ids);
  assert.equal(lib.scripts.length, 1);
  assert.deepEqual([lib.scripts[0]?.name, lib.scripts[0]?.groupId, lib.scripts[0]?.args, lib.scripts[0]?.lastRunAt], ['Deploy', null, '-v', 99]);
});

test('removeGroup leaves its scripts ungrouped', () => {
  let lib = saveGroup({ groups: [], scripts: [] }, { id: null, name: ' Stack ', hue: 'green', order: 'sequence' }, ids);
  const gid = lib.groups[0]!.id as GroupId;
  assert.deepEqual([lib.groups[0]?.name, lib.groups[0]?.order], ['Stack', 'sequence']);
  lib = saveScript(lib, draft({ groupId: gid }), ids);
  assert.equal(lib.scripts[0]?.groupId, gid);
  lib = removeGroup(lib, gid);
  assert.deepEqual([lib.groups.length, lib.scripts.length, lib.scripts[0]?.groupId], [0, 1, null]);
});

test('removeScript removes only that script', () => {
  let lib = saveScript({ groups: [], scripts: [] }, draft(), ids);
  lib = saveScript(lib, draft({ path: '/x/b.sh' }), ids);
  lib = removeScript(lib, lib.scripts[0]!.id as ScriptId);
  assert.deepEqual(lib.scripts.map((s) => s.path), ['/x/b.sh']);
});

test('undoRemoval puts a script and a group back in their places', () => {
  const named = (id: string, groupId: string | null = null) => ({ id, name: id, path: `/x/${id}.sh`, groupId });
  const lib = parseLibrary({ groups: [{ id: 'g1', name: 'A' }, { id: 'g2', name: 'B' }], scripts: [named('a', 'g1'), named('b', 'g1'), named('c'), named('d', 'g2')] });
  const show = (l: typeof lib) => [l.groups.map((g) => g.id), l.scripts.map((s) => `${s.id}:${s.groupId}`)];

  for (const id of ['a', 'b', 'd']) {
    const after = removeScript(lib, id as ScriptId);
    assert.deepEqual(undoRemoval(after, { before: lib, after }), lib);
  }
  const noGroup = removeGroup(lib, 'g1' as GroupId);
  assert.deepEqual(undoRemoval(noGroup, { before: lib, after: noGroup }), lib);

  // What was changed in the meantime stays: `a` was moved to another group, `c` was removed.
  const moved = removeScript({ ...noGroup, scripts: noGroup.scripts.map((s) => (s.id === 'a' ? { ...s, groupId: 'g2' as GroupId } : s)) }, 'c' as ScriptId);
  assert.deepEqual(show(undoRemoval(moved, { before: lib, after: noGroup })), [['g1', 'g2'], ['a:g2', 'b:g1', 'd:g2']]);

  // The group of the script went after it.
  const noScript = removeScript(lib, 'b' as ScriptId);
  assert.deepEqual(show(undoRemoval(removeGroup(noScript, 'g1' as GroupId), { before: lib, after: noScript })), [['g2'], ['a:null', 'b:null', 'c:null', 'd:g2']]);
  // Undone twice, nothing doubles.
  assert.deepEqual(undoRemoval(lib, { before: lib, after: noScript }), lib);
});

test('rememberArgs keeps the last ten, the newest first and each once', () => {
  let lib = saveScript({ groups: [], scripts: [] }, draft({ args: '-d' }), ids);
  const id = lib.scripts[0]!.id;
  for (const args of ['a', 'b', 'a', '', '-d']) lib = rememberArgs(lib, id, args);
  assert.deepEqual(lib.scripts[0]?.recentArgs, ['a', 'b']);
  for (let i = 0; i < 12; i++) lib = rememberArgs(lib, id, `n${i}`);
  assert.deepEqual([lib.scripts[0]?.recentArgs.length, lib.scripts[0]?.recentArgs[0], lib.scripts[0]?.recentArgs[9]], [10, 'n11', 'n2']);
  lib = saveScript(lib, draft({ id, name: 'Renamed' }), ids);
  assert.equal(lib.scripts[0]?.recentArgs.length, 10);
  assert.equal(forgetArgs(lib, id, 'n11').scripts[0]?.recentArgs[0], 'n10');
  assert.deepEqual(forgetAllArgs(lib).scripts[0]?.recentArgs, []);
});

test('parseLibrary gives an old script an empty history and cleans a broken one', () => {
  const lib = parseLibrary({ scripts: [{ id: 'a', path: '/a.sh' }, { id: 'b', path: '/b.sh', recentArgs: 'x' }, { id: 'c', path: '/c.sh', recentArgs: ['-a', 5, '', '-a', '-b'] }] });
  assert.deepEqual(lib.scripts.map((s) => s.recentArgs), [[], [], ['-a', '-b']]);
});

test('addScripts skips what the library has, and what is given twice', () => {
  const dev = draftOf({ type: 'command', command: 'npm run dev', cwd: '/app' });
  let lib = addScripts({ groups: [], scripts: [] }, [draftOf({ path: '/a.sh' }), dev], ids);
  lib = addScripts(lib, [draftOf({ path: '/a.sh' }), draftOf({ path: '/b.sh' }), draftOf({ path: '/b.sh' }), dev, { ...dev, cwd: '/other' }], ids);
  assert.deepEqual(lib.scripts.map((s) => [s.path || s.command, s.cwd]), [['/a.sh', ''], ['npm run dev', '/app'], ['/b.sh', ''], ['npm run dev', '/other']]);
  assert.equal(findSame(lib, dev)?.id, lib.scripts[1]?.id);
  assert.equal(findSame(lib, draftOf({ path: '/c.sh' })), undefined);
});

test('importScripts puts the scripts in a new group, one there is, or none', () => {
  const drafts = (file: string) => [draftOf({ path: file })];
  let lib = importScripts({ groups: [], scripts: [] }, { drafts: drafts('/a.sh'), group: { newName: 'app' } }, ids);
  const group = lib.groups[0]!;
  assert.equal(group.name, 'app');
  lib = importScripts(lib, { drafts: drafts('/b.sh'), group: { id: group.id } }, ids);
  lib = importScripts(lib, { drafts: drafts('/c.sh'), group: null }, ids);
  assert.deepEqual([lib.groups.length, ...lib.scripts.map((s) => s.groupId)], [1, group.id, group.id, null]);
});

test('groupNamed takes the group that is there, else a new one', () => {
  const lib = saveGroup(parseLibrary({}), { id: null, name: 'app', hue: 'blue', order: 'parallel' }, () => 'g');
  assert.deepEqual(groupNamed(lib, 'app'), { id: 'g' });
  assert.deepEqual(groupNamed(lib, 'web'), { newName: 'web' });
});

const shelf = () =>
  parseLibrary({
    groups: [{ id: 'g', name: 'G' }, { id: 'h', name: 'H' }, { id: 'i', name: 'I' }],
    scripts: [['a', 'g'], ['b', 'g'], ['x', 'h'], ['c', 'g'], ['z', '']].map(([id, groupId]) => ({ id, groupId, path: `/${id}.sh` })),
  });
const [G, H] = ['g' as GroupId, 'h' as GroupId];
const sid = (id: string) => id as ScriptId;
const inGroup = (lib: ReturnType<typeof shelf>, groupId: GroupId | null) => lib.scripts.filter((s) => s.groupId === groupId).map((s) => s.id).join('');

test('moveScript puts a script first, last, and into another group', () => {
  assert.equal(inGroup(moveScript(shelf(), sid('c'), { groupId: G, before: sid('a') }), G), 'cab');
  assert.equal(inGroup(moveScript(shelf(), sid('a'), { groupId: G, before: null }), G), 'bca');
  const moved = moveScript(shelf(), sid('a'), { groupId: H, before: sid('x') });
  assert.deepEqual([inGroup(moved, G), inGroup(moved, H), moved.scripts.length], ['bc', 'ax', 5]);
  assert.equal(inGroup(moveScript(shelf(), sid('b'), { groupId: null, before: null }), null), 'zb');
});

test('moveScript changes nothing for itself and for what is not there', () => {
  const lib = shelf();
  assert.equal(moveScript(lib, sid('a'), { groupId: G, before: sid('a') }), lib);
  assert.equal(moveScript(lib, sid('no'), { groupId: G, before: null }), lib);
  assert.equal(moveScript(lib, sid('a'), { groupId: 'no' as GroupId, before: null }), lib);
  assert.equal(inGroup(moveScript(lib, sid('a'), { groupId: G, before: sid('no') }), G), 'bca');
});

test('moveGroup orders the groups', () => {
  const order = (id: string, before: string | null) => moveGroup(shelf(), id as GroupId, before as GroupId | null).groups.map((g) => g.id).join('');
  assert.deepEqual([order('i', 'g'), order('g', null), order('g', 'i'), order('g', 'g'), order('no', 'g')], ['igh', 'hig', 'hgi', 'ghi', 'ghi']);
});

test('duplicateScript puts a copy without a history right after the script', () => {
  const lib = rememberArgs(markRun(setFavorite(shelf(), sid('a'), true), [sid('a')], 5), sid('a'), '-x');
  const { scripts } = duplicateScript(lib, sid('a'), () => 'new');
  assert.equal(scripts.map((s) => s.id).join(' '), 'a new b x c z');
  const copy = scripts[1];
  assert.deepEqual([copy?.name, copy?.path, copy?.groupId, copy?.favorite, copy?.recentArgs, copy?.lastRunAt], ['a.sh copy', '/a.sh', 'g', false, [], 0]);
  assert.deepEqual(scripts[0], lib.scripts[0]);
  assert.deepEqual(duplicateScript(lib, sid('no')), lib);
});
