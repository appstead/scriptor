import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillPlaceholders, findPlaceholders, showPlaceholders } from '../src/core/placeholders';

const values = (inputs: Record<string, string> = {}) => ({ inputs: new Map(Object.entries(inputs)), file: "'/a b/x.ts'", workspaceFolder: "'/a b'" });

test('findPlaceholders reads every form of an input', () => {
  assert.deepEqual(findPlaceholders('x ${input:env} ${input:port=3000} ${input:Which one|dev| prod |}').inputs, [
    { name: 'env', fallback: '', options: [] },
    { name: 'port', fallback: '3000', options: [] },
    { name: 'Which one', fallback: '', options: ['dev', 'prod'] },
  ]);
  assert.deepEqual(findPlaceholders('${input:q=a|b=c} ${input:kv|a=1|b=2}').inputs, [
    { name: 'q', fallback: 'a|b=c', options: [] },
    { name: 'kv', fallback: '', options: ['a=1', 'b=2'] },
  ]);
});

test('a name is asked for once, with the options written anywhere', () => {
  assert.deepEqual(findPlaceholders('${input:env} ${input:env|dev|prod} ${input:env=x}').inputs, [{ name: 'env', fallback: '', options: ['dev', 'prod'] }]);
});

test('findPlaceholders sees the paths of the editor', () => {
  assert.deepEqual(findPlaceholders('lint ${vscode:file}'), { inputs: [], file: true, workspaceFolder: false });
  assert.deepEqual(findPlaceholders('ls ${vscode:workspaceFolder}'), { inputs: [], file: false, workspaceFolder: true });
});

test('what belongs to the shell or to Docker is left alone', () => {
  for (const line of ['for file in *; do rm "${file}"; done', 'echo ${HOME} $(date) ${x:-1} ${workspaceFolder}', "docker ps --format '{{.Names}}'", 'echo ${input:', 'echo ${input:}', 'echo ${vscode:other}']) {
    assert.deepEqual(findPlaceholders(line), { inputs: [], file: false, workspaceFolder: false }, line);
    assert.equal(fillPlaceholders(line, values()), line);
  }
});

test('fillPlaceholders puts the values in as they are, once', () => {
  assert.equal(fillPlaceholders('d --env ${input:env|dev|prod} -p ${input:port=1} ${input:env}', values({ env: 'prod', port: '' })), 'd --env prod -p  prod');
  assert.equal(fillPlaceholders('cat ${vscode:file} ${vscode:workspaceFolder}', values()), "cat '/a b/x.ts' '/a b'");
  assert.equal(fillPlaceholders('echo ${input:a}', values({ a: '$& ${input:a}' })), 'echo $& ${input:a}');
});

test('showPlaceholders leaves only the names', () => {
  assert.equal(showPlaceholders('x --env ${input:env|dev|prod} ${input: port =1} ${vscode:file} ${vscode:workspaceFolder} ${HOME}'), 'x --env ⟨env⟩ ⟨port⟩ ⟨file⟩ ⟨project⟩ ${HOME}');
});
