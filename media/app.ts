// Scriptor dashboard. The host sends the whole state; this page renders it from HTML strings and handles clicks
// by event delegation on `data-action`. The run bar, the menu and the dialog live outside the board, so redrawing
// the board never steals focus.
import { afterOf, stepOf } from '../src/core/order.js';
import type { Step } from '../src/core/order.js';
import { onlyShown } from '../src/core/scope.js';
import type { ScopeName, Shelf } from '../src/core/scope.js';
import { HUES } from '../src/core/types.js';
import type { Hue } from '../src/core/types.js';
import type { ClientMessage, GroupView, HostMessage, KindView, OfferView, RunView, ScriptView } from '../src/protocol.js';
import { defaultName, formOf, groupDialogHtml, hintHtml, newForm, previewKeyHtml, scriptDialogHtml, typeOf } from './dialogs.js';
import type { ScriptForm } from './dialogs.js';
import { button, esc, icon, lasted } from './html.js';
import { boardHtml, digitsOf, hueClass, menuHtml, scopeHtml } from './keys.js';
import { barRows, suggestionsHtml } from './runBar.js';
import type { BarRow } from './runBar.js';
import { startHtml } from './start.js';

type Modal =
  | { kind: 'script'; id: string | null; form: ScriptForm }
  /** `back` is the script dialog the group is made for; it opens again afterwards. */
  | { kind: 'group'; id: string | null; back: (Modal & { kind: 'script' }) | null };

const api = acquireVsCodeApi();
const post = (message: ClientMessage): void => api.postMessage(message);

let groups: GroupView[] = [];
let scripts: ScriptView[] = [];
let kinds: Record<string, KindView> = {};
let project: string | null = null;
let scope: ScopeName = 'all';
let remote = false;
let runs: ReadonlyMap<string, RunView> = new Map();
let waiting: ReadonlySet<string> = new Set();
/** What is wrong with the file the project shares. */
let problems: string[] = [];
let loaded = false;
const collapsed = new Set<string>(api.getState()?.collapsed ?? []);

/** The project the scripts were looked for in; null while the board has something to show. */
let soughtIn: string | null = null;
let found: OfferView[] | 'looking' | null = null;
/** Those to add, by their place in `found`. */
let ticked: ReadonlySet<number> = new Set();
let wholeFound = false;

let modal: Modal | null = null;
/** What had the focus when the dialog or the menu was opened; it gets it back. */
let opener: HTMLElement | null = null;

/** What is on its way to another place. */
let dragged: { kind: 'script' | 'group'; id: string } | null = null;
let rows: BarRow[] = [];
let active = 0;
/** The script the bar was opened for: it wins over others of the same name. */
let preferred: string | null = null;

// ---------- helpers ----------

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const value = (id: string): string => el<HTMLInputElement | HTMLTextAreaElement>(id).value;
const checked = (name: string): string => document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? '';
const scriptOf = (id: string | undefined): ScriptView | undefined => scripts.find((s) => s.id === id);
const focused = (): HTMLElement | null => (document.activeElement instanceof HTMLElement ? document.activeElement : null);

/**
 * Runs a change that redraws the button in focus, then puts the focus on its new copy. Not when the page itself has
 * no focus: after a run it belongs to the terminal.
 */
function keepFocus(redraw: () => void): void {
  const before = focused();
  redraw();
  if (before && !before.isConnected && document.hasFocus()) focusCopy(before);
}

/** Focuses the button on the page that does what `old` did before it was redrawn. */
function focusCopy(old: HTMLElement): void {
  const { action, id, value: chosen } = old.dataset;
  if (!action) return;
  const same = (b: HTMLElement): boolean => b.dataset['action'] === action && b.dataset['id'] === id && b.dataset['value'] === chosen;
  // Stop is gone once the script is over, and so is a choice while it runs: then the key itself, or the name of the group.
  const key = (b: HTMLElement): boolean => b.matches('.press, .fold') && b.dataset['id'] === id;
  // A favorite has two keys: the focus stays on the one it was on, while that is there.
  const onTop = (b: HTMLElement): boolean => b.closest('.favorites') !== null;
  const buttons = [...document.querySelectorAll<HTMLElement>('[data-action]')];
  (buttons.find((b) => same(b) && onTop(b) === onTop(old)) ?? buttons.find(same) ?? buttons.find(key))?.focus({ preventScroll: true });
}

