# Scriptor

![Scriptor: your scripts and commands, one click away](docs/images/banner.png)

Stop looking for that one script, and for the flags it needs. Scriptor keeps your scripts and commands in one place, in groups, and runs each one in a terminal with a click, the same as if you had typed it yourself.

![Scriptor finds the scripts of a project, runs dev with a click and deploy with the arguments typed after its name, and keeps deploy on top as a favorite](docs/images/demo.gif)

- **Any script or command**: `.sh`, `.js`, `.ts`, `.py`, `.ps1` and more, or a line like `npm run dev` in a project folder.
- **Any arguments**: run with the default ones, others or none. The last ones you used are a keystroke away.
- **Asks before it runs**: `deploy.py --env ${input:env|dev|staging|prod}` offers the list first.
- **Ready in a minute**: import from `package.json`, a `Makefile` or a folder, or right-click a file in the Explorer.
- **Yours**: a run is a plain line in your own terminal and shell. Your files are never changed, except for the one [you share scripts in](#scripts-of-the-project), and nothing is sent anywhere.

It needs VS Code 1.93 or newer.

![The dashboard: the favorites on top, a group that runs one after another, one script that has failed, and the scripts shared with the project](docs/images/dashboard.png)

## Using it

- **Open Scriptor**: the activity-bar icon, or the *Scriptor: Open Scriptor* command. Every script is a key: press it, and it runs. The edge of a key has the color of its group, and a group folds when you press its name. The first nine scripts in sight have a digit: `1`–`9` press them.
- **Favorites**: the star next to the name of a script, or *Add to Favorites* on a right-click, puts it on top, on the dashboard and in the sidebar. It stays in its group too, and *Run Script…* offers it first.
- **Run bar**: `/` takes you there. Type a name, then any arguments, and press Enter: `deploy --env staging`. A part of a name, of a path or of a description finds the script too, and the exact line is shown before it goes to the terminal. A mistyped name is only corrected, never run.
- **One project or all**: with a folder open, the tabs above the keys choose between the scripts of this project and all of them; the funnel on top of the *Scripts* view does the same. A script is of the project when its file, or the folder it runs in, is inside the open folder. Each project remembers its choice, and shows everything until you make one. *Run all* and *Stop* of a group are only for what is in sight.
- **Add**: paste the path of a script file (`~` works, or pick it with *Browse*), or type any command line (`npm run dev`, `make test`, `docker compose up -d`). Scriptor sees which one it is and says so; the link next to it changes that. A command also needs the folder it runs in. The name is optional: it defaults to the file name or the command.

  *Default arguments* are added to every plain run. Choose a group if you want one, or make a new one right there.

  ![The dialog of a new script: a path, a name, arguments, a group, and whether to ask before running](docs/images/add.png)
- **From the Explorer**: right-click a script file, or its editor tab, and choose *Add to Scriptor* or *Run in Scriptor*. The second runs the file without adding it; a file you have already added runs with its own interpreter and arguments. Several selected files work too.
- **First time in a project**: when Scriptor has nothing to show, it looks for scripts in the open project and offers what it finds, with the usual ones (`dev`, `build`, `test` and the like) already ticked. *Add* puts them into a group with the name of the project. It only looks in a folder you trust, and runs nothing.
- **Import**: *Import from Project…* finds what the open project has to run: the scripts of every `package.json` (with npm, pnpm, yarn or bun, by the lock file), the targets of a `Makefile`, and the script files in `scripts`, `script`, `bin` and `tools`. Tick what you want and choose a group. *Import from Folder…* does the same for any one folder, e.g. `~/bin`; it is on the right-click menu of folders too.
- **New group**: a name and a color. *Run all* on a group opens every script of it, each in its own terminal. *Remove group* is in its dialog.
- **One after another**: tick *Run one after another* in the dialog of a group whose scripts are steps, such as `install`, `build`, `deploy`. *Run in order* then asks for everything first, and starts each script only when the one before has ended with code 0. If one fails, or you stop it, the rest does not run, and a message says so. A script that does not end by itself, such as a dev server, keeps the rest waiting: put it last, or into a group of its own. This needs shell integration, too: without it Scriptor cannot see when a script ends, so after half a minute it gives up on the rest and tells you.
- **Run**: opens a terminal named after the script, in the script's folder (or the command's folder), and types the command. Each run is a new terminal, so a running server is never interrupted.
- **Fewer terminals**: set `scriptor.terminal` to `reuse`, and a script runs again in the terminal it had. Only when that is free: if the script is still running, or you have started something else there, it gets a new one. If the folder has changed there, `cd` takes it back first. This needs shell integration, too; without it every run opens a new terminal.
- **Ask before running**: tick it in the dialog of a script that deletes data or goes to production. Every run of it, and *Restart*, then shows the whole line first, with all the values in it, and waits for your *Run*. *Run all* asks once and names the scripts it is about; *Cancel* starts none of the group. Such a script has a shield next to its name.
- **While it runs** the key stays down, lit, with the time it has been running. Press it to see its terminal. *Stop* presses Ctrl+C there; if the script is still running after 5 seconds, Scriptor offers to close the terminal. *Restart*, under **…**, stops it and types the same line again in the same terminal. A group with something running has *Stop* too, and *Run the rest* leaves alone what already runs.
- **When it ends** the key says how: a check mark, or the exit code. Scriptor learns this from the [shell integration](https://code.visualstudio.com/docs/terminal/shell-integration) of VS Code (bash, zsh, fish, PowerShell). In a shell without it, such as Command Prompt, a script runs as well, but its key shows only when.
- **Run with Arguments…**: asks what to add to the line for this run only. Type them, or leave the field empty and pick from the list: the last 10 you used with this script, the default ones, or *No arguments*. The pencil puts a line into the field to change it first, the cross removes it from the history. On the dashboard the button with the sliders opens the same list under the run bar; elsewhere it is in the sidebar's right-click menu and in the Command Palette. `npm run` passes on only what comes after `--` (`-- --port 3000`).

  ![The arguments of a script in the run bar: the default ones, the last used ones, or none](docs/images/arguments.png)
- **Shared with the team**: scripts in `.vscode/scriptor.json` of a project are there for everyone who opens it, in a section of their own: see [Scripts of the project](#scripts-of-the-project).
- **Your order**: drag a script to another place or into another group, and a group by its name, on the dashboard or in the sidebar. Without a mouse: *Move up* and *Move down* under **…**, the arrows next to the name of a group, or `Alt+↑` and `Alt+↓` on the key that has the focus. The favorites follow the order of the groups.
- **Files from the Explorer** can be dragged into the *Scripts* view, onto the group they should go to.
- **Everything else about a script** is under **…** on its key, or a right-click: edit, duplicate, open the file, show it in its folder, copy its keybinding, share it with the project, remove. *Duplicate* puts a copy right after the script and opens it to be changed.
- **Sidebar**: the *Scripts* view lists the same scripts with an inline ▶, or restart and stop for one that runs, and says which ones failed. Right-click to run with arguments, show the terminal, edit, duplicate, open the file, reveal, remove.
- **Keys of your own**: Scriptor takes none by itself. *Copy Keybinding* of a script copies an entry for `keybindings.json` that runs it: paste it there and fill in `key`, e.g. `ctrl+alt+d`. For the commands, such as *Run Last Script* or *Run Script…*, use *Preferences: Open Keyboard Shortcuts*.
- **Run Last Script** in the Command Palette runs the last one again, with the same arguments and the same answers to what it asked. It is about this window, and forgets when the window closes; then it offers the list below.
- **Run Script…** in the Command Palette runs any script from a quick pick: the favorites first, then the last five you ran, then the others.

Scriptor also works in a folder you have not trusted (Restricted Mode), only importing from it and the scripts it shares are off: VS Code asks whether you trust the folder before it opens a terminal there.

Removing a script or a group only removes it from Scriptor; files are never touched. Nothing is asked first: *Undo* puts it back in its place. A script whose file or working directory is gone, or a command whose folder is gone, is marked *not found*, and *Find file* on its key points it to the new place.

## How a script is run

A command is typed into the terminal exactly as you wrote it, in its folder, followed by its arguments. For a script file, the interpreter comes from the file extension:

| Extension | Command |
|---|---|
| `.sh` `.bash` / `.zsh` | `bash` / `zsh` |
| `.js` `.mjs` `.cjs` | `node` |
| `.ts` | `npx tsx` |
| `.py` | `python3` (`python` on Windows) |
| `.rb` `.php` `.pl` `.lua` `.go` | `ruby` `php` `perl` `lua` `go run` |
| `.ps1` | `pwsh -File` (`powershell` on Windows) |
| `.bat` `.cmd` and anything else | the file itself (needs a shebang and the executable bit on macOS and Linux) |

In its dialog a script can have its own interpreter (e.g. `/venv/bin/python -u`; quote it yourself if its path has spaces) and working directory. Arguments are typed exactly as you wrote them. The path is quoted for your terminal's shell (bash/zsh, PowerShell, cmd).

The arguments history is stored as plain text with the scripts, so keep passwords and tokens out of arguments: pass them in environment variables. *Scriptor: Clear Arguments History…* empties it.

### Values asked for before a run

A command or arguments can hold values that Scriptor fills in just before the run, e.g. `--env ${input:env|dev|staging|prod}`:

| Written | What happens |
|---|---|
| `${input:env}` | asks for a value named *env* |
| `${input:port=3000}` | asks, starting from `3000` |
| `${input:env\|dev\|staging\|prod}` | offers a list to pick from; a short one is on the key, one press for each value |
| `${vscode:file}` | the path of the file in the active editor |
| `${vscode:workspaceFolder}` | the path of the open project |

A name used twice is asked for once. What you enter goes into the line as it is, so quote it yourself if it may have spaces: `"${input:message}"`. The two paths come already quoted for your shell: write them without quotes. Anything else, like `${HOME}` or `${file}`, is left to the shell. *Run all* asks for everything before it opens the first terminal, and Esc runs nothing.

## Scripts of the project

A project can bring its scripts along: put them into `.vscode/scriptor.json` and commit it. Everyone who opens the project in VS Code with Scriptor has them under *Shared*, in the sidebar and on the dashboard, next to their own.

```json
{
  "version": 1,
  "groups": [{ "id": "dev", "name": "Dev", "hue": "green" }],
  "scripts": [
    { "id": "api", "type": "command", "name": "API", "command": "npm run dev", "cwd": "api", "groupId": "dev" },
    { "id": "seed", "type": "file", "path": "scripts/seed.py", "args": "--env ${input:env|dev|staging}" }
  ]
}
```

- Paths are relative to the root of the project and stay inside of it. A command without `cwd` runs in the root.
- An entry can also have `description`, `confirm`, and, for a file, `interpreter`; a group can have `"order": "sequence"`. VS Code completes and checks the file as you type.
- The scripts are changed in the file, not on the dashboard. Saving it is enough, and so is a `git pull`.
- To move a script of yours there, right-click it and choose *Share with Project*, or *Share with the project* under **…** on its key. Its group goes with it, and its paths become relative. A key you gave it in `keybindings.json` needs the new entry: *Copy Keybinding* again.
- Look the file over before you commit it: a line can hold a path of your own machine, or a password.
- What is yours stays yours: favorites, the arguments history and the last runs are not written to the file.
- An entry that cannot be used is left out, and *Shared* says so.

**It asks before the first run.** The file may come from someone else, so nothing in it runs by itself, and it is read only in a folder you trust. The first time you run a shared script, Scriptor shows the whole line and waits for your *Run*. It asks again when its line or its folder changes. It does not look into the script file that the line runs: that one can change without a question, the same as with `npm run`.

To suggest Scriptor to everyone who opens the project, add it to `.vscode/extensions.json`: `{ "recommendations": ["bondevn.scriptor"] }`.

## SSH, WSL and containers

In a remote window Scriptor runs on the remote machine, where the files and the terminals are. Install it there once: VS Code offers *Install in SSH: …* (or *in WSL*, *in Container*) next to Scriptor in the *Extensions* view. For a dev container, put it into `devcontainer.json`:

```json
{ "customizations": { "vscode": { "extensions": ["bondevn.scriptor"] } } }
```

Every machine has scripts of its own: those of your computer are not shown in a remote window, and the other way round. In a container they can be gone after a rebuild, so share what a project needs in its `.vscode/scriptor.json`. *Reveal in File Manager* is only there in a local window.

## Where it is kept

Your own scripts and groups are stored in VS Code's global state on your computer, and for a remote window in a file on that machine. They are not synced, because the paths are machine-specific.
