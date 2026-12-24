// The board: a key for each script, in groups.
import { findPlaceholders, showPlaceholders } from '../src/core/placeholders.js';
import type { InputRequest } from '../src/core/placeholders.js';
import type { ScopeName } from '../src/core/scope.js';
import type { Hue } from '../src/core/types.js';
import type { GroupView, RunView, ScriptView } from '../src/protocol.js';
import { ago, basename, button, esc, icon, iconButton, lasted } from './html.js';
import type { IconName } from './html.js';

/** A key that is held down. */
export const isLive = (run: RunView | undefined): boolean => run?.state.kind === 'starting' || run?.state.kind === 'running';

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

/** How the last run went, and when. */
function noteOf(s: ScriptView, run: RunView | undefined): string {
  if (run?.state.kind !== 'ended') return esc(ago(s.lastRunAt));
  const { outcome, code, at } = run.state;
  const when = esc(ago(at));
  const then = when.charAt(0).toLowerCase() + when.slice(1);
  switch (outcome) {
    case 'ok':
      return `<span class="good">${icon('check')}${when}</span>`;
    case 'failed':
      return `<span class="bad">${icon('cross')}Exit ${code}, ${then}</span>`;
    case 'stopped':
      return `Stopped, ${then}`;
    case 'unknown':
      return when;
    default: {
      const unreachable: never = outcome;
      return unreachable;
    }
  }
}

type Digit = number | undefined;
const shortcut = (digit: Digit): string => (digit ? ` aria-keyshortcuts="${digit}"` : '');
const digitHtml = (digit: Digit): string => (digit ? `<span class="digit" aria-hidden="true">${digit}</span>` : '');

/** A script that runs: its key stays down, and a press on it shows the terminal. */
function liveKeyHtml(s: ScriptView, run: RunView, digit: Digit): string {
  const id = esc(s.id);
  const { state } = run;
  const running = state.kind === 'running';
  const time = !running ? 'Starting' : state.stopping ? 'Stopping' : `<span data-since="${state.since}">${lasted(state.since)}</span>`;
  const face = faceHtml({ name: s.name, command: commandOf({ ...s, args: run.args }), note: `<i class="lamp"></i>${time}` });
  return `<article class="key live${choiceOf(s) ? ' wide' : ''}" data-key="${id}"><div class="cap">
  <button class="press" data-action="show-terminal" data-id="${id}" title="${esc(tooltip(s))}\nRunning. Press to see its terminal" aria-label="${esc(s.name)} is running, show its terminal"${shortcut(digit)}></button>${digitHtml(digit)}
  <div class="face">${face}</div>
  <div class="tools">${iconButton('menu', s.id, 'more', 'More')}<button class="small-btn stop" data-action="stop" data-id="${id}" title="Press Ctrl+C in its terminal" aria-label="Stop ${esc(s.name)}">${icon('stop')}Stop</button></div>
</div></article>`;
}

