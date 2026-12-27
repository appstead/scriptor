import * as vscode from 'vscode';
import { isKnownFile } from './core/command';
import { placeOf } from './core/order';
import { onlyShown } from './core/scope';
import { isShared } from './core/shared';
import type { GroupId } from './core/types';
import type { Actions } from './actions';
import type { Scope } from './scope';
import type { Store } from './store';
import type { TreeNode } from './tree';

/** VS Code wants the id of the view in it, in lower case. */
const NODE = 'application/vnd.code.tree.scriptor.scripts';
const FILES = 'text/uri-list';

/** The group a node stands for or is in. */
const groupOf = (node: TreeNode | undefined): GroupId | null => (node?.kind === 'group' ? node.group.id : node?.kind === 'script' ? node.script.groupId : null);

const isOfFile = (node: TreeNode): boolean => node.kind === 'shared' || (node.kind === 'group' && isShared(node.group.id)) || (node.kind === 'script' && isShared(node.script.id));

/** Dragging in the Scripts view: scripts and groups to another place, and files of the Explorer into the library. */
export class TreeDrop implements vscode.TreeDragAndDropController<TreeNode> {
  readonly dragMimeTypes = [NODE];
  readonly dropMimeTypes = [NODE, FILES];

  constructor(
    private readonly store: Store,
    private readonly scope: Scope,
    private readonly actions: Actions
  ) {}

  handleDrag([node]: readonly TreeNode[], data: vscode.DataTransfer): void {
    if (node && node.kind !== 'favorites' && !isOfFile(node)) data.set(NODE, new vscode.DataTransferItem(node));
  }

  /** What the project shares is changed in its file, not here. `target` is undefined below the last node: that is the end, outside of the groups. */
  async handleDrop(target: TreeNode | undefined, data: vscode.DataTransfer): Promise<void> {
    if (target && isOfFile(target)) return;
    // The node itself: it has not left this view.
    const node = data.get(NODE)?.value as TreeNode | undefined;
    if (node) return this.move(node, target);
    const files = data.get(FILES);
    if (files) await this.addFiles(await files.asString(), groupOf(target));
  }

  private async move(node: TreeNode, target: TreeNode | undefined): Promise<void> {
    // The favorites have the order of the library: they are not a place of their own.
    if (target?.kind === 'favorites' || (target?.kind === 'script' && target.onTop)) return;
    const { groups, scripts } = onlyShown(this.store.get(), (s) => this.scope.shows(s));
    const groupId = groupOf(target);
    if (node.kind === 'group') {
      const { id } = node.group;
      await this.actions.moveGroup(id, groupId === null ? null : placeOf(groups, { id, target: groupId }));
    } else if (node.kind === 'script') {
      const { id } = node.script;
      const siblings = scripts.filter((s) => s.groupId === groupId);
      await this.actions.moveScript(id, { groupId, before: target?.kind === 'script' ? placeOf(siblings, { id, target: target.script.id }) : null });
    }
  }

  private async addFiles(list: string, groupId: GroupId | null): Promise<void> {
    const files = list
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => vscode.Uri.parse(line))
      .filter((uri) => uri.scheme === 'file')
      .map((uri) => uri.fsPath)
      .filter(isKnownFile);
    if (files.length) await this.actions.addFiles(files, groupId);
    else vscode.window.showInformationMessage('Scriptor cannot run files of this type.');
  }
}
