import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { KNOWN_EXTENSIONS, buildCommand, expandHome, interpreterOf, isKnownFile, kindOf, locationOf, needsDashes, quote, requiredPaths, scriptKind, shellKind, summaryOf, workDirOf } from '../src/core/command';

const script = (path: string, extra: { interpreter?: string } = {}) => ({ type: 'file' as const, path, command: '', interpreter: '', ...extra });
const command = (line: string, cwd: string) => ({ type: 'command' as const, path: '', command: line, interpreter: '', cwd });

test('shellKind tells the shells apart by name', () => {
  assert.equal(shellKind('/bin/zsh'), 'posix');
  assert.equal(shellKind('C:\\Windows\\System32\\cmd.exe'), 'cmd');
  assert.equal(shellKind('C:\\Program Files\\PowerShell\\7\\pwsh.exe'), 'powershell');
});

test('quote survives spaces and quotes in every shell', () => {
  assert.equal(quote("/a b/it's.sh", 'posix'), `'/a b/it'\\''s.sh'`);
  assert.equal(quote("C:\\a b\\it's.ps1", 'powershell'), "'C:\\a b\\it''s.ps1'");
  assert.equal(quote('C:\\a b\\x.bat', 'cmd'), '"C:\\a b\\x.bat"');
});

test('the interpreter follows the extension, and python differs on Windows', () => {
  assert.equal(interpreterOf(script('/x/run.sh'), 'darwin'), 'bash');
  assert.equal(interpreterOf(script('/x/run.py'), 'linux'), 'python3');
  assert.equal(interpreterOf(script('C:\\x\\run.py'), 'win32'), 'python');
  assert.equal(interpreterOf(script('/x/run.JS'), 'darwin'), 'node');
});

test('an own interpreter wins over the extension', () => {
  assert.equal(interpreterOf(script('/x/run.py', { interpreter: ' /venv/bin/python -u ' }), 'darwin'), '/venv/bin/python -u');
});

test('a file without a known interpreter is run itself', () => {
  assert.equal(interpreterOf(script('/x/tool'), 'darwin'), null);
  assert.equal(interpreterOf(script('C:\\x\\go.bat'), 'win32'), null);
});

test('buildCommand puts the interpreter, the quoted file and the arguments in order', () => {
  assert.equal(buildCommand({ script: script('/my dir/a.py'), args: '--fast  x', shell: 'posix', platform: 'darwin' }), "python3 '/my dir/a.py' --fast  x");
});

test('buildCommand runs a bare file with & in PowerShell and plain in other shells', () => {
  const s = { script: script('/x/tool'), args: '-v' };
  assert.equal(buildCommand({ ...s, shell: 'powershell', platform: 'win32' }), "& '/x/tool' -v");
  assert.equal(buildCommand({ ...s, shell: 'posix', platform: 'linux' }), "'/x/tool' -v");
});

test('kindOf describes a known file and falls back for others', () => {
  assert.deepEqual([kindOf('/x/a.py').label, kindOf('/x/a.py').short], ['Python', 'PY']);
  assert.deepEqual([kindOf('/x/a.rs').label, kindOf('/x/a.rs').short], ['RS', 'RS']);
  assert.equal(kindOf('/x/tool').short, 'EXE');
});

test('expandHome only touches a leading ~', () => {
  assert.equal(expandHome('~/bin/a.sh', '/home/me'), '/home/me/bin/a.sh');
  assert.equal(expandHome('  ~ ', '/home/me'), '/home/me');
  assert.equal(expandHome('/a/~b', '/home/me'), '/a/~b');
});

test('buildCommand types a command as it was written', () => {
  assert.equal(buildCommand({ script: command(' npm run dev -- --port 3000 ', '/app'), args: '', shell: 'posix', platform: 'darwin' }), 'npm run dev -- --port 3000');
  assert.equal(buildCommand({ script: command('npm test', 'C:\\app'), args: '', shell: 'powershell', platform: 'win32' }), 'npm test');
});

test('a command runs in its folder, is checked by it and shows as Command', () => {
  const c = command('npm run dev', '/code/app');
  assert.equal(workDirOf(c), '/code/app');
  assert.equal(locationOf(c), '/code/app');
  assert.equal(scriptKind(c).short, 'CMD');
  const f = { ...script('/x/a.py'), cwd: '' };
  assert.equal(workDirOf(f), '/x');
  assert.equal(locationOf(f), '/x/a.py');
  assert.equal(scriptKind(f).label, 'Python');
});

test('a script needs its file and its own working directory, a command its folder', () => {
  assert.deepEqual(requiredPaths({ ...script('/x/a.py'), cwd: '' }), ['/x/a.py']);
  assert.deepEqual(requiredPaths({ ...script('/x/a.py'), cwd: '/data' }), ['/x/a.py', '/data']);
  assert.deepEqual(requiredPaths(command('npm test', '/app')), ['/app']);
});

test('buildCommand adds the arguments to a command, and nothing when there are none', () => {
  const npm = command('npm run dev', '/app');
  assert.equal(buildCommand({ script: npm, args: ' -- --port "30 00" ', shell: 'posix', platform: 'darwin' }), 'npm run dev -- --port "30 00"');
  assert.equal(buildCommand({ script: npm, args: '  ', shell: 'posix', platform: 'darwin' }), 'npm run dev');
  assert.equal(buildCommand({ script: script('/x/a.sh'), args: '', shell: 'posix', platform: 'darwin' }), "bash '/x/a.sh'");
});

test('summaryOf reads as the file or the command with its arguments', () => {
  assert.equal(summaryOf({ ...script('/x/a.py'), args: '-v' }), '/x/a.py -v');
  assert.equal(summaryOf({ ...command('make', '/app'), args: '' }), 'make');
});

test('needsDashes is about npm scripts that have no -- yet', () => {
  for (const c of ['npm run dev', ' npm  test', 'npm start']) assert.equal(needsDashes(c), true, c);
  for (const c of ['npm run dev -- --port 1', 'npm run dev --', 'npm install', 'pnpm run dev', 'yarn dev', 'make', '']) assert.equal(needsDashes(c), false, c);
});

test('the menus of the Explorer and the editor tabs are shown for the files Scriptor knows', () => {
  // From dist/test.
  const manifest: unknown = JSON.parse(readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
  const lists = [...JSON.stringify(manifest).matchAll(/resourceExtname =~ \/\^\\\\\.\(([\w|]+)\)\$\/i/g)].map((m) => m[1]);
  assert.deepEqual(lists, Array(4).fill(KNOWN_EXTENSIONS.join('|')));
});

test('isKnownFile goes by the extension and leaves type declarations out', () => {
  for (const file of ['/x/a.sh', '/x/a.PY', 'C:\\x\\a.ps1', '/x/a.ts']) assert.equal(isKnownFile(file), true, file);
  for (const file of ['/x/a.txt', '/x/tool', '/x/a.d.ts', '/x/sh']) assert.equal(isKnownFile(file), false, file);
});
