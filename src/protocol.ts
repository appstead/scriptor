import { isRecord } from './core/raw';
import { HUES } from './core/types';
import type { RunState } from './core/runs';
import type { ScopeName } from './core/scope';
import type { GroupDraft, GroupOrder, Hue, Offer, ScriptDraft, ScriptType } from './core/types';

export interface GroupView {
  id: string;
  name: string;
  hue: Hue;
  order: GroupOrder;
  /** Of the file the project shares: it is changed there. */
  shared: boolean;
}

export interface ScriptView {
  id: string;
  type: ScriptType;
  name: string;
  path: string;
  command: string;
  description: string;
  groupId: string | null;
  favorite: boolean;
  interpreter: string;
  args: string;
  /** What other arguments it was run with, the last first. */
  recentArgs: string[];
  cwd: string;
  /** Asks before every run. */
  confirm: boolean;
  lastRunAt: number;
  /** The path the script needs that is not on disk any more, or null. */
  missing: string | null;
  /** The line that is typed for it, before the arguments. */
  line: string;
  /** It is of the project that is open. */
  here: boolean;
  /** Of the file the project shares: it is changed there. */
  shared: boolean;
  /** It is shared, and the user has not agreed to it as it is now: a run asks first. */
  news: boolean;
}

/** The last run of a script in this window. */
export interface RunView {
  id: string;
  /** What it was run with. */
  args: string;
  state: RunState;
  /** Its terminal is still there to be shown. */
  open: boolean;
}

/** A script found in the open project; the usual ones are ticked. */
export type OfferView = Offer & { usual: boolean };

/** What Scriptor knows about a file extension. */
export interface KindView {
  label: string;
  /** What runs such a file, e.g. `python3`; empty when the file is run itself. */
  runs: string;
}

export type ClientMessage =
  | { type: 'ready' }
  | { type: 'scope'; scope: ScopeName }
  | { type: 'import' }
  | { type: 'importFolder' }
  /** Asks for what the open project has to run: `found` is the answer. */
  | { type: 'look' }
  /** Adds what was found to the group of the project. */
  | { type: 'addFound'; drafts: ScriptDraft[] }
  /** `args` are for this run only; null runs with the default ones. */
  | { type: 'run'; id: string; args: string | null }
  /** Runs with the default arguments, and `value` for what they ask for as `name`. */
  | { type: 'runChoice'; id: string; name: string; value: string }
  | { type: 'forgetArgs'; id: string; args: string }
  | { type: 'runGroup'; id: string }
  | { type: 'stop'; id: string }
  | { type: 'stopGroup'; id: string }
  | { type: 'restart'; id: string }
  | { type: 'showTerminal'; id: string }
  /** `from` is what the field holds: where the picker opens. */
  | { type: 'pick'; target: 'file' | 'folder'; from: string }
  | { type: 'saveScript'; draft: ScriptDraft }
  | { type: 'saveGroup'; draft: GroupDraft }
  | { type: 'favorite'; id: string; on: boolean }
  /** `editScript` is the answer, with the id of the copy. */
  | { type: 'duplicate'; id: string }
  /** To a place in a group, or outside of them; `before` null is the end. */
  | { type: 'moveScript'; id: string; groupId: string | null; before: string | null }
  | { type: 'moveGroup'; id: string; before: string | null }
  | { type: 'removeScript'; id: string }
  | { type: 'removeGroup'; id: string }
  /** Brings back the script or the group with this id. */
  | { type: 'undo'; id: string }
  | { type: 'openFile'; id: string }
  /** Moves the script to the file its project shares. */
  | { type: 'share'; id: string }
  /** The file of the project that has this script or group; null for the one there is. */
  | { type: 'openShared'; id: string | null }
  | { type: 'copyKeybinding'; id: string }
  | { type: 'reveal'; id: string };

export type HostMessage =
  /**
   * `project` is the name of the open project; null when there is none, and then `scope` is `all`. `problems` say what is
   * wrong with the file the project shares. `remote`: the window is on another machine, whose files no file manager here shows.
   */
  | { type: 'state'; groups: GroupView[]; scripts: ScriptView[]; kinds: Record<string, KindView>; project: string | null; scope: ScopeName; problems: string[]; remote: boolean }
  /**
   * Apart from `state`: a run changes often, and the library does not have to be read and checked for it. `waiting` are the
   * scripts whose turn is yet to come.
   */
  | { type: 'runs'; runs: RunView[]; waiting: string[] }
  /** `offers` is null when the project is not trusted: then nobody looked. */
  | { type: 'found'; offers: OfferView[] | null }
  | { type: 'picked'; target: 'file' | 'folder'; path: string }
  | { type: 'addScript'; groupId: string | null }
  | { type: 'addGroup' }
  | { type: 'editScript'; id: string }
  | { type: 'editGroup'; id: string }
  /** `groupId` is the group that was saved; null after a script. */
  | { type: 'saved'; groupId: string | null }
  /** `id` is for `undo`. */
  | { type: 'removed'; id: string; text: string }
  | { type: 'toast'; kind: 'ok' | 'error'; text: string };

