// The board: a key for each script, in groups.
import { findPlaceholders, showPlaceholders } from '../src/core/placeholders.js';
import { stepOf } from '../src/core/order.js';
import type { Step } from '../src/core/order.js';
import type { InputRequest } from '../src/core/placeholders.js';
import type { ScopeName } from '../src/core/scope.js';
import type { Hue } from '../src/core/types.js';
import type { GroupView, RunView, ScriptView } from '../src/protocol.js';
import { ago, basename, esc, icon, iconButton, lasted } from './html.js';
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
  return [s.name, s.description, where, s.args && `Arguments: ${s.args}`, s.news ? 'New from the project: asks before it runs' : s.confirm && 'Asks before it runs', s.missing && `Not on disk: ${s.missing}`].filter(Boolean).join('\n');
}

/** The look of a key; the shield says that it asks first, and `star` is the button next to the name, when it has one. */
export const faceHtml = (opts: { name: string; command: string; note: string; confirm: boolean; star?: string }): string =>
  `<div class="title"><h3>${esc(opts.name)}</h3>${opts.confirm ? icon('shield') : ''}${opts.star ?? ''}</div><code>${esc(opts.command)}</code><p>${opts.note}</p>`;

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

const starHtml = (s: ScriptView): string =>
  `<button class="star" data-action="favorite" data-id="${esc(s.id)}" aria-pressed="${s.favorite}" aria-label="Favorite" title="${s.favorite ? 'Remove from favorites' : 'Add to favorites'}">${icon(s.favorite ? 'starred' : 'star')}</button>`;

interface KeyOptions {
  script: ScriptView;
  run: RunView | undefined;
  /** Its turn in the group is yet to come. */
  waits: boolean;
  digit: Digit;
  /** Of its group: a favorite has it outside of the group too. */
  hue: Hue | undefined;
}

/** A script that runs: its key stays down, and a press on it shows the terminal. */
function liveKeyHtml({ script: s, run, digit, hue }: KeyOptions & { run: RunView }): string {
  const id = esc(s.id);
  const { state } = run;
  const running = state.kind === 'running';
  const time = !running ? 'Starting' : state.stopping ? 'Stopping' : `<span data-since="${state.since}">${lasted(state.since)}</span>`;
  const face = faceHtml({ name: s.name, command: commandOf({ ...s, args: run.args }), note: `<i class="lamp"></i>${time}`, confirm: s.confirm, star: starHtml(s) });
  return `<article class="key live ${hueClass(hue)}${choiceOf(s) ? ' wide' : ''}" data-key="${id}"${s.shared ? '' : ' draggable="true"'}><div class="cap">
  <button class="press" data-action="show-terminal" data-id="${id}" title="${esc(tooltip(s))}\nRunning. Press to see its terminal" aria-label="${esc(s.name)} is running, show its terminal"${shortcut(digit)}></button>${digitHtml(digit)}
  <div class="face">${face}</div>
  <div class="tools">${iconButton('menu', s.id, 'more', 'More')}<button class="small-btn stop" data-action="stop" data-id="${id}" title="Press Ctrl+C in its terminal" aria-label="Stop ${esc(s.name)}">${icon('stop')}Stop</button></div>
</div></article>`;
}

function keyHtml(options: KeyOptions): string {
  const { script: s, run, digit, hue } = options;
  if (run && isLive(run)) return liveKeyHtml({ ...options, run });
  const id = esc(s.id);
  const face = faceHtml({ name: s.name, command: commandOf(s), note: s.missing ? `${icon('search')}${s.missing === s.path ? 'File' : 'Folder'} not found` : options.waits ? `${icon('clock')}Waits for its turn` : noteOf(s, run), confirm: s.confirm, star: starHtml(s) });
  const more = iconButton('menu', s.id, 'more', 'More');
  if (s.missing) {
    return `<article class="key missing ${hueClass(hue)}" data-key="${id}"${s.shared ? '' : ' draggable="true"'}><div class="cap">
  <div class="face" title="${esc(tooltip(s))}">${face}</div>
  <div class="tools">${s.shared ? '' : `<button class="small-btn" data-action="find" data-id="${id}">Find ${s.missing === s.path ? 'file' : 'folder'}</button>`}${more}</div>
</div></article>`;
  }
  const choice = choiceOf(s);
  const values = choice
    ? `<div class="choice" role="group" aria-label="Run with ${esc(choice.name)}"><span>${esc(choice.name)}</span><div>${choice.options
        .map((o) => `<button data-action="run-choice" data-id="${id}" data-name="${esc(choice.name)}" data-value="${esc(o)}" title="Run with ${esc(o)}">${esc(o)}</button>`)
        .join('')}</div></div>`
    : '';
  return `<article class="key ${hueClass(hue)}${choice ? ' wide' : ''}" data-key="${id}"${s.shared ? '' : ' draggable="true"'}><div class="cap">
  <button class="press" data-action="run" data-id="${id}" title="${esc(tooltip(s))}" aria-label="Run ${esc(s.name)}${s.confirm || s.news ? ', asks first' : ''}"${shortcut(digit)}></button>${digitHtml(digit)}
  <div class="face">${face}</div>${values}
  <div class="tools">${iconButton('run-with-args', s.id, 'args', 'Run with arguments')}${more}</div>
</div></article>`;
}

