import * as vscode from 'vscode';
import { isDeepStrictEqual } from 'util';
import { scriptKind, summaryOf } from './core/command';
import { missingPath } from './disk';
import type { Group, Hue, Script, ScriptId } from './core/types';
import type { Store } from './store';

export type TreeNode = { kind: 'group'; group: Group; count: number } | { kind: 'script'; script: Script };

const COLOR: Readonly<Record<Hue, string>> = {
  violet: 'charts.purple',
  blue: 'charts.blue',
  cyan: 'terminal.ansiCyan',
  green: 'charts.green',
  amber: 'charts.yellow',
  orange: 'charts.orange',
  rose: 'charts.red',
  pink: 'terminal.ansiMagenta',
};

const tint = (hue: Hue): vscode.ThemeColor => new vscode.ThemeColor(COLOR[hue]);

/** The Scripts view: groups first, then the scripts that have none. */
export class ScriptTree implements vscode.TreeDataProvider<TreeNode>, vscode.Disposable {
  /** The scripts that cannot run, with the path each one lacks, as of the last `checkDisk`. */
  private missing: ReadonlyMap<ScriptId, string> = new Map();
  private checks = 0;
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly subscription: vscode.Disposable;

  constructor(private readonly store: Store) {
    this.subscription = store.onDidChange(() => this.changed.fire());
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
    const { groups, scripts } = this.store.get();
    if (!node) {
      return [
        ...groups.map((group): TreeNode => ({ kind: 'group', group, count: scripts.filter((s) => s.groupId === group.id).length })),
        ...scripts.filter((s) => !s.groupId).map((script): TreeNode => ({ kind: 'script', script })),
      ];
    }
    return node.kind === 'group' ? scripts.filter((s) => s.groupId === node.group.id).map((script): TreeNode => ({ kind: 'script', script })) : [];
  }

  getTreeItem(node: TreeNode): vscode.TreeItem {
    if (node.kind === 'group') {
      const item = new vscode.TreeItem(node.group.name, vscode.TreeItemCollapsibleState.Expanded);
      item.id = `g:${node.group.id}`;
      item.description = String(node.count);
      item.iconPath = new vscode.ThemeIcon('folder', tint(node.group.hue));
      item.contextValue = 'group';
      return item;
    }
    const { script } = node;
    const kind = scriptKind(script);
    const missing = this.missing.get(script.id);
    const item = new vscode.TreeItem(script.name, vscode.TreeItemCollapsibleState.None);
    item.id = `s:${script.id}`;
    item.description = missing ? 'Not found' : kind.label;
    const where = script.type === 'file' ? `\`${summaryOf(script)}\`` : `\`${summaryOf(script)}\` in \`${script.cwd}\``;
    item.tooltip = new vscode.MarkdownString([`**${script.name}**`, script.description, where, missing && `Not on disk: \`${missing}\``].filter(Boolean).join('\n\n'));
    item.iconPath = missing ? new vscode.ThemeIcon('warning', new vscode.ThemeColor('list.warningForeground')) : new vscode.ThemeIcon(script.type === 'file' ? 'play-circle' : 'terminal', tint(kind.hue));
    // The menus of package.json: a script that is missing can be edited or removed, not run or opened.
    item.contextValue = missing ? 'missing' : script.type === 'file' ? 'script' : 'command';
    return item;
  }

  dispose(): void {
    this.subscription.dispose();
    this.changed.dispose();
  }
}
