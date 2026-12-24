// What the board shows when it has no keys: the scripts found in the open project, or the ways to add one.
import type { Hue } from '../src/core/types.js';
import type { KindView, OfferView } from '../src/protocol.js';
import { basename, button, esc, icon } from './html.js';
import { hueClass } from './keys.js';

/** How many are shown before the user asks for the rest. */
const FIRST = 12;

export interface StartOptions {
  /** The open project, or null. */
  project: string | null;
  /** What was found in it; null when it is not trusted, so nobody looked. */
  found: readonly OfferView[] | 'looking' | null;
  /** The ones to add, by their place in `found`. */
  ticked: ReadonlySet<number>;
  /** Show every one that was found. */
  whole: boolean;
  /** The colour of the group they go to. */
  hue: Hue;
  kinds: Readonly<Record<string, KindView>>;
  /** Other projects have scripts, and this one does not. */
  others: boolean;
}

const ART = `<div class="art" aria-hidden="true"><span>dev</span><span>${icon('play')}</span><span>test</span></div>`;
const folder = button({ action: 'import-folder', label: 'Another folder', icon: 'folder', title: 'Look for scripts in a folder you choose' });
const byHand = (loud: boolean): string => button({ action: 'add-script', label: loud ? 'Add script' : 'Add by hand', icon: 'plus', loud });

const page = (opts: { others: boolean; title: string; text: string; body: string }): string =>
  `<div class="empty">${opts.others ? '' : ART}<h2>${opts.title}</h2><p>${opts.text}</p>${opts.body}</div>`;

function offerHtml({ draft, source }: OfferView, options: { i: number; ticked: boolean; kinds: StartOptions['kinds'] }): string {
  const { i, ticked, kinds } = options;
  const file = basename(draft.path);
  const line = draft.type === 'file' ? [kinds[/\.(\w+)$/.exec(file)?.[1]?.toLowerCase() ?? '']?.runs, file].filter(Boolean).join(' ') : draft.command;
  const name = draft.name || (draft.type === 'file' ? file : draft.command);
  return `<button class="pick" role="checkbox" aria-checked="${ticked}" data-action="tick" data-id="${i}" title="${esc([name, draft.description, draft.path || draft.cwd].filter(Boolean).join('\n'))}">
  <span class="face"><b>${esc(name)}</b><code>${esc(line)}</code><small>${esc(source)}</small></span><span class="tick">${icon('check')}</span>
</button>`;
}

function foundHtml({ project, found, ticked, whole, hue, kinds, others }: Omit<StartOptions, 'project' | 'found'> & { project: string; found: readonly OfferView[] }): string {
  const inSight = whole ? found : found.slice(0, FIRST);
  const rest = found.length - inSight.length;
  const add = ticked.size ? `Add ${ticked.size} script${ticked.size === 1 ? '' : 's'}` : 'Add scripts';
  return page({
    others,
    title: `Found ${found.length} script${found.length === 1 ? '' : 's'} in ${esc(project)}`,
    text: 'Pick the ones you run often. You can change everything later.',
    body: `<div class="picks ${hueClass(hue)}">${inSight.map((offer, i) => offerHtml(offer, { i, ticked: ticked.has(i), kinds })).join('')}</div>
  ${rest ? `<button class="quiet" data-action="show-found">${icon('chevron')}Show ${rest} more</button>` : ''}
  <button class="btn loud add-found" data-action="add-found"${ticked.size ? '' : ' disabled'}>${add}${icon('plus')}</button>
  <p>Not what you need?</p>
  <div class="empty-actions">${folder}${byHand(false)}</div>`,
  });
}

export function startHtml(options: StartOptions): string {
  const { project, found, others } = options;
  const group = button({ action: 'add-group', label: 'New group', icon: 'folder' });
  const ways = 'Add a script file or a command like <code>npm run dev</code>, and run it in a terminal as if you had typed it yourself.';
  if (project === null) {
    const from = button({ action: 'import-folder', label: 'Import from a folder', icon: 'import' });
    return page({ others, title: 'Your scripts, one press away', text: ways, body: `<div class="empty-actions">${byHand(true)}${from}${group}</div>` });
  }
  const name = esc(project);
  if (found === 'looking') return page({ others, title: `Looking for scripts in ${name}`, text: 'In every package.json and Makefile, and in the folders for scripts.', body: `<div class="empty-actions">${folder}${byHand(false)}</div>` });
  if (found?.length) return foundHtml({ ...options, project, found });
  return page({
    others,
    title: others ? `Nothing from ${name} yet` : 'Your scripts, one press away',
    text: `${found ? `Scriptor found nothing to run in ${name}.` : `Scriptor looks for scripts in ${name} once you trust it.`} ${ways}`,
    body: `<div class="empty-actions">${byHand(true)}${found ? folder : ''}${others ? '' : group}</div>`,
  });
}
