import type { Script } from './types';

export interface ArgsChoice {
  kind: 'typed' | 'recent' | 'default' | 'none';
  args: string;
  /** npm would keep what was typed to itself: it lacks the `--`. */
  keptByNpm: boolean;
}

export interface ArgsChoicesOptions {
  script: Pick<Script, 'command' | 'args' | 'recentArgs'>;
  /** What is in the field. */
  typed: string;
}

/** Whether arguments added to the command reach the script only after `--`: npm keeps them otherwise, pnpm, yarn and bun do not. */
export const needsDashes = (command: string): boolean => /^npm\s+(run|run-script|start|test|t)\b/.test(command.trim()) && !/\s--(\s|$)/.test(command);

/** What a run can be given: only what is typed, or, with an empty field, the last arguments, the default ones, none. */
export function argsChoices({ script, typed }: ArgsChoicesOptions): ArgsChoice[] {
  const args = typed.trim();
  if (args) return [{ kind: 'typed', args, keptByNpm: needsDashes(`${script.command} ${args}`) }];
  const choice = (kind: ArgsChoice['kind'], offered: string): ArgsChoice => ({ kind, args: offered, keptByNpm: false });
  return [
    ...script.recentArgs.filter((recent) => recent !== script.args).map((recent) => choice('recent', recent)),
    ...(script.args ? [choice('default', script.args)] : []),
    choice('none', ''),
  ];
}
