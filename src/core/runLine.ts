/** What the run bar of the dashboard knows about a script. */
export interface LineScript {
  id: string;
  name: string;
  description: string;
  path: string;
  command: string;
  cwd: string;
}

export interface LineMatch<T extends LineScript> {
  script: T;
  /** What was typed after the name. */
  args: string;
  /** The whole name was typed. */
  exact: boolean;
}

export interface MatchLineOptions<T extends LineScript> {
  scripts: readonly T[];
  /** What is in the bar: a name, then any arguments. */
  typed: string;
  /** The script that wins among those with the same name; null for none. */
  preferred: string | null;
}

const words = (text: string): string[] => text.split(/\s+/);

/** The scripts a typed line can mean, the best first. */
export function matchLine<T extends LineScript>({ scripts, typed, preferred }: MatchLineOptions<T>): LineMatch<T>[] {
  const line = typed.trim();
  if (!line) return [];
  const low = line.toLowerCase();
  const [first = ''] = words(low);
  const rest = line.slice(first.length).trim();
  const ranked: { rank: number; match: LineMatch<T> }[] = [];
  for (const script of scripts) {
    const name = script.name.toLowerCase();
    const about = [script.description, script.path, script.command, script.cwd].join('\n').toLowerCase();
    const add = (rank: number, args: string): unknown => ranked.push({ rank, match: { script, args, exact: rank < 1 } });
    // `docker up` goes before `docker` with the argument `up`: the longer name says more.
    if (low === name || (low.startsWith(name) && /\s/.test(low.charAt(name.length)))) add(-name.length - (script.id === preferred ? 0.5 : 0), line.slice(name.length).trim());
    else if (name.startsWith(low)) add(1, '');
    else if (name.includes(low)) add(2, '');
    else if (about.includes(low)) add(3, '');
    else if (rest && name.startsWith(first)) add(4, rest);
  }
  return ranked.sort((a, b) => a.rank - b.rank).map(({ match }) => match);
}

/** How many letters to add, drop, change or swap with the next one to make `b` of `a`. */
function distance(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  const at = (i: number, j: number): number => rows[i]?.[j] ?? Infinity;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    rows.push(row);
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      row.push(Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + (same ? 0 : 1), swapped ? at(i - 2, j - 2) + 1 : Infinity));
    }
  }
  return at(a.length, b.length);
}

/** The script whose name was probably mistyped, or null. */
export function closestTo<T extends LineScript>(scripts: readonly T[], typed: string): { script: T; args: string } | null {
  const line = words(typed.trim());
  let best: { script: T; args: string; off: number } | null = null;
  // Of two that are as close, the longer name says more.
  for (const script of [...scripts].sort((a, b) => b.name.length - a.name.length)) {
    const size = words(script.name).length;
    const off = distance(line.slice(0, size).join(' ').toLowerCase(), script.name.toLowerCase());
    if (off <= (script.name.length > 4 ? 2 : 1) && off < (best?.off ?? Infinity)) best = { script, args: line.slice(size).join(' '), off };
  }
  return best && { script: best.script, args: best.args };
}

/**
 * Whether the one field of the dialog holds the path of a file and not a command. A path with spaces in it is one only
 * when it ends as a file does: `/x/deploy.sh --env prod` is a command.
 */
export function looksLikeFile(text: string): boolean {
  const target = text.trim();
  return /^(~?[\\/]|[a-z]:[\\/])/i.test(target) && (!/\s/.test(target) || /\.[a-z]\w*$/i.test(target));
}
