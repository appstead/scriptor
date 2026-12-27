import * as vscode from 'vscode';
import * as path from 'path';
import { draftsFrom, offersFrom } from './core/discover';
import type { GroupChoice, Imports } from './core/library';
import type { Group, Library, Offer, ScriptDraft } from './core/types';
import { folderSources, projectSources } from './discover';
import { projectName } from './remote';

export interface PickImportsOptions {
  /** What is there already is not offered. */
  library: Library;
  /** Those a script can be added to. */
  groups: readonly Group[];
  /** Look only in this folder; undefined looks in the whole project. */
  folder: string | undefined;
}

interface ScriptItem extends vscode.QuickPickItem {
  draft?: ScriptDraft;
}

const TITLE = 'Import scripts';

/** Shows what the project or the folder has to run, and asks which of it to add and to what group; undefined when cancelled. */
export async function pickImports({ library, groups, folder }: PickImportsOptions): Promise<Imports | undefined> {
  const root = folder ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
  const sources = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Scriptor: looking for scripts' }, () => (folder ? folderSources(folder) : projectSources()));
  const fresh = offersFrom(sources, { root, library });
  if (!fresh.length) {
    vscode.window.showInformationMessage(sources.some((source) => draftsFrom(source).length) ? 'Everything found here is already in Scriptor.' : 'No scripts were found here. Scriptor looks for package.json, Makefile and script files.');
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(itemsOf(fresh), { title: TITLE, placeHolder: 'Choose what to add', canPickMany: true, matchOnDescription: true, ignoreFocusOut: true });
  const drafts = (picked ?? []).flatMap(({ draft }) => draft ?? []);
  if (!drafts.length) return undefined;
  const group = await pickGroup(groups, folder ? path.basename(folder) : projectName() ?? path.basename(root));
  return group === undefined ? undefined : { drafts, group };
}

/** Under a heading for each place they were found in. */
const itemsOf = (offers: readonly Offer[]): ScriptItem[] =>
  offers.flatMap(({ draft, source }, i): ScriptItem[] => {
    const heading = source === offers[i - 1]?.source ? [] : [{ label: source, kind: vscode.QuickPickItemKind.Separator }];
    return [...heading, { label: draft.name || draft.command || path.basename(draft.path), description: draft.description, draft }];
  });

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
