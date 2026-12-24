import * as vscode from 'vscode';
import * as path from 'path';
import { draftsFrom } from './core/discover';
import { findSame } from './core/library';
import type { GroupChoice, Imports } from './core/library';
import type { Group, Library, ScriptDraft } from './core/types';
import { folderSources, projectSources } from './discover';

export interface PickImportsOptions {
  library: Library;
  /** Look only in this folder; undefined looks in the whole project. */
  folder: string | undefined;
}

interface ScriptItem extends vscode.QuickPickItem {
  draft?: ScriptDraft;
}

const TITLE = 'Import scripts';

/** Shows what the project or the folder has to run, and asks which of it to add and to what group; undefined when cancelled. */
export async function pickImports({ library, folder }: PickImportsOptions): Promise<Imports | undefined> {
  const root = folder ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
  const sources = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Scriptor: looking for scripts' }, () => (folder ? folderSources(folder) : projectSources()));
  const found = sources.map((source) => ({ file: source.file, drafts: draftsFrom(source) })).filter(({ drafts }) => drafts.length);
  const fresh = found.map(({ file, drafts }) => ({ file, drafts: drafts.filter((d) => !findSame(library, d)) })).filter(({ drafts }) => drafts.length);
  if (!fresh.length) {
    vscode.window.showInformationMessage(found.length ? 'Everything found here is already in Scriptor.' : 'No scripts were found here. Scriptor looks for package.json, Makefile and script files.');
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(itemsOf(fresh, root), { title: TITLE, placeHolder: 'Choose what to add', canPickMany: true, matchOnDescription: true, ignoreFocusOut: true });
  const drafts = (picked ?? []).flatMap(({ draft }) => draft ?? []);
  if (!drafts.length) return undefined;
  const group = await pickGroup(library.groups, folder ? path.basename(folder) : vscode.workspace.name ?? path.basename(root));
  return group === undefined ? undefined : { drafts, group };
}

function itemsOf(found: readonly { file: string; drafts: ScriptDraft[] }[], root: string): ScriptItem[] {
  let heading = '';
  return found.flatMap(({ file, drafts }) => {
    // Script files share the heading of their folder; a package.json or a Makefile has its own.
    const next = path.relative(root, drafts[0]?.type === 'file' ? path.dirname(file) : file) || path.basename(root);
    const separator: ScriptItem[] = next === heading ? [] : [{ label: next, kind: vscode.QuickPickItemKind.Separator }];
    heading = next;
    return [...separator, ...drafts.map((draft): ScriptItem => ({ label: draft.name || draft.command || path.basename(draft.path), description: draft.description, draft: withPlace(draft, root) }))];
  });
}

/** A command of a package below the root says in its name which one it is: `web: dev`. */
function withPlace(draft: ScriptDraft, root: string): ScriptDraft {
  return draft.type === 'file' || draft.cwd === root ? draft : { ...draft, name: `${path.basename(draft.cwd)}: ${draft.name || draft.command}` };
}

async function pickGroup(groups: readonly Group[], project: string): Promise<GroupChoice | undefined> {
  const same = groups.find((g) => g.name === project);
  const others = groups.filter((g) => g !== same);
  const items: (vscode.QuickPickItem & { group: GroupChoice })[] = [
    same ? { label: same.name, group: { id: same.id } } : { label: project, description: 'New group', group: { newName: project } },
    { label: 'No group', group: null },
    ...others.map((g) => ({ label: g.name, group: { id: g.id } })),
  ];
  return (await vscode.window.showQuickPick(items, { title: TITLE, placeHolder: 'Which group do they go to?', ignoreFocusOut: true }))?.group;
}
