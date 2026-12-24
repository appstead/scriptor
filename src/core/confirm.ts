/** A run that is ready to start. */
export interface ReadyRun {
  name: string;
  /** What is typed, with every value filled in. */
  line: string;
  folder: string;
  /** The script is set to ask before it runs. */
  confirm: boolean;
}

export interface Question {
  message: string;
  detail: string;
  /** The button that says yes. */
  yes: string;
}

const lineIn = ({ line, folder }: Pick<ReadyRun, 'line' | 'folder'>): string => `${line}\n\nin ${folder}`;

/** The one question before all these runs, or null when none of them asks. */
export function runQuestion(runs: readonly ReadyRun[]): Question | null {
  const asking = runs.filter((run) => run.confirm);
  const [first] = asking;
  if (!first) return null;
  if (runs.length === 1) return { message: `Run "${first.name}"?`, detail: lineIn(first), yes: 'Run' };
  const which = asking.length === 1 ? 'This one is' : 'These are';
  return { message: `Run all ${runs.length} scripts?`, detail: `${which} set to ask first:\n\n${asking.map((run) => `${run.name}: ${run.line}`).join('\n')}`, yes: 'Run All' };
}

/** Asked before the script is stopped, not between the two. */
export const restartQuestion = (run: Omit<ReadyRun, 'confirm'>): Question => ({ message: `Restart "${run.name}"?`, detail: `Stops it, then types this again:\n\n${lineIn(run)}`, yes: 'Restart' });
