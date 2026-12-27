import * as vscode from 'vscode';
import * as os from 'os';
import * as path from 'path';
import { askArgs } from './argsPicker';
import { buildCommand, cdLine, locationOf, quote, shellKind, workDirOf } from './core/command';
import { restartQuestion, runQuestion } from './core/confirm';
import type { Question } from './core/confirm';
import { offersFrom } from './core/discover';
import { keybindingOf } from './core/keybinding';
import { addScripts, draftOf, duplicateScript, emptyLibrary, findSame, forgetAllArgs, forgetArgs, groupNamed, importScripts, markRun, moveGroup, moveScript, rememberArgs, removeGroup, removeScript, setFavorite, undoRemoval, validateScript } from './core/library';
import type { Imports, ScriptPlace } from './core/library';
import { fillPlaceholders, findPlaceholders } from './core/placeholders';
import { SHARED_FILE } from './core/shared';
import { haltAt } from './core/turns';
import type { Group, GroupId, Library, Offer, Script, ScriptDraft, ScriptId } from './core/types';
import { exists, missingPath } from './disk';
import { projectSources } from './discover';
import { pickImports } from './importer';
import { askInputs, openPaths } from './inputs';
import type { Catalog } from './catalog';
import type { Runs, StartOptions } from './runs';
import type { Scope } from './scope';
import type { Shared } from './shared';
import type { Store } from './store';

/** A script and the arguments of one run of it. */
interface Run {
  script: Script;
  args: string;
  /** Values already chosen for what the line asks for: those are not asked again. */
  answers?: ReadonlyMap<string, string>;
}

/** A run that has all it needs. */
interface Ready {
  run: Run;
  options: Omit<StartOptions, 'keepFocus'>;
}

/** What was removed, for people to read, and the way back: nothing is asked before a removal. */
export interface Removal {
  text: string;
  undo: () => Promise<void>;
}

async function agrees({ message, detail, yes }: Question): Promise<boolean> {
  return (await vscode.window.showWarningMessage(message, { modal: true, detail }, yes)) === yes;
}

export interface ActionsOptions {
  store: Store;
  shared: Shared;
  catalog: Catalog;
  runs: Runs;
  scope: Scope;
}

/** What can be done to a script or a group; the tree, the commands and the dashboard all go through here. */
export class Actions {
  /** The last script started in this window, with what it was given. In memory only: a value asked for may be a secret. */
  private last: Run | undefined;

  private readonly store: Store;
  private readonly shared: Shared;
  private readonly catalog: Catalog;
  private readonly runs: Runs;
  private readonly scope: Scope;

  constructor({ store, shared, catalog, runs, scope }: ActionsOptions) {
    this.store = store;
    this.shared = shared;
    this.catalog = catalog;
    this.runs = runs;
    this.scope = scope;
  }

  /** One of the user or of the project. */
  script(id: ScriptId): Script | undefined {
    return this.catalog.get().scripts.find((s) => s.id === id);
  }

  private group(id: GroupId): Group | undefined {
    return this.catalog.get().groups.find((g) => g.id === id);
  }

  /** Runs the scripts with their default arguments, each in a terminal of its own. */
  async run(ids: readonly ScriptId[]): Promise<void> {
    const scripts = ids.map((id) => this.script(id)).filter((s): s is Script => !!s);
    const started = await this.start(scripts.map((script) => ({ script, args: script.args })));
    if (started.length) await this.catalog.mark(started, (lib) => markRun(lib, started, Date.now()));
  }

  /** Asks for the arguments of this run, in place of the default ones, and remembers them. */
  async runWithArgs(id: ScriptId): Promise<void> {
    const script = this.script(id);
    if (!script) return;
    const args = await askArgs({ script, forget: (old) => this.forgetArgs(id, old) });
    if (args !== undefined) await this.runWith(id, args);
  }

  /** Runs with these arguments in place of the default ones, and remembers them. */
  async runWith(id: ScriptId, args: string): Promise<void> {
    const script = this.script(id);
    if (!script) return;
    const started = await this.start([{ script, args }]);
    if (started.length) await this.catalog.mark(started, (lib) => rememberArgs(markRun(lib, started, Date.now()), id, args));
  }

