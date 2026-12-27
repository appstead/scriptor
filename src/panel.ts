import * as vscode from 'vscode';
import * as crypto from 'crypto';
import * as os from 'os';
import { KNOWN_EXTENSIONS, expandHome, kindOf } from './core/command';
import { usualFirst } from './core/discover';
import { saveGroup, saveScript, validateGroup, validateScript } from './core/library';
import { isShared } from './core/shared';
import type { GroupId, ScriptId } from './core/types';
import { parseClientMessage } from './protocol';
import type { ClientMessage, GroupView, HostMessage, KindView, ScriptView } from './protocol';
import type { Actions, Removal } from './actions';
import type { Catalog } from './catalog';
import { missingPath } from './disk';
import { isRemote } from './remote';
import type { Runs } from './runs';
import type { Scope } from './scope';
import type { Shared } from './shared';
import type { Store } from './store';

/** By extension: the dialog says what a typed path is, and what runs it. */
const KINDS: Readonly<Record<string, KindView>> = Object.fromEntries(
  KNOWN_EXTENSIONS.map((ext) => {
    const kind = kindOf(`x.${ext}`);
    return [ext, { label: kind.label, runs: kind.interpreter(process.platform) ?? '' }];
  })
);

interface DashboardOptions {
  context: vscode.ExtensionContext;
  store: Store;
  shared: Shared;
  catalog: Catalog;
  runs: Runs;
  scope: Scope;
  actions: Actions;
}

/** The Scriptor dashboard: one panel for the whole window. */
export class DashboardPanel {
  private static current: DashboardPanel | undefined;
  private ready = false;
  private queued: HostMessage[] = [];
  /** What was removed on the page and can be brought back, by its id. */
  private readonly removals = new Map<string, Removal>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly panel: vscode.WebviewPanel;
  private readonly store: Store;
  private readonly shared: Shared;
  private readonly catalog: Catalog;
  private readonly runs: Runs;
  private readonly scope: Scope;
  private readonly actions: Actions;

  /** Opens the dashboard, or brings it forward; `request` is shown once the page is up. */
  static show({ request, ...options }: DashboardOptions & { request?: HostMessage | undefined }): void {
    const open = DashboardPanel.current ?? (DashboardPanel.current = new DashboardPanel(options));
    open.panel.reveal(undefined, false);
    if (request) void open.ask(request);
  }

