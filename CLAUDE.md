@AGENTS.md

## Claude Code

- `.claude/settings.json` in this repo blocks reading `.env` files and the MCP
  client config files that can hold a seed phrase, running publish commands,
  and calling `submit_transaction` on a cardano-mcp server in your session.
- The repo does not use Prettier, so there is no format-on-edit hook. Match
  the style of the file you are editing.
- Personal settings go in `.claude/settings.local.json`, which git ignores.
