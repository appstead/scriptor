/** What survives a reload of the page. */
interface PersistedState {
  collapsed?: string[];
}

declare function acquireVsCodeApi(): {
  postMessage(message: import('../src/protocol').ClientMessage): void;
  getState(): PersistedState | undefined;
  setState(state: PersistedState): void;
};
