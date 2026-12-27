# scriptor

Scriptor: a VS Code extension that keeps scripts (`.sh`, `.js`, `.py` and more) and commands (`npm run dev` in a folder) in one place, in groups, and runs each one in a terminal with a click. One package, no runtime dependencies; a tree in the activity bar and a dashboard webview. What the user sees is described in `README.md`: keep it in step with the commands in `package.json` and the table of file types in `src/core/command.ts`.

It moved here from the `github.com/yurii-bondar/vs-code-extensions` monorepo with its history and release tags.

| Path | What |
|---|---|
| `extension.ts` | only wires `activate()`: commands, the tree view, the quick picks, disposables |
| `src/state.ts` | `State`: where things are saved; `globalState` in a local window, a file (`FileState`) in a remote one |
| `src/remote.ts` | whether the window is on another machine, and the name of the project without what VS Code adds to it there |
| `src/store.ts` | `Store`: the library in the `State`, and the event that it changed |
| `src/shared.ts` | `Shared`: the scripts the open folders share in `.vscode/scriptor.json`, and what is personal about them in the `State` |
| `src/catalog.ts` | `Catalog`: the library and the shared scripts together; what is shown and run comes from here |
| `src/runs.ts` | `Runs`: the runs of this window and their terminals; starts, stops and restarts them |
| `src/scope.ts` | `Scope`: whether this window shows only the scripts of its project; kept in `workspaceState` |
| `src/actions.ts` | `Actions`: run, open, reveal, remove, pick a file; the tree, the commands and the dashboard all go through it |
| `src/argsPicker.ts` | the quick pick that asks for the arguments of a run |
| `src/discover.ts` | finds and reads the files scripts are imported from |
| `src/importer.ts` | the quick picks of an import |
| `src/inputs.ts` | what fills the placeholders: values asked for, paths of the editor |
| `src/disk.ts` | what a script needs on disk, and whether it is there |
| `src/tree.ts` | `ScriptTree`: the *Scripts* view |
| `src/treeDrop.ts` | `TreeDrop`: what is dragged in the *Scripts* view, and the files dropped on it |
| `src/panel.ts` | `DashboardPanel`: the one dashboard of the window, its HTML and CSP, and the handler of its messages |
| `src/protocol.ts` | what the dashboard and the host send each other, and `parseClientMessage` |
| `src/core/` | pure logic with no `vscode` import: `types.ts`, `library.ts` (parsing, validation, edits), `command.ts` (file types, quoting, the line that is typed), `args.ts` (the arguments a run is offered), `placeholders.ts` (`${input:…}` and `${vscode:…}` in a line), `runLine.ts` (what a line typed into the run bar means), `runs.ts` (the states of a run), `turns.ts` (when the next script of a group gets its turn, and what is said when it does not), `project.ts` (whether a script is of the open project), `scope.ts` (what is shown of the library), `shared.ts` (parsing the shared file, what the user has agreed to), `order.ts` (where an item goes when it is moved), `raw.ts` (the first look at untyped data), `discover.ts` (what a `package.json`, a `Makefile` or a file offers to run), `pick.ts` (the order of the quick pick), `keybinding.ts` (the entry of `keybindings.json` for a script), `confirm.ts` (what is asked before a run) |
| `media/app.ts` | the dashboard page: its state, the events, the messages |
| `media/keys.ts`, `media/start.ts`, `media/runBar.ts`, `media/dialogs.ts`, `media/html.ts` | its HTML: the board of keys and the menu, what is there without any keys, the run bar, the dialogs, what they share |
| `media/app.css`, `media/fonts/` | its look, and the Onest font (OFL) |
| `media/scriptor.schema.json` | the schema of `.vscode/scriptor.json`: keep it in step with `parseShared` |
| `media/tree/` | the icons of the *Scripts* view, one for each hue |
| `media/icon.svg`, `media/icon.png`, `media/tab.svg`, `media/activity.svg` | the logo, an S made of `<` and `>`: the source, the icon in the Marketplace made from it (256 px), the tab, the activity bar; the first screen has it as `logo` in `media/html.ts`. Change them together |
| `docs/images/` | the pictures of the README, taken in a real VS Code with made-up scripts, but for the rendered `banner.png` and `social.png` (the social preview of the repository, uploaded by hand in its settings); not in the `.vsix`, the Marketplace loads them from `main` on GitHub |
| `test/` | `node --test` on `src/core/` and `src/protocol.ts` |
| `scripts/release.mjs` | builds, versions and tags a release (`rules/git.md`) |

