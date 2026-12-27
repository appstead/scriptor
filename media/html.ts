// What every part of the page builds its HTML with. Everything that comes from the user goes through `esc`.

export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ICONS = {
  /** The S of the logo; its lower part is the prompt of a terminal. */
  logo: '<path d="M17.8 4 9 7.7"/><path class="prompt" d="m6.4 8.6 11.4 5.5L6.4 19.5"/>',
  play: '<path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.6-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z" fill="currentColor" stroke="none"/>',
  enter: '<path d="M19 5v6a3 3 0 0 1-3 3H5"/><path d="m9 10-4 4 4 4"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.5" fill="currentColor" stroke="none"/>',
  restart: '<path d="M19 12a7 7 0 1 1-2.2-5.1L19 9"/><path d="M19 4.5V9h-4.5"/>',
  terminal: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="m7.5 9.5 3 2.5-3 2.5M13 15h3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  import: '<path d="M12 4v10M8 10.5l4 4 4-4M5 19h14"/>',
  args: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.4"/><circle cx="8" cy="16" r="2.4"/>',
  more: '<g fill="currentColor"><circle cx="6" cy="12" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="18" cy="12" r="1.1"/></g>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  cross: '<path d="M7 7l10 10M17 7 7 17"/>',
  star: '<path d="m12 4 2.5 5 5.5.8-4 3.9.95 5.5L12 16.6l-4.95 2.6.95-5.5-4-3.9 5.5-.8Z"/>',
  starred: '<path d="m12 4 2.5 5 5.5.8-4 3.9.95 5.5L12 16.6l-4.95 2.6.95-5.5-4-3.9 5.5-.8Z" fill="currentColor"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M10.3 10h.01M13.7 10h.01M17 10h.01M8.5 14.2h7"/>',
  shield: '<path d="M12 3.8 5.2 6.3v5c0 4.2 2.8 7.3 6.8 8.9 4-1.6 6.8-4.7 6.8-8.9v-5Z"/><path d="M12 9v3.4M12 15.4h.01"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5A1.5 1.5 0 0 0 14 4H6a2 2 0 0 0-2 2v8a1.5 1.5 0 0 0 1.5 1.5"/>',
  up: '<path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5"/>',
  down: '<path d="M12 5v13.5M6.5 13l5.5 5.5 5.5-5.5"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  file: '<path d="M14 3H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  pencil: '<path d="M5 19l1-4L16.5 4.5a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L9 18Z"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 18.5c.4-3 2.6-4.8 5.5-4.8s5.1 1.8 5.5 4.8M15.5 5.8a3 3 0 0 1 0 5.4M17.3 14.2c1.8.7 2.9 2.2 3.2 4.3"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>',
  alert: '<path d="M12 9v4M12 16.5h.01"/><circle cx="12" cy="12.5" r="8.5"/>',
} as const;
export type IconName = keyof typeof ICONS;

export const icon = (name: IconName): string => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/** A raised button: `loud` is the one main action of the screen. */
export const button = (opts: { action: string; label: string; icon: IconName; id?: string; loud?: boolean; title?: string }): string => {
  const { action, label, id, loud = false, title } = opts;
  const text = `<span class="label">${label}</span>`;
  return `<button class="btn${loud ? ' loud' : ''}" data-action="${action}"${id === undefined ? '' : ` data-id="${esc(id)}"`}${title ? ` title="${esc(title)}"` : ''} aria-label="${label}">${
    loud ? text + icon(opts.icon) : icon(opts.icon) + text
  }</button>`;
};

export const iconButton = (action: string, id: string, name: IconName, label: string): string =>
  `<button class="icon-btn" data-action="${action}" data-id="${esc(id)}" title="${label}" aria-label="${label}">${icon(name)}</button>`;

export const basename = (p: string): string => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';

/** How long it has been, as on a stopwatch: `2:14`, `1:02:14`. */
export function lasted(since: number): string {
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  const two = (n: number): string => String(n).padStart(2, '0');
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:${two(m)}` : m}:${two(s % 60)}`;
}

export function ago(ms: number): string {
  if (!ms) return 'Never run';
  const s = (Date.now() - ms) / 1000;
  if (s < 45) return 'Just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)} d ago`;
  return new Date(ms).toLocaleDateString();
}
