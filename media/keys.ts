// The board: a key for each script, in groups.
import { findPlaceholders, showPlaceholders } from '../src/core/placeholders.js';
import type { InputRequest } from '../src/core/placeholders.js';
import type { Hue } from '../src/core/types.js';
import type { GroupView, ScriptView } from '../src/protocol.js';
import { ago, basename, button, esc, icon, iconButton } from './html.js';

/** The class that gives the colour of a group; grey without one. */
export const hueClass = (hue: Hue | null | undefined): string => `h-${hue ?? 'none'}`;

/** What is run, in short: the name of the file or the command, with the default arguments. */
export const commandOf = (s: Pick<ScriptView, 'type' | 'path' | 'command' | 'args'>): string =>
  showPlaceholders([s.type === 'file' ? basename(s.path) : s.command, s.args].filter(Boolean).join(' '));

/** The list a script asks to pick from, when it is short enough to be on the key. */
function choiceOf(s: ScriptView): InputRequest | null {
  const request = findPlaceholders(`${s.command} ${s.args}`).inputs.find((input) => input.options.length);
  return request && request.options.length <= 4 && request.options.join('').length <= 20 ? request : null;
}

function tooltip(s: ScriptView): string {
  const where = s.type === 'file' ? s.path : s.cwd;
  return [s.name, s.description, where, s.args && `Arguments: ${s.args}`, s.missing && `Not on disk: ${s.missing}`].filter(Boolean).join('\n');
}

/** The look of a key, without anything to press. */
export const faceHtml = (opts: { name: string; command: string; note: string }): string =>
  `<h3>${esc(opts.name)}</h3><code>${esc(opts.command)}</code><p>${opts.note}</p>`;

function keyHtml(s: ScriptView): string {
  const id = esc(s.id);
  const face = faceHtml({ name: s.name, command: commandOf(s), note: s.missing ? `${icon('search')}${s.missing === s.path ? 'File' : 'Folder'} not found` : esc(ago(s.lastRunAt)) });
  const more = iconButton('menu', s.id, 'more', 'More');
  if (s.missing) {
    return `<article class="key missing" data-key="${id}"><div class="cap">
  <div class="face" title="${esc(tooltip(s))}">${face}</div>
  <div class="tools"><button class="small-btn" data-action="find" data-id="${id}">Find ${s.missing === s.path ? 'file' : 'folder'}</button>${more}</div>
</div></article>`;
  }
  const choice = choiceOf(s);
  const values = choice
    ? `<div class="choice" role="group" aria-label="Run with ${esc(choice.name)}"><span>${esc(choice.name)}</span><div>${choice.options
        .map((o) => `<button data-action="run-choice" data-id="${id}" data-name="${esc(choice.name)}" data-value="${esc(o)}" title="Run with ${esc(o)}">${esc(o)}</button>`)
        .join('')}</div></div>`
    : '';
  return `<article class="key${choice ? ' wide' : ''}" data-key="${id}"><div class="cap">
  <button class="press" data-action="run" data-id="${id}" title="${esc(tooltip(s))}" aria-label="Run ${esc(s.name)}"></button>
  <div class="face">${face}</div>${values}
  <div class="tools">${iconButton('run-with-args', s.id, 'args', 'Run with arguments')}${more}</div>
</div></article>`;
}

interface SectionOptions {
  title: string;
  group: GroupView | null;
  scripts: readonly ScriptView[];
  open: boolean;
}

function sectionHtml({ title, group, scripts, open }: SectionOptions): string {
  const swatch = `<span class="swatch"></span>`;
  const heading = `${esc(title)}<span class="count">${scripts.length}</span>`;
  const names = open ? '' : `<span class="names">${esc(scripts.map((s) => s.name).join(', '))}</span>`;
  const head = group
    ? `<h2><button class="fold" data-action="fold" data-id="${esc(group.id)}" aria-expanded="${open}">${swatch}${icon('chevron')}${heading}</button></h2>${names}
    <div class="group-tools">${iconButton('edit-group', group.id, 'pencil', 'Edit the group')}${iconButton('add-script', group.id, 'plus', 'Add a script to this group')}</div>
    ${scripts.length ? `<button class="quiet" data-action="run-group" data-id="${esc(group.id)}" title="Run every script of the group, each in its own terminal">${icon('play')}Run all</button>` : ''}`
    : `<h2>${swatch}${heading}</h2>`;
  const body = scripts.length
    ? `<div class="keys">${scripts.map(keyHtml).join('')}</div>`
    : `<button class="blank" data-action="add-script" data-id="${esc(group?.id ?? '')}">${icon('plus')}Add the first script</button>`;
  return `<section class="group ${hueClass(group?.hue)}${open ? '' : ' folded'}"><header>${head}</header>${open ? body : ''}</section>`;
}

export interface BoardOptions {
  groups: readonly GroupView[];
  scripts: readonly ScriptView[];
  collapsed: ReadonlySet<string>;
}

export function boardHtml({ groups, scripts, collapsed }: BoardOptions): string {
  const loose = scripts.filter((s) => !s.groupId);
  return [
    ...groups.map((group) => sectionHtml({ title: group.name, group, scripts: scripts.filter((s) => s.groupId === group.id), open: !collapsed.has(group.id) })),
    loose.length ? sectionHtml({ title: groups.length ? 'No group' : 'Scripts', group: null, scripts: loose, open: true }) : '',
    `<button class="quiet new-group" data-action="add-group">${icon('plus')}New group</button>`,
  ].join('');
}

export const emptyHtml = (): string => `<div class="empty">
  <div class="art" aria-hidden="true"><span>dev</span><span>${icon('play')}</span><span>test</span></div>
  <h2>Your scripts, one press away</h2>
  <p>Add a script file or a command like <code>npm run dev</code>, and run it in a terminal as if you had typed it yourself.</p>
  <div class="empty-actions">
    ${button({ action: 'add-script', label: 'Add script', icon: 'plus', loud: true })}
    ${button({ action: 'import', label: 'Import from project', icon: 'import' })}
    ${button({ action: 'add-group', label: 'New group', icon: 'folder' })}
  </div>
</div>`;

export function menuHtml(s: ScriptView): string {
  const item = (action: string, name: Parameters<typeof icon>[0], label: string, note = ''): string =>
    `<button role="menuitem" tabindex="-1" data-action="${action}" data-id="${esc(s.id)}">${icon(name)}<span>${label}${note ? `<small>${note}</small>` : ''}</span></button>`;
  return [
    s.missing ? '' : item('run-with-args', 'args', 'Run with arguments'),
    item('edit-script', 'pencil', 'Edit'),
    !s.missing && s.type === 'file' ? item('open-file', 'file', 'Open file') : '',
    s.missing ? '' : item('reveal', 'folder', s.type === 'file' ? 'Show in folder' : 'Show the folder'),
    '<hr>',
    item('remove-script', 'cross', 'Remove from Scriptor', s.type === 'file' ? 'The file stays on disk' : ''),
  ].join('');
}
