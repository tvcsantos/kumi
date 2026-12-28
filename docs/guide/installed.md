# Manage installed servers

Which app has which server? **Installed** answers that. It lists every MCP server in every app, including the ones you added by hand. Switch to **Skills** at the top right for your [skills](./skills#manage-installed-skills). The number in the sidebar counts both.

![Installed servers across all apps](../screenshots/installed.png){.shot .light-only}
![Installed servers across all apps](../screenshots/installed-dark.png){.shot .dark-only}

## What you'll see

Servers are grouped by name, so one that lives in five apps shows up once. Kumi reads your config files each time, globally and in every project folder it knows about, so the list matches what's really on disk. Changed a file while you were looking? Click **Refresh**.

A badge tells you where a server came from:

| Badge | Meaning |
|---|---|
| No badge | Kumi installed it everywhere it appears. |
| **partly managed** | Kumi installed it in some places, and others were added by hand. |
| **added manually** | Kumi didn't install it anywhere. |

Expand a server to see each config it's in, with its apps, its scope and a **managed** or **manual** mark. Apps that use the same servers in a file share one row, including those that only read it. Visual Studio keeps its own list in `.mcp.json`, so it gets its own row.

If a config file can't be read, for example because it isn't valid JSON, Kumi shows the error and leaves the file alone until you fix it.

## Actions

Act on a server everywhere at once:

- **Test**: start it and list its tools. See [Test a connection](./test-connection).
- **Edit**: reopen the [install wizard](./install#editing-an-install) with your current settings, to change them or add the server to more apps. It doesn't write to the config of an app that only reads another's file.
- **Remove**: take it out of every app it's in.

Or expand it and act on a single config:

- **Config**: open the file in your default editor.
- **Remove**: take the server out of just that file. If apps share it, as Claude Code, Copilot CLI and VS Code do in a project, it goes for all of them.

Set a server up by hand and want Kumi to look after it? **Edit** it once, and from then on Kumi manages it.

::: warning Your hand-made servers are safe
Kumi asks before removing or replacing an entry it didn't create, and backs up the file first. You can always [restore it](#backups).
:::

## Project folders

Project servers live inside the project, so Kumi needs to know where your projects are. It remembers every folder you pick in the install wizard. You can also click **Add folder** under **Project folders**, at the bottom of the page, or stop tracking one with its **×** button.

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

Removing a folder from the list only stops Kumi from reading it. Nothing in the folder is touched.

## Backups

Made a change you regret? Kumi copies a config file before every write. Find the copies in **Settings → MCP config backups**, newest first, and click **Restore** to put a file back the way it was. Restoring backs up the current file too, so you can undo the undo.

Good to know:

- If Kumi created a file that wasn't there before, its backup is marked *didn't exist*, and restoring it deletes the file.
- If a backup uses an [MCP Bundle](../reference/registry-format#bundles-mcpb) that Kumi has since cleaned up, Kumi downloads it again first. If it can't, nothing is restored and the error says why.
- Kumi keeps the last 20 backups of each file. See [Data directory](../reference/data-directory) for where they're stored.
