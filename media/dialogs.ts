// The dialogs: a script and a group.
import { looksLikeFile } from '../src/core/runLine.js';
import { HUES } from '../src/core/types.js';
import type { GroupOrder, Hue, ScriptType } from '../src/core/types.js';
import type { GroupView, KindView, ScriptView } from '../src/protocol.js';
import { basename, button, esc, icon } from './html.js';
import { commandOf, faceHtml, hueClass } from './keys.js';

/** What the script dialog holds. */
export interface ScriptForm {
  /** The path of the file, or the command. */
  target: string;
  type: ScriptType;
  /** The type follows what is typed, until the user says which one it is. */
  auto: boolean;
  name: string;
  description: string;
  groupId: string | null;
  interpreter: string;
  args: string;
  cwd: string;
  confirm: boolean;
}

export function formOf(script: ScriptView): ScriptForm {
  const { type, name, description, groupId, interpreter, args, cwd, confirm } = script;
  return { target: type === 'file' ? script.path : script.command, type, auto: false, name, description, groupId, interpreter, args, cwd, confirm };
}

export const newForm = (fields: Partial<ScriptForm>): ScriptForm => ({
  target: '',
  type: 'file',
  auto: true,
  name: '',
  description: '',
  groupId: null,
  interpreter: '',
  args: '',
  cwd: '',
  confirm: false,
  ...fields,
});

/** The type of a script by what is typed; an empty field says nothing yet. */
export const typeOf = (form: Pick<ScriptForm, 'target' | 'type' | 'auto'>): ScriptType => (form.auto && form.target.trim() ? (looksLikeFile(form.target) ? 'file' : 'command') : form.type);

/** The name a script gets when none is typed. */
export const defaultName = (form: Pick<ScriptForm, 'target' | 'type'>): string => (form.type === 'file' ? basename(form.target.trim()) : form.target.trim());

/** What the typed target is, and what runs it. */
export function hintHtml(form: Pick<ScriptForm, 'target' | 'type' | 'interpreter'>, kinds: Readonly<Record<string, KindView>>): string {
  if (!form.target.trim()) return 'A file like <code>~/bin/backup.py</code>, or a command like <code>npm run dev</code>';
  const other = `<button class="link" data-action="switch-type">${form.type === 'file' ? 'It is a command' : 'It is a file'}</button>`;
  if (form.type === 'command') return `${icon('check')}<span>Command, typed as it is</span>${other}`;
  const kind = kinds[/\.(\w+)$/.exec(form.target.trim())?.[1]?.toLowerCase() ?? ''];
  const runs = form.interpreter.trim() || kind?.runs;
  return `${icon('check')}<span>${esc(kind?.label ?? 'Script')} file, ${runs ? `runs with ${esc(runs)}` : 'run by itself'}</span>${other}`;
}

/** The key as it will look. */
export function previewKeyHtml(form: ScriptForm, groups: readonly GroupView[], editing: boolean): string {
  const command = commandOf({ type: form.type, path: form.target, command: form.target, args: form.args });
  return `<div class="key ${hueClass(groups.find((g) => g.id === form.groupId)?.hue)}"><div class="cap"><div class="face">${faceHtml({
    name: form.name.trim() || defaultName(form) || 'Name',
    command: command || 'What it runs',
    note: editing ? 'Your script' : 'Your new script',
    confirm: form.confirm,
  })}</div></div></div>`;
}

interface FieldOptions {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  note?: string;
  mono?: boolean;
  /** A button after the field. */
  after?: string;
}

const field = ({ id, label, value, placeholder = '', note = '', mono = false, after = '' }: FieldOptions): string => `<div class="field">
  <label for="${id}">${label}${note ? `<i>${note}</i>` : ''}</label>
  <div class="line"><input id="${id}" type="text"${mono ? ' class="mono"' : ''} spellcheck="false" autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(value)}">${after}</div>
</div>`;

const chip = (g: { id: string; name: string; hue: Hue | null }, on: boolean): string =>
  `<label class="chip ${hueClass(g.hue)}"><input type="radio" name="group" value="${esc(g.id)}"${on ? ' checked' : ''}><span><span class="swatch"></span>${esc(g.name)}</span></label>`;

const footHtml = (save: string, left = ''): string =>
  `<div class="modal-foot">${left}<span class="spacer"></span><button class="quiet" data-action="close">Cancel</button>${button({ action: 'save', label: save, icon: 'enter', loud: true })}</div>`;

