import * as path from 'path';
import type { Script } from './types';

/** Whether the path is the folder or something in it. Only Linux tells `/App` from `/app`, as VS Code sees it. */
function isInside(target: string, folder: string, platform: NodeJS.Platform): boolean {
  const { relative, isAbsolute, sep } = platform === 'win32' ? path.win32 : path.posix;
  const plain = (p: string): string => (platform === 'linux' ? p : p.toLowerCase());
  const way = relative(plain(folder), plain(target));
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

export interface ProjectOptions {
  /** The folders that are open. */
  folders: readonly string[];
  platform: NodeJS.Platform;
}

/** A script is of the project when its file is in there, or the folder it runs in. */
export const isOfProject = (script: Pick<Script, 'path' | 'cwd'>, { folders, platform }: ProjectOptions): boolean =>
  [script.path, script.cwd].some((p) => p !== '' && folders.some((folder) => isInside(p, folder, platform)));
