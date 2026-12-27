# Manage installed servers

**Installed** lists every MCP server configured in your apps, including the ones you added by hand. Switch to **Skills** at the top right for the [skills](./skills#manage-installed-skills) in your apps; the number in the sidebar counts both.

![Installed servers across all apps](../screenshots/installed.png){.shot .light-only}
![Installed servers across all apps](../screenshots/installed-dark.png){.shot .dark-only}

## How it's built

Kumi reads the config file of every supported app, for the global scope and for every project folder it knows about, and groups the entries by server name. It reads the files each time, so the list is always what's actually on disk.

Each server is marked:

| Badge | Meaning |
|---|---|
| **managed** | Kumi installed it everywhere it appears. |
| **partly managed** | Kumi installed it in some places; others were added by hand. |
| **added manually** | Kumi didn't install it anywhere. |

Expand a server to see each config it's in, with its apps and scope, and its own **manual** or **managed** mark. Apps that use the same servers in a file are on one row, including those that only read it. Visual Studio's servers in `.mcp.json` are its own, so they have a separate row. **Edit** doesn't add the server to the config of an app that only reads the file.

If a config file can't be read (for example, it isn't valid JSON), Kumi shows the error and leaves the file alone.

## Actions

On a server:

- **Test connection**: start it and list its tools. See [Test a connection](./test-connection).
- **Edit**: reopen the [install wizard](./install#editing-an-install) with the current settings. You can change values, or add the server to more apps.
- **Remove**: remove it from every app it's in.

On each app entry:

- **Config**: open the config file in your default editor.
- **Remove**: remove it from just that config. When apps share the file, as Claude Code, Copilot CLI and VS Code do in a project, it's removed for all of them.

Editing a server you added by hand adopts it: from then on, Kumi manages it.

::: warning Servers Kumi didn't install
Kumi asks before removing or replacing an entry it didn't create. A backup is taken either way, so you can [restore it](#backups).
:::

## Project folders

Project-scoped servers live in the project, so Kumi needs to know which folders to look in. Every folder you pick in the install wizard is remembered. You can also add folders with **Add folder** under **Project folders**, at the bottom of the page, or stop tracking one with its **×** button.

In each folder, Kumi reads:

| File | App |
|---|---|
| `.mcp.json` | Claude Code (project scope), Copilot CLI and VS Code, and Visual Studio's own list (on Windows) |
| `.vs/mcp.json` | Visual Studio (local scope, on Windows) |
| `.github/mcp.json`, if there's no `.mcp.json` | Copilot CLI and VS Code |
| `.codex/config.toml` | OpenAI Codex |
| `.cursor/mcp.json` | Grok Build (Cursor) |
| `opencode.json` or `opencode.jsonc`, or one of them in `.opencode` | OpenCode |
| `.pi/mcp.json` | Pi |
| `.junie/mcp/mcp.json` | Junie |
| `.zed/settings.json` | Zed |
| `.agents/mcp_config.json` | Antigravity |
| `.kiro/settings/mcp.json` | Kiro |
| `.devin/mcp_config.json` | Devin (project scope) |
| `.devin/mcp_config.local.json` | Devin (local scope) |
| `.factory/mcp.json` | Factory Droid |
| `.qwen/settings.json` | Qwen Code |
| `.kilo/kilo.jsonc`, or [the Kilo file you already have](../reference/apps#kilo-code) | Kilo Code |

It also reads the block of the folder's repository in `~/.claude.json` for Claude Code's local scope.

Removing a folder from the list only stops Kumi from reading it. Nothing in the folder changes.

## Backups

Before every write, Kumi copies the config file. **Settings → Backups** lists them, newest first. Click **Restore** to put a file back the way it was. Restoring also backs up the current file first, so a restore can be undone.

If Kumi created a file that didn't exist before, its backup is marked *didn't exist*, and restoring it deletes the file.

If the backup uses an [MCP Bundle](../reference/registry-format#bundles-mcpb) that Kumi has cleaned up since, Kumi downloads it again before restoring. If it can't, nothing is restored, and the error says why.

Kumi keeps the last 20 backups of each file. See [Data directory](../reference/data-directory) for where they're stored.
