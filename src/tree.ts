import * as vscode from 'vscode';
import { isDeepStrictEqual } from 'util';
import { scriptKind, summaryOf } from './core/command';
import { isLive } from './core/runs';
import { missingPath } from './disk';
import { onlyShown } from './core/scope';
import type { Group, Hue, Script, ScriptId } from './core/types';
import type { Runs, ShownRun } from './runs';
import type { Scope } from './scope';
import type { Store } from './store';

export type TreeNode =
  | { kind: 'favorites'; scripts: readonly Script[] }
  | { kind: 'group'; group: Group; scripts: readonly Script[] }
  /** `onTop` is the one among the favorites: the same script is in its group too. */
  | { kind: 'script'; script: Script; onTop: boolean };

/** What the last run has to say, or null when that is nothing new. */
function statusOf(run: ShownRun | undefined): string | null {
  if (!run) return null;
  if (isLive(run.state)) return 'Running';
  return run.state.kind === 'ended' && run.state.outcome === 'failed' ? `Exit ${run.state.code}` : null;
}

/** The Scripts view: the favorites, the groups, then the scripts that have none. */
export class ScriptTree implements vscode.TreeDataProvider<TreeNode>, vscode.Disposable {
  /** The scripts that cannot run, with the path each one lacks, as of the last `checkDisk`. */
  private missing: ReadonlyMap<ScriptId, string> = new Map();
  private checks = 0;
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly subscription: vscode.Disposable;

  constructor(
    private readonly store: Store,
    private readonly runs: Runs,
    private readonly scope: Scope,
    /** The folder of the icons. */
    private readonly icons: vscode.Uri
  ) {
    const redraw = (): void => this.changed.fire();
    this.subscription = vscode.Disposable.from(store.onDidChange(redraw), runs.onDidChange(redraw), scope.onDidChange(redraw));
  }

  /** Looks for the scripts on disk, and redraws the view when what is missing has changed. */
  async checkDisk(): Promise<void> {
    const check = ++this.checks;
    const missing = new Map<ScriptId, string>();
    await Promise.all(
      this.store.get().scripts.map(async (script) => {
        const lacks = await missingPath(script);
        if (lacks) missing.set(script.id, lacks);
      })
    );
    // A later check knows better.
    if (check !== this.checks || isDeepStrictEqual(missing, this.missing)) return;
    this.missing = missing;
    this.changed.fire();
  }

  getChildren(node?: TreeNode): TreeNode[] {
    const nodes = (scripts: readonly Script[], onTop = false): TreeNode[] => scripts.map((script) => ({ kind: 'script', script, onTop }));
    if (node) return node.kind === 'script' ? [] : nodes(node.scripts, node.kind === 'favorites');
    const { groups, scripts } = onlyShown(this.store.get(), (s) => this.scope.shows(s));
    const favorites = scripts.filter((s) => s.favorite);
    return [
      ...(favorites.length ? [{ kind: 'favorites', scripts: favorites } as const] : []),
      ...groups.map((group): TreeNode => ({ kind: 'group', group, scripts: scripts.filter((s) => s.groupId === group.id) })),
      ...nodes(scripts.filter((s) => !s.groupId)),
    ];
  }

  getTreeItem(node: TreeNode): vscode.TreeItem {
    if (node.kind === 'favorites') {
      const item = new vscode.TreeItem('Favorites', vscode.TreeItemCollapsibleState.Expanded);
      item.id = 'favorites';
      item.description = String(node.scripts.length);
      item.iconPath = new vscode.ThemeIcon('star-full');
      item.contextValue = 'favorites';
      return item;
    }
    if (node.kind === 'group') {
      const item = new vscode.TreeItem(node.group.name, vscode.TreeItemCollapsibleState.Expanded);
      item.id = `g:${node.group.id}`;
      item.description = `${node.scripts.length}${node.group.order === 'sequence' ? ', one after another' : ''}`;
      item.iconPath = this.icon('group', node.group.hue);
      const live = node.scripts.some((s) => this.runs.isLive(s.id));
      item.contextValue = live ? 'group.running' : 'group';
      return item;
    }
    const { script } = node;
    const missing = this.missing.get(script.id);
    const run = this.runs.shown(script.id);
    const live = isLive(run?.state);
    const item = new vscode.TreeItem(script.name, vscode.TreeItemCollapsibleState.None);
    item.id = `${node.onTop ? 'f' : 's'}:${script.id}`;
    item.description = (live ? null : this.runs.isWaiting(script.id) ? 'Waiting' : null) ?? statusOf(run) ?? (missing ? 'Not found' : scriptKind(script).label);
    const where = script.type === 'file' ? `\`${summaryOf(script)}\`` : `\`${summaryOf(script)}\` in \`${script.cwd}\``;
    item.tooltip = new vscode.MarkdownString([`**${script.name}**`, script.description, where, script.confirm && 'Asks before it runs', missing && `Not on disk: \`${missing}\``].filter(Boolean).join('\n\n'));
    const hue = this.store.get().groups.find((g) => g.id === script.groupId)?.hue ?? 'none';
    item.iconPath = missing && !live ? new vscode.ThemeIcon('warning', new vscode.ThemeColor('list.warningForeground')) : this.icon(live ? 'live' : 'key', hue);
    // The menus of package.json: a script that is missing can be edited or removed, not run or opened; one that runs can
    // be stopped, and an open terminal can be shown.
    item.contextValue = [missing ? 'missing' : script.type === 'file' ? 'script' : 'command', script.favorite && 'favorite', live && 'running', run?.open && 'open'].filter(Boolean).join('.');
    return item;
  }

  /** The same shapes and colours as on the dashboard. */
  private icon(shape: 'group' | 'key' | 'live', hue: Hue | 'none'): vscode.Uri {
    return vscode.Uri.joinPath(this.icons, `${shape}-${hue}.svg`);
  }

  dispose(): void {
    this.subscription.dispose();
    this.changed.dispose();
  }
}