const closeButton = `<button class="icon-btn close" data-action="close" aria-label="Close" title="Close">${icon('cross')}</button>`;

const checkHtml = (opts: { id: string; checked: boolean; label: string; note: string }): string =>
  `<label class="check"><input id="${opts.id}" type="checkbox"${opts.checked ? ' checked' : ''}><span class="tick">${icon('check')}</span><span>${opts.label}<small>${opts.note}</small></span></label>`;

export function scriptDialogHtml(form: ScriptForm, groups: readonly GroupView[], editing: boolean): string {
  const browse = (action: string): string => button({ action, label: 'Browse', icon: 'folder' });
  const more = !!(form.interpreter || form.description || (form.type === 'file' && form.cwd));
  return `<h2 id="modal-title" class="sr">${editing ? 'Edit script' : 'Add script'}</h2>
<div class="stage ghosts"><div id="key-preview"></div></div>${closeButton}
<div class="modal-body">
  <div>${field({ id: 'f-target', label: 'Paste a path or type a command', value: form.target, mono: true, after: browse('browse-file') })}
  <p id="hint" class="hint"></p></div>
  <div id="cwd-command"></div>
  <div class="pair">
    ${field({ id: 'f-name', label: 'Name', value: form.name, note: 'optional' })}
    ${field({ id: 'f-args', label: 'Default arguments', value: form.args, note: 'optional', mono: true, placeholder: '--env ${input:env|dev|prod}' })}
  </div>
  <fieldset class="field"><legend>Group</legend><div class="chips">${[{ id: '', name: 'No group', hue: null }, ...groups].map((g) => chip(g, g.id === (form.groupId ?? ''))).join('')}
    <button class="chip" data-action="new-group-here">${icon('plus')}New group</button></div></fieldset>
  ${checkHtml({ id: 'f-confirm', checked: form.confirm, label: 'Ask before running', note: 'Shows the whole line first. For what deletes data or goes to production.' })}
  <details${more ? ' open' : ''}>
    <summary>${icon('chevron')}<span id="more-label"></span></summary>
    <div id="interpreter">${field({ id: 'f-interpreter', label: 'Interpreter', value: form.interpreter, note: 'optional', mono: true, placeholder: 'By the file extension' })}</div>
    <div id="cwd-file"><div id="cwd">${field({ id: 'f-cwd', label: 'Folder it runs in', value: form.cwd, mono: true, after: browse('browse-folder') })}</div></div>
    <div class="field"><label for="f-description">Description<i>optional</i></label><textarea id="f-description" rows="2" placeholder="What does it do?">${esc(form.description)}</textarea></div>
  </details>
</div>
${footHtml(editing ? 'Save' : 'Add script')}`;
}

export function groupDialogHtml(group: { name: string; hue: Hue; order: GroupOrder; id: string | null }): string {
  const colours = HUES.map((h) => `<label class="colour ${hueClass(h)}" title="${h}"><input type="radio" name="hue" value="${h}" aria-label="${h}"${h === group.hue ? ' checked' : ''}><span>${icon('check')}</span></label>`).join('');
  const ghost = '<div class="key"><div class="cap"><span></span><span></span></div></div>';
  return `<h2 id="modal-title" class="sr">${group.id ? 'Edit group' : 'New group'}</h2>
<div class="stage"><div id="group-preview" class="${hueClass(group.hue)}"><p><span class="swatch"></span><b id="group-name">${esc(group.name) || 'New group'}</b></p><div>${ghost.repeat(3)}</div></div></div>${closeButton}
<div class="modal-body">
  ${field({ id: 'f-name', label: 'Name', value: group.name, placeholder: 'Deploy, Backups, Dev…' })}
  <fieldset class="field"><legend>Color</legend><div class="colours">${colours}</div><p class="hint">Every script in the group gets this edge.</p></fieldset>
  ${checkHtml({ id: 'f-sequence', checked: group.order === 'sequence', label: 'Run one after another', note: 'Each script starts when the one before has ended well. For steps such as install, build, deploy.' })}
</div>
${footHtml(group.id ? 'Save' : 'Create group', group.id ? `<button class="quiet danger" data-action="remove-group" data-id="${esc(group.id)}">Remove group</button>` : '')}`;
}
