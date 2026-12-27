import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { addToShared, agreeTo, isNews, isShared, isSharedIn, keepPersonal, parsePersonal, parseShared, withPersonal } from '../src/core/shared';
import { HUES } from '../src/core/types';
import type { Group, Script } from '../src/core/types';

const ROOT = path.resolve('/code/app');
const file = (scripts: unknown[], groups: unknown[] = []): string => JSON.stringify({ version: 1, groups, scripts });
const parse = (...scripts: unknown[]) => parseShared(file(scripts), ROOT);
const one = (script: unknown): Script => {
  const [first] = parse(script).library.scripts;
  assert.ok(first);
  return first;
};

test('parseShared makes whole scripts of what the file has', () => {
  const { library, problem } = parseShared(
    file(
      [
        { id: 'api', type: 'command', name: 'API', command: 'npm run dev', cwd: 'api', groupId: 'dev' },
        { id: 'seed', type: 'file', path: 'scripts/seed.py', args: '--env ${input:env|dev|staging}', confirm: true },
        { id: 'root', type: 'command', command: 'make' },
      ],
      [{ id: 'dev', name: 'Dev', hue: 'green', order: 'sequence' }]
    ),
    ROOT
  );
  assert.equal(problem, null);
  assert.deepEqual(library.groups, [{ id: `shared-group:${ROOT}#dev`, name: 'Dev', hue: 'green', order: 'sequence' }]);
  const [api, seed, root] = library.scripts;
  assert.deepEqual([api?.id, api?.name, api?.command, api?.cwd, api?.groupId], [`shared:${ROOT}#api`, 'API', 'npm run dev', path.join(ROOT, 'api'), library.groups[0]?.id]);
  assert.deepEqual([seed?.name, seed?.path, seed?.cwd, seed?.groupId, seed?.confirm], ['seed.py', path.join(ROOT, 'scripts', 'seed.py'), '', null, true]);
  assert.deepEqual([root?.name, root?.cwd], ['make', ROOT]);
});

test('parseShared never throws, and says what is wrong with the file', () => {
  for (const content of ['', '{', 'null', '[]', '"x"', '{}']) {
    const { library, problem } = parseShared(content, ROOT);
    assert.deepEqual([library.scripts.length, typeof problem], [0, 'string'], content);
  }
  assert.match(parseShared('{', ROOT).problem ?? '', /not valid JSON/);
  assert.match(parseShared('{"version":2,"scripts":[]}', ROOT).problem ?? '', /"version": 1/);
  assert.equal(parseShared(`\uFEFF${file([])}`, ROOT).problem, null);
  assert.equal(parseShared('{"version":1}', ROOT).problem, null);
});

test('paths stay inside of the project', () => {
  for (const bad of ['../x.sh', '..', 'a/../../x.sh', '..\\x.sh', 'a\\..\\..\\x.sh', '/etc/x.sh', '\\x.sh', 'C:\\x.sh', 'C:x.sh', '\\\\server\\share\\x.sh']) {
    assert.equal(parse({ id: 'a', type: 'file', path: bad }).library.scripts.length, 0, bad);
    assert.equal(parse({ id: 'a', type: 'file', path: 'x.sh', cwd: bad }).library.scripts.length, 0, bad);
    assert.equal(parse({ id: 'a', type: 'command', command: 'ls', cwd: bad }).library.scripts.length, 0, bad);
  }
  assert.equal(one({ id: 'a', type: 'file', path: 'a\\b.sh' }).path, path.join(ROOT, 'a', 'b.sh'));
  assert.equal(one({ id: 'a', type: 'file', path: './a/../b.sh' }).path, path.join(ROOT, 'b.sh'));
  assert.equal(one({ id: 'a', type: 'file', path: '..a/b.sh' }).path, path.join(ROOT, '..a', 'b.sh'));
  assert.equal(one({ id: 'a', type: 'command', command: 'ls', cwd: './' }).cwd, ROOT);
});

