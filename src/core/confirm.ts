/** A run that is ready to start. */
export interface ReadyRun {
  name: string;
  /** What is typed, with every value filled in. */
  line: string;
  folder: string;
  /** The script is set to ask before it runs. */
  confirm: boolean;
  /** The project shares it, and the user has not agreed to it as it is now. */
  news: boolean;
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
  const news = runs.filter((run) => run.news);
  const asking = runs.filter((run) => run.confirm && !run.news);
  const [first] = [...news, ...asking];
  if (!first) return null;
  if (runs.length === 1) return { message: `Run "${first.name}"?`, detail: `${first.news ? 'This script comes with the project, and it is new or has changed since you ran it.\n\n' : ''}${lineIn(first)}`, yes: 'Run' };
  const parts = [
    news.length ? `${news.length === 1 ? 'This one comes' : 'These come'} with the project, new or changed since you ran ${news.length === 1 ? 'it' : 'them'}:\n\n${news.map((run) => `${run.name}: ${run.line}\nin ${run.folder}`).join('\n\n')}` : '',
    asking.length ? `${asking.length === 1 ? 'This one is' : 'These are'} set to ask first:\n\n${asking.map((run) => `${run.name}: ${run.line}`).join('\n')}` : '',
  ];
  return { message: `Run all ${runs.length} scripts?`, detail: parts.filter(Boolean).join('\n\n'), yes: 'Run All' };
}

/** Asked before the script is stopped, not between the two. */
export const restartQuestion = (run: Omit<ReadyRun, 'confirm' | 'news'>): Question => ({ message: `Restart "${run.name}"?`, detail: `Stops it, then types this again:\n\n${lineIn(run)}`, yes: 'Restart' });