function giveFocusBack(): void {
  if (opener?.isConnected) opener.focus();
  else if (opener) focusCopy(opener);
  opener = null;
}

// ---------- board ----------

/** What the chosen tab has. */
const shown = (): Shelf<GroupView, ScriptView> => onlyShown({ groups, scripts }, (s) => scope === 'all' || s.here);

/** Has the project searched when the board has nothing to show; once, until there is something and it is gone again. */
function seek(): void {
  const { groups: some, scripts: any } = shown();
  const place = some.length || any.length || problems.length ? null : project;
  if (place === soughtIn) return;
  soughtIn = place;
  if (place === null) return;
  found = 'looking';
  ticked = new Set();
  wholeFound = false;
  post({ type: 'look' });
}

/** What can be changed here: not what the project shares. */
function own(): Shelf<GroupView, ScriptView> {
  const { groups: some, scripts: any } = shown();
  return { groups: some.filter((g) => !g.shared), scripts: any.filter((s) => !s.shared) };
}

const groupHue = (): Hue => groups.find((g) => !g.shared && g.name === project)?.hue ?? HUES[groups.length % HUES.length] ?? 'violet';

function renderBoard(): void {
  // What is dragged has to stay on the page until it is dropped.
  if (!loaded || dragged) return;
  const empty = !scripts.length && !groups.length && !problems.length;
  el('top').classList.toggle('hidden', empty);
  el('bar').classList.toggle('hidden', empty);
  el('scope').innerHTML = empty ? '' : scopeHtml(project, scope);
  const board = { ...shown(), runs, waiting, collapsed, problems };
  const digits = digitsOf(board).size;
  el('digits').textContent = digits ? `Press ${digits > 1 ? `1–${digits}` : '1'} to run` : '';
  const bare = !board.groups.length && !board.scripts.length && !problems.length;
  el('board').innerHTML = bare ? startHtml({ project, found, ticked, whole: wholeFound, hue: groupHue(), kinds, others: !empty }) : boardHtml(board);
}

/** Shows the other tab at once: the state that says so comes a moment later. */
function choose(next: ScopeName): void {
  scope = next;
  post({ type: 'scope', scope });
  active = 0;
  seek();
  keepFocus(renderBoard);
  renderBar();
}

// ---------- run bar ----------

const bar = (): HTMLInputElement => el<HTMLInputElement>('q');

/** Draws what the bar offers; nothing when it is empty or not in use. */
function renderBar(): void {
  const typed = bar().value;
  const inSight = shown().scripts;
  rows = barRows({ scripts: inSight, hidden: scripts.filter((s) => !inSight.includes(s)), typed, preferred });
  active = Math.min(active, Math.max(0, rows.length - 1));
  const open = rows.length > 0 && el('bar').contains(document.activeElement);
  const box = el('suggestions');
  box.innerHTML = open ? suggestionsHtml({ rows, active, groups, typed, only: scope === 'project' ? project : null }) : '';
  box.classList.toggle('hidden', !open);
  el('board').classList.toggle('dim', open);
  bar().setAttribute('aria-expanded', String(open));
  if (open) bar().setAttribute('aria-activedescendant', `row-${active}`);
  else bar().removeAttribute('aria-activedescendant');
  el('bar').classList.toggle('unknown', rows.length > 0 && rows[active]?.kind !== 'run');
}

function setBar(text: string, script: string | null): void {
  preferred = script;
  active = 0;
  bar().value = text;
  renderBar();
}

function openBar(text: string, script: string | null): void {
  bar().focus();
  setBar(text, script);
}