test('what would not be seen in the line is not taken', () => {
  const hidden = ['ls\nrm -rf x', 'ls\r', 'ls \u0003', 'ls \u001b[8m', 'ls \u202e x', 'ls \u200b', `ls${' '.repeat(1000)}; rm x`];
  for (const bad of hidden) {
    assert.equal(parse({ id: 'a', type: 'command', command: bad }).library.scripts.length, 0, JSON.stringify(bad.slice(0, 20)));
    assert.equal(parse({ id: 'a', type: 'command', command: 'ls', args: bad }).library.scripts.length, 0);
    assert.equal(parse({ id: 'a', type: 'file', path: 'a.sh', interpreter: bad }).library.scripts.length, 0);
  }
  assert.equal(one({ id: 'a', type: 'command', command: 'ls', name: 'a\nb\u202e' }).name, 'a b');
});

test('entries that cannot be used are left out and counted', () => {
  const { library, problem } = parse({ id: 'a', type: 'command', command: 'x' }, { id: 'a', type: 'command', command: 'again' }, { type: 'command', command: 'no id' }, null, { id: 'b', type: 'file' });
  assert.deepEqual(library.scripts.map((s) => s.command), ['x']);
  assert.match(problem ?? '', /^has 4 entries that cannot be used/);
  assert.match(parse(1).problem ?? '', /^has an entry/);
});

test('nothing personal comes from the file', () => {
  const s = one({ id: 'a', type: 'command', command: 'x', favorite: true, recentArgs: ['--evil'], lastRunAt: 5, agreed: 'x' });
  assert.deepEqual([s.favorite, s.recentArgs, s.lastRunAt], [false, [], 0]);
  assert.equal(isNews({}, s), true);
});

test('ids tell the scripts of the project, and of which folder', () => {
  const { id } = one({ id: 'a', type: 'command', command: 'x' });
  assert.deepEqual([isShared(id), isShared(`shared-group:${ROOT}#g`), isShared('1a2b3c4d')], [true, true, false]);
  assert.deepEqual([isSharedIn(id, ROOT), isSharedIn(id, path.resolve('/code/ap')), isSharedIn(id, path.resolve('/code'))], [true, false, false]);
});

test('the user agrees to a script as it is, and again when what it runs has changed', () => {
  const script = one({ id: 'a', type: 'command', command: 'make', args: 'all' });
  const agreed = agreeTo({}, [script]);
  assert.equal(isNews(agreed, script), false);
  assert.equal(isNews(agreed, { ...script, name: 'Other', description: 'x', favorite: true, lastRunAt: 9 }), false);
  for (const change of [{ command: 'make -B' }, { args: 'clean' }, { cwd: path.join(ROOT, 'x') }]) assert.equal(isNews(agreed, { ...script, ...change }), true);
  assert.equal(isNews({}, { ...script, id: '1a2b3c4d' as Script['id'] }), false);
});

test('what is personal is kept apart, also for scripts that are not there now', () => {
  const { library } = parse({ id: 'a', type: 'command', command: 'x' }, { id: 'b', type: 'command', command: 'y' });
  const [a, b] = library.scripts;
  assert.ok(a && b);
  const agreed = agreeTo({}, [a, b]);
  const kept = keepPersonal(agreed, [{ ...a, favorite: true, recentArgs: ['-v'], lastRunAt: 7 }]);
  assert.deepEqual(kept[a.id], { favorite: true, recentArgs: ['-v'], lastRunAt: 7, agreed: agreed[a.id]?.agreed });
  assert.deepEqual(kept[b.id], agreed[b.id]);
  assert.deepEqual(agreeTo(kept, [a])[a.id], kept[a.id]);
  assert.deepEqual(withPersonal(library, kept).scripts.map((s) => [s.favorite, s.lastRunAt]), [[true, 7], [false, 0]]);
  assert.deepEqual(parsePersonal(JSON.parse(JSON.stringify(kept))), kept);
});

test('parsePersonal survives anything', () => {
  for (const raw of [undefined, null, 1, [], { x: {} }, { 'shared:/a#b': 1 }]) assert.deepEqual(parsePersonal(raw), {});
  assert.deepEqual(parsePersonal({ 'shared:/a#b': { recentArgs: 'x', agreed: 1 } }), { 'shared:/a#b': { favorite: false, recentArgs: [], lastRunAt: 0, agreed: '' } });
});

