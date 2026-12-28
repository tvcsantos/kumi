# How Kumi edits configs

Letting an app write to your config files takes some trust. Those files hold settings you tuned by hand, and some, like `~/.claude.json`, hold a lot of other app state too. Here's how Kumi makes sure that adding a server doesn't cost you any of it.

## Only the server entry changes

Kumi never regenerates a file. It reads it, changes the one server entry and writes the result. How it does that depends on the format:

| Format | Apps | What's kept |
|---|---|---|
| **JSON and JSONC** | Most apps | Comments, key order and unrelated settings. Lines right next to the edit may be reformatted. |
| **TOML** | Codex | Everything outside the server's `[mcp_servers.<name>]` table, byte for byte. |
| **YAML** | Hermes Agent, goose | Everything outside the lines of the server's entry, byte for byte. |

JSON files are edited in place with [`jsonc-parser`](https://github.com/microsoft/node-jsonc-parser). In YAML, Kumi refuses to touch a file where `mcp_servers` or `extensions` is written inline as `{ … }`, rather than rewrite it. The one addition outside the entry is for Visual Studio, where Kumi may add an [empty `mcpServers`](../reference/apps#visual-studio-copilot) so other apps don't report the file as broken.

Then it checks its own work. Kumi parses the file before and after the edit and compares everything except the server entry. If anything else would change, it refuses to write:

> Refusing to write: the edit would change content outside this server entry.

## Preview, then write exactly that

What you see is what gets written. The review step shows the diff, and when you confirm, Kumi writes exactly that text. It only does so if the file hasn't changed since the preview, which it checks against a hash right before writing:

> The config file changed since the preview. Review the changes again.

## Atomic writes

A crash or power cut won't leave you with half a file. Kumi writes to a temporary file in the same folder, flushes it to disk and renames it over the original, so you end up with either the old version or the new one. The file's permissions are kept.

Keep your configs in a dotfiles repository? If a config is a symlink, Kumi writes the file it points to and leaves the link alone.

After writing, Kumi reads the file back and checks the server is there.

## Backups

Kumi saves a copy of a file before every write, and notes when the file didn't exist yet. Restore any copy from **Settings → MCP config backups**. Restoring backs up the current file first, so you can change your mind. Kumi keeps the last 20 copies of each file. See [Backups](./installed#backups).

## Ownership

Kumi remembers which entries are its own, by app, scope, config file and name. That decides what it may do:

| Entry | What Kumi does |
|---|---|
| One Kumi created | Updates and removes it freely |
| One you added by hand | Lists it, and asks before replacing or removing it |
| One you added by hand, with the name you're installing | Blocks the install until you pick another name or confirm the replacement |

## Platform details

- **Windows:** most apps can't start `npx`, `npm`, `pnpm`, `pnpx`, `yarn` or `bunx` directly, because they're `.cmd` files. Kumi writes them as `cmd /c npx …`.
- **macOS and Linux:** an app opened from the Dock or a launcher doesn't see your shell's `PATH` or variables like `CLAUDE_CONFIG_DIR`. Kumi reads them from your login shell at startup, so it finds the same files and commands your terminal does.
