import * as path from 'path';
import { randomUUID } from 'crypto';
import { insertBefore } from './order';
import { HUES } from './types';
import type { Group, GroupDraft, GroupId, Hue, Library, Script, ScriptDraft, ScriptId, ScriptType } from './types';

export const emptyLibrary = (): Library => ({ groups: [], scripts: [] });

type MakeId = () => string;
const uuid: MakeId = () => randomUUID().slice(0, 8);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const isHue = (v: unknown): v is Hue => HUES.some((h) => h === v);
/** Libraries saved before commands existed have no `type`: those are all files. */
const typeOf = (v: unknown): ScriptType => (v === 'command' ? 'command' : 'file');

/** How many arguments a script remembers. */
const RECENT_ARGS = 10;

const recent = (args: readonly string[]): string[] => [...new Set(args)].slice(0, RECENT_ARGS);

/** The library as stored: whatever was saved becomes one valid shape, and what cannot be used is dropped. */
export function parseLibrary(raw: unknown): Library {
  if (!isRecord(raw)) return emptyLibrary();
  const groups: Group[] = [];
  for (const g of Array.isArray(raw['groups']) ? raw['groups'] : []) {
    if (!isRecord(g) || !text(g['id']) || !text(g['name']) || groups.some((x) => x.id === g['id'])) continue;
    groups.push({ id: text(g['id']) as GroupId, name: text(g['name']), hue: isHue(g['hue']) ? g['hue'] : 'violet', order: g['order'] === 'sequence' ? 'sequence' : 'parallel' });
  }
  const scripts: Script[] = [];
  for (const s of Array.isArray(raw['scripts']) ? raw['scripts'] : []) {
    if (!isRecord(s) || !text(s['id']) || scripts.some((x) => x.id === s['id'])) continue;
    const type = typeOf(s['type']);
    const file = type === 'file' ? text(s['path']) : '';
    const command = type === 'command' ? text(s['command']) : '';
    const cwd = text(s['cwd']);
    if (type === 'file' ? !file : !command || !cwd) continue;
    const groupId = text(s['groupId']);
    scripts.push({
      id: text(s['id']) as ScriptId,
      type,
      name: text(s['name']) || (type === 'file' ? path.basename(file) : command),
      path: file,
      command,
      description: text(s['description']),
      groupId: groups.some((g) => g.id === groupId) ? (groupId as GroupId) : null,
      favorite: s['favorite'] === true,
      interpreter: type === 'file' ? text(s['interpreter']) : '',
      args: text(s['args']),
      recentArgs: recent((Array.isArray(s['recentArgs']) ? s['recentArgs'] : []).map(text).filter(Boolean)),
      cwd,
      confirm: s['confirm'] === true,
      lastRunAt: typeof s['lastRunAt'] === 'number' && Number.isFinite(s['lastRunAt']) ? s['lastRunAt'] : 0,
    });
  }
  return { groups, scripts };
}

/** Why a draft cannot be saved, or null. */
export function validateScript(draft: ScriptDraft): string | null {
  if (draft.type === 'command') {
    if (!draft.command.trim()) return 'Type the command to run, e.g. npm run dev.';
    if (!draft.cwd.trim()) return 'Choose the folder the command runs in.';
    if (!path.isAbsolute(draft.cwd.trim())) return 'The folder must be an absolute path (or start with ~).';
    return null;
  }
  const file = draft.path.trim();
  if (!file) return 'Choose the script file or type its path.';
  if (!path.isAbsolute(file)) return 'The path must be absolute (or start with ~).';
  if (draft.cwd.trim() && !path.isAbsolute(draft.cwd.trim())) return 'The working directory must be an absolute path (or start with ~).';
  return null;
}

export function validateGroup(draft: GroupDraft): string | null {
  return draft.name.trim() ? null : 'Give the group a name.';
}

