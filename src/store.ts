import * as vscode from 'vscode';
import { isDeepStrictEqual } from 'util';
import { parseLibrary } from './core/library';
import type { Library } from './core/types';
import type { State } from './state';

const KEY = 'scriptor.library';

/**
 * The scripts and groups, kept on the machine they are run on: the paths belong to it, so they are not synced.
 * Every window has its own `Store` over the same saved library, so a change starts from what is saved, not from
 * what this window read last.
 */
export class Store implements vscode.Disposable {
  private library: Library;
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;

  constructor(private readonly state: State) {
    this.library = this.saved();
  }

  get(): Library {
    return this.library;
  }

  async update(change: (library: Library) => Library): Promise<void> {
    this.library = await this.state.update(KEY, (saved) => change(parseLibrary(saved)));
    this.changed.fire();
  }

  /** Takes over what another window saved. */
  refresh(): void {
    const saved = this.saved();
    if (isDeepStrictEqual(saved, this.library)) return;
    this.library = saved;
    this.changed.fire();
  }

  private saved(): Library {
    return parseLibrary(this.state.get(KEY));
  }

  dispose(): void {
    this.changed.dispose();
  }
}