/** Does what the row says; a run takes the focus to the terminal, so the bar is ready for the next one. */
function useRow(row: BarRow | undefined): void {
  if (!row) return bar().focus();
  if (row.kind === 'widen') return choose('all');
  if (row.kind === 'fill') return openBar(`${row.script.name} ${row.args}`, row.script.id);
  setBar('', null);
  if (row.kind === 'add') openModal({ kind: 'script', id: null, form: newForm({ target: row.line, type: 'command', auto: false }) });
  else if (row.script.missing) find(row.script);
  else post({ type: 'run', id: row.script.id, args: row.args });
}

function barKey(e: KeyboardEvent): void {
  if (e.isComposing) return;
  if (e.key === 'Enter') useRow(rows[active]);
  else if (e.key === 'Escape') setBar('', null);
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) {
    active = (active + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
    renderBar();
    document.getElementById(`row-${active}`)?.scrollIntoView({ block: 'nearest' });
  } else return;
  e.preventDefault();
}

/** The script and the arguments of a row of the history. */
function recentOf(target: HTMLElement): { script: ScriptView; args: string } | null {
  const row = rows[Number(target.dataset['id'])];
  return row?.kind === 'run' && row.args !== null ? { script: row.script, args: row.args } : null;
}

// ---------- order ----------

const siblingsIn = (groupId: string | null): ScriptView[] => own().scripts.filter((s) => s.groupId === groupId);

/** Moves the script or the group with this id by one, among those in sight. */
function move(id: string | undefined, step: Step): void {
  if (id === undefined) return;
  const script = scriptOf(id);
  const before = stepOf(script ? siblingsIn(script.groupId) : own().groups, id, step);
  if (before === undefined) return;
  post(script ? { type: 'moveScript', id, groupId: script.groupId, before } : { type: 'moveGroup', id, before });
}

/** What a drop would do, and the edge that shows it. */
interface Drop {
  over: HTMLElement;
  edge: 'above' | 'below' | 'left' | 'right' | 'into';
  message: ClientMessage;
}

/** The key that is the nearest to the pointer; none over the head of the group, or when it has no keys. */
function nearestKey(section: HTMLElement, { clientX: x, clientY: y }: DragEvent): HTMLElement | null {
  const keys = [...section.querySelectorAll<HTMLElement>('[data-key]')].map((key) => ({ key, r: key.getBoundingClientRect() }));
  const top = section.querySelector('.keys')?.getBoundingClientRect().top;
  if (top === undefined || y < top) return null;
  const away = (r: DOMRect): number => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  return keys.sort((a, b) => away(a.r) - away(b.r))[0]?.key ?? null;
}

function dropAt(e: DragEvent): Drop | null {
  // The favorites have the order of the groups: they are not a place of their own.
  const section = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-group]') : null;
  if (!dragged || !section) return null;
  const { id } = dragged;
  const groupId = section.dataset['group'] || null;
  const middle = (r: DOMRect): { x: number; y: number } => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  if (dragged.kind === 'group') {
    if (groupId === null) return null;
    const above = e.clientY < middle(section.getBoundingClientRect()).y;
    return { over: section, edge: above ? 'above' : 'below', message: { type: 'moveGroup', id, before: above ? groupId : afterOf(own().groups, groupId) } };
  }
  const key = nearestKey(section, e);
  const target = key?.dataset['key'];
  if (!key || target === undefined) return { over: section, edge: 'into', message: { type: 'moveScript', id, groupId, before: null } };
  const r = key.getBoundingClientRect();
  // One key in a row: the next one is below it, not to the right.
  const stacked = r.width * 2 > section.clientWidth;
  const first = stacked ? e.clientY < middle(r).y : e.clientX < middle(r).x;
  const edge = stacked ? (first ? 'above' : 'below') : first ? 'left' : 'right';
  return { over: key, edge, message: { type: 'moveScript', id, groupId, before: first ? target : afterOf(siblingsIn(groupId), target) } };
}