const str = (o: Record<string, unknown>, key: string): string | null => (typeof o[key] === 'string' ? o[key] : null);
const optStr = (o: Record<string, unknown>, key: string): string | null | undefined => (o[key] === null ? null : str(o, key) ?? undefined);

function scriptDraft(raw: unknown): ScriptDraft | null {
  if (!isRecord(raw)) return null;
  const id = optStr(raw, 'id');
  const groupId = optStr(raw, 'groupId');
  const type = raw['type'] === 'file' || raw['type'] === 'command' ? raw['type'] : null;
  const name = str(raw, 'name');
  const path = str(raw, 'path');
  const command = str(raw, 'command');
  const description = str(raw, 'description');
  const interpreter = str(raw, 'interpreter');
  const args = str(raw, 'args');
  const cwd = str(raw, 'cwd');
  const confirm = raw['confirm'];
  if (id === undefined || groupId === undefined || type === null || typeof confirm !== 'boolean') return null;
  if (name === null || path === null || command === null || description === null || interpreter === null || args === null || cwd === null) return null;
  return { id, groupId, type, name, path, command, description, interpreter, args, cwd, confirm };
}

function groupDraft(raw: unknown): GroupDraft | null {
  if (!isRecord(raw)) return null;
  const id = optStr(raw, 'id');
  const name = str(raw, 'name');
  const hue = HUES.find((h) => h === raw['hue']);
  const order = raw['order'] === 'parallel' || raw['order'] === 'sequence' ? raw['order'] : null;
  return id === undefined || name === null || !hue || !order ? null : { id, name, hue, order };
}

/** What the webview posted, narrowed once at the edge; null for anything that is not a known message. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (!isRecord(raw)) return null;
  const id = str(raw, 'id');
  switch (raw['type']) {
    case 'ready':
    case 'import':
    case 'importFolder':
    case 'look':
      return { type: raw['type'] };
    case 'scope':
      return raw['scope'] === 'project' || raw['scope'] === 'all' ? { type: 'scope', scope: raw['scope'] } : null;
    case 'run': {
      const args = optStr(raw, 'args');
      return id === null || args === undefined ? null : { type: 'run', id, args };
    }
    case 'runChoice': {
      const name = str(raw, 'name');
      const value = str(raw, 'value');
      return id === null || name === null || value === null ? null : { type: 'runChoice', id, name, value };
    }
    case 'forgetArgs': {
      const args = str(raw, 'args');
      return id === null || args === null ? null : { type: 'forgetArgs', id, args };
    }
    case 'favorite':
      return id === null || typeof raw['on'] !== 'boolean' ? null : { type: 'favorite', id, on: raw['on'] };
    case 'moveScript': {
      const [groupId, before] = [optStr(raw, 'groupId'), optStr(raw, 'before')];
      return id === null || groupId === undefined || before === undefined ? null : { type: 'moveScript', id, groupId, before };
    }
    case 'moveGroup': {
      const before = optStr(raw, 'before');
      return id === null || before === undefined ? null : { type: 'moveGroup', id, before };
    }
    case 'openShared': {
      const from = optStr(raw, 'id');
      return from === undefined ? null : { type: 'openShared', id: from };
    }
    case 'runGroup':
    case 'stop':
    case 'stopGroup':
    case 'restart':
    case 'showTerminal':
    case 'removeScript':
    case 'removeGroup':
    case 'undo':
    case 'duplicate':
    case 'openFile':
    case 'share':
    case 'copyKeybinding':
    case 'reveal':
      return id === null ? null : { type: raw['type'], id };
    case 'pick': {
      const from = str(raw, 'from');
      return from !== null && (raw['target'] === 'file' || raw['target'] === 'folder') ? { type: 'pick', target: raw['target'], from } : null;
    }
    case 'saveScript': {
      const draft = scriptDraft(raw['draft']);
      return draft && { type: 'saveScript', draft };
    }
    case 'addFound': {
      const drafts = Array.isArray(raw['drafts']) ? raw['drafts'].map(scriptDraft).filter((d) => d !== null) : [];
      return drafts.length ? { type: 'addFound', drafts } : null;
    }
    case 'saveGroup': {
      const draft = groupDraft(raw['draft']);
      return draft && { type: 'saveGroup', draft };
    }
    default:
      return null;
  }
}
