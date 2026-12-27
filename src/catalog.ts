import * as vscode from 'vscode';
import type { Library, ScriptId } from './core/types';
import type { Shared } from './shared';
import type { Store } from './store';

/** All there is to run: the library of the user, then what the open project shares. */
export class Catalog {
  constructor(
    private readonly store: Store,
    private readonly shared: Shared
  ) {}

  get(): Library {
    const [own, shared] = [this.store.get(), this.shared.get()];
    return { groups: [...own.groups, ...shared.groups], scripts: [...own.scripts, ...shared.scripts] };
  }

  /** Changes what is personal about these scripts, wherever they are from: the favorites, the history, the last run. */
  async mark(ids: readonly ScriptId[], change: (library: Library) => Library): Promise<void> {
    for (const part of [this.store, this.shared]) {
      if (part.get().scripts.some((s) => ids.includes(s.id))) await part.update(change);
    }
  }

  onDidChange(listener: () => void): vscode.Disposable {
    return vscode.Disposable.from(this.store.onDidChange(listener), this.shared.onDidChange(listener));
  }
}