function showDrop(drop: Drop | null): void {
  for (const old of document.querySelectorAll<HTMLElement>('[data-drop]')) if (old !== drop?.over) delete old.dataset['drop'];
  if (drop) drop.over.dataset['drop'] = drop.edge;
}

document.addEventListener('dragstart', (e) => {
  const from = e.target instanceof HTMLElement ? e.target : null;
  const key = from?.dataset['key'];
  const group = from?.closest<HTMLElement>('[data-group]')?.dataset['group'];
  if (key !== undefined) dragged = { kind: 'script', id: key };
  else if (group && from?.matches('h2')) dragged = { kind: 'group', id: group };
  else return;
  closeMenu();
  // A type of its own: the name is not dropped as text into the run bar or an editor.
  e.dataTransfer?.setData('application/x-scriptor', dragged.id);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  from?.classList.add('dragged');
});

document.addEventListener('dragover', (e) => {
  const drop = dropAt(e);
  showDrop(drop);
  if (drop) e.preventDefault();
});

document.addEventListener('drop', (e) => {
  const drop = dropAt(e);
  if (!drop) return;
  e.preventDefault();
  post(drop.message);
});

document.addEventListener('dragend', () => {
  dragged = null;
  showDrop(null);
  renderBoard();
});

// ---------- menu ----------

function openMenu(script: ScriptView, at: { right: number; top: number; bottom: number }): void {
  const menu = el('menu');
  if (menu.classList.contains('hidden')) opener = focused();
  menu.innerHTML = menuHtml(script, { run: runs.get(script.id), siblings: siblingsIn(script.groupId), remote });
  menu.classList.remove('hidden');
  const { width, height } = menu.getBoundingClientRect();
  const below = at.bottom + 6 + height <= window.innerHeight;
  menu.style.left = `${Math.max(8, at.right - width)}px`;
  menu.style.top = `${Math.max(8, below ? at.bottom + 6 : at.top - 6 - height)}px`;
  menu.querySelector<HTMLElement>('button')?.focus();
}

const menuOpen = (): boolean => !el('menu').classList.contains('hidden');

function closeMenu(): void {
  if (!menuOpen()) return;
  const inside = el('menu').contains(document.activeElement);
  el('menu').classList.add('hidden');
  if (inside) giveFocusBack();
  opener = null;
}

function menuKey(e: KeyboardEvent): void {
  const items = [...el('menu').querySelectorAll<HTMLElement>('button')];
  const now = items.indexOf(focused() ?? items[0]!);
  if (e.key === 'Escape' || e.key === 'Tab') closeMenu();
  else if (e.key === 'ArrowDown') items[(now + 1) % items.length]?.focus();
  else if (e.key === 'ArrowUp') items[(now - 1 + items.length) % items.length]?.focus();
  else return;
  e.preventDefault();
}

// ---------- dialogs ----------

function openModal(next: Modal): void {
  closeMenu();
  if (!modal) opener = focused();
  modal = next;
  const group = next.kind === 'group' ? groups.find((g) => g.id === next.id) ?? { id: null, name: '', hue: HUES[groups.length % HUES.length] ?? 'violet', order: 'parallel' as const, shared: false } : null;
  const html = next.kind === 'script' ? scriptDialogHtml(next.form, groups.filter((g) => !g.shared), next.id !== null) : group ? groupDialogHtml(group) : '';
  el('modal-root').innerHTML = `<div class="overlay" data-action="backdrop"><div class="modal ${next.kind}" role="dialog" aria-modal="true" aria-labelledby="modal-title">${html}</div></div>`;
  if (next.kind === 'script') syncScript(next);
  const first = el<HTMLInputElement>(next.kind === 'script' ? 'f-target' : 'f-name');
  first.focus();
  first.select();
}

function closeModal(): void {
  const back = modal?.kind === 'group' ? modal.back : null;
  if (back) return openModal(back);
  modal = null;
  el('modal-root').innerHTML = '';
  giveFocusBack();
}

