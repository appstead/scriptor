/** How a run ended; `unknown` when the shell did not say. */
export type Outcome = 'ok' | 'failed' | 'stopped' | 'unknown';

export type RunState =
  /** The line is typed, the shell has not begun it. */
  | { kind: 'starting' }
  /** `stopping` once it was asked to stop. */
  | { kind: 'running'; since: number; stopping: boolean }
  /** The shell does not tell what it runs: all that is known is that the terminal is open. */
  | { kind: 'silent' }
  | { kind: 'ended'; outcome: Outcome; code: number | null; at: number };

export type RunEvent =
  /** `same` when the shell began the line of the run, and not something else. */
  | { type: 'started'; same: boolean; at: number }
  | { type: 'stopping' }
  /** `code` is null when the shell did not report it. */
  | { type: 'ended'; code: number | null; at: number }
  /** The shell has said nothing for too long. */
  | { type: 'silent' }
  /** `code` is of the shell, null when the terminal was closed and the shell did not exit by itself. */
  | { type: 'closed'; code: number | null; at: number };

/** What a program ends with after Ctrl+C: 128 + SIGINT, and STATUS_CONTROL_C_EXIT of Windows, signed or not. */
const INTERRUPTED: readonly (number | null)[] = [130, 0xc000013a, 0xc000013a - 2 ** 32];

function outcomeOf(code: number | null, stopping: boolean): Outcome {
  if (stopping || INTERRUPTED.includes(code)) return 'stopped';
  if (code === null) return 'unknown';
  return code === 0 ? 'ok' : 'failed';
}

/** The state after the event; the same object when the event changes nothing. */
export function nextState(state: RunState, event: RunEvent): RunState {
  switch (event.type) {
    case 'started':
      if (state.kind === 'running') return state;
      // After the end the terminal is the user's: only the same line, typed again, is this run.
      return state.kind === 'ended' && !event.same ? state : { kind: 'running', since: event.at, stopping: false };
    case 'stopping':
      return state.kind === 'running' && !state.stopping ? { ...state, stopping: true } : state;
    case 'ended':
      return isLive(state) ? { kind: 'ended', outcome: outcomeOf(event.code, state.kind === 'running' && state.stopping), code: event.code, at: event.at } : state;
    case 'silent':
      return state.kind === 'starting' ? { kind: 'silent' } : state;
    case 'closed': {
      if (state.kind === 'ended') return state;
      const outcome = outcomeOf(event.code, state.kind !== 'silent' && event.code === null);
      return { kind: 'ended', outcome, code: event.code, at: event.at };
    }
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}

/** Starting or running, as far as the shell tells. */
export const isLive = (state: RunState | undefined): boolean => state?.kind === 'starting' || state?.kind === 'running';

/**
 * Whether the terminal of a run can take the next one: the shell said that the run is over, how it ended, and that nothing
 * else has begun there since.
 */
export const isFree = ({ state, busy }: { state: RunState; busy: boolean }): boolean => !busy && state.kind === 'ended' && state.outcome !== 'unknown';

/** The run that stands for a script, of all its runs, oldest first: the last one that is live, or just the last one. */
export const shownRun = <T extends { state: RunState }>(runs: readonly T[]): T | undefined => runs.filter((run) => isLive(run.state)).at(-1) ?? runs.at(-1);
