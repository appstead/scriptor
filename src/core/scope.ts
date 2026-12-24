/** What the view and the dashboard show: the scripts of the open project, or all of them. */
export type ScopeName = 'project' | 'all';

export interface Shelf<G, S> {
  groups: readonly G[];
  scripts: readonly S[];
}

/** The scripts that `shows` lets through, with their groups. A group without any script stays: it was just made. */
export function onlyShown<G extends { id: string }, S extends { groupId: string | null }>({ groups, scripts }: Shelf<G, S>, shows: (script: S) => boolean): Shelf<G, S> {
  const shown = scripts.filter(shows);
  const has = (list: readonly S[], group: G): boolean => list.some((s) => s.groupId === group.id);
  return { groups: groups.filter((g) => has(shown, g) || !has(scripts, g)), scripts: shown };
}
