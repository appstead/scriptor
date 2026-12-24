import * as vscode from 'vscode';
import type { InputRequest } from './core/placeholders';

export interface AskInputsOptions {
  title: string;
  inputs: readonly InputRequest[];
  /** The values that are already chosen; they are not asked for. */
  answers: ReadonlyMap<string, string>;
}

/** Asks for the values one after another; undefined when any of them is cancelled. */
export async function askInputs({ title, inputs, answers }: AskInputsOptions): Promise<Map<string, string> | undefined> {
  const values = new Map(answers);
  for (const { name, fallback, options } of inputs) {
    if (values.has(name)) continue;
    const value = options.length
      ? await vscode.window.showQuickPick(options, { title, placeHolder: name, ignoreFocusOut: true })
      : await vscode.window.showInputBox({ title, prompt: name, value: fallback, ignoreFocusOut: true });
    if (value === undefined) return undefined;
    values.set(name, value);
  }
  return values;
}

/** The file in the active editor, and the project it is in; undefined for what is not open. */
export function openPaths(): { file: string | undefined; workspaceFolder: string | undefined } {
  const uri = vscode.window.activeTextEditor?.document.uri;
  const file = uri?.scheme === 'file' ? uri : undefined;
  const folder = (file && vscode.workspace.getWorkspaceFolder(file)) ?? vscode.workspace.workspaceFolders?.[0];
  return { file: file?.fsPath, workspaceFolder: folder?.uri.fsPath };
}
