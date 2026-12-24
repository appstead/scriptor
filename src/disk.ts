import * as fs from 'fs';
import { requiredPaths } from './core/command';
import type { Script } from './core/types';

export const exists = (file: string): Promise<boolean> => fs.promises.access(file).then(() => true, () => false);

/** The first path the script needs that is not on disk, or null when it can run. */
export async function missingPath(script: Pick<Script, 'type' | 'path' | 'cwd'>): Promise<string | null> {
  const paths = requiredPaths(script);
  const found = await Promise.all(paths.map(exists));
  return paths.find((_, i) => !found[i]) ?? null;
}
