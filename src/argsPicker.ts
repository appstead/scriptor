import * as vscode from 'vscode';
import { argsChoices } from './core/args';
import type { ArgsChoice } from './core/args';
import type { Script } from './core/types';

interface ArgsItem extends vscode.QuickPickItem {
  args: string;
}

export interface AskArgsOptions {
  script: Script;
  /** Takes the arguments out of the history of the script. */
  forget(args: string): Promise<void>;
}

const EDIT: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('edit'), tooltip: 'Edit before running' };
const FORGET: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('close'), tooltip: 'Remove from the history' };

const DESCRIPTION: Readonly<Record<ArgsChoice['kind'], string>> = { typed: 'Run with these', recent: '', default: 'Default', none: '' };

/** A quick pick draws `$(name)` as an icon; in arguments it is a command of the shell. */
const literal = (args: string): string => args.replace(/\$\([\w-]+(~\w+)?\)/g, '\\$&');

function itemOf({ kind, args, keptByNpm }: ArgsChoice): ArgsItem {
  return {
    label: kind === 'none' ? 'No arguments' : literal(args),
    description: keptByNpm ? 'npm keeps these to itself: put -- before them' : DESCRIPTION[kind],
    alwaysShow: kind === 'typed',
    buttons: kind === 'recent' ? [EDIT, FORGET] : kind === 'default' ? [EDIT] : [],
    args,
  };
}

/** Asks for the arguments of one run: typed, or, with an empty field, picked from the list; undefined when cancelled. */
export function askArgs({ script, forget }: AskArgsOptions): Promise<string | undefined> {
  return new Promise((resolve) => {
    let recentArgs = script.recentArgs;
    const pick = vscode.window.createQuickPick<ArgsItem>();
    pick.title = `Run "${script.name}" with arguments`;
    pick.placeholder = 'Type the arguments, or pick from the list';
    pick.ignoreFocusOut = true;
    const refresh = (): void => {
      pick.items = argsChoices({ script: { ...script, recentArgs }, typed: pick.value }).map(itemOf);
      pick.activeItems = pick.items.slice(0, 1);
    };
    pick.onDidChangeValue(refresh);
    pick.onDidTriggerItemButton(({ item, button }) => {
      if (button === EDIT) {
        pick.value = item.args;
      } else {
        recentArgs = recentArgs.filter((args) => args !== item.args);
        void forget(item.args);
      }
      refresh();
    });
    pick.onDidAccept(() => {
      // The field wins: an Enter right after typing can still select a row of the list as it was before.
      resolve(pick.value.trim() || pick.selectedItems[0]?.args);
      pick.hide();
    });
    // Also after an accept, when the promise is already settled.
    pick.onDidHide(() => {
      resolve(undefined);
      pick.dispose();
    });
    refresh();
    pick.show();
  });
}