/** Takes the script dialog as it is filled in, and shows what follows from it: the type, the fields it needs, the key. */
function syncScript(script: Modal & { kind: 'script' }): void {
  const typed = { ...script.form, target: value('f-target') };
  const form: ScriptForm = {
    ...typed,
    type: typeOf(typed),
    name: value('f-name'),
    description: value('f-description'),
    groupId: checked('group') || null,
    interpreter: value('f-interpreter'),
    args: value('f-args'),
    cwd: value('f-cwd'),
    confirm: el<HTMLInputElement>('f-confirm').checked,
  };
  script.form = form;
  const isFile = form.type === 'file';
  el('hint').innerHTML = hintHtml(isFile ? form : { ...form, interpreter: '' }, kinds);
  el('key-preview').innerHTML = previewKeyHtml(form, groups, script.id !== null);
  el<HTMLInputElement>('f-name').placeholder = defaultName(form);
  el('interpreter').classList.toggle('hidden', !isFile);
  el('more-label').textContent = isFile ? 'Interpreter, folder, description' : 'Description';
  // A command has to have a folder, so there the field is in sight; for a file it is one of the details.
  const place = el(isFile ? 'cwd-file' : 'cwd-command');
  if (el('cwd').parentElement !== place) place.append(el('cwd'));
  el<HTMLInputElement>('f-cwd').placeholder = isFile ? 'The folder of the script' : '~/code/my-app';
}

function syncGroup(): void {
  el('group-preview').className = hueClass(HUES.find((h) => h === checked('hue')));
  el('group-name').textContent = value('f-name').trim() || 'New group';
}

function syncModal(): void {
  if (modal?.kind === 'script') syncScript(modal);
  else if (modal) syncGroup();
}

/** Tab goes round inside the dialog: from its last control to the first, and back. */
function trapTab(e: KeyboardEvent): void {
  const controls = [...el('modal-root').querySelectorAll<HTMLElement>('button, input, textarea, summary')].filter((c) => c.offsetParent && !(c instanceof HTMLInputElement && c.type === 'radio' && !c.checked));
  const [first, last] = [controls[0], controls.at(-1)];
  const inside = el('modal-root').contains(document.activeElement);
  const next = e.shiftKey ? (!inside || document.activeElement === first ? last : null) : !inside || document.activeElement === last ? first : null;
  if (!next) return;
  e.preventDefault();
  next.focus();
}

/** The group dialog as it is filled in. */
const groupForm = (): Omit<GroupView, 'id' | 'shared'> => ({
  name: value('f-name').trim(),
  hue: HUES.find((h) => h === checked('hue')) ?? 'violet',
  order: el<HTMLInputElement>('f-sequence').checked ? 'sequence' : 'parallel',
});

function save(): void {
  if (modal?.kind === 'script') {
    const { target, type, name, description, groupId, interpreter, args, cwd, confirm } = modal.form;
    const what = type === 'file' ? { path: target, command: '' } : { path: '', command: target };
    post({ type: 'saveScript', draft: { id: modal.id, type, ...what, name, description, groupId, interpreter, args, cwd, confirm } });
  } else if (modal) {
    post({ type: 'saveGroup', draft: { id: modal.id, ...groupForm() } });
  }
}

const editScript = (script: ScriptView): void => openModal({ kind: 'script', id: script.id, form: formOf(script) });

/** A script that has lost its file or folder: its dialog, with the picker on top. */
function find(script: ScriptView): void {
  if (script.shared) return post({ type: 'openShared', id: script.id });
  editScript(script);
  post(script.missing === script.path ? { type: 'pick', target: 'file', from: script.path } : { type: 'pick', target: 'folder', from: script.cwd });
}

function picked(target: 'file' | 'folder', path: string): void {
  // The dialog may have been closed while the file picker was open.
  if (modal?.kind !== 'script') return;
  if (target === 'file') modal.form = { ...modal.form, type: 'file', auto: false };
  el<HTMLInputElement>(target === 'file' ? 'f-target' : 'f-cwd').value = path;
  syncScript(modal);
}

