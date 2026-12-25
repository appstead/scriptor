// Where an item goes when it is moved. `before` is the id of the one it goes in front of; null is the end. No imports at run
// time: the dashboard uses this too.

type Item<Id extends string> = Readonly<{ id: Id }>;

/** Puts the item before the one with this id; at the end when there is none like that. */
export function insertBefore<T extends { id: string }>(items: readonly T[], item: T, before: string | null): T[] {
  const others = items.filter((other) => other.id !== item.id);
  const i = others.findIndex((other) => other.id === before);
  return i < 0 ? [...others, item] : [...others.slice(0, i), item, ...others.slice(i)];
}

/** What to go before to be right after `id`. */
export const afterOf = <Id extends string>(items: readonly Item<Id>[], id: Id): Id | null => items[items.findIndex((item) => item.id === id) + 1]?.id ?? null;

/** What `id` goes before to take the place of `target`: one that comes from above goes below it. */
export function placeOf<Id extends string>(items: readonly Item<Id>[], { id, target }: { id: Id; target: Id }): Id | null {
  const at = (wanted: Id): number => items.findIndex((item) => item.id === wanted);
  return at(id) >= 0 && at(id) < at(target) ? afterOf(items, target) : target;
}

export type Step = 'up' | 'down';

/** What `id` goes before to move by one; undefined when it is already the first or the last. */
export function stepOf<Id extends string>(items: readonly Item<Id>[], id: Id, step: Step): Id | null | undefined {
  const other = items[items.findIndex((item) => item.id === id) + (step === 'up' ? -1 : 1)];
  if (!items.some((item) => item.id === id) || !other) return undefined;
  return step === 'up' ? other.id : afterOf(items, other.id);
}
