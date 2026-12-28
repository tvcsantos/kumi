# Settings

Most people never need to change a thing here. When you do, this page explains each section, in the order it appears on screen.

![Settings: theme, registries and skill sources](../screenshots/settings.png){.shot .light-only}
![Settings: theme, registries and skill sources](../screenshots/settings-dark.png){.shot .dark-only}

## Appearance

Pick a **Theme**: System, Light or Dark. System follows your computer's light or dark mode.

## MCP registries

This is where Kumi looks for MCP servers. You can add, edit and remove registries, or switch them on and off. Discover searches every one that's on. See [MCP registries](./registries).

## Skill sources

These are the Git repositories and folders where Kumi looks for skills. Add one, refresh it to check for a newer version now, or remove it. Removing a source leaves your installed skills alone. See [Skills](./skills#add-a-source).

## Private networks

Tell Kumi which hosts are only reachable on a VPN or office network, and it can explain why a test failed instead of leaving you guessing. A server whose host matches gets a **private network** badge, a note in the install wizard, and a specific hint when a test can't reach it. A [private package registry](./test-connection#packages-from-a-private-registry) whose host matches gets the VPN's name in its badge and messages. See [Servers on a private network](./test-connection#servers-on-a-private-network).

- **Include common private addresses** (on by default) covers names without a dot (`http://mcp:8080`, but not `localhost`), `*.internal`, `*.local`, `*.home.arpa`, and the private IP ranges `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10` and `fc00::/7`.
- **Your patterns** can be a host (`mcp.acme.com`), every host under a domain (`*.acme.com`, which doesn't match `acme.com` itself), or an IP address or range (`10.42.0.0/16`, `fd12::/16`). Give one a **VPN name** and Kumi uses it in messages, such as "connect to Acme GlobalProtect". Your patterns are checked before the built-in ones.
- **Check a URL** shows which pattern matches a URL or host you type.

An IP range matches when the URL has an IP in it. For a name, Kumi only looks up its address after a test times out, to see whether it points into one of the ranges.

## Updates

Kumi looks after itself. It asks GitHub for new releases when it starts and every few hours. Where it can update itself (macOS from the DMG, Windows, AppImage), it downloads the update in the background and installs it when you quit or click **Restart to update**. Homebrew installs show the `brew upgrade` command for their cask, and `.deb` installs link to the new package.

::: tip macOS asked for a password when you installed Kumi?
Then your account can't replace the app by itself. Kumi still downloads each update, but installs it only when you click **Install update** and enter an administrator's name and password. Cancel, and you stay on the version you have. To update without a password, keep Kumi in the **Applications** folder inside your home folder.
:::

- **Check for updates automatically** is on by default. When it's off, Kumi still checks, but only tells you about important and required updates. **Check for updates** on the About page always looks.
- **Channel** is stable releases only, or release candidates too. With Homebrew, the [cask you installed](./installation#homebrew) decides this: `kumi` has stable releases, and `kumi@rc` has release candidates too.

Some releases are marked:

- **Important**: the update banner can't be dismissed, and shows while the update downloads.
- **Required**, for serious security fixes: Kumi shows only an update screen until you update. It still lets you read the release notes, show the log, open About and quit. Kumi remembers this, so it applies from startup, offline included.

## Apps

Curious where an app keeps its files? This lists every app Kumi supports, whether it was found on your machine, and where its global MCP config and skills live. **Open** opens the config in your default editor, and **Reveal** shows it in Finder or Explorer. See [Supported apps](../reference/apps).

## Runtimes

Local MCP servers need a program to launch them: `npx`, `uvx`, `docker` or `dnx`. This shows where Kumi found each one, and how to get the ones you're missing. Installed one just now? Switch back to Kumi or click the refresh button. No restart needed.

## MCP config backups

Before Kumi changes one of the config files that list your MCP servers, it saves a copy. Find them here and click **Restore** to put a file back. The current file is backed up first, so you can change your mind. See [Backups](./installed#backups).

## Skill folder backups

The same safety net for skills: a copy of each skill folder Kumi has replaced or removed. **Restore** shows what will change first, then brings the skill back for the apps that had it. See [Backups](./skills#backups).

## About

The **About** page shows Kumi's version, the Electron, Chromium and Node.js versions it runs on, your platform, and Kumi's [data directory](../reference/data-directory).
