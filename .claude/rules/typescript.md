---
paths:
  - "**/*.ts"
  - "**/*.mjs"
---

# TypeScript

Always-on for every `.ts`, not just in hot-path code. Performance-specific rules live in the `ts-performance` skill.

## Safety

- **Strict tsconfig** — `strict: true` minimum. Add `noUncheckedIndexedAccess` (index access may return `undefined`) and `exactOptionalPropertyTypes` (optional field ≠ explicit `undefined`). All of it is on in `tsconfig.json`, which `tsconfig.webview.json` extends: do not loosen it.
- **No `any`.** `any` silently disables type checking across the entire call chain. Type external data as `unknown` and narrow immediately via type guards or explicit parsing. Situations that truly require `unknown` are rare; if you reach for it, verify the data cannot be typed at the boundary instead.
- **Boundaries of this repo** — everything below arrives untyped and is narrowed once, at the edge:
  - the library saved in `globalState`, possibly by an older version (`parseLibrary` in `src/core/library.ts`): what cannot be used is dropped, never thrown on
  - messages from the dashboard, `onDidReceiveMessage` (`parseClientMessage` in `src/protocol.ts`)
  - what a command is given: an id or a tree node (`Arg` in `extension.ts`)
- **One intended type.** Every parameter, return value, DTO field and exported constant has an explicit, single intended type. Do not use loose unions such as `string | boolean` when the contract can be one type — normalize at the boundary (parse, validate, map) so downstream code sees one type.
- **Exhaustive checks via `never`** — for discriminated unions, `switch` with a `default` branch assigning to a `never` variable. The compiler catches forgotten cases when new union variants are added. `ClientMessage` (`src/panel.ts`) and `HostMessage` (`media/app.ts`) are handled this way; a message added to `src/protocol.ts` must not compile until both sides know it.
- Prefer `interface` for object contracts that may be extended; `type` for unions, mapped types and function signatures.
- Prefer small helpers, early returns, `async/await`, config objects over boolean flag parameters, and `Readonly` where practical.

## Generics

- **No generic without real variance** — if always called with the same concrete type, it's premature abstraction (YAGNI).
- **Constrain generics** (`T extends X`) — bare `<T>` loses the type safety the generic was written for.
- **Branded types for domain IDs** — `type ScriptId = string & { readonly __brand: 'ScriptId' }` prevents substituting a `GroupId` where a `ScriptId` is expected, even though both are technically `string` (`src/core/types.ts`). The webview only sees plain strings; they become ids again in `src/panel.ts`.
- **Trust inference** — explicit `<T>` at call site is a signal the function signature is poorly designed.
- **3+ type parameters → split** — same as "function doesn't fit one screen", but for types.

## Extension specifics

- `@types/vscode` is pinned to the same range as `engines.vscode`; do not use an API newer than that engine.
- The dashboard (`media/*.ts`) runs in the browser: DOM lib, no Node types, its own `tsconfig.webview.json`. It is ES modules without a bundler: an import ends in `.js`, and from `src/core/` it takes only modules that import nothing at run time.
- Build output must match `package.json` `"main"`; source `.ts` and `node_modules` stay out of the `.vsix` (`.vscodeignore`).
