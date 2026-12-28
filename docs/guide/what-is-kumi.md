# What is Kumi?

Kumi is a desktop app that gives your AI tools new powers. It helps you find [MCP](https://modelcontextprotocol.io) servers, which connect an assistant to your files, databases and services, and [skills](./skills), which teach it how to get a task done. Then it sets them up in the apps you use, without you ever opening a config file.

> *Kumi* (組) means "group" or "set", and also "to braid", as in *kumihimo*, braided cord. Kumi gathers your servers and skills into one set and weaves them into every tool you use.

## The problem

You found a great MCP server, and you want it everywhere: in your editor, your terminal agent and your desktop chat app. Its README has a snippet for one of them. For the rest you're on your own, because every app does things its own way:

- **Its own file**, tucked away somewhere different on macOS, Windows and Linux. Some apps also read one from your project, and now there are two to keep straight.
- **Its own format.** JSON here, JSON with comments there, then TOML, then YAML. The snippet you copied only speaks one of them.
- **Its own names.** Apps can't even agree on what to call the list of servers, or where in the file it goes. Guess wrong and your server simply never shows up.
- **Its own quirks.** One wants a `type` field and another doesn't. One connects to a remote server directly, another needs a bridge to get there.

So "just add this server" turns into reading docs, reshaping JSON into TOML and pasting the same API key again and again, in files that also hold settings you tuned by hand. One slip can break them. Then the next server comes along, and a month later you can't remember which app has what.

[Skills](./skills) bring their own version of this headache. Plenty of apps happily share one folder, but others, like Claude Code, only look in theirs. Put a skill in the wrong place and your agent never learns it's there.

Kumi turns all of that into one job. Fill in the settings once, pick your apps and see every change before it's written. From then on, a single list shows you what's installed where.

## What Kumi does

1. **Browse** the official [MCP Registry](https://registry.modelcontextprotocol.io) and your own registries, private ones included, all in one search. Not listed anywhere? [Add it by hand](./custom-servers). See [Discover servers](./discover).
2. **Configure** without writing JSON. Kumi builds a form from the server's `server.json`, so you can see which settings it needs: environment variables, arguments, headers and URL variables. See [Install a server](./install).
3. **Install** into several apps at once, everywhere or for one project. You see a diff of every file before Kumi changes it.
4. **Manage** every server in every app from one list, even the ones you added by hand. Edit them, share them with more apps, remove them or restore a backup. See [Manage installed servers](./installed).
5. **Test** a server before you rely on it. Kumi connects to it and lists the tools it offers, or shows you why it couldn't. See [Test a connection](./test-connection).
6. **Teach** your agents new skills from any Git repository or a folder on your computer. Read every file first, then give each skill to all your apps or only some. See [Skills](./skills).

## What Kumi doesn't do

- **It doesn't sit between you and your servers.** Your apps start and talk to them as they always have, with Kumi open or closed. Kumi only writes the config. The one time it runs a server is to [test it](./test-connection), briefly, while you install it or when you ask.
- **It never runs anything from a skill.** Kumi puts the files in place. Running them is up to your agents, so [read a skill](./security#installing-a-skill) before you install it.
- **It doesn't host a registry.** There's no Kumi catalog to sign up for: servers come from the official MCP Registry and the registries you add.
- **It doesn't mess with your stuff.** Servers you added by hand show up in the list, but Kumi asks before changing or removing them, and the rest of each file stays yours. See [How Kumi edits configs](./safe-edits).

## Supported apps

Twenty-two apps, and counting. Install a server **globally** to have it everywhere, or in a **project** to keep it with that code. Some apps also have a **local** scope: that project, only for you.

| App | Server scopes | Skills |
|---|---|:-:|
| [Claude Desktop](../reference/apps#claude-desktop) | global | – |
| [Claude Code](../reference/apps#claude-code) | global, project, local | ✅ |
| [VS Code (GitHub Copilot)](../reference/apps#vs-code-copilot) | global, project | ✅ |
| [Visual Studio (GitHub Copilot, Windows only)](../reference/apps#visual-studio-copilot) | global, project, local | ✅ |
| [Grok Build (Cursor)](../reference/apps#cursor) | global, project | ✅ |
| [OpenAI Codex](../reference/apps#openai-codex) | global, project | ✅ |
| [GitHub Copilot CLI](../reference/apps#github-copilot-cli) | global, project | ✅ |
| [OpenCode](../reference/apps#opencode) | global, project | ✅ |
| [Pi](../reference/apps#pi) | global, project | ✅ |
| [Junie](../reference/apps#junie) | global, project | ✅ |
| [Air in JetBrains IDEs](../reference/apps#air-in-jetbrains-ides) | global | – |
| [Zed](../reference/apps#zed) | global, project | ✅ |
| [Cline](../reference/apps#cline) | global | ✅ |
| [Hermes Agent](../reference/apps#hermes-agent) | global | ✅ |
| [Antigravity](../reference/apps#antigravity) | global, project | ✅ |
| [goose](../reference/apps#goose) | global | ✅ |
| [Kiro](../reference/apps#kiro) | global, project | ✅ |
| [Devin](../reference/apps#devin) | global, project, local | ✅ |
| [Factory Droid](../reference/apps#factory-droid) | global, project | ✅ |
| [OpenClaw](../reference/apps#openclaw) | global | ✅ |
| [Qwen Code](../reference/apps#qwen-code) | global, project | ✅ |
| [Kilo Code](../reference/apps#kilo-code) | global, project | ✅ |

The [Supported apps](../reference/apps) reference lists each app's config file, format, transports and skills folders, with an example of what Kumi writes.

## Next steps

- [Install Kumi](./installation)
- [Walk through the first run](./first-run)