test('the schema has the colors Scriptor knows', () => {
  const schema = readFileSync('media/scriptor.schema.json', 'utf8');
  const hues = /"hue":\s*\{\s*"enum":\s*(\[[^\]]*\])/.exec(schema)?.[1] ?? '[]';
  assert.deepEqual(JSON.parse(hues), HUES);
});

const script = (o: Partial<Script>): Script => ({ id: 'x' as Script['id'], type: 'command', name: 'Run it', path: '', command: 'make', description: '', groupId: null, favorite: true, interpreter: '', args: '', recentArgs: ['-s secret'], cwd: ROOT, confirm: false, lastRunAt: 3, ...o });
const group: Group = { id: 'g' as Group['id'], name: 'Dev', hue: 'green', order: 'sequence' };
const added = (o: Partial<Parameters<typeof addToShared>[0]>): { content: string; id: string } => {
  const result = addToShared({ content: null, root: ROOT, script: script({}), group: undefined, ...o });
  assert.ok('content' in result, JSON.stringify(result));
  return result;
};

test('addToShared makes the file, with relative paths and nothing personal', () => {
  const { content, id } = added({ script: script({ cwd: path.join(ROOT, 'web', 'app'), args: '-j', confirm: true }), group });
  assert.deepEqual(JSON.parse(content), { version: 1, groups: [{ id: 'dev', name: 'Dev', hue: 'green', order: 'sequence' }], scripts: [{ id: 'run-it', type: 'command', name: 'Run it', command: 'make', args: '-j', cwd: 'web/app', groupId: 'dev', confirm: true }] });
  const { library, problem } = parseShared(content, ROOT);
  assert.deepEqual([problem, library.scripts[0]?.id, library.scripts[0]?.cwd, library.groups[0]?.order], [null, id, path.join(ROOT, 'web', 'app'), 'sequence']);
  assert.deepEqual(JSON.parse(added({ script: script({ type: 'file', command: '', path: path.join(ROOT, 'a', 'b.sh'), cwd: '' }) }).content).scripts, [{ id: 'run-it', type: 'file', name: 'Run it', path: 'a/b.sh' }]);
});

test('addToShared keeps what the file has, and its indent', () => {
  const content = '{\n\t"$schema": "x",\n\t"version": 1,\n\t"groups": [{ "id": "d", "name": "Dev" }],\n\t"scripts": [{ "id": "run-it", "type": "command", "command": "a", "later": 1 }]\n}\n';
  const next = added({ content, group });
  assert.match(next.content, /^\{\n\t"\$schema": "x",\n\t"version": 1/);
  assert.deepEqual(JSON.parse(next.content), { $schema: 'x', version: 1, groups: [{ id: 'd', name: 'Dev' }], scripts: [{ id: 'run-it', type: 'command', command: 'a', later: 1 }, { id: 'run-it-2', type: 'command', name: 'Run it', command: 'make', groupId: 'd' }] });
  assert.match(added({ script: script({ name: 'Збірка ☃' }) }).id, /#збірка$/);
  assert.match(added({ script: script({ name: '☃' }) }).id, /#script$/);
});

test('addToShared says why it cannot', () => {
  const why = (o: Partial<Parameters<typeof addToShared>[0]>): string => {
    const result = addToShared({ content: null, root: ROOT, script: script({}), group: undefined, ...o });
    return 'problem' in result ? result.problem : '';
  };
  assert.match(why({ script: script({ cwd: path.resolve('/code/other') }) }), /inside the project/);
  assert.match(why({ script: script({ type: 'file', path: path.resolve('/bin/x.sh') }) }), /inside the project/);
  assert.match(why({ content: '{ "version": 1, ' }), /not valid JSON\. Fix it first/);
  assert.match(why({ content: '{"version":2}' }), /Fix it first/);
  assert.match(why({ script: script({ command: 'a\nb' }) }), /cannot be seen/);
});
