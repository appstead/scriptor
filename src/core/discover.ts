import * as path from 'path';
import { isKnownFile } from './command';
import { draftOf, findSame } from './library';
import type { Library, Offer, ScriptDraft } from './types';

/** The lock file of each package manager, and the one that is used without any. */
const LOCKS: readonly (readonly [file: string, manager: string])[] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
];
const MANAGERS: readonly string[] = ['npm', 'pnpm', 'yarn', 'bun'];

export const LOCK_FILES: readonly string[] = LOCKS.map(([file]) => file);
export const MAKEFILES: readonly string[] = ['Makefile', 'makefile', 'GNUmakefile'];

/** A file scripts are read from: a package.json, a Makefile, or a script itself. */
export interface Source {
  file: string;
  /** What it holds; empty for a script, which is not read. */
  text: string;
  /** The name of the lock file next to it or above it, or null. */
  lock: string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** What runs the scripts of a package: what its `packageManager` says, else what its lock file means. */
function managerOf(manifest: Record<string, unknown>, lock: string | null): string {
  const field = manifest['packageManager'];
  const named = typeof field === 'string' ? field.split('@')[0] ?? '' : '';
  return MANAGERS.includes(named) ? named : LOCKS.find(([file]) => file === lock)?.[1] ?? 'npm';
}

/** `pre…` and `post…` scripts run by themselves with the script they are named after. */
const isHook = (name: string, names: readonly string[]): boolean => /^(pre|post)./.test(name) && names.includes(name.replace(/^(pre|post)/, ''));

export function packageScripts({ file, text, lock }: Source): ScriptDraft[] {
  const manifest = parseJson(text);
  if (!isRecord(manifest) || !isRecord(manifest['scripts'])) return [];
  const manager = managerOf(manifest, lock);
  const scripts = Object.entries(manifest['scripts']).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
  const names = scripts.map(([name]) => name);
  return scripts
    .filter(([name]) => !isHook(name, names))
    .map(([name, line]) => draftOf({ type: 'command', name, command: `${manager} run ${/^[\w:./@+-]+$/.test(name) ? name : `"${name}"`}`, cwd: path.dirname(file), description: line }));
}

/** The targets people call by name: the phony ones, and those that do not look like a file. */
export function makeTargets({ file, text }: Source): ScriptDraft[] {
  const lines = text.replace(/\\\r?\n/g, ' ').split(/\r?\n/);
  // `name: …` at the start of a line; `:=` and `::=` set a variable.
  const rules = lines.flatMap((line) => {
    const rule = /^([\w.][\w./ -]*?)\s*:(?!:?:?=)(.*)$/.exec(line);
    return rule ? [{ targets: (rule[1] ?? '').split(/\s+/), needs: rule[2] ?? '' }] : [];
  });
  const phony = new Set(rules.filter((r) => r.targets.includes('.PHONY')).flatMap((r) => r.needs.split(/\s+/)));
  const targets = new Set(rules.flatMap((r) => r.targets).filter((t) => !t.startsWith('.') && (phony.has(t) || !/[./]/.test(t))));
  return [...targets].map((target) => draftOf({ type: 'command', command: `make ${target}`, cwd: path.dirname(file) }));
}

/** What a file offers to run. */
export function draftsFrom(source: Source): ScriptDraft[] {
  const name = path.basename(source.file);
  if (name === 'package.json') return packageScripts(source);
  if (MAKEFILES.includes(name)) return makeTargets(source);
  return isKnownFile(source.file) ? [draftOf({ path: source.file })] : [];
}

/** What the sources offer to run that the library does not have, in their order. */
export const offersFrom = (sources: readonly Source[], { root, library }: { root: string; library: Library }): Offer[] =>
  sources.flatMap((source) =>
    draftsFrom(source)
      .filter((draft) => !findSame(library, draft))
      .map((draft) => ({ draft: withPlace(draft, root), source: path.relative(root, draft.type === 'file' ? path.dirname(source.file) : source.file) || path.basename(root) }))
  );

/** A command of a package below the root says in its name which one it is: `web: dev`. */
function withPlace(draft: ScriptDraft, root: string): ScriptDraft {
  return draft.type === 'file' || draft.cwd === root ? draft : { ...draft, name: `${path.basename(draft.cwd)}: ${draft.name || draft.command}` };
}

/** What people run every day, whatever the project, in the order they are shown. */
const USUAL: readonly string[] = ['dev', 'start', 'serve', 'build', 'test', 'lint', 'up', 'deploy'];

/** `dev` for the script `dev`, for `web: dev`, for `make dev` and for `dev.sh`. */
const plainName = ({ type, path: file, name, command }: ScriptDraft): string => (type === 'file' ? path.parse(file).name : (name || command).split(/[: ]+/).at(-1) ?? '');

/** The usual ones first, one of each name: they are ticked for a user who has no scripts yet. */
export function usualFirst(offers: readonly Offer[]): (Offer & { usual: boolean })[] {
  const usual = USUAL.flatMap((name) => offers.find(({ draft }) => plainName(draft) === name) ?? []);
  return [...usual.map((o) => ({ ...o, usual: true })), ...offers.filter((o) => !usual.includes(o)).map((o) => ({ ...o, usual: false }))];
}
