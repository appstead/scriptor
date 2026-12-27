import * as vscode from 'vscode';

/** The window is on another machine (SSH, WSL, a container), and so is this extension: its files are `file:` here. */
export const isRemote = (): boolean => vscode.env.remoteName !== undefined;

/** The name of the open project, without what VS Code adds to it in a remote window: `app [SSH: server]`. */
export const projectName = (): string | undefined => (isRemote() ? vscode.workspace.name?.replace(/ \[[^[\]]*\]$/, '') : vscode.workspace.name);
