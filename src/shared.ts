import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { isDeepStrictEqual } from 'util';
import { SHARED_FILE, agreeTo, isNews, isSharedIn, keepPersonal, parsePersonal, parseShared, withPersonal } from './core/shared';
import type { PersonalById, SharedFile } from './core/shared';
import type { Library, Script } from './core/types';

const KEY = 'scriptor.shared';
/** An editor or git may write the file in several steps. */
const SETTLE_MS = 200;

/**
 * The scripts that the open folders share in `.vscode/scriptor.json`, read only where the user trusts them. What is
 * personal about them (the favorites, the history, what the user agreed to run) is in VS Code's global state.
 */
export class Shared implements vscode.Disposable {
  /** By the folder they are in. */
  private files: ReadonlyMap<string, SharedFile> = new Map();
  private personal: PersonalById;
  private library: Library = { groups: [], scripts: [] };
  private reads = 0;
  private settling: NodeJS.Timeout | undefined;
  private watchers: vscode.Disposable = vscode.Disposable.from();
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly subscriptions: vscode.Disposable;
  /** The files were read once: before that a command does not know their scripts. */
  readonly ready: Promise<void>;

  constructor(private readonly memento: vscode.Memento) {
    this.personal = this.saved();
    this.subscriptions = vscode.Disposable.from(
      this.changed,
      vscode.workspace.onDidGrantWorkspaceTrust(() => void this.read()),
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        this.watch();
        void this.read();
      })
    );
    this.watch();
    this.ready = this.read();
  }

  get(): Library {
    return this.library;
  }

  /** What is wrong with the files, for people to read. */
  get problems(): string[] {
    return [...this.files].flatMap(([folder, { problem }]) => (problem ? [`${this.files.size > 1 ? `${path.basename(folder)}/` : ''}${SHARED_FILE} ${problem}.`] : []));
  }

  /** The files there are; only the one that has this script or group, when an id is given. */
  paths(id: string | null): string[] {
    return [...this.files.keys()].filter((folder) => id === null || isSharedIn(id, folder)).map((folder) => path.join(folder, SHARED_FILE));
  }

  /** The user has to see the script before it runs. */
  isNews(script: Script): boolean {
    return isNews(this.personal, script);
  }

  agree(scripts: readonly Script[]): Promise<void> {
    return this.save(agreeTo(this.saved(), scripts));
  }

  /** Of the change only what is personal is kept: the files are not written to. */
  update(change: (library: Library) => Library): Promise<void> {
    const saved = this.saved();
    return this.save(keepPersonal(saved, change(withPersonal(this.library, saved)).scripts));
  }

  /** Takes over what another window saved. */
  refresh(): void {
    const saved = this.saved();
    if (!isDeepStrictEqual(saved, this.personal)) this.show(saved);
  }

  private async save(personal: PersonalById): Promise<void> {
    this.show(personal);
    await this.memento.update(KEY, personal);
  }

  private show(personal: PersonalById): void {
    this.personal = personal;
    const all = [...this.files.values()].map(({ library }) => library);
    this.library = withPersonal({ groups: all.flatMap(({ groups }) => groups), scripts: all.flatMap(({ scripts }) => scripts) }, personal);
    this.changed.fire();
  }

  private async read(): Promise<void> {
    const read = ++this.reads;
    const folders = vscode.workspace.isTrusted ? foldersOnDisk() : [];
    const contents = await Promise.all(folders.map((folder) => fs.promises.readFile(path.join(folder, SHARED_FILE), 'utf8').catch(() => null)));
    // A later read knows better.
    if (read !== this.reads) return;
    const files = new Map(folders.flatMap((folder, i): [string, SharedFile][] => (typeof contents[i] === 'string' ? [[folder, parseShared(contents[i], folder)]] : [])));
    if (isDeepStrictEqual(files, this.files)) return;
    this.files = files;
    this.show(this.personal);
  }

  private watch(): void {
    this.watchers.dispose();
    const soon = (): void => {
      clearTimeout(this.settling);
      this.settling = setTimeout(() => void this.read(), SETTLE_MS);
    };
    this.watchers = vscode.Disposable.from(
      ...foldersOnDisk().flatMap((folder) => {
        const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, SHARED_FILE));
        return [watcher, watcher.onDidCreate(soon), watcher.onDidChange(soon), watcher.onDidDelete(soon)];
      })
    );
  }

  private saved(): PersonalById {
    return parsePersonal(this.memento.get<unknown>(KEY));
  }

  dispose(): void {
    clearTimeout(this.settling);
    this.watchers.dispose();
    this.subscriptions.dispose();
  }
}

const foldersOnDisk = (): string[] => (vscode.workspace.workspaceFolders ?? []).filter(({ uri }) => uri.scheme === 'file').map(({ uri }) => uri.fsPath);
