import * as vscode from 'vscode';
import { isLive, nextState, shownRun } from './core/runs';
import type { RunEvent, RunState } from './core/runs';
import type { ScriptId } from './core/types';

/** How long a new terminal may be quiet before it is taken for one that tells nothing. */
const SILENT_MS = 5_000;
/** How long a script has to end after Ctrl+C. */
const STOP_MS = 5_000;

const CTRL_C = '\u0003';

const isOver = (state: RunState): boolean => state.kind === 'ended';

export interface StartOptions {
  id: ScriptId;
  name: string;
  cwd: string;
  line: string;
  /** The arguments in the line, with every value filled in. */
  args: string;
  /** Leaves the focus where it is. */
  keepFocus: boolean;
}

interface Run extends Omit<StartOptions, 'keepFocus'> {
  /** Null once it is closed. */
  terminal: vscode.Terminal | null;
  state: RunState;
  quiet: NodeJS.Timeout | undefined;
}

/** What is shown about the last run of a script. */
export interface ShownRun {
  id: ScriptId;
  args: string;
  state: RunState;
  /** Its terminal is still open. */
  open: boolean;
}

/**
 * The runs of this window and their terminals. A line is typed into a terminal and is never a child process of the
 * extension; how it goes is what the shell integration of VS Code tells. Kept in memory only.
 */
export class Runs implements vscode.Disposable {
  /** Oldest first. */
  private runs: Run[] = [];
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly subscriptions: vscode.Disposable;

  constructor() {
    this.subscriptions = vscode.Disposable.from(
      this.changed,
      vscode.window.onDidStartTerminalShellExecution(({ terminal, execution }) =>
        this.tell(terminal, (run) => ({ type: 'started', same: execution.commandLine.value.trim() === run.line.trim(), at: Date.now() }))
      ),
      vscode.window.onDidEndTerminalShellExecution(({ terminal, exitCode }) => this.tell(terminal, () => ({ type: 'ended', code: exitCode ?? null, at: Date.now() }))),
      vscode.window.onDidCloseTerminal((terminal) => {
        const run = this.runs.find((r) => r.terminal === terminal);
        if (!run) return;
        run.terminal = null;
        // The shell exits by itself when the line says `exit`; then its code is the one of the run.
        const byItself = terminal.exitStatus?.reason === vscode.TerminalExitReason.Process;
        this.apply(run, { type: 'closed', code: byItself ? terminal.exitStatus?.code ?? null : null, at: Date.now() });
        // The terminal is not there to be shown any more, whatever the state was.
        this.changed.fire();
      })
    );
  }

  /** The run that is shown for the script. */
  shown(id: ScriptId): ShownRun | undefined {
    const run = this.of(id);
    return run && { id, args: run.args, state: run.state, open: run.terminal !== null };
  }

  /** One for each script that was run. */
  allShown(): ShownRun[] {
    return [...new Set(this.runs.map((run) => run.id))].flatMap((id) => this.shown(id) ?? []);
  }

  /** The line of the run that is shown, and the folder it was started in. */
  typed(id: ScriptId): { line: string; folder: string } | undefined {
    const run = this.of(id);
    return run && { line: run.line, folder: run.cwd };
  }

  isLive(id: ScriptId): boolean {
    return isLive(this.of(id)?.state);
  }

  /** Types the line into a new terminal. */
  start({ keepFocus, ...options }: StartOptions): void {
    // A new run takes the place of those that are over.
    this.runs = this.runs.filter((run) => run.id !== options.id || isLive(run.state));
    const run: Run = { ...options, terminal: null, state: { kind: 'starting' }, quiet: undefined };
    this.runs.push(run);
    this.type(run, keepFocus);
  }

  showTerminal(id: ScriptId): void {
    this.of(id)?.terminal?.show();
  }

  /** Presses Ctrl+C, and offers to close the terminal when that does not help; true when the script is over. */
  async stop(id: ScriptId): Promise<boolean> {
    const run = this.of(id);
    return !run || this.end(run);
  }

  /** Stops the script and types the same line again, into the same terminal; true when it was started. */
  async restart(id: ScriptId): Promise<boolean> {
    const run = this.of(id);
    if (!run || !(await this.end(run))) return false;
    // It was started again by hand, or removed by a newer run, while this one was ending.
    if (isLive(run.state) || !this.runs.includes(run)) return false;
    run.state = { kind: 'starting' };
    this.type(run, true);
    return true;
  }

  private of(id: ScriptId): Run | undefined {
    return shownRun(this.runs.filter((run) => run.id === id));
  }

  private type(run: Run, keepFocus: boolean): void {
    run.terminal ??= vscode.window.createTerminal({ name: `▶ ${run.name}`, cwd: run.cwd, iconPath: new vscode.ThemeIcon('play-circle') });
    run.terminal.show(keepFocus);
    run.terminal.sendText(run.line);
    run.quiet = setTimeout(() => this.apply(run, { type: 'silent' }), SILENT_MS);
    this.changed.fire();
  }

  private async end(run: Run): Promise<boolean> {
    // Ctrl+C before the shell is up would be lost.
    await this.until(run, (state) => state.kind !== 'starting');
    if (run.state.kind !== 'running' || !run.terminal) return run.state.kind === 'ended';
    const asked = run.state.stopping;
    run.terminal.sendText(CTRL_C, false);
    this.apply(run, { type: 'stopping' });
    // Pressed once more: some programs want a second Ctrl+C. The first press is still waiting for the end.
    if (asked) return this.until(run, isOver);
    if (await this.until(run, isOver, STOP_MS)) return true;
    const close = vscode.window.showWarningMessage(`"${run.name}" is still running after Ctrl+C.`, 'Close Terminal');
    const answer = await Promise.race([close, this.until(run, isOver)]);
    if (answer === 'Close Terminal') {
      run.terminal?.dispose();
      return this.until(run, isOver);
    }
    return isOver(run.state);
  }

  /** Waits for such a state: true; or false after `ms`. */
  private until(run: Run, reached: (state: RunState) => boolean, ms?: number): Promise<boolean> {
    if (reached(run.state)) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = (result: boolean): void => {
        clearTimeout(timer);
        listener.dispose();
        resolve(result);
      };
      const listener = this.onDidChange(() => reached(run.state) && done(true));
      const timer = ms === undefined ? undefined : setTimeout(() => done(false), ms);
    });
  }

  private tell(terminal: vscode.Terminal, event: (run: Run) => RunEvent): void {
    const run = this.runs.find((r) => r.terminal === terminal);
    if (run) this.apply(run, event(run));
  }

  private apply(run: Run, event: RunEvent): void {
    const state = nextState(run.state, event);
    if (state === run.state) return;
    run.state = state;
    if (state.kind !== 'starting') clearTimeout(run.quiet);
    this.changed.fire();
  }

  /** The terminals stay: they belong to the user. */
  dispose(): void {
    for (const run of this.runs) clearTimeout(run.quiet);
    this.subscriptions.dispose();
  }
}
