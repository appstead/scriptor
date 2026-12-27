import * as vscode from 'vscode';
import { FileState, mementoState } from './src/state';
import { Store } from './src/store';
import { Shared } from './src/shared';
import { Catalog } from './src/catalog';
import { isRemote } from './src/remote';
import { Runs } from './src/runs';
import { Scope } from './src/scope';
import { Actions } from './src/actions';
import type { Removal } from './src/actions';
import { ScriptTree } from './src/tree';
import { TreeDrop } from './src/treeDrop';
import { DashboardPanel } from './src/panel';
import { isKnownFile, summaryOf } from './src/core/command';
import { pickSections } from './src/core/pick';
import { onlyShown } from './src/core/scope';
import { isShared } from './src/core/shared';
import type { TreeNode } from './src/tree';
import type { GroupId, Script, ScriptId } from './src/core/types';

/** What a command is given: an id, or the tree node it was run on. */
type Arg = string | TreeNode | undefined;

const isNode = (arg: Arg): arg is TreeNode => typeof arg === 'object';
const scriptIdOf = (arg: Arg): ScriptId | undefined => (typeof arg === 'string' ? (arg as ScriptId) : isNode(arg) && arg.kind === 'script' ? arg.script.id : undefined);
const groupIdOf = (arg: Arg): GroupId | undefined => (typeof arg === 'string' ? (arg as GroupId) : isNode(arg) && arg.kind === 'group' ? arg.group.id : undefined);

/** A script to pick, or the line above some of them, which has no id. */
type ScriptItem = vscode.QuickPickItem & { id?: ScriptId };

/** The files a menu of the Explorer or of an editor tab is about: the one clicked, or all that are selected with it. */
const filesOf = (clicked: unknown, selected: unknown): string[] =>
  (Array.isArray(selected) ? selected : [clicked])
    .filter((uri): uri is vscode.Uri => uri instanceof vscode.Uri && uri.scheme === 'file')
    .map((uri) => uri.fsPath)
    .filter(isKnownFile);

