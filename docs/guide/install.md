# Install a server

Found a server you like? Click **Install** on its detail page and a wizard walks you through five steps: **Configure**, **Test**, **Choose apps**, **Review** and **Done**. Your config files stay untouched until you confirm on the review step.

## 1. Configure

![Install wizard: configure step](../screenshots/install-configure.png){.shot .light-only}
![Install wizard: configure step](../screenshots/install-configure-dark.png){.shot .dark-only}

### How to run it

Some servers come in more than one [variant](./discover#ways-to-run-it), each marked **runs locally** or **hosted**. Kumi preselects the easiest one it can install:

1. A hosted variant, since there's nothing to install.
2. Otherwise a local variant whose runtime you already have.
3. Otherwise the one whose runtime is easiest to get: Node.js, then uv, Docker and .NET.

Missing a runtime, such as `npx` or `uvx`? Kumi warns you and tells you how to get it. You can carry on without it, but the server won't start until it's there. Install it, switch back to Kumi, and the warning clears by itself.

### Server name

This is what the server is called in each app's config. Kumi suggests a short one, so `io.github.github/github-mcp-server` becomes `github`. Names can contain letters, digits, `-` and `_`.

### Settings

No JSON to write. Kumi builds the form from the server's `server.json`:

| Group | Comes from |
|---|---|
| Environment variables | `packages[].environmentVariables` |
| Arguments | `packages[].runtimeArguments` and `packageArguments` |
| Headers | `remotes[].headers` |
| URL variables | `{placeholders}` in a remote's URL |

Fields come with the registry's descriptions, defaults, choices and required flags. Secrets are masked, and arguments you can repeat take one value per line.

Curious what you're about to run? **What will run** shows the exact command or URL, with secrets masked. When you're ready, click **Test connection**.

## 2. Test

![Install wizard: test step](../screenshots/install-test.png){.shot .light-only}
![Install wizard: test step](../screenshots/install-test-dark.png){.shot .dark-only}

Before touching any config, Kumi [tests the server](./test-connection) with your settings. It starts a local server, or connects to a hosted one, and lists its tools.

::: warning This runs the server's code
Not sure about a server? Check **What will run** before you test it.
:::

- **It works:** click **Continue**. A server that signs in with OAuth shows **Server is up**, which counts as working.
- **It fails:** Kumi says why. Click **Back** to change the settings or **Test again** to retry. If you know the reason, such as a VPN you aren't connected to, **Continue anyway**.

### When does it test again?

You can go back to **Configure** at any point. What happens when you return to this step depends on what changed:

| Since the last test | Kumi |
|---|---|
| It passed, and you changed no settings | Shows the same result, with no waiting |
| You changed a setting | Tests the new settings |
| It failed | Tries again |

Renaming the server doesn't count as changing a setting.

## 3. Choose apps

![Install wizard: choose apps and scopes](../screenshots/install-targets.png){.shot .light-only}
![Install wizard: choose apps and scopes](../screenshots/install-targets-dark.png){.shot .dark-only}

Tick every app that should get the server. Ones Kumi didn't find are marked **not detected**, and you can still pick them.

### Scopes

Then decide, app by app, how far the server should reach:

| Scope | Meaning | Apps |
|---|---|---|
| **Global** | Every project. Saved in your user config. | all |
| **Project** | Saved in the repo (for example `.mcp.json`), so it's shared with your team. | all except Claude Desktop, Air in JetBrains IDEs, Cline, Hermes Agent, goose and OpenClaw |
| **Local** | This project, only for you. Claude Code keeps it in your user config, under the path of the project's main repository. Devin and Visual Studio keep it in the project, in `.devin/mcp_config.local.json` and `.vs/mcp.json`. | Claude Code, Visual Studio, Devin |

Project and Local need a folder, so click **Choose folder…**. Kumi remembers your folders and reads their configs in [Installed](./installed).

::: warning Secrets and project files
If a server has secrets, prefer **Global**. Kumi warns you in the review before it puts a secret in a file inside the project. It doesn't add Devin's or Visual Studio's local file to `.gitignore`, so check that Git ignores it.
:::

[Bundles](../reference/registry-format#bundles-mcpb) can't use **Project**: their config points at a folder on your machine, which your teammates don't have.

### Apps that share files

Some apps read each other's config, so one install can reach more than you ticked. Kumi marks those **will see it too**.

| If you tick | In a project, these see it too | Globally, these see it too |
|---|---|---|
| Claude Code | Copilot CLI, VS Code, Qwen Code, Devin, `grok` CLI | Devin, `grok` CLI |
| Copilot CLI | Claude Code, VS Code, Qwen Code, Devin, `grok` CLI | VS Code |
| VS Code | Claude Code, Copilot CLI, Qwen Code, Devin, `grok` CLI | Copilot CLI |
| OpenCode | Kilo Code, Devin | Devin |
| Grok Build (Cursor) | Visual Studio, Devin | – |
| Zed | Devin | Devin |

Visual Studio also uses `.mcp.json`, but keeps its own list of servers there, so tick it too if you want the server in it.

### Compatibility

Not every app can talk to every kind of server. When an app can't connect to a remote one from its config file, Kumi bridges the gap with [`mcp-remote`](https://www.npmjs.com/package/mcp-remote), a small stdio bridge, and marks the app **via mcp-remote**. The bridge needs Node.js. An app that can't use the server at all is marked **not supported**. See [Supported apps](../reference/apps#transports) for the full matrix.

### Secrets

::: danger Your secrets are saved in plain text
Kumi writes API keys and tokens into each app's config file **unencrypted**, just as if you'd typed them there yourself. Most apps can't read them from anywhere else. Anyone who can read the file can read your key, so never commit or share a config that holds one.
:::

Kumi is careful everywhere else. It masks secrets in the form, in **What will run** and in the review diff. Its own copy, kept so you don't retype it when editing, is encrypted with your OS keychain. No keychain? Kumi doesn't keep the secret at all, and asks again next time.

See [Secrets](./secrets) for the full story.

## 4. Review

![Install wizard: per-file diff preview](../screenshots/install-review.png){.shot .light-only}
![Install wizard: per-file diff preview](../screenshots/install-review-dark.png){.shot .dark-only}

Here's exactly what will change, as a diff for each config file, with secrets hidden. Every file is backed up before it's written.

Watch for these notes:

- **replaces existing**: a server with this name is already in that config.
- A reminder to restart the app. Claude Desktop only reads its config when it starts.
- A warning when a command isn't installed, a server is bridged through `mcp-remote`, or a secret goes into a file inside the project.

Kumi won't overwrite your own work by accident. If a config already has a server with that name and Kumi didn't put it there, that app is blocked. Go back and pick another name, or tick **Replace existing servers with the same name that Kumi didn't install**.

Happy with it? Click **Install to … apps** to write the files.

::: tip The preview is the contract
If a config file changes after the preview, say because an app saved it, Kumi refuses to write and asks you to review again. A preview also expires after 30 minutes.
:::

## 5. Done

That's it. Kumi lists the result for each app, the backup it took and anything left for you to do, such as restarting Claude Desktop. The test result is there again, with buttons to **Test again** or **View installed**.

## Editing an install

Changed your mind, or got a new token? Click **Edit** on the server in [Installed](./installed). The wizard reopens with your apps and previous values filled in, secrets included if the OS keychain is available. The server name and the way it runs stay as they are.