/** The new group is shown at once: the state that has it comes a moment later. */
function groupSaved(id: string, group: Modal & { kind: 'group' }): void {
  if (!group.back) return closeModal();
  if (!groups.some((g) => g.id === id)) groups = [...groups, { id, ...groupForm(), shared: false }];
  group.back.form = { ...group.back.form, groupId: id };
  closeModal();
}

// ---------- toasts ----------

/** With `undo`, the id of what was removed, it can be brought back from here. */
function toast(kind: 'ok' | 'error', text: string, undo?: string): void {
  const node = document.createElement('div');
  node.className = `toast ${kind}`;
  node.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  node.innerHTML = `${icon(kind === 'error' ? 'alert' : 'check')}<span>${esc(text)}</span>${undo === undefined ? '' : `<button class="undo" data-action="undo" data-id="${esc(undo)}">Undo</button>`}`;
  el('toasts').appendChild(node);
  const close = (): void => {
    // Not from under the pointer that is on its way to Undo.
    if (undo !== undefined && node.matches(':hover, :focus-within')) setTimeout(close, 1000);
    else node.remove();
  };
  setTimeout(close, undo === undefined ? 4200 : 8000);
}

// ---------- events ----------

const actions: Record<string, (target: HTMLElement) => void> = {
  'add-script': (t) => openModal({ kind: 'script', id: null, form: newForm({ groupId: t.dataset['id'] || null }) }),
  import: () => post({ type: 'import' }),
  'import-folder': () => post({ type: 'importFolder' }),
  tick: (t) => {
    const i = Number(t.dataset['id']);
    ticked = new Set(ticked.has(i) ? [...ticked].filter((other) => other !== i) : [...ticked, i]);
    keepFocus(renderBoard);
  },
  'show-found': () => {
    wholeFound = true;
    renderBoard();
  },
  'add-found': () => Array.isArray(found) && post({ type: 'addFound', drafts: found.filter((_, i) => ticked.has(i)).map(({ draft }) => draft) }),
  scope: (t) => choose(t.dataset['value'] === 'project' ? 'project' : 'all'),
  'add-group': () => openModal({ kind: 'group', id: null, back: null }),
  'new-group-here': () => modal?.kind === 'script' && openModal({ kind: 'group', id: null, back: modal }),
  'edit-script': (t) => {
    const script = scriptOf(t.dataset['id']);
    if (script) editScript(script);
  },
  'move-up': (t) => move(t.dataset['id'], 'up'),
  'move-down': (t) => move(t.dataset['id'], 'down'),
  'edit-group': (t) => openModal({ kind: 'group', id: t.dataset['id'] ?? null, back: null }),
  find: (t) => {
    const script = scriptOf(t.dataset['id']);
    if (script) find(script);
  },
  menu: (t) => {
    const script = scriptOf(t.dataset['id']);
    if (script) openMenu(script, t.getBoundingClientRect());
  },
  run: (t) => post({ type: 'run', id: t.dataset['id'] ?? '', args: null }),
  'run-choice': (t) => post({ type: 'runChoice', id: t.dataset['id'] ?? '', name: t.dataset['name'] ?? '', value: t.dataset['value'] ?? '' }),
  'run-with-args': (t) => {
    const script = scriptOf(t.dataset['id']);
    if (script) openBar(`${script.name} `, script.id);
  },
  'run-bar': () => useRow(rows[active]),
  row: (t) => useRow(rows[Number(t.dataset['id'])]),
  'edit-args': (t) => {
    const recent = recentOf(t);
    if (recent) openBar(`${recent.script.name} ${recent.args}`, recent.script.id);
  },
  'forget-args': (t) => {
    const recent = recentOf(t);
    if (recent) post({ type: 'forgetArgs', id: recent.script.id, args: recent.args });
  },
  'run-group': (t) => post({ type: 'runGroup', id: t.dataset['id'] ?? '' }),
  'stop-group': (t) => post({ type: 'stopGroup', id: t.dataset['id'] ?? '' }),
  stop: (t) => post({ type: 'stop', id: t.dataset['id'] ?? '' }),
  restart: (t) => post({ type: 'restart', id: t.dataset['id'] ?? '' }),
  'show-terminal': (t) => post({ type: 'showTerminal', id: t.dataset['id'] ?? '' }),
  'open-file': (t) => post({ type: 'openFile', id: t.dataset['id'] ?? '' }),
  share: (t) => post({ type: 'share', id: t.dataset['id'] ?? '' }),
  'open-shared': (t) => post({ type: 'openShared', id: t.dataset['id'] ?? null }),
  'copy-keybinding': (t) => post({ type: 'copyKeybinding', id: t.dataset['id'] ?? '' }),
  reveal: (t) => post({ type: 'reveal', id: t.dataset['id'] ?? '' }),
  favorite: (t) => {
    const script = scriptOf(t.dataset['id']);
    if (script) post({ type: 'favorite', id: script.id, on: !script.favorite });
  },
  duplicate: (t) => post({ type: 'duplicate', id: t.dataset['id'] ?? '' }),
  'remove-script': (t) => post({ type: 'removeScript', id: t.dataset['id'] ?? '' }),
  'remove-group': (t) => post({ type: 'removeGroup', id: t.dataset['id'] ?? '' }),
  undo: (t) => {
    post({ type: 'undo', id: t.dataset['id'] ?? '' });
    t.closest('.toast')?.remove();
  },
  'browse-file': () => post({ type: 'pick', target: 'file', from: value('f-target') }),
  'browse-folder': () => post({ type: 'pick', target: 'folder', from: value('f-cwd') }),
  'switch-type': () => {
    if (modal?.kind !== 'script') return;
    modal.form = { ...modal.form, type: modal.form.type === 'file' ? 'command' : 'file', auto: false };
    syncScript(modal);
    el('f-target').focus();
  },
  fold: (t) => {
    const id = t.dataset['id'] ?? '';
    if (!collapsed.delete(id)) collapsed.add(id);
    api.setState({ collapsed: [...collapsed] });
    keepFocus(renderBoard);
  },
  save,
  close: closeModal,
};