async function offerUndo(removal: Removal | undefined): Promise<void> {
  if (removal && (await vscode.window.showInformationMessage(`${removal.text}.`, 'Undo'))) await removal.undo();
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const state = isRemote() ? await FileState.open(vscode.Uri.joinPath(context.globalStorageUri, 'state.json').fsPath) : mementoState(context.globalState);
  const store = new Store(state);
  const runs = new Runs();
  const scope = new Scope(context.workspaceState);
  const shared = new Shared(state);
  const catalog = new Catalog(store, shared);
  const actions = new Actions({ store, shared, catalog, runs, scope });
  const tree = new ScriptTree(catalog, shared, runs, scope, vscode.Uri.joinPath(context.extensionUri, 'media', 'tree'));
  const view = vscode.window.createTreeView('scriptor.scripts', { treeDataProvider: tree, dragAndDropController: new TreeDrop(store, scope, actions), showCollapseAll: true });
  // Seen only where the view stands with others; alone in the sidebar it has no header, and the funnel says it.
  const nameScope = (): void => {
    view.description = scope.name === 'project' ? scope.project ?? '' : '';
  };
  nameScope();
  const checkDisk = (): void => {
    if (view.visible) void tree.checkDisk();
  };
  const dashboard = (request?: Parameters<typeof DashboardPanel.show>[0]['request']): void => DashboardPanel.show({ context, store, shared, catalog, runs, scope, actions, request });

  async function pickScript(placeHolder: string): Promise<ScriptId | undefined> {
    const { scripts, groups } = catalog.get();
    if (!scripts.length) {
      vscode.window.showInformationMessage('Scriptor has no scripts yet.', 'Add Script').then((a) => a && dashboard({ type: 'addScript', groupId: null }));
      return undefined;
    }
    const item = (s: Script): ScriptItem => ({ label: s.name, description: groups.find((g) => g.id === s.groupId)?.name ?? '', detail: s.type === 'file' ? summaryOf(s) : `${summaryOf(s)}  ·  ${s.cwd}`, id: s.id });
    const items = pickSections(scripts).flatMap(({ title, scripts: some }): ScriptItem[] => [{ label: title, kind: vscode.QuickPickItemKind.Separator }, ...some.map(item)]);
    return (await vscode.window.showQuickPick(items, { placeHolder, matchOnDescription: true, matchOnDetail: true }))?.id;
  }

  async function pickRunning(placeHolder: string): Promise<ScriptId | undefined> {
    const live = catalog.get().scripts.filter((s) => runs.isLive(s.id));
    if (!live.length) {
      vscode.window.showInformationMessage('No script of Scriptor is running in this window.');
      return undefined;
    }
    return (await vscode.window.showQuickPick(live.map((s) => ({ label: s.name, detail: summaryOf(s), id: s.id })), { placeHolder }))?.id;
  }

  async function pickGroup(placeHolder: string): Promise<GroupId | undefined> {
    const { groups, scripts } = onlyShown(catalog.get(), (s) => scope.shows(s));
    if (!groups.length) {
      vscode.window.showInformationMessage('There are no groups here yet.', 'New Group').then((a) => a && dashboard({ type: 'addGroup' }));
      return undefined;
    }
    const picked = await vscode.window.showQuickPick(
      groups.map((g) => ({ label: g.name, description: `${scripts.filter((s) => s.groupId === g.id).length} scripts`, id: g.id })),
      { placeHolder }
    );
    return picked?.id;
  }

  /** A key of the user may be what starts the extension: the scripts of the project are not there yet then. */
  const on = (command: string, run: (arg: Arg) => unknown): vscode.Disposable =>
    vscode.commands.registerCommand(command, async (arg: Arg) => {
      await shared.ready;
      return run(arg);
    });

  const onFiles = (command: string, run: (files: string[]) => unknown): vscode.Disposable =>
    vscode.commands.registerCommand(command, (clicked: unknown, selected: unknown) => {
      const files = filesOf(clicked, selected);
      return files.length ? run(files) : vscode.window.showInformationMessage('Scriptor cannot run files of this type.');
    });

  context.subscriptions.push(
    store,
    shared,
    runs,
    scope,
    tree,
    view,
    view.onDidChangeVisibility(checkDisk),
    catalog.onDidChange(checkDisk),
    scope.onDidChange(nameScope),
    vscode.window.onDidChangeWindowState(async ({ focused }) => {
      if (!focused) return;
      await state.refresh();
      store.refresh();
      shared.refresh();
      checkDisk();
    }),
    on('scriptor.open', () => dashboard()),
    on('scriptor.showProject', () => scope.choose('project')),
    on('scriptor.showAll', () => scope.choose('all')),
    on('scriptor.addScript', (arg) => dashboard({ type: 'addScript', groupId: groupIdOf(arg) ?? null })),
    onFiles('scriptor.addFile', (files) => actions.addFiles(files)),
    onFiles('scriptor.runFile', (files) => actions.runFiles(files)),
    on('scriptor.importProject', () => actions.importProject()),
    vscode.commands.registerCommand('scriptor.importFolder', (clicked: unknown) => actions.importFolder(clicked instanceof vscode.Uri ? clicked.fsPath : undefined)),
    on('scriptor.addGroup', () => dashboard({ type: 'addGroup' })),
    on('scriptor.run', async (arg) => {
      const given = scriptIdOf(arg);
      // A key of the user can outlive its script.
      if (given && !actions.script(given)) return vscode.window.showInformationMessage(isShared(given) ? 'The script of this key is shared by a project that is not open, or not any more.' : 'The script of this key is not in Scriptor any more.');
      const id = given ?? (await pickScript('Run which script?'));
      return id && actions.run([id]);
    }),
    on('scriptor.runLast', async () => {
      if (await actions.runLast()) return;
      const id = await pickScript('Nothing was run in this window yet. Run which script?');
      if (id) await actions.run([id]);
    }),
    on('scriptor.runWithArgs', async (arg) => {
      const id = scriptIdOf(arg) ?? (await pickScript('Run which script with arguments?'));
      if (id) await actions.runWithArgs(id);
    }),
    on('scriptor.clearArgsHistory', () => actions.clearArgsHistory()),
    on('scriptor.runGroup', async (arg) => {
      const id = groupIdOf(arg) ?? (await pickGroup('Run all scripts of which group?'));
      if (id) await actions.runGroup(id);
    }),
    on('scriptor.stop', async (arg) => {
      const id = scriptIdOf(arg) ?? (await pickRunning('Stop which script?'));
      if (id) await actions.stop([id]);
    }),
    on('scriptor.restart', async (arg) => {
      const id = scriptIdOf(arg) ?? (await pickRunning('Restart which script?'));
      if (id) await actions.restart(id);
    }),
    on('scriptor.stopGroup', (arg) => {
      const id = groupIdOf(arg);
      return id && actions.stopGroup(id);
    }),
    on('scriptor.showTerminal', (arg) => {
      const id = scriptIdOf(arg);
      if (id) actions.showTerminal(id);
    }),
    on('scriptor.editScript', (arg) => {
      const id = scriptIdOf(arg);
      if (id) dashboard({ type: 'editScript', id });
    }),
    on('scriptor.duplicateScript', async (arg) => {
      const id = scriptIdOf(arg);
      const copy = id && (await actions.duplicate(id));
      if (copy) dashboard({ type: 'editScript', id: copy });
    }),
    on('scriptor.editGroup', (arg) => {
      const id = groupIdOf(arg);
      if (id) dashboard({ type: 'editGroup', id });
    }),
    on('scriptor.openFile', (arg) => {
      const id = scriptIdOf(arg);
      return id && actions.openFile(id);
    }),
    on('scriptor.shareScript', (arg) => {
      const id = scriptIdOf(arg);
      return id && actions.share(id);
    }),
    on('scriptor.openShared', (arg) => actions.openShared(scriptIdOf(arg) ?? groupIdOf(arg) ?? null)),
    on('scriptor.reveal', (arg) => {
      const id = scriptIdOf(arg);
      return id && actions.reveal(id);
    }),
    on('scriptor.copyKeybinding', async (arg) => {
      const id = scriptIdOf(arg) ?? (await pickScript('Copy the keybinding of which script?'));
      if (id) await actions.copyKeybinding(id);
    }),
    on('scriptor.addFavorite', (arg) => {
      const id = scriptIdOf(arg);
      return id && actions.setFavorite(id, true);
    }),
    on('scriptor.removeFavorite', (arg) => {
      const id = scriptIdOf(arg);
      return id && actions.setFavorite(id, false);
    }),
    on('scriptor.removeScript', async (arg) => {
      const id = scriptIdOf(arg);
      if (id) await offerUndo(await actions.removeScript(id));
    }),
    on('scriptor.removeGroup', async (arg) => {
      const id = groupIdOf(arg);
      if (id) await offerUndo(await actions.removeGroup(id));
    })
  );
}

export function deactivate(): void {}
