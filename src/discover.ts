import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { KNOWN_EXTENSIONS, isKnownFile } from './core/command';
import { LOCK_FILES, MAKEFILES } from './core/discover';
import type { Source } from './core/discover';
import { exists } from './disk';

/** More than anyone would pick from; a guard for a folder with many projects in it. */
const MAX_FILES = 500;
const SKIP = '**/{node_modules,bower_components,vendor,dist,build,out,target,.git,.venv,venv}/**';
/** Where projects keep the scripts that are run by hand; other `.js` and `.py` files are mostly source code. */
const SCRIPT_FOLDERS = '**/{scripts,script,bin,tools}';

const isManifest = (file: string): boolean => ['package.json', ...MAKEFILES].includes(path.basename(file));

/** The lock file next to the file, or in a folder above it up to the root. */
async function lockOf(file: string, root: string): Promise<string | null> {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    const found = await Promise.all(LOCK_FILES.map((lock) => exists(path.join(dir, lock))));
    const lock = LOCK_FILES.find((_, i) => found[i]);
    if (lock) return lock;
    if (dir === root || dir === path.dirname(dir)) return null;
  }
}

async function read(file: string, root: string): Promise<Source> {
  if (!isManifest(file)) return { file, text: '', lock: null };
  const [text, lock] = await Promise.all([fs.promises.readFile(file, 'utf8').catch(() => ''), lockOf(file, root)]);
  return { file, text, lock };
}

const depth = (file: string): number => file.split(path.sep).length;
/** What is near the top of the project first, and the files of a folder together. */
const byPlace = (a: string, b: string): number => depth(a) - depth(b) || a.localeCompare(b);

/** The sources anywhere in the open project. */
export async function projectSources(): Promise<Source[]> {
  const patterns = [`**/{package.json,${MAKEFILES.join(',')}}`, `${SCRIPT_FOLDERS}/*.{${KNOWN_EXTENSIONS.join(',')}}`];
  const found = await Promise.all(patterns.map((pattern) => vscode.workspace.findFiles(pattern, SKIP, MAX_FILES)));
  const files = [...new Set(found.flat().filter((uri) => uri.scheme === 'file').map((uri) => uri.fsPath))].sort(byPlace);
  return Promise.all(files.map((file) => read(file, rootOf(file))));
}

/** The sources in one folder, not in the folders inside it. */
export async function folderSources(folder: string): Promise<Source[]> {
  const entries = await fs.promises.readdir(folder, { withFileTypes: true });
  const files = entries.filter((e) => !e.isDirectory()).map((e) => path.join(folder, e.name)).filter((file) => isManifest(file) || isKnownFile(file));
  return Promise.all(files.sort(byPlace).map((file) => read(file, rootOf(file))));
}

const rootOf = (file: string): string => vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file))?.uri.fsPath ?? path.dirname(file);