function keyHtml(s: ScriptView, run: RunView | undefined, digit: Digit): string {
  if (run && isLive(run)) return liveKeyHtml(s, run, digit);
  const id = esc(s.id);
  const face = faceHtml({ name: s.name, command: commandOf(s), note: s.missing ? `${icon('search')}${s.missing === s.path ? 'File' : 'Folder'} not found` : noteOf(s, run) });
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
  <button class="press" data-action="run" data-id="${id}" title="${esc(tooltip(s))}" aria-label="Run ${esc(s.name)}"${shortcut(digit)}></button>${digitHtml(digit)}
  <div class="face">${face}</div>${values}
  <div class="tools">${iconButton('run-with-args', s.id, 'args', 'Run with arguments')}${more}</div>
</div></article>`;
}

interface SectionOptions {
  title: string;
  group: GroupView | null;
  scripts: readonly ScriptView[];
  runs: ReadonlyMap<string, RunView>;
  digits: ReadonlyMap<string, number>;
  open: boolean;
}

function sectionHtml({ title, group, scripts, runs, digits, open }: SectionOptions): string {
  const swatch = `<span class="swatch"></span>`;
  const heading = `${esc(title)}<span class="count">${scripts.length}</span>`;
  const quiet = (action: string, name: IconName, label: string, title: string): string =>
    `<button class="quiet" data-action="${action}" data-id="${esc(group?.id ?? '')}" title="${title}" aria-label="${label}">${icon(name)}<span class="label">${label}</span></button>`;
  const live = scripts.filter((s) => isLive(runs.get(s.id))).length;
  const names = open ? '' : `<span class="names">${esc(scripts.map((s) => s.name).join(', '))}</span>`;
  const head = group
    ? `<h2><button class="fold" data-action="fold" data-id="${esc(group.id)}" aria-expanded="${open}">${swatch}${icon('chevron')}${heading}</button></h2>${names}
    <div class="group-tools">${iconButton('edit-group', group.id, 'pencil', 'Edit the group')}${iconButton('add-script', group.id, 'plus', 'Add a script to this group')}</div>
    ${live ? quiet('stop-group', 'stop', `Stop ${live} running`, 'Stop the scripts here that are running') : ''}
    ${live < scripts.length ? quiet('run-group', 'play', live ? 'Run the rest' : 'Run all', `Run every script here${live ? ' that is not running' : ''}, each in its own terminal`) : ''}`
    : `<h2>${swatch}${heading}</h2>`;
  const body = scripts.length
    ? `<div class="keys">${scripts.map((s) => keyHtml(s, runs.get(s.id), digits.get(s.id))).join('')}</div>`
    : `<button class="blank" data-action="add-script" data-id="${esc(group?.id ?? '')}">${icon('plus')}Add the first script</button>`;
  return `<section class="group ${hueClass(group?.hue)}${open ? '' : ' folded'}"><header>${head}</header>${open ? body : ''}</section>`;
}

export interface BoardOptions {
  groups: readonly GroupView[];
  scripts: readonly ScriptView[];
  /** By the id of the script. */
  runs: ReadonlyMap<string, RunView>;
  collapsed: ReadonlySet<string>;
}

/** The digits that press the first nine keys in sight, by the id of the script; what cannot be pressed has none. */
export function digitsOf({ groups, scripts, runs, collapsed }: BoardOptions): Map<string, number> {
  const inSight = [...groups.filter((g) => !collapsed.has(g.id)).map((g) => g.id), null].flatMap((id) => scripts.filter((s) => s.groupId === id));
  const pressable = inSight.filter((s) => !s.missing || isLive(runs.get(s.id)));
  return new Map(pressable.slice(0, 9).map((s, i) => [s.id, i + 1]));
}

export function boardHtml(board: BoardOptions): string {
  const { groups, scripts, runs, collapsed } = board;
  const digits = digitsOf(board);
  const loose = scripts.filter((s) => !s.groupId);
  return [
    ...groups.map((group) => sectionHtml({ title: group.name, group, scripts: scripts.filter((s) => s.groupId === group.id), runs, digits, open: !collapsed.has(group.id) })),
    loose.length ? sectionHtml({ title: groups.length ? 'No group' : 'Scripts', group: null, scripts: loose, runs, digits, open: true }) : '',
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

/** The choice between the open project and everything; none without a project. */
export function scopeHtml(project: string | null, scope: ScopeName): string {
  const tab = (name: ScopeName, label: string, title: string): string =>
    `<button data-action="scope" data-value="${name}" aria-pressed="${name === scope}" title="${esc(title)}">${esc(label)}</button>`;
  return project === null ? '' : tab('project', project, `Only the scripts in the folder of ${project}`) + tab('all', 'All projects', 'Every script there is');
}

/** The board of a project that has nothing in Scriptor, while other projects have. */
export const emptyProjectHtml = (project: string): string => `<div class="empty">
  <h2>Nothing from ${esc(project)} yet</h2>
  <p>Your other scripts are under All projects. Bring in what this one has to run, or add a script yourself.</p>
  <div class="empty-actions">
    ${button({ action: 'import', label: 'Import from project', icon: 'import', loud: true })}
    ${button({ action: 'add-script', label: 'Add script', icon: 'plus' })}
  </div>
</div>`;

export function menuHtml(s: ScriptView, run: RunView | undefined): string {
  const item = (action: string, name: IconName, label: string, note = ''): string =>
    `<button role="menuitem" tabindex="-1" data-action="${action}" data-id="${esc(s.id)}">${icon(name)}<span>${label}${note ? `<small>${note}</small>` : ''}</span></button>`;
  const live = isLive(run);
  return [
    run?.open ? item('show-terminal', 'terminal', 'Show terminal') : '',
    live ? item('restart', 'restart', 'Restart') : '',
    live ? item('stop', 'stop', 'Stop') : '',
    run?.open ? '<hr>' : '',
    s.missing ? '' : item('run-with-args', 'args', 'Run with arguments', live ? 'One more, in a new terminal' : ''),
    item('edit-script', 'pencil', 'Edit'),
    !s.missing && s.type === 'file' ? item('open-file', 'file', 'Open file') : '',
    s.missing ? '' : item('reveal', 'folder', s.type === 'file' ? 'Show in folder' : 'Show the folder'),
    '<hr>',
    item('remove-script', 'cross', 'Remove from Scriptor', s.type === 'file' ? 'The file stays on disk' : ''),
  ].join('');
}