const stepsOf = (items: readonly { id: string }[], id: string): Step[] => (['up', 'down'] as const).filter((step) => stepOf(items, id, step) !== undefined);

interface SectionOptions {
  title: string;
  group: GroupView | null;
  /** Of the file of the project: nothing is added, moved or dropped here. */
  shared: boolean;
  scripts: readonly ScriptView[];
  runs: ReadonlyMap<string, RunView>;
  waiting: ReadonlySet<string>;
  digits: ReadonlyMap<string, number>;
  open: boolean;
  /** Where the group can go. */
  steps: readonly Step[];
}

function sectionHtml({ title, group, shared, scripts, runs, waiting, digits, open, steps }: SectionOptions): string {
  const swatch = `<span class="swatch"></span>`;
  const heading = `${esc(title)}<span class="count">${scripts.length}</span>`;
  const quiet = (action: string, name: IconName, label: string, title: string): string =>
    `<button class="quiet" data-action="${action}" data-id="${esc(group?.id ?? '')}" title="${title}" aria-label="${label}">${icon(name)}<span class="label">${label}</span></button>`;
  const live = scripts.filter((s) => isLive(runs.get(s.id))).length;
  const names = open ? '' : `<span class="names">${esc(scripts.map((s) => s.name).join(', '))}</span>`;
  // One after another starts from the first script: there is no rest to run.
  const runGroup =
    group?.order === 'sequence'
      ? live || !scripts.length ? '' : quiet('run-group', 'play', 'Run in order', 'Run these one after another, each when the one before has ended well')
      : live < scripts.length ? quiet('run-group', 'play', live ? 'Run the rest' : 'Run all', `Run every script here${live ? ' that is not running' : ''}, each in its own terminal`) : '';
  const own = !shared;
  const tools = group && own ? `<div class="group-tools">${steps.map((step) => iconButton(`move-${step}`, group.id, step, `Move the group ${step}`)).join('')}${iconButton('edit-group', group.id, 'pencil', 'Edit the group')}${iconButton('add-script', group.id, 'plus', 'Add a script to this group')}</div>` : '';
  const head = group
    ? `<h2${own ? ' draggable="true"' : ''}><button class="fold" data-action="fold" data-id="${esc(group.id)}" aria-expanded="${open}">${swatch}${icon('chevron')}${heading}</button></h2>${names}
    ${tools}
    ${live ? quiet('stop-group', 'stop', `Stop ${live} running`, 'Stop the scripts here that are running') : ''}
    ${runGroup}`
    : `<h2>${swatch}${heading}</h2>`;
  const body = scripts.length
    ? `<div class="keys">${scripts.map((s) => keyHtml({ script: s, run: runs.get(s.id), waits: waiting.has(s.id), digit: digits.get(s.id), hue: group?.hue })).join('')}</div>`
    : !own
      ? '<p class="none">Nothing in this group yet</p>'
      : `<button class="blank" data-action="add-script" data-id="${esc(group?.id ?? '')}">${icon('plus')}Add the first script</button>`;
  return `<section class="group ${hueClass(group?.hue)}${open ? '' : ' folded'}"${shared ? '' : ` data-group="${esc(group?.id ?? '')}"`}><header>${head}</header>${open ? body : ''}</section>`;
}

export interface BoardOptions {
  groups: readonly GroupView[];
  scripts: readonly ScriptView[];
  /** By the id of the script. */
  runs: ReadonlyMap<string, RunView>;
  /** The scripts whose turn in the group is yet to come. */
  waiting: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  /** What is wrong with the file the project shares. */
  problems: readonly string[];
}

/** The digits that press the first nine keys in sight, by the id of the script; what cannot be pressed has none. */
export function digitsOf({ groups, scripts, runs, collapsed }: BoardOptions): Map<string, number> {
  const inOrder = [false, true].flatMap((shared) => [...groups.filter((g) => g.shared === shared && !collapsed.has(g.id)).map((g) => g.id), null].flatMap((id) => scripts.filter((s) => s.shared === shared && s.groupId === id)));
  const inSight = new Set([...scripts.filter((s) => s.favorite), ...inOrder]);
  const pressable = [...inSight].filter((s) => !s.missing || isLive(runs.get(s.id)));
  return new Map(pressable.slice(0, 9).map((s, i) => [s.id, i + 1]));
}

