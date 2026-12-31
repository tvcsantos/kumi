![Kumi — MCP servers and Agent Skills](docs/public/kumi-banner.svg)

<p align="center">
  <a href="https://github.com/tvcsantos/kumi/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/tvcsantos/kumi/ci.yml?branch=main&amp;label=CI"></a>
  <a href="https://github.com/tvcsantos/kumi/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/tvcsantos/kumi"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/tvcsantos/kumi"></a>
</p>

# Kumi

Kumi is a desktop app for finding, installing and managing MCP servers and [Agent Skills](https://agentskills.io) across your AI tools.

[Documentation](https://tvcsantos.github.io/kumi/) · [Supported apps](#supported-apps)

<a href="https://tvcsantos.github.io/kumi/guide/discover">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/discover-dark.png">
    <img src="docs/screenshots/discover.png" alt="Kumi’s Discover screen showing featured MCP servers and registry filters">
  </picture>
</a>

> **Why Kumi?** In Japanese, *kumi* (組) means “group” or “set.” The name also echoes *kumihimo*, the craft of braiding cords. Kumi brings your servers and skills together and weaves them into the tools you use.

## Motivation

Switching AI apps can feel like starting a new job at your own company. Where are the files? How does the team work? Didn’t we go through all this yesterday?

You’ve already connected one assistant to your team’s tools and files through MCP servers. You’ve also given it Agent Skills, reusable instructions for everyday tasks like drafting release notes, analyzing data, or reviewing code. Open a second app, and you may have to set up both all over again.

Kumi lets you choose which servers and skills go into each app and where to use them. That way, you can try a new assistant without spending the afternoon getting it up to speed.

## Key features

- **Take your setup with you.** Trying a new AI app? Pick the servers and skills you already use and install them in the new app without hunting down settings or copying files.
- **Keep work and personal projects separate.** Use a writing skill everywhere, but keep your team’s release checklist in the project it belongs to.
- **See what each assistant can use.** If a skill works in one app and seems to be missing in another, check which apps can see it. Kumi also shows servers and skills you installed by hand.
- **Try a server before you commit.** Search the public catalog or your team’s own collection, test the connection and see which tools the server offers before you install it.
- **Know what’s about to change.** Review the edits Kumi will make to each app’s settings before you approve them. If you change your mind, restore the previous settings from a backup.

## Quick start

Give an AI app you already use a new tool by installing your first MCP server.

1. **Install Kumi.** [Download the latest release](https://github.com/tvcsantos/kumi/releases/latest) for macOS, Windows or Linux. Open Kumi and click **Start** to use the default server catalog.
2. **Find a server.** In **Discover**, search for a service you use. Open a server you trust and click **Install**.
3. **Test the connection.** Fill in any required settings, check **What will run** and click **Test connection**. When you see the server’s tools or **Server is up**, click **Continue**.
4. **Choose one app.** Select your [AI app](#supported-apps) and choose **Global** to use the server across all your projects.
5. **Review and install.** Check the proposed changes and click **Install to … apps**. On the **Done** screen, click **View installed** to see the server listed for your app. Restart the app if prompted.

See the [installation guide](https://tvcsantos.github.io/kumi/guide/installation) for platform-specific help and Homebrew instructions, or follow the [Agent Skills walkthrough](https://tvcsantos.github.io/kumi/guide/skills) to teach your assistant a new task.

## Supported apps

<table>
  <thead>
    <tr>
      <th rowspan="2">App</th>
      <th colspan="3">MCP server scopes</th>
      <th colspan="2">Agent Skills</th>
    </tr>
    <tr><th>Global</th><th>Project</th><th>Local</th><th>Global</th><th>Project</th></tr>
  </thead>
  <tbody align="center">
    <tr><td align="left">Air in JetBrains IDEs</td><td>✓</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>
    <tr><td align="left">Antigravity</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Claude Code</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Claude Desktop</td><td>✓</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>
    <tr><td align="left">Cline</td><td>✓</td><td>—</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Devin</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Factory Droid</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">GitHub Copilot CLI</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">goose</td><td>✓</td><td>—</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Grok Build (Cursor)</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Hermes Agent</td><td>✓</td><td>—</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Junie (JetBrains)</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Kilo Code</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Kiro</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">OpenAI Codex</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">OpenClaw</td><td>✓</td><td>—</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">OpenCode</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Pi</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Qwen Code</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Visual Studio (GitHub Copilot)</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">VS Code (GitHub Copilot)</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td align="left">Zed</td><td>✓</td><td>✓</td><td>—</td><td>✓</td><td>✓</td></tr>
  </tbody>
</table>

**Global** applies across your projects. **Project** keeps a server or skill in one project where you can share it with your team. **Local** gives you a private MCP server setup for one project.

See the [app compatibility guide](https://tvcsantos.github.io/kumi/reference/apps) for details on MCP server and Agent Skill support in each app.

## Development

You’ll need Git, Node.js 24 and npm. If you already have a copy of the repository, open a terminal in its root folder and skip ahead to [Install dependencies](#install-dependencies).

### Clone the repository

```sh
git clone https://github.com/tvcsantos/kumi.git
cd kumi
```

### Install dependencies

```sh
npm ci
```

### Run the checks and tests

```sh
npm run typecheck
npm test
```

### Build the desktop app

```sh
npm run build
```

A successful build puts the compiled app in `out/`.

### Run Kumi locally

Start the app with live updates as you edit.

```sh
npm run dev
```

See the [development guide](https://tvcsantos.github.io/kumi/contributing/development) for testing with a temporary home folder, building installers and running the docs locally. The [architecture guide](https://tvcsantos.github.io/kumi/contributing/architecture) explains the source layout, and the [release guide](https://tvcsantos.github.io/kumi/contributing/releasing) covers publishing.

## Contributing

Thanks for helping improve Kumi! Before you get started, take a look at our [contributing guide](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Kumi is available under the [MIT License](LICENSE).
