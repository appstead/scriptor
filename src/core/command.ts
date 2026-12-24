import * as path from 'path';
import type { Script } from './types';

export type ShellKind = 'posix' | 'powershell' | 'cmd';

export interface FileKind {
  /** Human name, e.g. `Node.js`. */
  label: string;
  /** The command that runs the file, or null when the file is run itself (needs a shebang or the executable bit). */
  interpreter(platform: NodeJS.Platform): string | null;
}

const kind = (label: string, interpreter: string | ((platform: NodeJS.Platform) => string | null)): FileKind => ({
  label,
  interpreter: typeof interpreter === 'function' ? interpreter : () => interpreter,
});

const KINDS: Readonly<Record<string, FileKind>> = {
  sh: kind('Shell', 'bash'),
  bash: kind('Bash', 'bash'),
  zsh: kind('Zsh', 'zsh'),
  js: kind('Node.js', 'node'),
  mjs: kind('Node.js', 'node'),
  cjs: kind('Node.js', 'node'),
  ts: kind('TypeScript', 'npx tsx'),
  py: kind('Python', (platform) => (platform === 'win32' ? 'python' : 'python3')),
  rb: kind('Ruby', 'ruby'),
  php: kind('PHP', 'php'),
  pl: kind('Perl', 'perl'),
  lua: kind('Lua', 'lua'),
  go: kind('Go', 'go run'),
  ps1: kind('PowerShell', (platform) => (platform === 'win32' ? 'powershell -NoProfile -ExecutionPolicy Bypass -File' : 'pwsh -File')),
  bat: kind('Batch', () => null),
  cmd: kind('Batch', () => null),
};

const extensionOf = (file: string): string => path.extname(file).slice(1).toLowerCase();

/** The extensions Scriptor knows how to run, without the dot; the Explorer menus in package.json list the same. */
export const KNOWN_EXTENSIONS: readonly string[] = Object.keys(KINDS);

/** A script by its extension; a `.d.ts` only describes types. */
export const isKnownFile = (file: string): boolean => KNOWN_EXTENSIONS.includes(extensionOf(file)) && !/\.d\.ts$/i.test(file);

/** What Scriptor knows about a file; any other file is run itself. */
export function kindOf(file: string): FileKind {
  const ext = extensionOf(file);
  return KINDS[ext] ?? kind(ext ? ext.toUpperCase() : 'Executable', () => null);
}

const COMMAND: FileKind = kind('Command', () => null);

/** What the tree shows for a script: the kind of its file, or `Command`. */
export const scriptKind = (script: Pick<Script, 'type' | 'path'>): FileKind => (script.type === 'command' ? COMMAND : kindOf(script.path));

/** What the script is on disk: the file, or the folder of a command. */
export const locationOf = (script: Pick<Script, 'type' | 'path' | 'cwd'>): string => (script.type === 'command' ? script.cwd : script.path);

/** The paths that have to be on disk for the script to run: the file and its own working directory, or the folder of a command. */
export const requiredPaths = (script: Pick<Script, 'type' | 'path' | 'cwd'>): string[] => [script.type === 'file' ? script.path : '', script.cwd].filter(Boolean);

/** The folder the terminal opens in. */
export const workDirOf = (script: Pick<Script, 'path' | 'cwd'>): string => script.cwd || path.dirname(script.path);

export function shellKind(shellPath: string): ShellKind {
  const name = path.basename(shellPath.replace(/\\/g, '/')).toLowerCase().replace(/\.exe$/, '');
  if (name === 'cmd') return 'cmd';
  if (name === 'powershell' || name === 'pwsh') return 'powershell';
  return 'posix';
}

export function quote(arg: string, shell: ShellKind): string {
  if (shell === 'cmd') return `"${arg}"`;
  if (shell === 'powershell') return `'${arg.replace(/'/g, "''")}'`;
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** Goes to the folder; `cmd` has to be told that it may be on another drive. */
export const cdLine = (folder: string, shell: ShellKind): string => `cd ${shell === 'cmd' ? '/d ' : ''}${quote(folder, shell)}`;

/** The interpreter the script will run with: its own, the one for the extension, or null to run the file itself. */
export function interpreterOf(script: Pick<Script, 'path' | 'interpreter'>, platform: NodeJS.Platform): string | null {
  return script.interpreter.trim() || kindOf(script.path).interpreter(platform);
}

export interface BuildOptions {
  script: Pick<Script, 'type' | 'path' | 'command' | 'interpreter'>;
  /** What this run is given, as typed: the arguments of the script, or others. */
  args: string;
  shell: ShellKind;
  platform: NodeJS.Platform;
}

/** The line typed into the terminal: a command as it was written, or a file with its interpreter, then the arguments. */
export function buildCommand({ script, args, shell, platform }: BuildOptions): string {
  return [headOf({ script, shell, platform }), args.trim()].filter(Boolean).join(' ');
}

function headOf({ script, shell, platform }: Omit<BuildOptions, 'args'>): string {
  if (script.type === 'command') return script.command.trim();
  const interpreter = interpreterOf(script, platform);
  const file = quote(script.path, shell);
  if (interpreter) return `${interpreter} ${file}`;
  return shell === 'powershell' ? `& ${file}` : file;
}

/** What is run, for people to read: the file or the command, with its default arguments. */
export const summaryOf = (script: Pick<Script, 'type' | 'path' | 'command' | 'args'>): string => [script.type === 'file' ? script.path : script.command, script.args].filter(Boolean).join(' ');

/** `~` and `~/x` to the home folder; anything else is left as typed. */
export function expandHome(p: string, home: string): string {
  const trimmed = p.trim();
  return trimmed === '~' || trimmed.startsWith('~/') || trimmed.startsWith('~\\') ? path.join(home, trimmed.slice(1)) : trimmed;
}
