// The run bar: a name and any arguments, and what they can mean.
import { argsChoices } from '../src/core/args.js';
import { findPlaceholders, showPlaceholders } from '../src/core/placeholders.js';
import { closestTo, matchLine } from '../src/core/runLine.js';
import type { GroupView, ScriptView } from '../src/protocol.js';
import { esc, icon } from './html.js';
import { hueClass } from './keys.js';

/** How many scripts are offered at once. */
const MOST = 7;

export type BarRow =
  /** `args` null: the default ones. A `recent` row can be changed or forgotten. */
  | { kind: 'run'; script: ScriptView; args: string | null; recent: boolean }
  /** The name was probably mistyped: the row puts the right one into the bar, and runs nothing. */
  | { kind: 'fill'; script: ScriptView; args: string }
  /** Only other projects have such scripts: the row shows them, and runs nothing. */
  | { kind: 'widen'; count: number }
  | { kind: 'add'; line: string };

export interface BarOptions {
  scripts: readonly ScriptView[];
  /** The scripts of other projects, while only this one is shown. */
  hidden: readonly ScriptView[];
  typed: string;
  preferred: string | null;
}

export function barRows({ scripts, hidden, typed, preferred }: BarOptions): BarRow[] {
  if (!typed.trim()) return [];
  const matches = matchLine({ scripts, typed, preferred });
  const [lead, ...others] = matches.map(({ script, args }): BarRow & { kind: 'run' } => ({ kind: 'run', script, args: args || null, recent: false }));
  if (!lead) {
    const add: BarRow = { kind: 'add', line: typed.trim() };
    const count = matchLine({ scripts: hidden, typed, preferred }).length;
    if (count) return [{ kind: 'widen', count }, add];
    const closest = closestTo(scripts, typed) ?? closestTo(hidden, typed);
    return closest ? [{ kind: 'fill', ...closest }, add] : [add];
  }
  const { script } = lead;
  // Two scripts of the same name: whose arguments these are would not be clear.
  const named = matches.filter((m) => m.exact && !m.args).length === 1 || (matches[0]?.exact && script.id === preferred);
  const history =
    named && lead.args === null && !script.missing
      ? argsChoices({ script, typed: '' })
          .filter((c) => c.kind === 'recent' || (c.kind === 'none' && script.args))
          .map((c): BarRow => ({ kind: 'run', script, args: c.args, recent: c.kind === 'recent' }))
      : [];
  return [lead, ...history, ...others.slice(0, MOST - 1)];
}

function noteOf(row: BarRow & { kind: 'run' }, groups: readonly GroupView[]): string {
  if (row.script.missing) return 'Not found on disk';
  if (row.args && argsChoices({ script: row.script, typed: row.args })[0]?.keptByNpm) return 'npm keeps these to itself: put -- before them';
  if (row.args === null && row.script.args) return 'Default arguments';
  return groups.find((g) => g.id === row.script.groupId)?.name ?? (row.script.shared ? 'Shared' : '');
}

export interface BarViewOptions {
  rows: readonly BarRow[];
  /** The row Enter is for. */
  active: number;
  groups: readonly GroupView[];
  typed: string;
  /** The project, while only its scripts are shown; else null. */
  only: string | null;
}

export function suggestionsHtml({ rows, active, groups, typed, only }: BarViewOptions): string {
  const hue = (s: ScriptView): string => hueClass(groups.find((g) => g.id === s.groupId)?.hue);
  const option = (i: number, classes: string, body: string): string =>
    `<div class="row ${classes}${i === active ? ' active' : ''}" role="option" id="row-${i}" aria-selected="${i === active}" data-action="row" data-id="${i}">${body}${icon('enter')}</div>`;
  const named = (s: ScriptView, args: string): string => `<span class="mini"></span><b>${esc(s.name)}</b><code>${esc(showPlaceholders(args))}</code>`;
  const html = rows.map((row, i) => {
    if (row.kind === 'add') return option(i, 'h-none', `${icon('plus')}<span>Add it as a new command</span><code>${esc(row.line)}</code><i></i>`);
    if (row.kind === 'widen') return option(i, 'h-none', `${icon('search')}<span>Show ${row.count === 1 ? 'it' : `all ${row.count}`} under All projects</span><i></i>`);
    if (row.kind === 'fill') return option(i, hue(row.script), `${named(row.script, row.args)}<i>Fill in the name</i>`);
    const own = row.recent || row.args === '';
    if (!own) return option(i, hue(row.script), `${named(row.script, row.args ?? row.script.args)}<i>${esc(noteOf(row, groups))}</i>`);
    const tools = row.recent
      ? `<button class="icon-btn" tabindex="-1" data-action="edit-args" data-id="${i}" title="Change before running" aria-label="Change before running">${icon('pencil')}</button><button class="icon-btn" tabindex="-1" data-action="forget-args" data-id="${i}" title="Remove from the history" aria-label="Remove from the history">${icon('cross')}</button>`
      : '';
    return option(i, hue(row.script), `${icon(row.recent ? 'clock' : 'play')}${row.recent ? `<code>${esc(row.args ?? '')}</code>` : '<span>No arguments</span>'}<i></i>${tools}`);
  });
  const [first] = rows;
  const head =
    first?.kind === 'fill'
      ? `<p class="said">There is no script called ${esc(typed.trim().split(/\s+/).slice(0, first.script.name.split(/\s+/).length).join(' '))}. Did you mean this one?</p>`
      : first?.kind === 'widen' && only
        ? `<p class="said">Not in ${esc(only)}, but ${first.count === 1 ? 'another project has a script' : 'other projects have scripts'} like this.</p>`
        : first?.kind === 'add'
          ? '<p class="said">There is no script like this.</p>'
          : '';
  return `${head}<div id="rows" role="listbox" aria-label="Scripts">${html.join('')}</div>${previewHtml(rows[active])}`;
}

/** The line as the terminal gets it. */
function previewHtml(row: BarRow | undefined): string {
  if (row?.kind !== 'run' || row.script.missing) return '';
  const line = [row.script.line, row.args ?? row.script.args].filter(Boolean).join(' ');
  const names = findPlaceholders(line).inputs.map((input) => input.name);
  const asks = [names.length ? `for ${esc(names.join(', '))}` : '', row.script.confirm || row.script.news ? 'whether to run it' : ''].filter(Boolean);
  return `<div class="preview"><p>${asks.length ? `Asks ${asks.join(' and ')}, then types this into the terminal` : 'Goes into the terminal, exactly like this'}</p><code><span>$</span> ${esc(showPlaceholders(line))}</code></div>`;
}
