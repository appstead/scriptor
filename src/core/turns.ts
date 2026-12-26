// A group that runs one after another: the next script gets its turn only when the one before has ended well.
import type { RunState } from './runs';

export interface Halt {
  /** For a script that was stopped nobody has to be alarmed. */
  kind: 'error' | 'info';
  text: string;
}

const names = new Intl.ListFormat('en', { type: 'conjunction' });

/** What to say when the queue ends at a script; null when it goes on, or nothing is left to run. */
export function haltAt({ name, state, left }: { name: string; state: RunState; left: readonly string[] }): Halt | null {
  if (!left.length) return null;
  const so = `so ${left.length > 3 ? `the other ${left.length}` : names.format(left.map((other) => `"${other}"`))} did not run`;
  if (state.kind !== 'ended') return { kind: 'error', text: `The shell does not tell when "${name}" ends, ${so}. Running one after another needs the shell integration of VS Code.` };
  const { outcome, code } = state;
  switch (outcome) {
    case 'ok':
      return null;
    case 'failed':
      return { kind: 'error', text: `"${name}" failed with exit code ${code}, ${so}.` };
    case 'stopped':
      return { kind: 'info', text: `"${name}" was stopped, ${so}.` };
    case 'unknown':
      return { kind: 'error', text: `The shell did not say how "${name}" ended, ${so}.` };
    default: {
      const unreachable: never = outcome;
      return unreachable;
    }
  }
}
