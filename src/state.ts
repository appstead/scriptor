import * as fs from 'fs';
import * as path from 'path';
import { isRecord } from './core/raw';
import type { Memento } from 'vscode';

/** What is saved under a few keys, for all windows of this machine. A change starts from what is saved, not from a copy. */
export interface State {
  get(key: string): unknown;
  /** Returns what was saved. */
  update<T>(key: string, change: (saved: unknown) => T): Promise<T>;
  /** Takes over what another window saved. */
  refresh(): Promise<void>;
}

/** VS Code keeps the memento up to date with the other windows. */
export const mementoState = (memento: Memento): State => ({
  get: (key) => memento.get<unknown>(key),
  async update(key, change) {
    const next = change(memento.get<unknown>(key));
    await memento.update(key, next);
    return next;
  },
  refresh: () => Promise.resolve(),
});

/**
 * A file on the machine the extension runs on. In a remote window VS Code would keep the state on the computer of the user,
 * where it would mix with the paths of that one.
 */
export class FileState implements State {
  private saved: Readonly<Record<string, unknown>> = {};
  /** One change after another: each reads the file, and writes it. */
  private last: Promise<unknown> = Promise.resolve();

  private constructor(private readonly file: string) {}

  static async open(file: string): Promise<FileState> {
    const state = new FileState(file);
    await state.refresh();
    return state;
  }

  get(key: string): unknown {
    return this.saved[key];
  }

  update<T>(key: string, change: (saved: unknown) => T): Promise<T> {
    return this.inTurn(async () => {
      const saved = await this.read();
      const next = change(saved[key]);
      await this.write({ ...saved, [key]: next });
      return next;
    });
  }

  refresh(): Promise<void> {
    return this.inTurn(async () => {
      this.saved = await this.read();
    });
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.last.then(work);
    this.last = result.catch(() => undefined);
    return result;
  }

  /** A file that is there and cannot be read is an error: it would be written over as if it were empty. */
  private async read(): Promise<Record<string, unknown>> {
    try {
      const raw: unknown = JSON.parse(await fs.promises.readFile(this.file, 'utf8'));
      if (isRecord(raw)) return raw;
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 'ENOENT') return {};
      throw new Error(`Scriptor cannot read ${this.file}`, { cause: e });
    }
    throw new Error(`Scriptor cannot read ${this.file}`);
  }

  /** Another window never sees half of it. The arguments in it are for the user only. */
  private async write(next: Record<string, unknown>): Promise<void> {
    const draft = `${this.file}.${process.pid}`;
    await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
    await fs.promises.writeFile(draft, JSON.stringify(next), { mode: 0o600 });
    await fs.promises.rename(draft, this.file);
    this.saved = next;
  }
}
