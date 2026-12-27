import * as vscode from 'vscode';
import { isFree, isLive, nextState, shownRun } from './core/runs';
import type { RunEvent, RunState } from './core/runs';
import type { ScriptId } from './core/types';

/** How long a new terminal may be quiet before it is taken for one that tells nothing. */
const SILENT_MS = 5_000;
/** How much longer a queue waits for such a terminal: a shell with a lot to load at its start is only late. */
const LATE_MS = 25_000;
/** After a line has ended the shell says with its next prompt which folder it is in: until then it is not known. */
const PROMPT_MS = 500;
/** How long a shell has to go back to the folder of the script. */
const RETURN_MS = 3_000;
/** How long a script has to end after Ctrl+C. */
const STOP_MS = 5_000;

const CTRL_C = '\u0003';

const isOver = (state: RunState): boolean => state.kind === 'ended';

export interface StartOptions {
  id: ScriptId;
  name: string;
  cwd: string;
  /** The line that takes the shell back to `cwd`. */
  cdLine: string;
  line: string;
  /** The arguments in the line, with every value filled in. */
  args: string;
  /** Leaves the focus where it is. */
  keepFocus: boolean;
  /** Takes the terminal of the last run of this script, when it is free. */
  reuse: boolean;
}

interface Run extends Omit<StartOptions, 'keepFocus' | 'reuse'> {
  /** Null once it is closed. */
  terminal: vscode.Terminal | null;
  state: RunState;
  quiet: NodeJS.Timeout | undefined;
  /** What the shell calls `cwd`: a link in the path may be resolved. Undefined until the line has begun there. */
  home: vscode.Uri | undefined;
  /** The shell runs something: the script, or what the user has typed there since. */
  busy: boolean;
  /** When the last line in its terminal has ended, of the script or of the user; 0 before that. */
  endedAt: number;
  /** The `cdLine` that is being run; it is not the script. */
  returning: vscode.TerminalShellExecution | null;
}

/** Where a queue ended before all of it had run. */
export interface Stopped {
  id: ScriptId;
  name: string;
  state: RunState;
  /** The names of those that did not get their turn. */
  left: readonly string[];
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
  /** The scripts whose turn is yet to come. */
  private waiting: readonly ScriptId[] = [];
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly subscriptions: vscode.Disposable;

