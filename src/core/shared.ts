// The scripts a project shares in a file of its repository. The file may come from anyone: only paths inside of the
// project are taken, and nothing that would not be seen in the line a person agrees to.
import * as path from 'path';
import { emptyLibrary, parseLibrary } from './library';
import { isRecord, text } from './raw';
import type { Group, Library, Script, ScriptId } from './types';

/** From the root of the project. */
export const SHARED_FILE = '.vscode/scriptor.json';
export const SHARED_VERSION = 1;

/** Longer than any line that is still read before it is agreed to. */
const MAX_LENGTH = 1000;
/** Line breaks, control characters and those that hide or turn around the text next to them. */
const UNSEEN = /[\p{Cc}\p{Cf}\u2028\u2029]/u;

/** Told by its id from what is in the library of the user. The ids of a file are for this folder only. */
export const isShared = (id: string): boolean => /^shared(-group)?:/.test(id);
const scriptPrefix = (root: string): string => `shared:${root}#`;
const groupPrefix = (root: string): string => `shared-group:${root}#`;

export const isSharedIn = (id: string, root: string): boolean => id.startsWith(scriptPrefix(root)) || id.startsWith(groupPrefix(root));

export interface SharedFile {
  library: Library;
  /** What is wrong with the file, to be said after its name; null when all of it is used. */
  problem: string | null;
}

/** The absolute path, or null when it leaves the project. Both kinds of slashes work on every platform. */
function pathInside(root: string, given: string): string | null {
  const way = path.win32.normalize(given);
  if (path.win32.parse(given).root || way === '..' || way.startsWith('..\\')) return null;
  return path.resolve(root, given.replace(/\\/g, '/'));
}

/** The entry as the library would have saved it, or null when it cannot be used. */
function scriptOf(raw: unknown, root: string): Record<string, unknown> | null {
  if (!isRecord(raw) || !text(raw['id'])) return null;
  const isCommand = raw['type'] === 'command';
  const [command, args, interpreter, file, folder] = [text(raw['command']), text(raw['args']), text(raw['interpreter']), text(raw['path']), text(raw['cwd'])];
  if ([command, args, interpreter, file, folder].some((part) => UNSEEN.test(part) || part.length > MAX_LENGTH)) return null;
  // A command without a folder runs in the root of the project; a file in its own.
  const cwd = folder || isCommand ? pathInside(root, folder) : '';
  const target = isCommand || !file ? '' : pathInside(root, file);
  if (cwd === null || target === null) return null;
  return {
    id: scriptPrefix(root) + text(raw['id']),
    type: isCommand ? 'command' : 'file',
    name: plain(raw['name']),
    description: plain(raw['description']),
    path: target,
    command,
    args,
    interpreter,
    cwd,
    groupId: groupPrefix(root) + text(raw['groupId']),
    confirm: raw['confirm'],
  };
}

const plain = (v: unknown): string => text(v).replace(new RegExp(UNSEEN, 'gu'), ' ').trim();

const groupOf = (raw: unknown, root: string): Record<string, unknown> | null =>
  isRecord(raw) && text(raw['id']) ? { id: groupPrefix(root) + text(raw['id']), name: plain(raw['name']), hue: raw['hue'], order: raw['order'] } : null;