document.addEventListener('click', (e) => {
  const target = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-action]') : null;
  const action = target?.dataset['action'] ?? '';
  if (action !== 'menu') closeMenu();
  // The backdrop closes the dialog only when the press began on it: a selection dragged out of a field ends here too.
  if (target && action !== 'backdrop') actions[action]?.(target);
});

document.addEventListener('mousedown', (e) => {
  if (!(e.target instanceof Element)) return;
  if (e.target.matches('[data-action="backdrop"]')) closeModal();
  // The field keeps the focus while its suggestions are clicked.
  if (el('suggestions').contains(e.target)) e.preventDefault();
});

document.addEventListener('contextmenu', (e) => {
  const key = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-key]') : null;
  const script = scriptOf(key?.dataset['key']);
  if (!script) return;
  e.preventDefault();
  openMenu(script, { right: e.clientX, top: e.clientY, bottom: e.clientY });
});

document.addEventListener('input', (e) => {
  if (e.target !== bar()) return syncModal();
  const pinned = scriptOf(preferred ?? undefined);
  setBar(bar().value, pinned && bar().value.toLowerCase().startsWith(pinned.name.toLowerCase()) ? pinned.id : null);
});

el('app').addEventListener('focusin', (e) => e.target === bar() && renderBar());
el('app').addEventListener('focusout', (e) => el('bar').contains(e.target as Node) && setTimeout(renderBar));