  constructor() {
    this.subscriptions = vscode.Disposable.from(
      this.changed,
      vscode.window.onDidStartTerminalShellExecution(({ terminal, execution }) => {
        const run = this.runs.find((r) => r.terminal === terminal);
        if (!run || run.returning) return;
        run.busy = true;
        const same = execution.commandLine.value.trim() === run.line.trim();
        if (same) run.home ??= execution.cwd;
        this.apply(run, { type: 'started', same, at: Date.now() });
      }),
      vscode.window.onDidEndTerminalShellExecution(({ terminal, execution, exitCode }) => {
        const run = this.runs.find((r) => r.terminal === terminal);
        if (!run) return;
        run.endedAt = Date.now();
        run.busy = false;
        if (!run.returning) return this.apply(run, { type: 'ended', code: exitCode ?? null, at: Date.now() });
        if (execution !== run.returning) return;
        run.returning = null;
        this.changed.fire();
      }),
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

  allWaiting(): ScriptId[] {
    return [...this.waiting];
  }

  isWaiting(id: ScriptId): boolean {
    return this.waiting.includes(id);
  }

  /** The line of the run that is shown, and the folder it was started in. */
  typed(id: ScriptId): { line: string; folder: string } | undefined {
    const run = this.of(id);
    return run && { line: run.line, folder: run.cwd };
  }

  isLive(id: ScriptId): boolean {
    return isLive(this.of(id)?.state);
  }

  /** Types the line into a new terminal, or into the one that can be used again. */
  start({ keepFocus, reuse, ...options }: StartOptions): void {
    const last = reuse ? this.runs.filter((run) => run.id === options.id && run.terminal && isFree(run)).at(-1) : undefined;
    // A new run takes the place of those that are over.
    this.runs = this.runs.filter((run) => run.id !== options.id || isLive(run.state));
    const run: Run = {
      ...options,
      terminal: last?.terminal ?? null,
      state: { kind: 'starting' },
      quiet: undefined,
      home: last?.cwd === options.cwd ? last.home : undefined,
      busy: false,
      endedAt: last?.endedAt ?? 0,
      returning: null,
    };
    this.runs.push(run);
    void this.type(run, keepFocus);
  }

  /**
   * Starts these one after another, each when the one before has ended well; `begins` is told before each, and says whether
   * it still is to run. Returns where it ended early, and what did not get its turn.
   */
  async startInTurn(all: readonly StartOptions[], begins: (id: ScriptId) => boolean): Promise<Stopped | undefined> {
    const mine = new Set(all.map(({ id }) => id));
    this.waiting = [...this.waiting, ...mine];
    try {
      for (const [i, options] of all.entries()) {
        this.waiting = this.waiting.filter((id) => id !== options.id);
        if (!begins(options.id)) continue;
        // One that was started by hand in the meantime is not started twice: its end is the one to wait for.
        if (!this.isLive(options.id)) this.start(options);
        const state = await this.endOf(options.id);
        if (state.kind !== 'ended' || state.outcome !== 'ok') return { id: options.id, name: options.name, state, left: all.slice(i + 1).map(({ name }) => name) };
      }
      return undefined;
    } finally {
      this.waiting = this.waiting.filter((id) => !mine.has(id));
      this.changed.fire();
    }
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
    await this.type(run, true);
    return true;
  }

  /** The state the run of the script ends in; `silent` when nobody will tell how it ends. */
  private async endOf(id: ScriptId): Promise<RunState> {
    const run = this.of(id);
    const silent: RunState = { kind: 'silent' };
    if (!run) return silent;
    // As it was then: a restart begins a new state right after the end.
    let end: RunState | undefined;
    const isOverNow = (state: RunState): boolean => {
      if (isOver(state)) end = state;
      return isOver(state);
    };
    while (!end) {
      await this.until(run, (state) => isOverNow(state) || state.kind === 'silent');
      if (!end && !(await this.until(run, (state) => isOverNow(state) || state.kind !== 'silent', LATE_MS))) return silent;
    }
    return end;
  }

  private of(id: ScriptId): Run | undefined {
    return shownRun(this.runs.filter((run) => run.id === id));
  }

  private async type(run: Run, keepFocus: boolean): Promise<void> {
    run.terminal ??= vscode.window.createTerminal({ name: `▶ ${run.name}`, cwd: run.cwd, iconPath: new vscode.ThemeIcon('play-circle') });
    run.terminal.show(keepFocus);
    run.quiet = setTimeout(() => this.apply(run, { type: 'silent' }), SILENT_MS);
    this.changed.fire();
    // A shell that has just been opened is in its folder, and does not tell anything yet.
    if (!run.terminal.shellIntegration) return run.terminal.sendText(run.line);
    const wait = run.endedAt + PROMPT_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    const cwd = run.terminal?.shellIntegration?.cwd;
    if (!run.home || cwd?.toString() !== run.home.toString()) await this.goBack(run);
    // Unlike `sendText`, this clears what may be typed there and not entered.
    run.terminal?.shellIntegration?.executeCommand(run.line);
  }

  /** The script may have left the shell in another folder, and so may the user. */
  private async goBack(run: Run): Promise<void> {
    run.returning = run.terminal?.shellIntegration?.executeCommand(run.cdLine) ?? null;
    await this.until(run, () => !run.returning || !run.terminal, RETURN_MS);
    run.returning = null;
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

  /** Waits until this is so: true; or false after `ms`. */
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
