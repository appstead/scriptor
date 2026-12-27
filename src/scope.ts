import * as vscode from 'vscode';
import { isOfProject } from './core/project';
import { projectName } from './remote';
import type { ScopeName } from './core/scope';
import type { Script } from './core/types';

const KEY = 'scriptor.scope';

/**
 * Whether this window shows only the scripts of its project; each project remembers its own choice. Everything is shown
 * until the user chooses: a script that is out of sight for no reason looks like one that is lost.
 */
export class Scope implements vscode.Disposable {
  private chosen: ScopeName;
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly subscription: vscode.Disposable;

  /** `memento` is the state of the workspace. */
  constructor(private readonly memento: vscode.Memento) {
    this.chosen = memento.get<unknown>(KEY) === 'project' ? 'project' : 'all';
    this.subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => this.announce());
    this.tellMenus();
  }

  /** The name of the open project, or null when there is none. */
  get project(): string | null {
    return this.folders().length ? projectName() ?? null : null;
  }

  get name(): ScopeName {
    return this.project === null ? 'all' : this.chosen;
  }

  async choose(name: ScopeName): Promise<void> {
    if (name === this.chosen) return;
    this.chosen = name;
    this.announce();
    await this.memento.update(KEY, name);
  }

  isOfProject(script: Script): boolean {
    return isOfProject(script, { folders: this.folders(), platform: process.platform });
  }

  shows(script: Script): boolean {
    return this.name === 'all' || this.isOfProject(script);
  }

  /** What to add to the news that these were saved, when some of them are out of sight; else empty. */
  noteOn(scripts: readonly Script[]): string {
    return scripts.every((s) => this.shows(s)) ? '' : ` What is outside ${this.project} is under All projects.`;
  }

  private folders(): string[] {
    return (vscode.workspace.workspaceFolders ?? []).filter(({ uri }) => uri.scheme === 'file').map(({ uri }) => uri.fsPath);
  }

  private announce(): void {
    this.tellMenus();
    this.changed.fire();
  }

  /** For the `when` clauses of package.json. */
  private tellMenus(): void {
    void vscode.commands.executeCommand('setContext', KEY, this.project === null ? 'none' : this.chosen);
  }

  dispose(): void {
    this.subscription.dispose();
    this.changed.dispose();
  }
}