/** Adds the script, or replaces the one with the draft's id. */
export function saveScript(lib: Library, draft: ScriptDraft, makeId: MakeId = uuid): Library {
  const existing = lib.scripts.find((s) => s.id === draft.id);
  const isFile = draft.type === 'file';
  const file = isFile ? draft.path.trim() : '';
  const command = isFile ? '' : draft.command.trim();
  const script: Script = {
    id: existing?.id ?? (makeId() as ScriptId),
    type: draft.type,
    name: draft.name.trim() || (isFile ? path.basename(file) : command),
    path: file,
    command,
    description: draft.description.trim(),
    groupId: lib.groups.find((g) => g.id === draft.groupId)?.id ?? null,
    favorite: existing?.favorite ?? false,
    interpreter: isFile ? draft.interpreter.trim() : '',
    args: draft.args.trim(),
    recentArgs: existing?.recentArgs ?? [],
    cwd: draft.cwd.trim(),
    confirm: draft.confirm,
    lastRunAt: existing?.lastRunAt ?? 0,
  };
  return { ...lib, scripts: existing ? lib.scripts.map((s) => (s === existing ? script : s)) : [...lib.scripts, script] };
}

/** A draft with only what matters filled in. */
export const draftOf = (fields: Partial<ScriptDraft>): ScriptDraft => ({
  id: null,
  type: 'file',
  name: '',
  path: '',
  command: '',
  description: '',
  groupId: null,
  interpreter: '',
  args: '',
  cwd: '',
  confirm: false,
  ...fields,
});

type Target = Pick<Script, 'type' | 'path' | 'command' | 'cwd'>;
const sameTarget = (a: Target, b: Target): boolean => a.type === b.type && (a.type === 'file' ? a.path === b.path : a.command === b.command && a.cwd === b.cwd);

/** The script that already runs the same file, or the same command in the same folder. */
export const findSame = (lib: Library, target: Target): Script | undefined => lib.scripts.find((s) => sameTarget(s, target));

/** Adds the scripts the library does not have yet. */
export const addScripts = (lib: Library, drafts: readonly ScriptDraft[], makeId: MakeId = uuid): Library =>
  drafts.reduce((all, draft) => (findSame(all, draft) ? all : saveScript(all, draft, makeId)), lib);

/** The group scripts are added to: one there is, one to make, or none. */
export type GroupChoice = { id: string } | { newName: string } | null;

/** The group with this name, or a new one. */
export function groupNamed(lib: Library, name: string): GroupChoice {
  const same = lib.groups.find((g) => g.name === name);
  return same ? { id: same.id } : { newName: name };
}

export interface Imports {
  drafts: readonly ScriptDraft[];
  group: GroupChoice;
}

export function importScripts(lib: Library, { drafts, group }: Imports, makeId: MakeId = uuid): Library {
  const hue = HUES[lib.groups.length % HUES.length] ?? 'violet';
  const grouped = group && 'newName' in group ? saveGroup(lib, { id: null, name: group.newName, hue, order: 'parallel' }, makeId) : lib;
  const groupId = group === null ? null : 'id' in group ? group.id : grouped.groups.at(-1)?.id ?? null;
  return addScripts(grouped, drafts.map((draft) => ({ ...draft, groupId })), makeId);
}

export const setFavorite = (lib: Library, id: ScriptId, favorite: boolean): Library => ({
  ...lib,
  scripts: lib.scripts.map((s) => (s.id === id ? { ...s, favorite } : s)),
});

export interface ScriptPlace {
  groupId: GroupId | null;
  /** The script it goes before; null for the end of the group. */
  before: ScriptId | null;
}

/** The order is the one of the library: a script that goes to the end of its group goes to the end of them all. */
export function moveScript(lib: Library, id: ScriptId, { groupId, before }: ScriptPlace): Library {
  const script = lib.scripts.find((s) => s.id === id);
  if (!script || before === id || (groupId !== null && !lib.groups.some((g) => g.id === groupId))) return lib;
  return { ...lib, scripts: insertBefore(lib.scripts, { ...script, groupId }, before) };
}

