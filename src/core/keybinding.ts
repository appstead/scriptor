import type { Script } from './types';

/** An entry of `keybindings.json` that runs the script; the key is for the user to fill in. */
export function keybindingOf({ id, name }: Pick<Script, 'id' | 'name'>): string {
  const entry = JSON.stringify({ key: '', command: 'scriptor.run', args: id }, null, 2);
  // The comma lets it stand before the entries that are there already.
  return `// Scriptor: ${name.replace(/\s+/g, ' ')}\n${entry},\n`;
}