  /** Runs with the default arguments and one of the values they ask for already chosen. */
  async runChoice(id: ScriptId, { name, value }: { name: string; value: string }): Promise<void> {
    const script = this.script(id);
    if (!script) return;
    const started = await this.start([{ script, args: script.args, answers: new Map([[name, value]]) }]);
    if (started.length) await this.catalog.mark(started, (lib) => markRun(lib, started, Date.now()));
  }

  /** Runs the last script again with the same arguments and values; false when nothing was run in this window yet. */
  async runLast(): Promise<boolean> {
    if (!this.last) return false;
    const { script } = this.last;
    const started = await this.start([{ ...this.last, script: this.script(script.id) ?? script }]);
    if (started.length) await this.catalog.mark(started, (lib) => markRun(lib, started, Date.now()));
    return true;
  }

  async forgetArgs(id: ScriptId, args: string): Promise<void> {
    await this.catalog.mark([id], (lib) => forgetArgs(lib, id, args));
  }

  /** The line a run types, before its arguments. */
  lineHead(script: Script): string {
    return buildCommand({ script, args: '', shell: shellKind(vscode.env.shell), platform: process.platform });
  }

  /** Runs the files without adding them; one that is in the library runs as it is set up there. */
  async runFiles(files: readonly string[]): Promise<void> {
    const drafts = files.map((file) => draftOf({ path: file }));
    const known = drafts.map((draft) => findSame(this.store.get(), draft)).filter((s): s is Script => !!s);
    // The path stands for the id, so the next run of the same file is known to be of the same script.
    const others = addScripts(emptyLibrary(), drafts)
      .scripts.filter((s) => !findSame(this.store.get(), s))
      .map((s) => ({ ...s, id: s.path as ScriptId }));
    const started = await this.start([...known, ...others].map((script) => ({ script, args: script.args })));
    if (known.some((s) => started.includes(s.id))) await this.catalog.mark(started, (lib) => markRun(lib, started, Date.now()));
  }

  addFiles(files: readonly string[], groupId: GroupId | null = null): Promise<void> {
    return this.add({ drafts: files.map((file) => draftOf({ path: file })), group: groupId === null ? null : { id: groupId } });
  }

  /** Offers what the open project has to run; without a project, asks for a folder first. */
  async importProject(): Promise<void> {
    if (vscode.workspace.workspaceFolders?.length) await this.importFrom(undefined);
    else await this.importFolder();
  }

  /** Offers what one folder has to run, and asks for the folder when none is given. */
  async importFolder(folder?: string): Promise<void> {
    const from = folder ?? (await this.pick('folder', ''));
    if (from) await this.importFrom(from);
  }

