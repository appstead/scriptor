import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOfProject } from '../src/core/project';
import { onlyShown } from '../src/core/scope';

const file = (path: string, cwd = '') => ({ path, cwd });
const command = (cwd: string) => ({ path: '', cwd });

test('isOfProject looks at the file and at the folder it runs in', () => {
  const at = { folders: ['/code/app'], platform: 'linux' } as const;
  assert.equal(isOfProject(file('/code/app/scripts/a.sh'), at), true);
  assert.equal(isOfProject(command('/code/app'), at), true);
  assert.equal(isOfProject(command('/code/app/web/'), at), true);
  assert.equal(isOfProject(file('/home/me/bin/a.sh', '/code/app'), at), true);
  assert.equal(isOfProject(file('/home/me/bin/a.sh'), at), false);
  assert.equal(isOfProject(command('/code'), at), false);
});

test('isOfProject is not fooled by names that begin the same', () => {
  const at = { folders: ['/app'], platform: 'linux' } as const;
  assert.equal(isOfProject(command('/app2'), at), false);
  assert.equal(isOfProject(command('/app/../other'), at), false);
  assert.equal(isOfProject(command('/app/..cache'), at), true);
  assert.equal(isOfProject(command('/any/where'), { folders: ['/'], platform: 'linux' }), true);
});

test('isOfProject takes any of the open folders, and none when nothing is open', () => {
  assert.equal(isOfProject(command('/b/x'), { folders: ['/a', '/b'], platform: 'linux' }), true);
  assert.equal(isOfProject(command('/b/x'), { folders: [], platform: 'linux' }), false);
});

test('isOfProject minds the case only on Linux', () => {
  assert.equal(isOfProject(command('/Code/App'), { folders: ['/code/app'], platform: 'linux' }), false);
  assert.equal(isOfProject(command('/Code/App'), { folders: ['/code/app'], platform: 'darwin' }), true);
  const at = { folders: ['c:\\code\\app'], platform: 'win32' } as const;
  assert.equal(isOfProject(file('C:\\Code\\App\\a.ps1'), at), true);
  assert.equal(isOfProject(file('C:/code/app/a.ps1'), at), true);
  assert.equal(isOfProject(file('C:\\code\\app2\\a.ps1'), at), false);
  assert.equal(isOfProject(file('D:\\code\\app\\a.ps1'), at), false);
});

test('onlyShown leaves out the groups of what is not shown, but not the empty ones', () => {
  const groups = [{ id: 'here' }, { id: 'both' }, { id: 'there' }, { id: 'new' }];
  const script = (id: string, groupId: string | null, here: boolean) => ({ id, groupId, here });
  const scripts = [script('1', 'here', true), script('2', 'both', true), script('3', 'both', false), script('4', 'there', false), script('5', null, true), script('6', null, false)];
  const shown = onlyShown({ groups, scripts }, (s) => s.here);
  assert.deepEqual(shown.groups.map((g) => g.id), ['here', 'both', 'new']);
  assert.deepEqual(shown.scripts.map((s) => s.id), ['1', '2', '5']);
});