**How a script is run.** `buildCommand` makes the line, and `Actions.start` has `Runs` type it into a terminal, a new one unless `scriptor.terminal` says `reuse`: a run is what the user would have typed, never a child process of the extension. A command goes in exactly as written, and the arguments of the run (the script's own, those asked for by `runWithArgs`, or those typed into the run bar) go after it, unquoted. Only the placeholders of `placeholders.ts` are replaced; they all have a prefix, because `${file}` belongs to the shell. For a file only its path is quoted, for the terminal's shell (`shellKind`: posix, PowerShell, cmd); the interpreter and arguments are the user's own text and are left alone. A script with `confirm` is asked about in `Actions.prepare`, the one way to a new terminal, after its line is complete and before any terminal opens; `restart` asks before it stops. A new way to run a script has to go through `prepare`. A new file type is one row in `KINDS`, one in the README table, its extension in the Explorer menus of `package.json` (a test compares them) and a test.

**How a run goes** is what the shell integration of VS Code tells about its terminal (`onDidStart…`/`onDidEndTerminalShellExecution`), and `nextState` makes a state of it. Without shell integration the state is `silent`: do not guess. A group with `order: 'sequence'` runs by `Runs.startInTurn`: the next script starts only after code 0, and everything else, a silent shell too, ends the queue. Runs and queues live in memory only, and so does what *Run Last Script* repeats: the answers in it may be secrets. The dashboard gets them in a message of its own (`runs`), because `state` checks the disk. A terminal is used again, by a restart or a new run, only when the shell has said that nothing runs in it (`isFree`), and after a `cd` when it is in another folder; the shell tells its folder only with the next prompt, hence `PROMPT_MS`. Stop is Ctrl+C; Scriptor closes a terminal only when the user agrees to it.

**A remote window** (SSH, WSL, a container) has the extension on the remote machine (`extensionKind: ["workspace"]`): there `process.platform`, the home folder, the files and `file:` addresses are those of the terminals. Its `globalState` would still be the one of the user's computer, for all machines together, hence `FileState`, a file in the `globalStorageUri` of that machine. `update` reads it again before every change, and refuses to write over one it cannot read.

**What is in sight.** `Scope` narrows the view, the dashboard and what is done to a group: nothing that is hidden is run or stopped with its group. The library itself and the quick picks of single scripts stay whole. All is shown until the user chooses.

**The library** is one value in the `State` under `scriptor.library`, and it is not synced: paths belong to the machine. Libraries saved by older versions must keep loading: a new field gets a default in `parseLibrary`, as `type` did. Every window has its own `Store`: `update` starts from what is saved, not from the copy in memory, so one window does not undo the edits of another, and `refresh` takes those edits over when the window gets the focus.

**Shared scripts** come from a file anyone could have written. `parseShared` takes only paths inside of the project and text without characters that hide something, and leaves out the rest. They are read only in a trusted folder, and `prepare` asks before a script is run for the first time and when `contentOf` it has changed: whatever new field decides what is run belongs in `contentOf`. Their ids begin with `shared:` and the folder, so `isShared` tells them everywhere. They are run and marked (`Catalog.mark`) like any other, but `Store` does not have them: an edit of the library cannot touch them. What was personal about a script stays when it is gone, because another branch may bring it back.

**Favorites** are a mark on a script, not a group: it is shown on top and in its group as well, so what is done to a group still takes in all of it. On the page one script can then have two keys, with the same digit; in the tree the two nodes have different ids.

**The order** is the place in the arrays of the library, with no field of its own. What is moved goes before the id of another, or to the end (`null`); the ids come from what is in sight, so a move goes past what `Scope` hides. The page does not redraw the board while something is dragged: the browser would lose it.

**The first scripts.** A board with nothing on it asks the host to `look`, once, and gets what the project has to run (`found`). That is the only search nobody asked for: not at activation, not in a folder that is not trusted, and it adds nothing by itself.

**The dashboard** builds HTML from strings: everything that comes from the user goes through `esc()`. The CSP allows only `media/app.css`, the fonts next to it and the script with the nonce: no inline styles or handlers. The page is made of ES modules without a bundler: it can import from `src/core/` only what has no imports of its own at run time (`args.ts`, `order.ts`, `placeholders.ts`, `runLine.ts`, `scope.ts`, `types.ts`), and with the `.js` extension.

**The look.** A script is a key, and its edge has the colour of the group; yellow is only for the one main action of a screen, and for the line under the chosen tab. Surfaces and text come from the theme of VS Code. The hues are in `media/app.css` and, for the view, in `media/tree/`: change both. In high contrast themes what is chosen has a line around it and text has a contrast of 7:1 (4.5:1 in the others): check a new colour in all four. Files on disk are never changed or deleted, but for `.vscode/scriptor.json` when the user shares a script (`addToShared` keeps all that is in it); removing a script only takes it out of the library, so it is not asked about: `undoRemoval` brings it back, on the page or from the notification.

## Build

Node 22.14 or newer. `npm ci`, then `npm run build | typecheck | lint | test`. TypeScript is strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), compiled by `tsc` to `dist/` (git-ignored, `main` is `./dist/extension.js`) in two passes: `tsconfig.json` for the host and tests, `tsconfig.webview.json` for the dashboard (`dist/webview/media/app.js`). `npm test` builds, then runs `node --test dist/test/*.test.js`. F5 runs the extension in a development window (build first).

