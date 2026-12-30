# Supported apps

Kumi writes MCP servers into twenty-two apps, and each has its own habits. Look up yours here to see where its config lives, what format it uses and exactly what Kumi writes into it.

The examples install [Context7](https://context7.com) two ways: as a local npm package with an API key, and as a hosted server with an `Authorization` header.

::: danger Your secrets are saved in plain text
Every app on this page gets API keys and tokens **unencrypted** in its config file, as in the examples below. Be careful with project files, which are usually shared through Git. See [Secrets](../guide/secrets).
:::

## Overview

| App | Scopes | Format | Servers key |
|---|---|---|---|
| [Claude Desktop](#claude-desktop) | global | JSON | `mcpServers` |
| [Claude Code](#claude-code) | global, project, local | JSON | `mcpServers` |
| [VS Code (Copilot)](#vs-code-copilot) | global, project | JSON | `mcpServers` |
| [Visual Studio (Copilot)](#visual-studio-copilot) | global, project, local | JSONC | `servers` |
| [Grok Build (Cursor)](#cursor) | global, project | JSON | `mcpServers` |
| [OpenAI Codex](#openai-codex) | global, project | TOML | `[mcp_servers.<name>]` |
| [GitHub Copilot CLI](#github-copilot-cli) | global, project | JSON | `mcpServers` |
| [OpenCode](#opencode) | global, project | JSONC | `mcp.servers` |
| [Pi](#pi) | global, project | JSON | `mcpServers` |
| [Junie](#junie) | global, project | JSON | `mcpServers` |
| [Air in JetBrains IDEs](#air-in-jetbrains-ides) | global | JSON | `mcpServers` |
| [Zed](#zed) | global, project | JSONC | `context_servers` |
| [Cline](#cline) | global | JSON | `mcpServers` |
| [Hermes Agent](#hermes-agent) | global | YAML | `mcp_servers` |
| [Antigravity](#antigravity) | global, project | JSON | `mcpServers` |
| [goose](#goose) | global | YAML | `extensions` |
| [Kiro](#kiro) | global, project | JSON | `mcpServers` |
| [Devin](#devin) | global, project, local | JSONC | `mcpServers` |
| [Factory Droid](#factory-droid) | global, project | JSON | `mcpServers` |
| [OpenClaw](#openclaw) | global | JSONC | `mcp.servers` |
| [Qwen Code](#qwen-code) | global, project | JSONC | `mcpServers` |
| [Kilo Code](#kilo-code) | global, project | JSONC | `mcp` |

## Transports

| App | stdio | Streamable HTTP | SSE |
|---|:-:|:-:|:-:|
| Claude Desktop | ✅ | via `mcp-remote` | via `mcp-remote` |
| Claude Code | ✅ | ✅ | ✅ |
| VS Code (Copilot) | ✅ | ✅ | ✅ |
| Visual Studio (Copilot) | ✅ | ✅ | ✅ |
| Grok Build (Cursor) | ✅ | ✅ | ✅ |
| OpenAI Codex | ✅ | ✅ | via `mcp-remote` |
| GitHub Copilot CLI | ✅ | ✅ | ✅ |
| OpenCode | ✅ | ✅ | via `mcp-remote` |
| Pi | ✅ | ✅ | via `mcp-remote` |
| Junie | ✅ | ✅ | via `mcp-remote` |
| Air in JetBrains IDEs | ✅ | ✅ | via `mcp-remote` |
| Zed | ✅ | ✅ | via `mcp-remote` |
| Cline | ✅ | ✅ | ✅ |
| Hermes Agent | ✅ | ✅ | ✅ |
| Antigravity | ✅ | ✅ | via `mcp-remote` |
| goose | ✅ | ✅ | via `mcp-remote` |
| Kiro | ✅ | ✅ | ✅ |
| Devin | ✅ | ✅ | ✅ |
| Factory Droid | ✅ | ✅ | ✅ |
| OpenClaw | ✅ | ✅ | ✅ |
| Qwen Code | ✅ | ✅ | ✅ |
| Kilo Code | ✅ | ✅ | ✅ |

**via `mcp-remote`** means the app can't connect to that kind of server from its config file, so Kumi runs [`mcp-remote`](https://www.npmjs.com/package/mcp-remote), a stdio bridge, in its place. Headers are passed through environment variables named `MCP_HEADER_<NAME>`, which `mcp-remote` expands itself, so values with spaces need no quoting. The bridge needs Node.js.

## Skills folders

Kumi installs [skills](../guide/skills) into twenty of these apps: all but Claude Desktop and Air in JetBrains IDEs. *All compatible apps* uses the shared folder, plus an extra link or copy for the apps that need one. *Only these apps* uses each app's own folder.

### Global

| App | Shared folder | Its own folder | Also reads |
|---|:-:|---|---|
| Claude Code | – | `~/.claude/skills` | |
| VS Code (Copilot) | ✅ | `~/.copilot/skills` | `~/.claude/skills` (Local mode) |
| Visual Studio (Copilot) | Version 2026 | `~/.copilot/skills` | `~/.claude/skills` |
| Grok Build (Cursor) | ✅ | `~/.cursor/skills` | `~/.claude/skills`, `~/.codex/skills` |
| OpenAI Codex | ✅ | `~/.codex/skills` | |
| GitHub Copilot CLI | ✅ | `~/.copilot/skills` | |
| OpenCode | ✅ | `~/.config/opencode/skills` | `~/.claude/skills` |
| Pi | ✅ | `~/.pi/agent/skills` | |
| Junie | ✅ | `~/.junie/skills` | |
| Zed | ✅ | – | |
| Cline | ✅ | `~/.cline/skills` | |
| Hermes Agent | – | `~/.hermes/skills` | |
| Antigravity | ✅ | `~/.gemini/config/skills` | |
| goose | ✅ | `~/.config/goose/skills` | `~/.claude/skills`, `~/.config/agents/skills` |
| Kiro | CLI only | `~/.kiro/skills` | |
| Devin | ✅ | `~/.config/devin/skills` | `~/.claude/skills`, `~/.copilot/skills`, `~/.codex/skills`, `~/.kiro/skills` |
| Factory Droid | ✅ | `~/.factory/skills` | `~/.agent/skills` |
| OpenClaw | Default folder only | `~/.openclaw/skills` | |
| Qwen Code | ✅ | `~/.qwen/skills` | |
| Kilo Code | ✅ | `~/.kilo/skills` | `~/.claude/skills` (CLI) |

The shared folder is `~/.agents/skills`. *All compatible apps* also gives Claude Code a link to it, and Hermes Agent and Kiro a copy, if Kumi detects them. Kiro gets a copy because Kiro IDE [doesn't follow links](https://github.com/kirodotdev/Kiro/issues/6401) in its skills folder. On Windows, the link is a directory junction, which doesn't need administrator rights. If Kumi can't make a link, it makes a copy. *Default folder only* means that with a named profile or a moved folder, OpenClaw doesn't read the shared folder, so pick it under *Only these apps* instead. Codex's documentation only names the shared folder. Codex still reads `~/.codex/skills`, but its source code calls that folder deprecated, so a future version may stop reading it. Some own folders follow an [environment variable](./environment#app-config-locations).

### Project

| App | Shared folder | Its own folder | Also reads |
|---|:-:|---|---|
| Claude Code | – | `.claude/skills` | |
| VS Code (Copilot), GitHub Copilot CLI | ✅ | `.github/skills` | `.claude/skills` |
| Visual Studio (Copilot) | Version 2026 | `.github/skills` | `.claude/skills` |
| Grok Build (Cursor) | ✅ | `.cursor/skills` | `.claude/skills`, `.codex/skills` |
| OpenAI Codex | ✅ | `.codex/skills` | |
| Zed, Antigravity | ✅ | – | |
| OpenCode | ✅ | `.opencode/skills` | `.claude/skills` |
| Pi | Once trusted | `.pi/skills` | |
| Junie | Once trusted | `.junie/skills` | |
| Cline | ✅ | `.cline/skills` | `.claude/skills` |
| Hermes Agent | Once trusted | `.hermes/skills` | |
| goose | ✅ | `.goose/skills` | `.claude/skills` |
| Kiro | CLI only | `.kiro/skills` | |
| Devin | ✅ | `.devin/skills` | `.claude/skills`, `.github/skills`, `.codex/skills`, `.kiro/skills` |
| Factory Droid | ✅ | `.factory/skills` | `.agent/skills` |
| OpenClaw | Workspaces only | – | |
| Qwen Code | ✅ | `.qwen/skills` | |
| Kilo Code | ✅ | `.kilo/skills` | `.claude/skills` (CLI) |

The shared folder is `.agents/skills`. *Once trusted*: the app reads the project's skills, its own folder included, after you trust the project. *Workspaces only*: OpenClaw reads them when the project is an agent's workspace. In a project, *All compatible apps* gives Claude Code a copy instead of a link, because links in Git don't work on every computer. Kiro gets a copy there too.

::: info How sure is this?
Every app here except Junie, Cline, Hermes Agent, goose, Kiro, Devin, Factory Droid, OpenClaw, Qwen Code, Kilo Code and Visual Studio was checked with a real global skill on macOS. Those eleven, the project folders and some of the *Also reads* entries come from each app's documentation or source code. If one is wrong, please [open an issue](https://github.com/tvcsantos/kumi/issues).
:::

## Claude Desktop

| | |
|---|---|
| **Config** | macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`<br>Windows: `claude_desktop_config.json` in the app's data folder, see below<br>Linux: `~/.config/Claude/claude_desktop_config.json` |
| **Detected by** | the config folder, or `Claude.app` (macOS), or on Windows `AnthropicClaude` or the app's package in `%LOCALAPPDATA%` |
| **Restart** | Required. Claude Desktop reads its config only at startup. |

On Windows, the data folder depends on the version and the installer. Kumi uses the first of these it finds:

1. `%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc`, in current versions.
2. `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude`, where Windows redirects the packaged app's `%APPDATA%`.
3. `%APPDATA%\Claude`.

The version from the Microsoft Store has `AnthropicPBC.Claude_fnn82j28hfe8t` in place of `Claude_pzs8sxrjxfjjc`. The review step shows the full path before Kumi writes anything.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted (bridged)]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote", "https://mcp.context7.com/mcp",
        "--transport", "http-only",
        "--header", "Authorization:${MCP_HEADER_AUTHORIZATION}"
      ],
      "env": { "MCP_HEADER_AUTHORIZATION": "Bearer …" }
    }
  }
}
```

:::

## Claude Code

| | |
|---|---|
| **Global** | `~/.claude.json`, top-level `mcpServers` (or `$CLAUDE_CONFIG_DIR/.claude.json`) |
| **Project** | `<project>/.mcp.json`, `mcpServers`. Shared through git, and with [Copilot CLI](#github-copilot-cli) and [VS Code](#vs-code-copilot). |
| **Local** | `~/.claude.json`, under `projects["<project path>"].mcpServers`. This project, only for you. In a Git repository, the path is its main folder. |
| **Detected by** | `claude` on `PATH`, `~/.claude.json` or `~/.claude` |

Claude Code keeps local servers per repository. When you pick a subfolder or a worktree for the **Local** scope, Kumi uses the main repository's folder, like Claude Code does, so the server is there in all of its folders and worktrees.

`~/.claude.json` holds a lot of other Claude Code state, and Claude Code rewrites it often. Kumi only edits the server entry, and refuses to write if the file changed since the preview.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

SSE servers are written with `"type": "sse"`.

## VS Code (Copilot)

| | |
|---|---|
| **Global** | `~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json`), shared with Copilot CLI |
| **Project** | `<project>/.mcp.json`, shared with Claude Code and Copilot CLI |
| **Detected by** | `code` or `code-insiders` on `PATH`, or the settings folder of VS Code or VS Code Insiders |

VS Code runs Copilot chats on the same engine as [Copilot CLI](#github-copilot-cli), so the two use the same files and entries. A server you install for one is also there for the other, and Kumi marks it **will see it too**. What that section says about `.github/mcp.json` goes for VS Code as well.

VS Code used to keep servers in its own `mcp.json`, in your profile or in `.vscode`. Those files belong to the Local harness, which Microsoft [removes in February 2027](https://code.visualstudio.com/docs/agent-customization/migrate-customizations). Kumi doesn't show the servers in them. To move them, run **Chat: Open Customizations** in VS Code and open **MCP Servers**. VS Code can't move servers that ask for a password, so install those again with Kumi.

## Visual Studio (Copilot)

| | |
|---|---|
| **Global** | `%USERPROFILE%\.mcp.json` |
| **Project** | `<solution folder>\.mcp.json`. Shared through git. |
| **Local** | `<solution folder>\.vs\mcp.json`. This solution, only for you. |
| **Detected by** | `devenv` on `PATH`, or Visual Studio 2022 or 2026 in its default folder under `%ProgramFiles%` |

For GitHub Copilot's agent mode in Visual Studio. Kumi only shows this app on Windows. You need Visual Studio 2022 version 17.14 or 2026, and skills need 2026 version 18.5. For the project and local scopes, pick the folder that has the solution in it, because Visual Studio doesn't look anywhere else.

[Claude Code](#claude-code), [Copilot CLI](#github-copilot-cli) and [VS Code](#vs-code-copilot) use a project's `.mcp.json` too, but they read `mcpServers` in it and Visual Studio reads `servers`. Kumi keeps the two apart: a server you install for Claude Code isn't there in Visual Studio unless you pick both, and removing it from one leaves the other's. Kumi also adds an empty `mcpServers`, globally as well, because Claude Code and Copilot CLI report the file as broken without it.

Visual Studio also reads a project's `.cursor/mcp.json`, so Kumi marks it **will see it too** when you install there for Grok Build (Cursor).

Visual Studio keeps the tools of a new server off until you turn them on in Copilot Chat.

::: warning Local scope and secrets
`.vs\mcp.json` is in the solution folder. Visual Studio's usual `.gitignore` leaves `.vs` out, but check yours before you install a server with secrets.
:::

::: warning Not tried in Visual Studio yet
This follows Microsoft's [documentation](https://learn.microsoft.com/en-us/visualstudio/ide/mcp-servers). If something is off, please [open an issue](https://github.com/tvcsantos/kumi/issues).
:::

::: code-group

```jsonc [Local package]
{
  "mcpServers": {},
  "servers": {
    "context7": {
      "type": "stdio",
      "command": "cmd",
      "args": ["/c", "npx", "-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```jsonc [Hosted]
{
  "mcpServers": {},
  "servers": {
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Grok Build (Cursor) {#cursor}

Cursor was renamed Grok Build in November 2026. Kumi still writes to the same `.cursor` files, which both the app and the `grok` CLI read.

| | |
|---|---|
| **Global** | `~/.cursor/mcp.json` |
| **Project** | `<project>/.cursor/mcp.json` |
| **Detected by** | `cursor` or `grok` on `PATH`, `~/.cursor`, `~/.grok`, or `/Applications/Cursor.app` (macOS) |

Grok Build tells Streamable HTTP and SSE apart from the server itself, so Kumi writes no `type`.

The `grok` CLI also has its own `~/.grok/config.toml`, which Kumi leaves alone. A server there with the same name replaces the one Kumi installed, and `mcps = false` under `[compat.cursor]` stops the CLI from reading Cursor's files.

The `grok` CLI, but not the app, also reads Claude Code's `~/.claude.json` and a project's `.mcp.json`. Kumi marks it **will see it too (CLI)** when you install there, even if you turned this off with `mcps = false` under `[compat.claude]` or answered the CLI's prompt to import Claude Code's setup.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## OpenAI Codex

| | |
|---|---|
| **Global** | `~/.codex/config.toml` (or `$CODEX_HOME/config.toml`) |
| **Project** | `<project>/.codex/config.toml`. Codex reads it only after you trust the project. |
| **Detected by** | `codex` on `PATH`, or the Codex home folder |

Kumi owns the whole `[mcp_servers.<name>]` table, including sub-tables, and leaves the rest of the file byte for byte. Codex connects to Streamable HTTP servers directly, and SSE servers go through `mcp-remote`.

::: code-group

```toml [Local package]
[mcp_servers.context7]
command = "npx"
args = ["-y", "@upstash/context7-mcp@4.4.4"]
env = { CONTEXT7_API_KEY = "…" }
```

```toml [Hosted]
[mcp_servers.context7]
url = "https://mcp.context7.com/mcp"
http_headers = { Authorization = "Bearer …" }
```

:::

## GitHub Copilot CLI

| | |
|---|---|
| **Global** | `~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json`), shared with VS Code |
| **Project** | `<project>/.mcp.json`, shared with Claude Code and VS Code |
| **Detected by** | `copilot` on `PATH`, or the Copilot folder |

This is the standalone Copilot CLI. [VS Code](#vs-code-copilot) uses the same files. In the global config, Kumi enables all of the server's tools with `"tools": ["*"]`.

Copilot CLI, VS Code and [Claude Code](#claude-code) read the same `.mcp.json` in a project. Kumi writes one entry there, in Claude Code's format, and all three use it, whichever one you picked. Editing or removing it changes it for all of them. Copilot CLI loads a project's servers once you trust the folder.

If the project has a `.github/mcp.json` and no `.mcp.json`, Kumi uses that one for Copilot CLI and VS Code. They ignore `.github/mcp.json` when there's a `.mcp.json` next to it, so if you then install a server there for Claude Code, move the others over too. Kumi warns you about this before it creates the `.mcp.json`.

Copilot CLI also accepts project files that list servers without `mcpServers`. Kumi doesn't show those servers, and won't add to such a file, because Copilot CLI would stop reading them.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" },
      "tools": ["*"]
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" },
      "tools": ["*"]
    }
  }
}
```

:::

## OpenCode

| | |
|---|---|
| **Global** | `~/.config/opencode/opencode.json` or `opencode.jsonc` on every platform (follows `$XDG_CONFIG_HOME`) |
| **Project** | `<project>/opencode.json` or `opencode.jsonc`, or the same names in `<project>/.opencode` |
| **Detected by** | `opencode` on `PATH`, or the config folder |

OpenCode merges all of these files. Kumi uses the first one that exists, in the order above, and creates `opencode.json` if there is none, the same as `opencode mcp add`. It only shows the servers in that one file. If you have both, a server in `opencode.jsonc` replaces one with the same name in `opencode.json`.

OpenCode takes the command and its arguments as one array, and environment variables under `environment`. Remote servers use Streamable HTTP only, so SSE servers go through `mcp-remote`.

::: code-group

```jsonc [Local package]
{
  "mcp": {
    "servers": {
      "context7": {
        "type": "local",
        "command": ["npx", "-y", "@upstash/context7-mcp@4.4.4"],
        "environment": { "CONTEXT7_API_KEY": "…" }
      }
    }
  }
}
```

```jsonc [Hosted]
{
  "mcp": {
    "servers": {
      "context7": {
        "type": "remote",
        "url": "https://mcp.context7.com/mcp",
        "headers": { "Authorization": "Bearer …" }
      }
    }
  }
}
```

:::

## Pi

| | |
|---|---|
| **Global** | `~/.pi/agent/mcp.json` (or `$PI_CODING_AGENT_DIR/mcp.json`) |
| **Project** | `<project>/.pi/mcp.json`. Pi reads it only after you trust the project. |
| **Detected by** | `pi` on `PATH`, or the agent folder |

Pi's built-in MCP support (Pi 0.99 and later) picks stdio when there's a `command` and Streamable HTTP when there's a `url`, so Kumi writes no `type`. Pi rejects the legacy SSE transport, so SSE servers go through `mcp-remote`.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Junie

| | |
|---|---|
| **Global** | `~/.junie/mcp/mcp.json` |
| **Project** | `<project>/.junie/mcp/mcp.json`. Junie loads it only for trusted projects. |
| **Detected by** | `junie` on `PATH`, or `~/.junie` |

JetBrains' Junie reads the same files from the Junie CLI and the Junie plugin in JetBrains IDEs, so one install covers both. An entry with a `command` runs locally and one with a `url` connects over HTTP, so Kumi writes no `type`. Junie doesn't document SSE, so SSE servers go through `mcp-remote`. Use `/mcp` in Junie to check or reconnect a server.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Air in JetBrains IDEs

| | |
|---|---|
| **Global** | `~/.jetbrains/mcp/mcp.json` (`%USERPROFILE%\.jetbrains\mcp\mcp.json` on Windows) |
| **Detected by** | `~/.jetbrains` |

This is the Air plugin inside JetBrains IDEs, not the standalone Air app. It reads one global file and has no project-level MCP file. An entry with a `command` runs locally and one with a `url` connects over HTTP, so Kumi writes no `type`. Air in IDEs doesn't support SSE, so SSE servers go through `mcp-remote`.

After installing, open **Settings | AI | Air | MCP Servers** in the IDE and reload the list to see the server. Air turns on new servers by itself, and the change applies to the next agent session you start.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Zed

| | |
|---|---|
| **Global** | macOS: `~/.config/zed/settings.json`<br>Linux: `~/.config/zed/settings.json` (follows `$XDG_CONFIG_HOME`)<br>Windows: `%APPDATA%\Zed\settings.json` |
| **Project** | `<project>/.zed/settings.json` |
| **Detected by** | `zed` on `PATH`, or the config folder, or `Zed.app` (macOS) |

Zed keeps MCP servers under `context_servers` in its main settings file, alongside every other setting. Kumi edits only its own entry and keeps your comments. An entry with a `command` runs locally and one with a `url` connects over Streamable HTTP, so Kumi writes no `type`. SSE servers go through `mcp-remote`.

Zed picks up the change without a restart. Look for a green dot under **Settings | AI | MCP Servers**. Servers in a project's `.zed/settings.json` only start once you trust that project.

::: code-group

```jsonc [Local package]
{
  "context_servers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```jsonc [Hosted]
{
  "context_servers": {
    "context7": {
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Cline

| | |
|---|---|
| **Global** | `~/.cline/data/settings/cline_mcp_settings.json` (`%USERPROFILE%\.cline\data\settings\cline_mcp_settings.json` on Windows). Moved by `$CLINE_MCP_SETTINGS_PATH` (the file itself), `$CLINE_DATA_DIR` (replaces `~/.cline/data`) or `$CLINE_DIR` (replaces `~/.cline`). |
| **Detected by** | `cline` on `PATH`, or `~/.cline` |

The Cline CLI and the Cline extension for VS Code share this file, so one install covers both. Older versions of the extension kept the file in VS Code's extension storage, and current ones move those servers here. Cline has no project-level MCP file.

Kumi always writes `type`, because Cline reads a `url` without one as the legacy SSE transport: `stdio`, `streamableHttp` or `sse`. Cline watches the file and reconnects without a restart. To check, open the **MCP Servers** view in the extension, or run `cline mcp` in the CLI.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "type": "streamableHttp",
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Hermes Agent

| | |
|---|---|
| **Global** | `~/.hermes/config.yaml` (`%LOCALAPPDATA%\hermes\config.yaml` on Windows), or `$HERMES_HOME/config.yaml` |
| **Detected by** | `hermes` on `PATH`, or the Hermes home folder |

Nous Research's Hermes Agent keeps its MCP servers under `mcp_servers` in its YAML config, next to all its other settings. Kumi edits only the lines of the server's own entry and leaves the rest of the file byte for byte. It refuses to edit a file where `mcp_servers` is written as an inline `{ … }` mapping. Hermes has no project-level MCP file. Kumi writes the default profile's config. For a named profile, point `HERMES_HOME` at that profile's folder.

An entry with a `command` runs locally and one with a `url` connects over Streamable HTTP. SSE servers get `transport: sse`. Kumi doesn't wrap `npx` on Windows, because Hermes finds `npx.cmd` itself. The gateway picks up changes on its own. In a running `hermes` session, use `/reload-mcp`. Hermes-only fields such as `tools`, `enabled` or `auth: oauth` aren't managed by Kumi, and reinstalling a server from Kumi replaces its whole entry.

::: code-group

```yaml [Local package]
mcp_servers:
  context7:
    command: "npx"
    args: ["-y", "@upstash/context7-mcp@4.4.4"]
    env:
      CONTEXT7_API_KEY: "…"
```

```yaml [Hosted]
mcp_servers:
  context7:
    url: "https://mcp.context7.com/mcp"
    headers:
      Authorization: "Bearer …"
```

:::

## Antigravity

| | |
|---|---|
| **Global** | `~/.gemini/config/mcp_config.json` (`%USERPROFILE%\.gemini\config\mcp_config.json` on Windows) |
| **Project** | `.agents/mcp_config.json` |
| **Detected by** | `agy`, `antigravity`, `antigravity-ide` or `agy-ide` on `PATH`, or Antigravity's folders: `~/.gemini/config`, `~/.gemini/antigravity*`, `~/.antigravity`, `~/.antigravity-ide` |

Google's Antigravity app, Antigravity IDE and the `agy` CLI share one language server and one global MCP file, so one install covers all three. Antigravity 1.x kept the file in `~/.gemini/antigravity/`, and current versions move it to `~/.gemini/config/`. Antigravity also uses `~/.gemini`, like Gemini CLI, but in a separate file. Servers packaged in Antigravity plugins aren't managed by Kumi.

An entry with a `command` runs locally and one with a `serverUrl` connects over Streamable HTTP. Antigravity flags a `type` field, so Kumi doesn't write one. Kumi writes `serverUrl` because every Antigravity version reads it. Current versions also accept `url`, and Kumi reads both. Antigravity doesn't support the legacy SSE transport, so SSE servers go through `mcp-remote`. Antigravity-only fields such as `cwd`, `disabled` or `disabledTools` aren't managed by Kumi, and reinstalling a server from Kumi replaces its whole entry.

Use **Refresh** in Antigravity's MCP Servers settings to load the change, or `/mcp` in the CLI.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "serverUrl": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## goose

| | |
|---|---|
| **Global** | `~/.config/goose/config.yaml` (`%APPDATA%\Block\goose\config\config.yaml` on Windows), or `$GOOSE_PATH_ROOT/config/config.yaml` |
| **Detected by** | the config folder, or `Goose.app` (macOS), or `%LOCALAPPDATA%\Programs\Goose` (Windows) |

[goose](https://goose-docs.ai) calls MCP servers *extensions* and keeps them under `extensions` in its YAML config, next to all its other settings. goose Desktop and the `goose` CLI share the file, so one install covers both. Kumi edits only the lines of the server's own entry and leaves the rest of the file byte for byte. It refuses to edit a file where `extensions` is written as an inline `{ … }` mapping. goose has no project-level MCP file. Start a new session to load the change.

Kumi doesn't detect goose by its command, because a database migration tool is also called `goose`. If you only have the CLI, run `goose configure` once to create the config folder.

goose's own extensions, such as `developer` and `memory`, live under the same key. Kumi doesn't list them, and doesn't let a server take one of their names, because goose would put its own extension back. goose ignores case in names, so Kumi writes the key in lowercase and keeps the name you chose in `name`.

goose doesn't support the legacy SSE transport, so SSE servers go through `mcp-remote`. Kumi doesn't wrap `npx` on Windows, because goose finds `npx.cmd` itself. goose-only fields such as `env_keys`, `available_tools` or `client_id` aren't managed by Kumi, and reinstalling a server from Kumi replaces its whole entry and turns it on.

::: code-group

```yaml [Local package]
extensions:
  context7:
    name: "context7"
    enabled: true
    type: "stdio"
    cmd: "npx"
    args: ["-y", "@upstash/context7-mcp@4.4.4"]
    envs:
      CONTEXT7_API_KEY: "…"
    timeout: 300
```

```yaml [Hosted]
extensions:
  context7:
    name: "context7"
    enabled: true
    type: "streamable_http"
    uri: "https://mcp.context7.com/mcp"
    headers:
      Authorization: "Bearer …"
    timeout: 300
```

:::

## Kiro

| | |
|---|---|
| **Global** | `~/.kiro/settings/mcp.json`, or `$KIRO_HOME/settings/mcp.json` |
| **Project** | `.kiro/settings/mcp.json` |
| **Detected by** | `kiro` or `kiro-cli` on `PATH`, or the config folder, or `Kiro.app` (macOS), or `%LOCALAPPDATA%\Programs\Kiro` (Windows) |

[Kiro](https://kiro.dev) IDE and the `kiro-cli` CLI share both files, so one install covers both. When a server is in both files, the project's one wins. Kiro watches the files and reconnects the servers that changed, so there's nothing to restart.

An entry with a `command` runs locally and one with a `url` connects to a hosted server. Kiro works out Streamable HTTP or SSE itself, so Kumi doesn't write a `type`. Kiro only accepts `https://` addresses, except for servers on your own computer. Servers defined in a custom agent or packaged in a Power aren't managed by Kumi. Neither are Kiro-only fields such as `autoApprove`, `disabledTools` or `oauth`, and reinstalling a server from Kumi replaces its whole entry and turns it on.

Kiro's documentation describes `KIRO_HOME` for the CLI. If you set it, check that Kiro IDE uses the same folder.

A custom agent in Kiro only sees the skills listed in its `resources`.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Devin

| | |
|---|---|
| **Global** | `~/.config/devin/mcp_config.json` (`%APPDATA%\devin\mcp_config.json` on Windows) |
| **Project** | `<project>/.devin/mcp_config.json` |
| **Local** | `<project>/.devin/mcp_config.local.json` |
| **Detected by** | `devin` or `devin-desktop` on `PATH`, or the config folder, or `Devin.app` (macOS), or `%LOCALAPPDATA%\Programs\Devin` (Windows) |

[Devin Desktop](https://devin.ai), formerly Windsurf, and the `devin` CLI share these files, so one install covers both. When a server is in more than one, local wins over project, and project wins over global. Start a new session to use a server you just installed.

**Local** is for servers only you use in a project. The file is inside the project, and Kumi doesn't add it to `.gitignore`, so check that Git ignores it before you put secrets there. Kumi reminds you when you review the install.

Devin needs version 3000.3 or later to read these files. Older versions kept servers in `config.json`, and Devin moves them when it updates. Windsurf's own files in `~/.codeium`, which the Windsurf plugin for JetBrains IDEs uses, aren't managed by Kumi.

Devin also imports servers from Claude Code, OpenCode and Zed, and project servers from Grok Build (Cursor), so a server you installed there may already work in Devin. Kumi marks Devin **will see it too**, even if you turned this off in Devin. It doesn't for Claude Code's local scope, or if you moved an app's config to another folder. To stop the import, turn the app off under `read_config_from` in Devin's `config.json`. The same setting covers the skills it reads from other apps' folders.

Kumi writes `"transport": "http"` or `"sse"` for hosted servers and nothing for local ones. Devin-only fields such as `disabled`, `disabledTools` or `oauthClientId` aren't managed by Kumi, and reinstalling a server from Kumi replaces its whole entry and turns it on.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "url": "https://mcp.context7.com/mcp",
      "transport": "http",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Factory Droid

| | |
|---|---|
| **Global** | `~/.factory/mcp.json` |
| **Project** | `<project>/.factory/mcp.json` |
| **Detected by** | `droid` or `factory-desktop` on `PATH`, or `~/.factory` |

[Droid](https://factory.ai) reloads these files when they change, so there's nothing to restart. It also reads `.factory/mcp.json` in the folders above a project, but Kumi only shows the ones in folders you add.

::: danger Keep secrets out of the project file
Droid's project file is meant to be committed. Install a server with secrets as **Global** instead.
:::

Droid's `/mcp` screen can't remove a project server, but Kumi can.

If you turn a project server off in Droid, it saves a copy to your global file, and the project file stays as it was. After you remove that server from the project, remove the copy too.

Droid expands `${NAME}` in `env` and `headers` from your environment. Droid-only fields such as `disabled`, `disabledTools`, `timeout` or `oauth` aren't managed by Kumi, and reinstalling a server from Kumi replaces its whole entry and turns it on. If your organization limits which servers are allowed, a blocked one stays in the file but Droid doesn't load it.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## OpenClaw

| | |
|---|---|
| **Global** | `~/.openclaw/openclaw.json`. Moved by `$OPENCLAW_CONFIG_PATH` (the file itself), `$OPENCLAW_STATE_DIR` (replaces `~/.openclaw`), `$OPENCLAW_PROFILE` (uses `~/.openclaw-<name>`) or `$OPENCLAW_HOME` (replaces your home folder). |
| **Detected by** | `openclaw` on `PATH`, or the config folder or file |

[OpenClaw](https://openclaw.ai) keeps servers next to its other settings, and Kumi only changes the server's own entry. The Gateway watches the file, so the next turn uses the change and there's nothing to restart. If you set `gateway.reload.mode` to `off`, restart the Gateway yourself. OpenClaw has no project-level MCP file.

Kumi edits the file on this computer. If your Gateway runs on another one, install the server there.

OpenClaw also accepts JSON5, such as keys without quotes. Kumi reads JSON with comments and trailing commas, but refuses a file that uses more of JSON5 than that. OpenClaw writes plain JSON whenever it saves the file itself, for example after `openclaw mcp add`. Servers that come from another file through `$include` aren't shown in Kumi.

Kumi always writes `transport` for hosted servers, because OpenClaw reads a `url` without one as SSE. To sign in to a server that uses OAuth, add `"auth": "oauth"` to its entry and run `openclaw mcp login <name>`. OpenClaw-only fields such as `enabled`, `auth`, `cwd` or `toolFilter` aren't managed by Kumi, and reinstalling a server from Kumi replaces its whole entry and turns it on.

OpenClaw replaces `${NAME}` with the variable from its environment, and `openclaw mcp doctor` warns about secrets written directly in the file.

::: code-group

```json [Local package]
{
  "mcp": {
    "servers": {
      "context7": {
        "command": "npx",
        "args": ["-y", "@upstash/context7-mcp@4.4.4"],
        "env": { "CONTEXT7_API_KEY": "…" }
      }
    }
  }
}
```

```json [Hosted]
{
  "mcp": {
    "servers": {
      "context7": {
        "url": "https://mcp.context7.com/mcp",
        "headers": { "Authorization": "Bearer …" },
        "transport": "streamable-http"
      }
    }
  }
}
```

:::

## Qwen Code

| | |
|---|---|
| **Global** | `~/.qwen/settings.json`, or `$QWEN_HOME/settings.json` |
| **Project** | `<project>/.qwen/settings.json` |
| **Detected by** | `qwen` on `PATH`, or the config folder |

[Qwen Code](https://github.com/QwenLM/qwen-code) keeps servers next to its other settings, and Kumi only changes the server's own entry. When a server is in both files, the project's one wins. A running session picks up the change, so there's nothing to restart.

Qwen Code asks you to approve a project server the first time it sees it, and again when it changes. If you turned on trusted folders, it connects no servers in a folder you don't trust, global ones included.

Qwen Code also reads a project's `.mcp.json`, so a server you installed there for Claude Code, Copilot CLI or VS Code also works in Qwen Code, once you approve it. Kumi marks Qwen Code **will see it too**.

Kumi writes `httpUrl` for Streamable HTTP servers and `url` for SSE ones, because that is how Qwen Code tells them apart. It ignores `type`. Qwen-only fields such as `trust`, `timeout`, `includeTools` or `oauth` aren't managed by Kumi, and reinstalling a server from Kumi replaces its whole entry. If a server doesn't show up, check the `mcp.allowed` and `mcp.excluded` lists in your settings.

Qwen Code replaces `$NAME` and `${NAME}` in its settings with variables from your environment.

::: code-group

```json [Local package]
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@4.4.4"],
      "env": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```json [Hosted]
{
  "mcpServers": {
    "context7": {
      "httpUrl": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Kilo Code

| | |
|---|---|
| **Global** | `~/.config/kilo/kilo.jsonc` on every platform (follows `$XDG_CONFIG_HOME`) |
| **Project** | `<project>/.kilo/kilo.jsonc` |
| **Detected by** | `kilo` or `kilocode` on `PATH`, or the config folder |

The [Kilo Code](https://kilo.ai) CLI and its VS Code and JetBrains extensions read the same files.

Kilo can have several config files and merges them. Like Kilo, Kumi uses the first one that exists, and creates `kilo.jsonc` if there is none:

- **Global**, in `~/.config/kilo`: `kilo.jsonc`, `kilo.json`, `opencode.jsonc`, `opencode.json`, `config.json`.
- **Project**: `kilo.jsonc` or `kilo.json`, first in `.kilo`, then in `.kilocode`, then in the project folder itself.

Kumi only shows the servers in that one file. Kilo also reads a project's `opencode.json` and `opencode.jsonc`, so a server you installed there for OpenCode also works in Kilo Code. Kumi marks Kilo Code **will see it too**.

Entries look like OpenCode's, but sit directly under `mcp`. Kilo also accepts servers under `mcp.servers`, which Kumi doesn't show. For a remote server, Kilo tries Streamable HTTP first and then SSE, so Kumi writes both the same way. Fields such as `enabled`, `timeout` or `oauth` aren't managed by Kumi, and reinstalling a server from Kumi replaces its whole entry.

If a session is already open, run `/reload` in it to load the change.

`{env:NAME}` in the global config is replaced with a variable from your environment. Kilo doesn't allow it in a project's config, and skips a project server that has one in its headers.

::: code-group

```jsonc [Local package]
{
  "mcp": {
    "context7": {
      "type": "local",
      "command": ["npx", "-y", "@upstash/context7-mcp@4.4.4"],
      "environment": { "CONTEXT7_API_KEY": "…" }
    }
  }
}
```

```jsonc [Hosted]
{
  "mcp": {
    "context7": {
      "type": "remote",
      "url": "https://mcp.context7.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}
```

:::

## Windows

On Windows, `npx`, `npm`, `pnpm`, `pnpx`, `yarn` and `bunx` are `.cmd` shims that most apps can't start directly, so Kumi wraps them (except for Hermes Agent and goose, which resolve them themselves):

```json
{
  "command": "cmd",
  "args": ["/c", "npx", "-y", "@upstash/context7-mcp@4.4.4"]
}
```

## Missing your app?

[Open an issue](https://github.com/tvcsantos/kumi/issues) to ask for it. Each app is one adapter, so you can also add it yourself. [Adding an app](../contributing/adding-an-app) shows how.
