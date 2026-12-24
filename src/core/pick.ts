import type { Script } from './types';

/** How many scripts are offered as run lately. */
const RECENT = 5;

export interface PickSection {
  title: string;
  scripts: Script[];
}

/** Every script once, in the order a list offers them: the favorites, those run lately, the others. */
export function pickSections(scripts: readonly Script[]): PickSection[] {
  const favorites = scripts.filter((s) => s.favorite);
  const recent = scripts
    .filter((s) => !s.favorite && s.lastRunAt > 0)
    .sort((a, b) => b.lastRunAt - a.lastRunAt)
    .slice(0, RECENT);
  const others = scripts.filter((s) => !favorites.includes(s) && !recent.includes(s));
  return [
    { title: 'Favorites', scripts: favorites },
    { title: 'Recent', scripts: recent },
    { title: 'Others', scripts: others },
  ].filter((section) => section.scripts.length);
}