/** Above the groups, each key in the colour of its own. */
function favoritesHtml({ groups, scripts, runs, waiting }: BoardOptions, digits: ReadonlyMap<string, number>): string {
  const keys = scripts.filter((s) => s.favorite).map((s) => keyHtml({ script: s, run: runs.get(s.id), waits: waiting.has(s.id), digit: digits.get(s.id), hue: groups.find((g) => g.id === s.groupId)?.hue }));
  return keys.length ? `<section class="group favorites"><header><h2>${icon('starred')}Favorites<span class="count">${keys.length}</span></h2></header><div class="keys">${keys.join('')}</div></section>` : '';
}

/** The groups, then the scripts without one; of the user, or of the project. */
function shelfHtml({ groups, scripts, runs, waiting, collapsed }: BoardOptions, shared: boolean, digits: ReadonlyMap<string, number>): string {
  const mine = groups.filter((g) => g.shared === shared);
  const loose = scripts.filter((s) => s.shared === shared && !s.groupId);
  return [
    ...mine.map((group) => sectionHtml({ title: group.name, group, shared, scripts: scripts.filter((s) => s.groupId === group.id), runs, waiting, digits, open: !collapsed.has(group.id), steps: shared ? [] : stepsOf(mine, group.id) })),
    loose.length ? sectionHtml({ title: mine.length ? 'No group' : 'Scripts', group: null, shared, scripts: loose, runs, waiting, digits, open: true, steps: [] }) : '',
  ].join('');
}

export function boardHtml(board: BoardOptions): string {
  const { groups, scripts, problems } = board;
  const digits = digitsOf(board);
  const isSharing = problems.length > 0 || groups.some((g) => g.shared) || scripts.some((s) => s.shared);
  const head = `<header class="shared-head"><h2>${icon('people')}Shared with the project</h2><button class="quiet" data-action="open-shared" title="These scripts are changed in this file">${icon('pencil')}.vscode/scriptor.json</button></header>`;
  return [
    favoritesHtml(board, digits),
    shelfHtml(board, false, digits),
    `<button class="quiet new-group" data-action="add-group">${icon('plus')}New group</button>`,
    isSharing ? `<div class="shared">${head}${problems.map((problem) => `<p class="problem">${icon('alert')}${esc(problem)}</p>`).join('')}${shelfHtml(board, true, digits)}</div>` : '',
  ].join('');
}

/** The choice between the open project and everything; none without a project. */
export function scopeHtml(project: string | null, scope: ScopeName): string {
  const tab = (name: ScopeName, label: string, title: string): string =>
    `<button data-action="scope" data-value="${name}" aria-pressed="${name === scope}" title="${esc(title)}">${esc(label)}</button>`;
  return project === null ? '' : tab('project', project, `Only the scripts in the folder of ${project}`) + tab('all', 'All projects', 'Every script there is');
}

interface MenuOptions {
  run: RunView | undefined;
  /** The scripts in sight in its group. */
  siblings: readonly ScriptView[];
  /** The files are on another machine: no file manager here shows them. */
  remote: boolean;
}

export function menuHtml(s: ScriptView, { run, siblings, remote }: MenuOptions): string {
  const item = (action: string, name: IconName, label: string, note = ''): string =>
    `<button role="menuitem" tabindex="-1" data-action="${action}" data-id="${esc(s.id)}">${icon(name)}<span>${label}${note ? `<small>${note}</small>` : ''}</span></button>`;
  const live = isLive(run);
  return [
    run?.open ? item('show-terminal', 'terminal', 'Show terminal') : '',
    live ? item('restart', 'restart', 'Restart') : '',
    live ? item('stop', 'stop', 'Stop') : '',
    run?.open ? '<hr>' : '',
    s.missing ? '' : item('run-with-args', 'args', 'Run with arguments', live ? 'One more, in a new terminal' : ''),
    s.favorite ? item('favorite', 'starred', 'Remove from favorites') : item('favorite', 'star', 'Add to favorites'),
    ...stepsOf(siblings, s.id).map((step) => item(`move-${step}`, step, `Move ${step}`, s.favorite ? 'In its group' : '')),
    s.shared ? item('open-shared', 'pencil', 'Edit in the shared file', 'For everyone in the project') : item('edit-script', 'pencil', 'Edit') + item('duplicate', 'copy', 'Duplicate'),
    !s.missing && s.type === 'file' ? item('open-file', 'file', 'Open file') : '',
    s.missing || remote ? '' : item('reveal', 'folder', s.type === 'file' ? 'Show in folder' : 'Show the folder'),
    item('copy-keybinding', 'keyboard', 'Copy keybinding', 'To run it with a key of your own'),
    s.here && !s.shared && !s.missing && !live ? item('share', 'people', 'Share with the project', 'Moves it to .vscode/scriptor.json') : '',
    s.shared ? '' : `<hr>${item('remove-script', 'cross', 'Remove from Scriptor', s.type === 'file' ? 'The file stays on disk' : '')}`,
  ].join('');
}