A new file in the root ends up in the `.vsix` unless `.vscodeignore` lists it.

## Rules and skills

| File | Covers |
|---|---|
| `.claude/rules/git.md` | commit format, GitHub account, semantic-release behaviour (no manual version/CHANGELOG edits), no AI attribution |
| `.claude/rules/typescript.md` | strict tsconfig, no `any`, the boundaries of this repo, branded IDs |
| `.claude/rules/principles.md` | SOLID/KISS/DRY/YAGNI applied to the extension: thin `extension.ts`, edges as arguments, disposables |
| `.claude/skills/ts-performance` | extension-host hot paths: cheap activation, no `*Sync` in the host, library updates, dashboard messaging |

`principles.md` and `typescript.md` apply to every `.ts`. `ts-performance` is loaded only for the hot paths listed in its description, and readability wins elsewhere.

The only git hook is husky's `commit-msg` (`.husky/commit-msg`), which strips AI-attribution trailers from commit messages. `npm install` activates it through the `prepare` script, so run it once after cloning. CI (`ci.yml`) checks every pull request to `main`, on Linux and Windows, and its title. It does not see what is pushed to `main` directly: run the checks locally before that. Releases (`release.yml`) are paused (`workflow_dispatch` only).

## Writing code

Hold every change to `typescript.md` and `principles.md`:
- Match the surrounding style (naming, comment density).
- Data from outside arrives as `unknown` and is narrowed once, at the boundary: the saved library, dashboard messages. Downstream code sees one shape.
- Dashboard messages are typed in `src/protocol.ts`: a `ClientMessage` / `HostMessage` union, `parseClientMessage` on the host side, an exhaustive `switch` with a `never` default on both sides.
- Functions with 3+ positional parameters take an options object.
- Pure logic goes in `src/core/` and does not import `vscode`, so it is tested with `node --test` against the build. Edges (platform, shell, home folder, time, new ids) come in as arguments. Keep `extension.ts` thin.
- No `*Sync` I/O in the extension host (`ts-performance`).
- Add a test in `test/` for logic changes.
- Delete dead code. No flags or parameters "for the future".