document.addEventListener('keydown', (e) => {
  if (menuOpen()) menuKey(e);
  else if (modal) {
    if (e.key === 'Escape') closeModal();
    else if (e.key === 'Tab') trapTab(e);
    else if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.isComposing) save();
  } else if (e.target === bar()) barKey(e);
  else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const at = focused()?.closest<HTMLElement>('[data-key], [data-group]');
    move(at?.dataset['key'] ?? at?.dataset['group'], e.key === 'ArrowUp' ? 'up' : 'down');
    e.preventDefault();
  }
  else if (e.key === '/') {
    e.preventDefault();
    bar().focus();
  } else if (/^[1-9]$/.test(e.key) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) document.querySelector<HTMLElement>(`[aria-keyshortcuts="${e.key}"]`)?.click();
});

window.addEventListener('scroll', closeMenu, { passive: true });
window.addEventListener('resize', closeMenu);
window.addEventListener('blur', closeMenu);

window.addEventListener('message', (e: MessageEvent<HostMessage>) => {
  const m = e.data;
  switch (m.type) {
    case 'state':
      groups = m.groups;
      scripts = m.scripts;
      kinds = m.kinds;
      project = m.project;
      scope = m.scope;
      problems = m.problems;
      remote = m.remote;
      loaded = true;
      closeMenu();
      seek();
      keepFocus(renderBoard);
      renderBar();
      // The group whose dialog is open was removed.
      if (modal?.kind === 'group' && modal.id !== null && !groups.some((g) => g.id === (modal as Modal).id)) closeModal();
      return;
    case 'runs':
      runs = new Map(m.runs.map((run) => [run.id, run]));
      waiting = new Set(m.waiting);
      keepFocus(renderBoard);
      return;
    case 'found':
      found = m.offers;
      ticked = new Set(m.offers?.flatMap(({ usual }, i) => (usual ? [i] : [])));
      keepFocus(renderBoard);
      return;
    case 'picked':
      return picked(m.target, m.path);
    case 'addScript':
      return openModal({ kind: 'script', id: null, form: newForm({ groupId: m.groupId }) });
    case 'addGroup':
      return openModal({ kind: 'group', id: null, back: null });
    case 'editScript': {
      const script = scriptOf(m.id);
      return script && editScript(script);
    }
    case 'editGroup':
      return groups.some((g) => g.id === m.id) ? openModal({ kind: 'group', id: m.id, back: null }) : undefined;
    case 'saved':
      return modal?.kind === 'group' && m.groupId !== null ? groupSaved(m.groupId, modal) : closeModal();
    case 'removed':
      return toast('ok', m.text, m.id);
    case 'toast':
      return toast(m.kind, m.text);
    default: {
      const unreachable: never = m;
      return unreachable;
    }
  }
});

// ---------- boot ----------

el('app').innerHTML = `<header id="top" class="top hidden">
  <h1>What are we running?</h1>
  ${button({ action: 'import', label: 'Import', icon: 'import', title: 'Add scripts from package.json, Makefile and script folders' })}
  ${button({ action: 'add-script', label: 'Add', icon: 'plus', title: 'Add a script or a command' })}
</header>
<div id="bar" class="bar hidden">
  <div class="bar-field">
    <span class="prompt" aria-hidden="true">›</span>
    <input id="q" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="suggestions" aria-label="Run a script: its name, then any arguments" placeholder="Type a name, then any arguments" title="Press / to come here" autocomplete="off" spellcheck="false">
    ${button({ action: 'run-bar', label: 'Run', icon: 'enter', loud: true })}
  </div>
  <div id="suggestions" class="suggestions hidden"></div>
</div>
<div class="shelf">
  <div id="scope" class="scope" role="group" aria-label="Which scripts to show"></div>
  <p id="digits" class="digits"></p>
</div>
<main id="board"></main>
<div id="menu" class="menu hidden" role="menu"></div>
<div id="modal-root"></div>
<div id="toasts" aria-live="polite"></div>`;

// "5 min ago" ages while the page stays open; not while something is open over the board.
setInterval(() => !modal && !menuOpen() && !rows.length && keepFocus(renderBoard), 30000);
setInterval(() => {
  for (const time of document.querySelectorAll<HTMLElement>('[data-since]')) time.textContent = lasted(Number(time.dataset['since']));
}, 1000);
post({ type: 'ready' });
