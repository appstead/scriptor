import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftsFrom } from '../src/core/discover';

const pkg = (manifest: unknown, lock: string | null = null) => ({ file: '/app/package.json', text: typeof manifest === 'string' ? manifest : JSON.stringify(manifest), lock });
const make = (text: string) => draftsFrom({ file: '/app/Makefile', text, lock: null }).map((d) => d.command);

test('a package.json offers its scripts, run in its folder', () => {
  const [dev, odd] = draftsFrom(pkg({ scripts: { dev: 'vite', 'my build': 'tsc', broken: 5 } }));
  assert.deepEqual([dev?.type, dev?.name, dev?.command, dev?.cwd, dev?.description], ['command', 'dev', 'npm run dev', '/app', 'vite']);
  assert.equal(odd?.command, 'npm run "my build"');
});

test('the package manager comes from packageManager, then from the lock file', () => {
  const command = (manifest: object, lock: string | null) => draftsFrom(pkg({ scripts: { a: 'x' }, ...manifest }, lock))[0]?.command;
  assert.equal(command({}, 'pnpm-lock.yaml'), 'pnpm run a');
  assert.equal(command({}, 'yarn.lock'), 'yarn run a');
  assert.equal(command({}, 'bun.lockb'), 'bun run a');
  assert.equal(command({}, 'package-lock.json'), 'npm run a');
  assert.equal(command({ packageManager: 'pnpm@9.1.0' }, 'yarn.lock'), 'pnpm run a');
  assert.equal(command({ packageManager: 'evil; rm' }, null), 'npm run a');
});

test('hooks of another script are left out, look-alikes stay', () => {
  const names = draftsFrom(pkg({ scripts: { build: 'x', prebuild: 'x', postbuild: 'x', preview: 'x', prepare: 'x' } })).map((d) => d.name);
  assert.deepEqual(names, ['build', 'preview', 'prepare']);
});

test('a package.json that cannot be used offers nothing', () => {
  for (const text of ['', '{', '[]', '{}', '{"scripts":[]}', 'null']) assert.deepEqual(draftsFrom(pkg(text)), [], text);
});

test('a Makefile offers its targets, not its variables, patterns and files', () => {
  const text = ['CC := gcc', 'URL = http://x', 'V ::= 1', 'export P := 2', '.PHONY: all \\', '  gen.docs', 'all: build test', '\tgcc: x', 'build test: main.o', 'main.o: main.c', 'out/app: main.o', 'gen.docs:', '%.o: %.c', '$(BIN): x', '# note: x', 'clean::', 'all: more', 'lint:;eslint .'].join('\n');
  assert.deepEqual(make(text), ['make all', 'make build', 'make test', 'make gen.docs', 'make clean', 'make lint']);
  assert.deepEqual(make('all:\r\n\techo\r\n'), ['make all']);
});

test('a script file offers itself, other files nothing', () => {
  assert.equal(draftsFrom({ file: '/app/scripts/seed.py', text: '', lock: null })[0]?.path, '/app/scripts/seed.py');
  assert.deepEqual(draftsFrom({ file: '/app/scripts/types.d.ts', text: '', lock: null }), []);
});
