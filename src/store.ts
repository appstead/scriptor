import * as vscode from 'vscode';
import { isDeepStrictEqual } from 'util';
import { parseLibrary } from './core/library';
import type { Library } from './core/types';

const KEY = 'scriptor.library';

/**
 * The scripts and groups, kept in VS Code's global state: paths belong to this machine, so they are not synced.
 * Every window has its own `Store` over the same saved library, so a change starts from what is saved, not from
 * what this window read last.
 */
export class Store implements vscode.Disposable {
  private library: Library;
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;

  constructor(private readonly memento: vscode.Memento) {
    this.library = this.saved();
  }

  get(): Library {
    return this.library;
  }

  async update(change: (library: Library) => Library): Promise<void> {
    this.library = change(this.saved());
    this.changed.fire();
    await this.memento.update(KEY, this.library);
  }

  /** Takes over what another window saved. */
  refresh(): void {
    const saved = this.saved();
    if (isDeepStrictEqual(saved, this.library)) return;
    this.library = saved;
    this.changed.fire();
  }

  /** VS Code keeps the memento up to date with the other windows. */
  private saved(): Library {
    return parseLibrary(this.memento.get<unknown>(KEY));
  }

  dispose(): void {
    this.changed.dispose();
  }
}
