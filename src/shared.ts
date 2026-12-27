import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { isDeepStrictEqual } from 'util';
import { SHARED_FILE, addToShared, agreeTo, isNews, isSharedIn, keepPersonal, parsePersonal, parseShared, withPersonal } from './core/shared';
import { isOfProject } from './core/project';
import type { PersonalById, SharedFile } from './core/shared';
import type { Group, Library, Script, ScriptId } from './core/types';
import type { State } from './state';

const KEY = 'scriptor.shared';
/** An editor or git may write the file in several steps. */
const SETTLE_MS = 200;

/**
 * The scripts that the open folders share in `.vscode/scriptor.json`, read only where the user trusts them. What is
 * personal about them (the favorites, the history, what the user agreed to run) is saved apart, next to the library.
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

  constructor(private readonly state: State) {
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
    return this.save((saved) => agreeTo(saved, scripts));
  }

  /**
   * Adds the script to the file of its project, with what is personal about it. Returns the file and the new id, or why it
   * cannot be added.
   */
  async add(script: Script, group: Group | undefined): Promise<{ file: string; id: ScriptId } | { problem: string }> {
    // The innermost one, when a folder is open together with one inside of it.
    const [root] = foldersOnDisk().filter((folder) => isOfProject(script, { folders: [folder], platform: process.platform })).sort((a, b) => b.length - a.length);
    if (root === undefined) return { problem: 'it is not of the project that is open.' };
    const file = path.join(root, SHARED_FILE);
    if (vscode.workspace.textDocuments.some((doc) => doc.isDirty && doc.uri.scheme === 'file' && doc.uri.fsPath === file)) return { problem: `${SHARED_FILE} has changes that are not saved. Save it first.` };
    const content = await fs.promises.readFile(file, 'utf8').catch((e: unknown) => {
      if (e instanceof Error && 'code' in e && e.code === 'ENOENT') return null;
      throw e;
    });
    const added = addToShared({ content, root, script, group });
    if ('problem' in added) return added;
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, added.content);
    await this.read();
    const shared = this.library.scripts.find((s) => s.id === added.id);
    if (shared) {
      const { favorite, recentArgs, lastRunAt } = script;
      // It is the line of the user: nothing new to agree to.
      await this.save((saved) => agreeTo(keepPersonal(saved, [{ ...shared, favorite, recentArgs, lastRunAt }]), [shared]));
    }
    return { file, id: added.id };
  }

  /** Of the change only what is personal is kept: the files are not written to. */
  update(change: (library: Library) => Library): Promise<void> {
    return this.save((saved) => keepPersonal(saved, change(withPersonal(this.library, saved)).scripts));
  }

  /** Takes over what another window saved. */
  refresh(): void {
    const saved = this.saved();
    if (!isDeepStrictEqual(saved, this.personal)) this.show(saved);
  }

  private async save(change: (saved: PersonalById) => PersonalById): Promise<void> {
    this.show(await this.state.update(KEY, (saved) => change(parsePersonal(saved))));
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
    return parsePersonal(this.state.get(KEY));
  }

  dispose(): void {
    clearTimeout(this.settling);
    this.watchers.dispose();
    this.subscriptions.dispose();
  }
}

const foldersOnDisk = (): string[] => (vscode.workspace.workspaceFolders ?? []).filter(({ uri }) => uri.scheme === 'file').map(({ uri }) => uri.fsPath);
