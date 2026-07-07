# Stacktora for VS Code

Live, inline validation of `stacktora.json` against your `company.stacktora.json` policy — right in the editor, no command to run, no CI wait.

This is the second piece of Stage 2D's "outside tools reading stacktora.json natively" pillar (after [`stacktora/audit-action`](https://github.com/stacktora/audit-action) for CI). Every `stacktora.json` already gets generic JSON Schema autocomplete for free via its `$schema` field — this extension goes further and adds the one thing a generic schema can't check: **your organization's own policy**.

## What it does

Open any `stacktora.json` in a workspace that also has a `company.stacktora.json` (same folder, or the workspace root), and violations show up as real inline warnings — squiggly underlines on the exact field that's wrong, plus a status bar summary:

- ✅ **Stacktora: compliant** — every check in `company.stacktora.json` passes
- ⚠️ **Stacktora: 2 violations** — hover for details, or open the Problems panel

Checks re-run automatically as you type (debounced), on save, and on open. No `company.stacktora.json` in the workspace? Nothing happens — same as the CLI and the GitHub Action, this is opt-in by the presence of that file, not a forced lint.

The policy logic itself — `allowedRuntimes`, `bannedDatastores`/`allowedDatastores`, `bannedServices`/`allowedServices`, `requiredTools`, `requireEnvSource`, `requiredOutputs`, `requireHealthGate` — is ported directly from the CLI's `stacktora audit` command, so all three (CLI, GitHub Action, this extension) can never quietly disagree about what "compliant" means.

## Commands

- **Stacktora: Run Company Policy Audit** — manually re-run on the active file (also runs automatically; this is mostly useful for forcing a refresh).

## Settings

| Setting | Default | Description |
|---|---|---|
| `stacktora.companyManifest` | `company.stacktora.json` | Filename to look for, checked in the same folder as `stacktora.json` and each workspace folder root. |

## Development

```bash
npm install
npm test    # node's built-in test runner, no extra deps
npm run build   # bundles src/extension.js -> dist/extension.js via esbuild
```

`jsonc-parser` is intentionally kept as a real runtime dependency rather than bundled — its UMD build doesn't inline cleanly with esbuild, so it ships as a normal `node_modules` dependency (the standard `vsce package` model) instead of being force-bundled.

To try it locally: open this folder in VS Code, press F5 to launch an Extension Development Host, then open a workspace containing a `stacktora.json` and a `company.stacktora.json`.