/** What the file shares; an entry that cannot be used is left out, and `problem` says so. `root` is the folder of the project. */
export function parseShared(content: string, root: string): SharedFile {
  let raw: unknown;
  try {
    raw = JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch {
    return { library: emptyLibrary(), problem: 'is not valid JSON' };
  }
  if (!isRecord(raw)) return { library: emptyLibrary(), problem: 'has to be an object with "version" and "scripts"' };
  if (raw['version'] !== SHARED_VERSION) return { library: emptyLibrary(), problem: `needs "version": ${SHARED_VERSION}, the only one this Scriptor knows` };
  const groups: unknown[] = Array.isArray(raw['groups']) ? raw['groups'] : [];
  const scripts: unknown[] = Array.isArray(raw['scripts']) ? raw['scripts'] : [];
  const library = parseLibrary({ groups: groups.map((g) => groupOf(g, root)), scripts: scripts.map((s) => scriptOf(s, root)) });
  const lost = groups.length + scripts.length - library.groups.length - library.scripts.length;
  return { library, problem: lost ? `has ${lost === 1 ? 'an entry' : `${lost} entries`} that cannot be used: each needs an id of its own, and paths inside the project` : null };
}

/** What the user has of a shared script; the file knows nothing of it. */
export interface Personal {
  favorite: boolean;
  recentArgs: string[];
  lastRunAt: number;
  /** What was run when the user agreed to it, as `contentOf` has it; empty before that. */
  agreed: string;
}

const NOTHING: Personal = { favorite: false, recentArgs: [], lastRunAt: 0, agreed: '' };

/** By the id of the script. */
export type PersonalById = Readonly<Record<string, Personal>>;

/** All of a script that decides what is run. When it changes, the user has to agree again. */
export const contentOf = ({ type, path: file, command, interpreter, args, cwd }: Script): string => JSON.stringify([type, file, command, interpreter, args, cwd]);

/** What was saved, by any version: what cannot be used is dropped. */
export function parsePersonal(raw: unknown): PersonalById {
  if (!isRecord(raw)) return {};
  const entries = Object.entries(raw).flatMap(([id, p]): [string, Personal][] => {
    if (!isShared(id) || !isRecord(p)) return [];
    const recentArgs = (Array.isArray(p['recentArgs']) ? p['recentArgs'] : []).map(text).filter(Boolean);
    return [[id, { favorite: p['favorite'] === true, recentArgs, lastRunAt: typeof p['lastRunAt'] === 'number' ? p['lastRunAt'] : 0, agreed: text(p['agreed']) }]];
  });
  return Object.fromEntries(entries);
}

export const withPersonal = (lib: Library, personal: PersonalById): Library => ({
  ...lib,
  scripts: lib.scripts.map((s) => {
    const mine = personal[s.id];
    return mine ? { ...s, favorite: mine.favorite, recentArgs: mine.recentArgs, lastRunAt: mine.lastRunAt } : s;
  }),
});

/** Takes over what is personal in the scripts, and keeps the rest: the scripts of other projects and branches come back. */
export const keepPersonal = (personal: PersonalById, scripts: readonly Script[]): PersonalById => ({
  ...personal,
  ...Object.fromEntries(scripts.map(({ id, favorite, recentArgs, lastRunAt }) => [id, { favorite, recentArgs, lastRunAt, agreed: personal[id]?.agreed ?? '' }])),
});

/** The user has seen these as they are now, and runs them. */
export const agreeTo = (personal: PersonalById, scripts: readonly Script[]): PersonalById => ({
  ...personal,
  ...Object.fromEntries(scripts.map((s) => [s.id, { ...(personal[s.id] ?? NOTHING), agreed: contentOf(s) }])),
});

/** A shared script the user has not agreed to yet, or that is not what it was then. */
export const isNews = (personal: PersonalById, script: Script): boolean => isShared(script.id) && personal[script.id]?.agreed !== contentOf(script);

export interface ShareOptions {
  /** What the file has now; null when there is none. */
  content: string | null;
  root: string;
  script: Script;
  /** The group of the script; one of the same name in the file is used, else it is added. */
  group: Group | undefined;
}

export type ShareResult = { content: string; id: ScriptId } | { problem: string };

/** The path as the file has it, or null when it is outside of the project. */
function relativeTo(root: string, target: string): string | null {
  const way = path.relative(root, target);
  return way === '..' || way.startsWith(`..${path.sep}`) || path.isAbsolute(way) ? null : way.split(path.sep).join('/');
}

const idsIn = (items: readonly unknown[]): string[] => items.map((item) => (isRecord(item) ? text(item['id']) : ''));

/** An id that says what it is of, and that nothing in the list has. */
function idFor(name: string, items: readonly unknown[]): string {
  const taken = idsIn(items);
  const base = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'script';
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** The file with the script added at its end; all that is there stays, also what this version does not know. */
export function addToShared({ content, root, script, group }: ShareOptions): ShareResult {
  const file = script.type === 'file' ? relativeTo(root, script.path) : '';
  const cwd = script.cwd ? relativeTo(root, script.cwd) : '';
  if (file === null || cwd === null) return { problem: 'its file and its folder have to be inside the project.' };
  const before = content === null ? null : parseShared(content, root);
  let raw: unknown = { version: SHARED_VERSION, groups: [], scripts: [] };
  if (content !== null && before !== null) {
    // What could not be read would be lost.
    if (before.problem) return { problem: `${SHARED_FILE} ${before.problem}. Fix it first.` };
    raw = JSON.parse(content.replace(/^\uFEFF/, ''));
  }
  if (!isRecord(raw)) return { problem: `${SHARED_FILE} cannot be read.` };
  const groups: unknown[] = Array.isArray(raw['groups']) ? raw['groups'] : [];
  const scripts: unknown[] = Array.isArray(raw['scripts']) ? raw['scripts'] : [];
  const same = group && groups.find((g) => isRecord(g) && g['name'] === group.name);
  const groupId = !group ? '' : isRecord(same) ? text(same['id']) : idFor(group.name, groups);
  const { type, name, description, command, interpreter, args, confirm } = script;
  const id = idFor(name, scripts);
  const all = { id, type, name, description, path: file, command, interpreter, args, cwd, groupId, confirm };
  const entry = Object.fromEntries(Object.entries(all).filter(([, value]) => value !== '' && value !== false));
  const next = {
    ...raw,
    groups: group && !same ? [...groups, { id: groupId, name: group.name, hue: group.hue, ...(group.order === 'sequence' && { order: group.order }) }] : groups,
    scripts: [...scripts, entry],
  };
  const indent = /\n([ \t]+)\S/.exec(content ?? '')?.[1] ?? '  ';
  const written = `${JSON.stringify(next, null, indent)}\n`;
  const shared = `${scriptPrefix(root)}${id}` as ScriptId;
  // The file is held to the same rules whoever wrote it.
  const isTaken = parseShared(written, root).library.scripts.some((s) => s.id === shared);
  return isTaken ? { content: written, id: shared } : { problem: 'its line is too long, or has characters that cannot be seen.' };
}