  private constructor({ context, store, shared, catalog, runs, scope, actions }: DashboardOptions) {
    this.store = store;
    this.shared = shared;
    this.catalog = catalog;
    this.runs = runs;
    this.scope = scope;
    this.actions = actions;
    const media = vscode.Uri.joinPath(context.extensionUri, 'media');
    const scripts = vscode.Uri.joinPath(context.extensionUri, 'dist', 'webview');
    this.panel = vscode.window.createWebviewPanel('scriptor.dashboard', 'Scriptor', vscode.ViewColumn.One, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [media, scripts],
    });
    this.panel.iconPath = vscode.Uri.joinPath(media, 'tab.svg');
    this.panel.webview.html = this.html(media, scripts);
    this.disposables.push(
      this.panel.onDidDispose(() => this.dispose()),
      this.panel.webview.onDidReceiveMessage((raw: unknown) => {
        const message = parseClientMessage(raw);
        if (message) void this.handle(message).catch((e: unknown) => this.toast('error', e instanceof Error ? e.message : String(e)));
      }),
      this.catalog.onDidChange(() => void this.sendState()),
      this.scope.onDidChange(() => void this.sendState()),
      this.runs.onDidChange(() => this.sendRuns()),
      vscode.workspace.onDidGrantWorkspaceTrust(() => void this.look())
    );
  }

  private post(message: HostMessage): void {
    if (this.ready) void this.panel.webview.postMessage(message);
    else this.queued.push(message);
  }

  /** Asks the page for something about the library, once the page has it as it is now. */
  private async ask(request: HostMessage): Promise<void> {
    await this.sendState();
    this.post(request);
  }

  private toast(kind: 'ok' | 'error', text: string): void {
    this.post({ type: 'toast', kind, text });
  }

  private removed(id: string, removal: Removal | undefined): void {
    if (!removal) return;
    this.removals.set(id, removal);
    this.post({ type: 'removed', id, text: removal.text });
  }

  private sendRuns(): void {
    // Nothing is lost before the page is up: it is sent all of them then.
    if (this.ready) this.post({ type: 'runs', runs: this.runs.allShown(), waiting: this.runs.allWaiting() });
  }

  private async look(): Promise<void> {
    const offers = await this.actions.look();
    this.post({ type: 'found', offers: offers && usualFirst(offers) });
  }

  private async sendState(): Promise<void> {
    const { groups, scripts } = this.catalog.get();
    const missing = await Promise.all(scripts.map(missingPath));
    const groupViews: GroupView[] = groups.map((g) => ({ id: g.id, name: g.name, hue: g.hue, order: g.order, shared: isShared(g.id) }));
    const scriptViews: ScriptView[] = scripts.map((s, i) => ({
      id: s.id,
      type: s.type,
      name: s.name,
      path: s.path,
      command: s.command,
      description: s.description,
      groupId: s.groupId,
      favorite: s.favorite,
      interpreter: s.interpreter,
      args: s.args,
      recentArgs: s.recentArgs,
      cwd: s.cwd,
      confirm: s.confirm,
      lastRunAt: s.lastRunAt,
      missing: missing[i] ?? null,
      line: this.actions.lineHead(s),
      here: this.scope.isOfProject(s),
      shared: isShared(s.id),
      news: this.shared.isNews(s),
    }));
    this.post({ type: 'state', groups: groupViews, scripts: scriptViews, kinds: KINDS, project: this.scope.project, scope: this.scope.name, problems: this.shared.problems, remote: isRemote() });
  }

  private async handle(message: ClientMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
        this.ready = true;
        this.sendRuns();
        await this.sendState();
        for (const m of this.queued.splice(0)) void this.panel.webview.postMessage(m);
        return;
      case 'scope':
        return this.scope.choose(message.scope);
      case 'run':
        return message.args === null ? this.actions.run([message.id as ScriptId]) : this.actions.runWith(message.id as ScriptId, message.args);
      case 'runChoice':
        return this.actions.runChoice(message.id as ScriptId, message);
      case 'forgetArgs':
        return this.actions.forgetArgs(message.id as ScriptId, message.args);
      case 'import':
        return this.actions.importProject();
      case 'importFolder':
        return this.actions.importFolder();
      case 'look':
        return this.look();
      case 'addFound':
        return this.actions.addFound(message.drafts);
      case 'runGroup':
        return this.actions.runGroup(message.id as GroupId);
      case 'stop':
        return this.actions.stop([message.id as ScriptId]);
      case 'stopGroup':
        return this.actions.stopGroup(message.id as GroupId);
      case 'restart':
        return this.actions.restart(message.id as ScriptId);
      case 'showTerminal':
        return this.actions.showTerminal(message.id as ScriptId);
      case 'openFile':
        return this.actions.openFile(message.id as ScriptId);
      case 'share':
        return this.actions.share(message.id as ScriptId);
      case 'openShared':
        return this.actions.openShared(message.id);
      case 'copyKeybinding':
        return this.actions.copyKeybinding(message.id as ScriptId);
      case 'reveal':
        return this.actions.reveal(message.id as ScriptId);
      case 'favorite':
        return this.actions.setFavorite(message.id as ScriptId, message.on);
      case 'duplicate': {
        const id = await this.actions.duplicate(message.id as ScriptId);
        return id && this.ask({ type: 'editScript', id });
      }
      case 'moveScript':
        return this.actions.moveScript(message.id as ScriptId, { groupId: message.groupId as GroupId | null, before: message.before as ScriptId | null });
      case 'moveGroup':
        return this.actions.moveGroup(message.id as GroupId, message.before as GroupId | null);
      case 'removeScript':
        return this.removed(message.id, await this.actions.removeScript(message.id as ScriptId));
      case 'removeGroup':
        return this.removed(message.id, await this.actions.removeGroup(message.id as GroupId));
      case 'undo':
        await this.removals.get(message.id)?.undo();
        this.removals.delete(message.id);
        return;
      case 'pick': {
        const picked = await this.actions.pick(message.target, expandHome(message.from, os.homedir()));
        if (picked) this.post({ type: 'picked', target: message.target, path: picked });
        return;
      }
      case 'saveScript': {
        const draft = { ...message.draft, path: expandHome(message.draft.path, os.homedir()), cwd: expandHome(message.draft.cwd, os.homedir()) };
        const problem = validateScript(draft);
        if (problem) return this.toast('error', problem);
        await this.store.update((lib) => saveScript(lib, draft));
        this.post({ type: 'saved', groupId: null });
        const saved = this.store.get().scripts.find((s) => s.id === draft.id) ?? this.store.get().scripts.at(-1);
        const note = saved ? this.scope.noteOn([saved]) : '';
        if (note) this.toast('ok', `Saved.${note}`);
        return;
      }
      case 'saveGroup': {
        const problem = validateGroup(message.draft);
        if (problem) return this.toast('error', problem);
        await this.store.update((lib) => saveGroup(lib, message.draft));
        this.post({ type: 'saved', groupId: message.draft.id ?? this.store.get().groups.at(-1)?.id ?? null });
        return;
      }
      default: {
        const unreachable: never = message;
        return unreachable;
      }
    }
  }

  private html(media: vscode.Uri, scripts: vscode.Uri): string {
    const webview = this.panel.webview;
    const nonce = crypto.randomBytes(16).toString('base64');
    const css = webview.asWebviewUri(vscode.Uri.joinPath(media, 'app.css'));
    const js = webview.asWebviewUri(vscode.Uri.joinPath(scripts, 'media', 'app.js'));
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; font-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${css}">
  <title>Scriptor</title>
</head>
<body>
  <div id="app"></div>
  <script type="module" nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
  }

  private dispose(): void {
    DashboardPanel.current = undefined;
    for (const d of this.disposables) d.dispose();
  }
}