  /** What the open project has to run and the library does not have; null when the project is not trusted. */
  async look(): Promise<Offer[] | null> {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!vscode.workspace.isTrusted) return null;
    return root === undefined ? [] : offersFrom(await projectSources(), { root, library: this.catalog.get() });
  }

  /** Adds what was found in the open project to the group that has its name. */
  async addFound(drafts: readonly ScriptDraft[]): Promise<void> {
    const valid = drafts.filter((draft) => validateScript(draft) === null);
    const { project } = this.scope;
    await this.store.update((lib) => importScripts(lib, { drafts: valid, group: project === null ? null : groupNamed(lib, project) }));
  }

  private async importFrom(folder: string | undefined): Promise<void> {
    if (!vscode.workspace.isTrusted) {
      vscode.window.showInformationMessage('Scriptor imports scripts only when you trust the folder that is open.');
      return;
    }
    const imports = await pickImports({ library: this.catalog.get(), groups: this.store.get().groups, folder });
    if (imports) await this.add(imports);
  }

  /** Adds the scripts the library does not have, and says what came of it. */
  private async add(imports: Imports): Promise<void> {
    const before = this.store.get().scripts.length;
    await this.store.update((lib) => importScripts(lib, imports));
    const added = this.store.get().scripts.slice(before);
    const [first] = added;
    const note = this.scope.noteOn(added);
    if (!first) {
      vscode.window.showInformationMessage(imports.drafts.length === 1 ? 'This script is already in Scriptor.' : 'These scripts are already in Scriptor.');
    } else if (added.length === 1) {
      const edit = await vscode.window.showInformationMessage(`Added "${first.name}" to Scriptor.${note}`, 'Edit');
      if (edit) await vscode.commands.executeCommand('scriptor.editScript', first.id);
    } else {
      const open = await vscode.window.showInformationMessage(`Added ${added.length} scripts to Scriptor.${note}`, 'Open Scriptor');
      if (open) await vscode.commands.executeCommand('scriptor.open');
    }
  }

  async clearArgsHistory(): Promise<void> {
    const yes = await vscode.window.showWarningMessage('Clear the arguments history of every script?', { modal: true, detail: 'Default arguments stay.' }, 'Clear');
    if (yes === 'Clear') await this.catalog.mark(this.catalog.get().scripts.map((s) => s.id), forgetAllArgs);
  }

  /**
   * Types each script into a terminal of its own, the same as running it by hand, and returns the ones started. One that
   * cannot run is skipped.
   */
  private async start(runs: readonly Run[]): Promise<ScriptId[]> {
    const ready = await this.prepare(runs, 'skip');
    for (const [i, { run, options }] of ready.entries()) {
      this.runs.start({ ...options, keepFocus: i < ready.length - 1 });
      this.last = run;
    }
    return ready.map(({ run }) => run.script.id);
  }

  /** Runs them one after another. All that has to be asked is asked before the first one. */
  private async startInTurn(runs: readonly Run[]): Promise<void> {
    const ready = await this.prepare(runs, 'stop');
    // The user may be typing by the time the second one starts.
    const options = ready.map((one, i) => ({ ...one.options, keepFocus: i > 0 }));
    const stopped = await this.runs.startInTurn(options, (id) => {
      const run = ready.find((one) => one.run.script.id === id)?.run;
      if (!run || !this.script(id)) return false;
      this.last = run;
      void this.catalog.mark([id], (lib) => markRun(lib, [id], Date.now()));
      return true;
    });
    const halt = stopped && haltAt(stopped);
    if (!halt) return;
    const show = halt.kind === 'error' ? vscode.window.showErrorMessage : vscode.window.showInformationMessage;
    if (await show(halt.text, 'Show Terminal')) this.runs.showTerminal(stopped.id);
  }

  /**
   * Checks the runs, and asks for what they need: the values, and whether to run at all. Every run goes through here.
   * Returns nothing when the user cancelled. One that cannot run is skipped, or stops them all.
   */
  private async prepare(runs: readonly Run[], broken: 'skip' | 'stop'): Promise<Ready[]> {
    const ready: { run: Run; line: string; filled: string }[] = [];
    for (const run of runs) {
      const problem = await this.problemOf(run);
      if (problem) {
        vscode.window.showErrorMessage(`Scriptor: "${run.script.name}" cannot run, ${problem}`);
        if (broken === 'stop') return [];
        continue;
      }
      const typed = await this.lineOf(run);
      if (!typed) return [];
      ready.push(typed);
    }
    const question = runQuestion(ready.map(({ run: { script }, line }) => ({ name: script.name, line, folder: workDirOf(script), confirm: script.confirm, news: this.shared.isNews(script) })));
    if (question && !(await agrees(question))) return [];
    const news = ready.map(({ run }) => run.script).filter((script) => this.shared.isNews(script));
    if (news.length) await this.shared.agree(news);
    const reuse = vscode.workspace.getConfiguration('scriptor').get<unknown>('terminal') === 'reuse';
    return ready.map(({ run, line, filled }) => {
      const { script } = run;
      const cwd = workDirOf(script);
      return { run, options: { id: script.id, name: script.name, cwd, cdLine: cdLine(cwd, shellKind(vscode.env.shell)), line, args: filled, reuse } };
    });
  }

  /** What the run needs and does not have, or null. */
  private async problemOf({ script, args }: Run): Promise<string | null> {
    const missing = await missingPath(script);
    if (missing) return `${missing} was not found.`;
    const needs = findPlaceholders(`${script.command} ${args}`);
    const open = openPaths();
    if (needs.file && !open.file) return 'it takes the file of the active editor. Go to that file, then run the script from the sidebar or the Command Palette.';
    if (needs.workspaceFolder && !open.workspaceFolder) return 'it takes the folder of the project, and none is open.';
    return null;
  }

  /** The line to type and the arguments in it, with the values it asks for, and the run that has them; undefined when the user cancelled. */
  private async lineOf({ script, args, answers = new Map() }: Run): Promise<{ run: Run; line: string; filled: string } | undefined> {
    const shell = shellKind(vscode.env.shell);
    const { file = '', workspaceFolder = '' } = openPaths();
    const inputs = await askInputs({ title: `Run "${script.name}"`, inputs: findPlaceholders(`${script.command} ${args}`).inputs, answers });
    if (!inputs) return undefined;
    const values = { inputs, file: quote(file, shell), workspaceFolder: quote(workspaceFolder, shell) };
    const filled = fillPlaceholders(args, values);
    const line = buildCommand({ script: { ...script, command: fillPlaceholders(script.command, values) }, args: filled, shell, platform: process.platform });
    return { run: { script, args, answers: inputs }, line, filled };
  }

  /**
   * Runs the scripts of the group that are in sight: at once, except those that are running already; or one after another,
   * when none of them is.
   */
  async runGroup(id: GroupId): Promise<void> {
    const ids = this.shownIn(id);
    if (this.group(id)?.order !== 'sequence') return this.run(ids.filter((script) => !this.runs.isLive(script)));
    const scripts = ids.map((script) => this.script(script)).filter((s): s is Script => !!s);
    const live = scripts.find((s) => this.runs.isLive(s.id));
    if (live) vscode.window.showInformationMessage(`"${live.name}" is still running. This group runs one after another, from the first script.`);
    else await this.startInTurn(scripts.map((script) => ({ script, args: script.args })));
  }

  async stop(ids: readonly ScriptId[]): Promise<void> {
    await Promise.all(ids.map((id) => this.runs.stop(id)));
  }

  /** Stops the scripts of the group that are in sight. */
  stopGroup(id: GroupId): Promise<void> {
    return this.stop(this.shownIn(id).filter((script) => this.runs.isLive(script)));
  }

  /** Stops the script and types the same line again. */
  async restart(id: ScriptId): Promise<void> {
    const script = this.script(id);
    const typed = this.runs.typed(id);
    if (script?.confirm && typed && !(await agrees(restartQuestion({ name: script.name, ...typed })))) return;
    if (await this.runs.restart(id)) await this.catalog.mark([id], (lib) => markRun(lib, [id], Date.now()));
  }

  showTerminal(id: ScriptId): void {
    this.runs.showTerminal(id);
  }

  /** Not what the group has in other projects while only this one is shown: nothing out of sight is run or stopped. */
  private shownIn(id: GroupId): ScriptId[] {
    return this.catalog.get().scripts.filter((s) => s.groupId === id && this.scope.shows(s)).map((s) => s.id);
  }

  async openFile(id: ScriptId): Promise<void> {
    const script = this.script(id);
    if (script?.type === 'file') await vscode.window.showTextDocument(vscode.Uri.file(script.path));
  }

  /** Moves the script from the library to the file its project shares. */
  async share(id: ScriptId): Promise<void> {
    const { scripts, groups } = this.store.get();
    const script = scripts.find((s) => s.id === id);
    if (!script) return;
    if (!vscode.workspace.isTrusted) {
      vscode.window.showInformationMessage('Scriptor shares scripts only when you trust the folder that is open.');
      return;
    }
    if (this.runs.isLive(id)) {
      vscode.window.showInformationMessage(`"${script.name}" is running. Stop it first, then share it.`);
      return;
    }
    const added = await this.shared.add(script, groups.find((g) => g.id === script.groupId));
    if ('problem' in added) {
      vscode.window.showErrorMessage(`Scriptor: "${script.name}" cannot be shared, ${added.problem}`);
      return;
    }
    await this.store.update((lib) => removeScript(lib, id));
    const open = await vscode.window.showInformationMessage(`"${script.name}" is in ${SHARED_FILE} now. Look it over and commit it to share it.`, 'Open File');
    if (open) await vscode.window.showTextDocument(vscode.Uri.file(added.file));
  }

  /** Opens the file of the project that has this script or group; without an id, the one there is. */
  async openShared(id: string | null): Promise<void> {
    const files = this.shared.paths(id);
    const file = files.length > 1 ? await vscode.window.showQuickPick(files, { placeHolder: 'Open which file?' }) : files[0];
    if (file) await vscode.window.showTextDocument(vscode.Uri.file(file));
  }

  async reveal(id: ScriptId): Promise<void> {
    const script = this.script(id);
    if (script) await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(locationOf(script)));
  }

  /** Copies an entry that gives the script a key: `keybindings.json` is the user's, so it is not written to. */
  async copyKeybinding(id: ScriptId): Promise<void> {
    const script = this.script(id);
    if (!script) return;
    await vscode.env.clipboard.writeText(keybindingOf(script));
    const open = await vscode.window.showInformationMessage(`Keybinding for "${script.name}" copied. Paste it between the brackets of keybindings.json and fill in "key".`, 'Open keybindings.json');
    if (open) await vscode.commands.executeCommand('workbench.action.openGlobalKeybindingsFile');
  }

  async setFavorite(id: ScriptId, favorite: boolean): Promise<void> {
    await this.catalog.mark([id], (lib) => setFavorite(lib, id, favorite));
  }

  /** Returns the id of the copy; undefined when the script is gone. */
  async duplicate(id: ScriptId): Promise<ScriptId | undefined> {
    if (!this.store.get().scripts.some((s) => s.id === id)) return undefined;
    await this.store.update((lib) => duplicateScript(lib, id));
    const { scripts } = this.store.get();
    return scripts[scripts.findIndex((s) => s.id === id) + 1]?.id;
  }

  async moveScript(id: ScriptId, place: ScriptPlace): Promise<void> {
    await this.store.update((lib) => moveScript(lib, id, place));
  }

  async moveGroup(id: GroupId, before: GroupId | null): Promise<void> {
    await this.store.update((lib) => moveGroup(lib, id, before));
  }

  /** The file itself is never touched. */
  async removeScript(id: ScriptId): Promise<Removal | undefined> {
    const script = this.store.get().scripts.find((s) => s.id === id);
    return script && this.remove(`"${script.name}" removed from Scriptor`, (lib) => removeScript(lib, id));
  }

  async removeGroup(id: GroupId): Promise<Removal | undefined> {
    const group = this.store.get().groups.find((g) => g.id === id);
    if (!group) return undefined;
    const left = this.store.get().scripts.some((s) => s.groupId === id);
    return this.remove(`Group "${group.name}" removed${left ? ', its scripts stay' : ''}`, (lib) => removeGroup(lib, id));
  }

  private async remove(text: string, change: (library: Library) => Library): Promise<Removal> {
    const before = this.store.get();
    await this.store.update(change);
    return { text, undo: () => this.store.update((lib) => undoRemoval(lib, { before, after: change(before) })) };
  }

  /** Asks for a file or a folder, starting at `from` when it is on disk, else at the project; undefined when cancelled. */
  async pick(target: 'file' | 'folder', from: string): Promise<string | undefined> {
    const start = path.isAbsolute(from) && (await exists(from)) ? vscode.Uri.file(from) : vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(os.homedir());
    const [uri] =
      (await vscode.window.showOpenDialog({
        canSelectFiles: target === 'file',
        canSelectFolders: target === 'folder',
        canSelectMany: false,
        defaultUri: start,
        openLabel: target === 'file' ? 'Select script' : 'Select folder',
      })) ?? [];
    return uri?.fsPath;
  }
}
