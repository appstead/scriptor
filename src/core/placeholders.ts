/** A value asked for before a run: `${input:env}`, `${input:port=3000}` or `${input:env|dev|prod}`. */
export interface InputRequest {
  name: string;
  /** What the field holds at first. */
  fallback: string;
  /** What to pick from; empty when any text will do. */
  options: string[];
}

export interface Placeholders {
  /** Each name once, in the order they are written. */
  inputs: InputRequest[];
  /** `${vscode:file}` is there. */
  file: boolean;
  /** `${vscode:workspaceFolder}` is there. */
  workspaceFolder: boolean;
}

export interface PlaceholderValues {
  inputs: ReadonlyMap<string, string>;
  /** The paths, quoted for the shell. */
  file: string;
  workspaceFolder: string;
}

// Only names with a prefix: `${file}` alone is a variable of the shell, and stays one.
const PLACEHOLDER = /\$\{(?:vscode:(file|workspaceFolder)|input:([^{}|=]+)(?:=([^{}]*)|((?:\|[^{}|]*)+))?)\}/g;

export function findPlaceholders(text: string): Placeholders {
  const inputs = new Map<string, InputRequest>();
  const found: Placeholders = { inputs: [], file: false, workspaceFolder: false };
  for (const [, path, rawName = '', fallback = '', options = ''] of text.matchAll(PLACEHOLDER)) {
    if (path === 'file') found.file = true;
    else if (path === 'workspaceFolder') found.workspaceFolder = true;
    else {
      const name = rawName.trim();
      const known = inputs.get(name);
      // The default or the options may be written at any of the places a name is used.
      if (!known || (!known.fallback && !known.options.length)) inputs.set(name, { name, fallback, options: options.split('|').map((o) => o.trim()).filter(Boolean) });
    }
  }
  return { ...found, inputs: [...inputs.values()] };
}

/** The line for people to read: `--env ⟨env⟩` and not everything a placeholder says. */
export const showPlaceholders = (text: string): string =>
  text.replace(PLACEHOLDER, (_, path: string | undefined, name: string | undefined) => `⟨${path === 'workspaceFolder' ? 'project' : path ?? (name ?? '').trim()}⟩`);

/** Puts the values in, as they are; what is not a placeholder stays for the shell. */
export const fillPlaceholders = (text: string, values: PlaceholderValues): string =>
  text.replace(PLACEHOLDER, (_, path: string | undefined, name: string | undefined) => {
    if (path) return path === 'file' ? values.file : values.workspaceFolder;
    return values.inputs.get((name ?? '').trim()) ?? '';
  });
