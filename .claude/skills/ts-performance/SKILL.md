---
name: ts-performance
description: Use when writing or reviewing performance-sensitive TypeScript/Node.js code in this VS Code extension — activation, what runs on every change of the library (saving, the tree refresh, the state sent to the dashboard), checking files on disk, running a group, dashboard messaging and rendering. For always-on type-safety rules (any/unknown, strict tsconfig, never-exhaustiveness), see `.claude/rules/typescript.md` — not repeated here.
---

# TypeScript Performance — VS Code Extension Hot-Paths

An extension runs inside the **extension host**, a Node process shared with every other extension in the window. A slow or blocking extension freezes the whole window, not one request. The bottlenecks here are:

- **Activation** — `activate()` reads the library and registers the commands and the tree (`extension.ts`)
- **A change of the library** — every `Store.update` rebuilds the tree and, with the dashboard open, checks every script on disk and sends the whole state (`src/store.ts`, `src/tree.ts`, `sendState` in `src/panel.ts`). A run is a change too: it stamps `lastRunAt`
- **The dashboard** — each `state` message redraws the board (`renderBoard` in `media/app.ts`), and each keystroke in the run bar its suggestions (`renderBar`)

Apply the patterns below only in these contexts. For ordinary command handlers and form code, readability trumps micro-optimisation. Measure before optimising.

---

## Keep Activation Cheap

`activate()` creates the store and the tree, registers commands, then returns. No checks of files on disk, no process spawns, no network.

- `package.json` declares no `activationEvents`: VS Code starts the extension when its view is shown or one of its commands is run. Do not add `onStartupFinished` or `*`.
- Whether a script is still on disk is checked when it is run or shown in the dashboard or the view, not at startup.
- `require()` a heavy module lazily inside the handler that needs it.

---

## Never Block the Extension Host

No `*Sync` I/O or `spawnSync` / `execFileSync` anywhere in the extension: every path is a command, a message or a tree refresh.

```typescript
// bad — blocks every extension in the window, for seconds on a dead network mount
const missing = !fs.existsSync(locationOf(script));

// good
const missing = !(await exists(locationOf(script)));
```

Scripts are not child processes of the extension. They are typed into a VS Code terminal (`createTerminal` + `sendText`), so their output and lifetime never pass through the host. Keep it that way.

`getChildren` and `getTreeItem` stay synchronous and work from the library in memory: no disk access per row.

---

## Check Scripts in Parallel

The state is as slow as its slowest path, not as the sum of them: check paths with `Promise.all`, never `await` in a loop. A path that cannot be read makes its own script `missing`, not the whole dashboard fail.

Running a group is the exception: its terminals open one after another, in the order of the group.

---

## One Change, One Update

Each `Store.update` writes the library and redraws everything that shows it. Put all of a change into one update.

```typescript
// bad — a write, a tree refresh and a full state per script
for (const id of started) await store.update((lib) => markRun(lib, [id], Date.now()));

// good
await store.update((lib) => markRun(lib, started, Date.now()));
```

Functions in `src/core/library.ts` return a new library and share the scripts and groups that did not change; no `structuredClone`.

---

## Dashboard Messaging

- The full state is sent on every change. With tens to hundreds of scripts, a few hundred bytes each, that is simpler than deltas and fast enough. Never put the contents of a file or the output of a run in it: send a path or an id.
- `retainContextWhenHidden` keeps the page alive in a hidden tab, so it gets every `state` as well. Do not add timers or polling to the page.
- Messages are a discriminated union (see `typescript.md`), so a new message cannot be forgotten in the handler.
- The board is redrawn with one `innerHTML` assignment, not key by key. Listeners are delegated from `document`: do not attach one per key.

---

## Timers and Watchers

There are none, and nothing needs one today. If a `FileSystemWatcher` is ever added (to mark scripts as missing live), coalesce its events with a trailing debounce (100–300 ms) and dispose it with the panel.

---

## Not Relevant Here

These patterns do not pay off at this scale; do not add them:

- Streaming file reads — Scriptor never reads the scripts, it only checks that they exist
- `Map` indexes over the library, caches, hidden-class tuning, classic loops instead of `.map()`/`.filter()` — the lists are tens to hundreds of rows
- Compiled validation schemas — a hand-written guard at the boundary is enough