export function moveGroup(lib: Library, id: GroupId, before: GroupId | null): Library {
  const group = lib.groups.find((g) => g.id === id);
  return !group || before === id ? lib : { ...lib, groups: insertBefore(lib.groups, group, before) };
}

/** A copy right after the script, with a history of its own. */
export function duplicateScript(lib: Library, id: ScriptId, makeId: MakeId = uuid): Library {
  const copyOf = (s: Script): Script => ({ ...s, id: makeId() as ScriptId, name: `${s.name} copy`, favorite: false, recentArgs: [], lastRunAt: 0 });
  return { ...lib, scripts: lib.scripts.flatMap((s) => (s.id === id ? [s, copyOf(s)] : [s])) };
}

export const removeScript = (lib: Library, id: ScriptId): Library => ({ ...lib, scripts: lib.scripts.filter((s) => s.id !== id) });

export function saveGroup(lib: Library, draft: GroupDraft, makeId: MakeId = uuid): Library {
  const existing = lib.groups.find((g) => g.id === draft.id);
  const group: Group = { id: existing?.id ?? (makeId() as GroupId), name: draft.name.trim(), hue: draft.hue, order: draft.order };
  return { ...lib, groups: existing ? lib.groups.map((g) => (g === existing ? group : g)) : [...lib.groups, group] };
}

/** The scripts of a removed group stay, without a group. */
export const removeGroup = (lib: Library, id: GroupId): Library => ({
  groups: lib.groups.filter((g) => g.id !== id),
  scripts: lib.scripts.map((s) => (s.groupId === id ? { ...s, groupId: null } : s)),
});

/** Puts back what `before` has and `after` has not, each next to the one it followed. */
function putBack<T extends { id: string }>(now: readonly T[], before: readonly T[], after: readonly T[]): T[] {
  const result = [...now];
  before.forEach((item, i) => {
    if ([...after, ...now].some((other) => other.id === item.id)) return;
    const previous = before.slice(0, i).filter((other) => result.some((r) => r.id === other.id)).at(-1);
    result.splice(result.findIndex((r) => r.id === previous?.id) + 1, 0, item);
  });
  return result;
}

/** Undoes the removal that made `after` of `before`, and keeps what has changed in the library since. */
export function undoRemoval(now: Library, { before, after }: { before: Library; after: Library }): Library {
  const groups = putBack(now.groups, before.groups, after.groups);
  const lostGroup = (script: Script): GroupId | null => {
    const had = before.scripts.find((s) => s.id === script.id)?.groupId ?? null;
    return had !== null && !after.groups.some((g) => g.id === had) ? had : null;
  };
  const scripts = putBack(now.scripts, before.scripts, after.scripts).map((script) => {
    const groupId = script.groupId ?? lostGroup(script);
    return { ...script, groupId: groups.some((g) => g.id === groupId) ? groupId : null };
  });
  return { groups, scripts };
}

export const markRun = (lib: Library, ids: readonly ScriptId[], at: number): Library => ({
  ...lib,
  scripts: lib.scripts.map((s) => (ids.includes(s.id) ? { ...s, lastRunAt: at } : s)),
});

const changeRecentArgs = (lib: Library, id: ScriptId, change: (script: Script) => string[]): Library => ({
  ...lib,
  scripts: lib.scripts.map((s) => (s.id === id ? { ...s, recentArgs: change(s) } : s)),
});

/** Puts the arguments of a run on top of the history; none, and the default ones, are always offered and not kept. */
export const rememberArgs = (lib: Library, id: ScriptId, args: string): Library =>
  changeRecentArgs(lib, id, (s) => (args && args !== s.args ? recent([args, ...s.recentArgs]) : s.recentArgs));

export const forgetArgs = (lib: Library, id: ScriptId, args: string): Library => changeRecentArgs(lib, id, (s) => s.recentArgs.filter((a) => a !== args));

export const forgetAllArgs = (lib: Library): Library => ({ ...lib, scripts: lib.scripts.map((s) => (s.recentArgs.length ? { ...s, recentArgs: [] } : s)) });
