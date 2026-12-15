# AGENTS.md

Instructions for coding agents (Claude Code, Codex, Cursor and others) and for
people new to the repo. `CLAUDE.md` imports this file. The rules for opening a
pull request are in [CONTRIBUTING.md](CONTRIBUTING.md).

## What this project is

cardano-mcp is an MCP server that gives AI clients access to a Cardano wallet.
It is published to npm as `@indigoprotocol/cardano-mcp`.

- At start-up it loads a wallet with Lucid Evolution from `SEED_PHRASE`
  (comma-separated words), using Blockfrost (`BLOCKFROST_PROJECT_ID`) or Kupo
  plus Ogmios (`KUPO_URL`, `OGMIOS_URL`). The network is hard-coded to
  **mainnet**.
- Six tools: `submit_transaction` (adds CIP-20 metadata, **signs with the
  loaded wallet and submits**), `get_addresses`, `get_utxos`, `get_balances`,
  `get_adahandles`, `get_stake_delegation`.
- Transport is stdio by default. `TRANSPORT=http` serves stateless streamable
  HTTP on `POST /mcp` (port `PORT`, default 8000).
- `cardano-mcp setup` is an interactive CLI that writes the server, including
  the seed phrase, into a client's MCP config file.

## Commands

npm, with `package-lock.json`.

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm run build       # scripts/build.sh: esbuild bundle + WASM copy into dist/
npm run smoke       # after build: pack, install the tarball, start it with no seed
```

Run all three before you say a change is done. CI runs `typecheck` and `build`
on Node 22 and 24, and `smoke` on Node 22. There is no linter, formatter or
test suite yet.

Do not run `npm start` or `npm run dev` with a real seed, and do not run
`setup` (see Rules).

## Layout

- `src/index.ts`: entry. Node version guard, then `setup` or the server.
- `src/server.ts`: loads the wallet, then starts stdio or HTTP.
- `src/CardanoMcpServer.ts`: Express HTTP transport.
- `src/WalletManager.ts`: reads the env, creates Lucid, selects the wallet.
- `src/tools.ts`: every tool: the `tools` array, `registerTools`, handlers,
  and the CIP-20 helpers.
- `src/constants.ts`: `ADA_HANDLE_POLICY_ID`.
- `src/cli/setup.ts`: the `setup` command.
- `scripts/build.sh`, `scripts/smoke-test.mjs`.

## Adding or changing a tool

1. Add an entry to the `tools` array in `src/tools.ts`: `name`,
   `description`, zod `inputSchema` and `outputSchema` shapes, `handler`.
2. Handlers are called as `handler(wallet, ...Object.values(params))`, so the
   handler's parameters must be in the same order as the `inputSchema` keys.
3. Return `content` (JSON text) and `structuredContent` matching
   `outputSchema`. Convert `bigint` before `JSON.stringify`.
4. Add a `CIP20_MESSAGES` entry and include `_metadata:
   buildCip20ResponseMetadata(name)` in the text response, like the others.
5. Update the tool tables in `README.md`, and the "6 wallet tools" counts in
   `README.md` and the `setup` banner in `src/cli/setup.ts`.

A tool that spends, signs or delegates needs a maintainer's agreement in an
issue first.

## Rules

- **Never sign or submit a transaction**, in code you run, tests, scripts or
  manual checks. Never call `submit_transaction`.
- **Do not call this server's tools from your own session.** A cardano-mcp
  server configured in your MCP client is connected to the user's real
  wallet. `.claude/settings.json` denies `submit_transaction` for the server
  names `cardano-mcp` and `cardano`; do not work around it.
- **Never read, print or commit a seed phrase or key.** Do not open `.env`
  files or MCP client config files (`~/.claude.json`,
  `claude_desktop_config.json`, `~/.cursor/mcp.json` and the like); they can
  hold `SEED_PHRASE`.
- Do not run `setup`: it writes the user's client config files.
- Do not publish (`npm publish`, Smithery, MCP Registry). Releases are cut by
  maintainers with a `v*` tag.
- Do not hand-edit `dist/` or `package-lock.json` (use npm), or the version
  fields in `package.json` and `server.json`.

## Pitfalls

- **The server cannot start without `SEED_PHRASE`.** `WalletManager.load()`
  runs before the transport connects, so with no seed it exits 1 with
  "Please specify your seed phrase in the .env". That is what `smoke` checks.
- **No `.env` file is loaded**, despite that message: nothing imports
  `dotenv`. Configuration comes only from the process environment.
- **Bundling.** `build.sh` bundles everything into `dist/index.js` except
  `undici`, `libsodium-wrappers-sumo` and `libsodium-sumo`, which stay in
  `dependencies`. Anything you mark `--external` must be added to
  `dependencies`, or the installed package fails with
  `ERR_MODULE_NOT_FOUND`. Running `node dist/index.js` inside the repo hides
  this, because the repo's `node_modules` has every package. Only `smoke`
  catches it.
- **WASM files.** The bundle reads `cardano_multiplatform_lib_bg.wasm`,
  `uplc_tx_bg.wasm` and `cardano_message_signing_bg.wasm` from `dist/` at
  start-up. `build.sh` copies them from `node_modules` and does not fail if
  one is not found, so a dependency bump can silently drop one. `smoke`
  fails on it.
- **`build.sh` emits no type declarations.** Its `tsc --emitDeclarationOnly`
  step fails with TS5069 and the error is swallowed.
- **Versions drift.** `initialize` reports the hard-coded `VERSION` in
  `src/server.ts` and `src/CardanoMcpServer.ts`, not `package.json`, and
  `server.json` lags `package.json`.
- **`smithery:build` and `smithery:publish`** call `scripts/smithery-build.sh`,
  which does not exist.
- **Node version.** `src/index.ts` refuses to start below Node 22.23.4
  (CVE-2026-111497). Develop on 22.23.4+ or 24.22.1+.
