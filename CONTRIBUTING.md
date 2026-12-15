# Contributing to cardano-mcp

Thanks for helping. This guide covers how to propose a change, what a pull
request needs before it can be merged, and how we treat code written with AI
coding agents. Project conventions for agents and newcomers are in
[AGENTS.md](AGENTS.md).

cardano-mcp is a wallet server: it loads a wallet from a seed phrase and its
`submit_transaction` tool signs and submits to Cardano **mainnet**. Read
[Testing safely](#testing-safely) and [Secrets](#secrets) before you run it.

## Code written with AI agents

Contributions written with coding agents (Claude Code, Codex, Cursor,
Copilot and others) are welcome on the same terms as any other code:

- **You are the author.** You are responsible for every line in your pull
  request, whoever or whatever typed it.
- **You have read it and run it.** Do not open a PR with code you have not
  reviewed, or with checks you have not run locally.
- **You can explain it.** Be ready to answer review questions about the change
  without going back to the agent for the answer.
- **Say so.** If an agent wrote a significant part of the change, mention it
  in the PR description. This helps reviewers. It is not a reason to reject a PR.
- **Keep it focused.** Agents tend to touch more than they need to. Remove
  unrelated reformatting, renames and refactors before you open the PR.

## Licence and the right to contribute

cardano-mcp is released under the [MIT licence](LICENSE). By opening a pull
request you confirm that:

- you have the right to submit the contribution, and
- you agree that it is released under the MIT licence.

This applies whether you or an agent wrote the code. Do not submit code you
copied from a source whose licence does not allow it, and check that what an
agent produced does not reproduce such code.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree
  on the approach before you write it.
- One change per pull request. Separate PRs are easier to review than one
  large one.

## Making a change

1. Fork the repository and create a branch from `main`, for example
   `feat/testnet-support` or `fix/adahandle-decoding`.
2. Set up: Node.js 22.23.4+ or 24.22.1+ and npm (the lockfile is
   `package-lock.json`).

   ```bash
   npm ci
   ```

3. Make the change.
4. Use [Conventional Commits](https://www.conventionalcommits.org) for commit
   messages and the PR title, for example
   `fix(tools): decode CIP-68 ADAHandle names`.
5. Keep your branch up to date with `main` (rebase is preferred).

## Checks a pull request must pass

Run them locally before you push. CI runs the same steps, and a PR cannot be
merged until they pass.

```bash
npm run typecheck
npm run build
npm run smoke
```

- `typecheck` and `build` run on Node 22 and 24.
- `smoke` packs the build, installs the tarball into an empty folder and
  starts the server from it with no seed phrase or provider keys. The server
  needs a seed to start, so the check expects it to stop with the clear
  "Please specify your seed phrase" error. Any other failure, such as a
  module left out of `dependencies` or a missing WASM file, fails the check.
  It also fails if the package contains a `.env` file.

The repo has no linter, formatter or unit tests yet. If you add tests, make
them runnable without a seed, a provider key or network access.

CI on a first-time contributor's pull request may wait until a maintainer
approves the run.

## Testing safely

- **Never sign or submit a transaction** from tests, scripts or manual
  checks, and never call `submit_transaction`. It signs with the loaded wallet
  and submits to mainnet. There is no testnet or dry-run mode.
- `npm run smoke` needs no seed and no key, and contacts no chain provider.
  For most changes it is enough together with `typecheck`.
- If you must try a read tool (`get_balances`, `get_utxos` and so on) by
  hand, use a new throwaway wallet that holds no funds and that you will never
  use for real funds. Never use your own wallet's seed for development.
- Do not run `cardano-mcp setup` to test it against your real client
  configuration: it writes the seed phrase into that client's config file.

## Secrets

Never commit, paste into an issue or PR, or print in a log:

- seed phrases (`SEED_PHRASE`) or private keys,
- Blockfrost project IDs, or Kupo and Ogmios URLs that carry credentials,
- `.env` files,
- MCP client config files (`claude_desktop_config.json`, `~/.claude.json`,
  `mcp.json` and the like), which hold the seed phrase once `setup` has run.

If you commit or expose a seed phrase by mistake, treat the wallet as
compromised: move its funds to a new wallet first, then tell a maintainer. For
a provider key, rotate it at the provider. Removing a secret from git history
does not make it safe again.

## Review

- A maintainer reviews every pull request. Code owners are listed in
  [.github/CODEOWNERS](.github/CODEOWNERS).
- Fill in the checklist in the pull request template.
- Changes to `submit_transaction`, `WalletManager` or anything that touches
  the seed phrase get extra scrutiny. Explain in the PR why the change is safe.
- Maintainers squash or merge, and cut releases. A `v*` tag publishes to npm.

## Reporting a security issue

Do not open a public issue for a vulnerability. Contact the Indigo team
privately through [indigoprotocol.io](https://indigoprotocol.io) or
[GitHub private vulnerability reporting](https://github.com/IndigoProtocol/cardano-mcp/security/advisories/new).
