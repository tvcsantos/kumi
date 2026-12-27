# Settings

![Settings: registries, secrets and detected apps](../screenshots/settings.png){.shot .light-only}
![Settings: registries, secrets and detected apps](../screenshots/settings-dark.png){.shot .dark-only}

## Appearance

**Theme**: System, Light or Dark. System follows your computer's light or dark mode.

## MCP registries

Where Kumi looks for MCP servers. Discover searches every registry that's turned on. Add, edit, remove and turn registries on and off. See [MCP registries](./registries).

## Skill sources

Git repositories, and folders on your computer, where Kumi looks for skills. Add one, refresh it to look for a newer version now, or remove it; installed skills stay. See [Skills](./skills#add-a-source).

## Private networks

Hosts that are only reachable on a VPN or office network. A server whose host matches gets a **private network** badge, a note in the install wizard, and a specific hint when a test can't reach it. A [private package registry](./test-connection#packages-from-a-private-registry) whose host matches gets the VPN's name in its badge and messages. See [Servers on a private network](./test-connection#servers-on-a-private-network).

- **Include common private addresses**: on by default. Names without a dot (`http://mcp:8080`, but not `localhost`), `*.internal`, `*.local`, `*.home.arpa`, and the private IP ranges `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10` and `fc00::/7`.
- **Your patterns**: a host (`mcp.acme.com`), every host under a domain (`*.acme.com`, which doesn't match `acme.com` itself), or an IP address or range (`10.42.0.0/16`, `fd12::/16`). Each can have a **VPN name**, used in messages: "connect to Acme GlobalProtect". Your patterns are checked before the built-in ones.
- **Check a URL**: type a URL or host to see which pattern matches it.

An IP range matches when the URL has an IP in it. For a name, Kumi only looks up its address after a test times out, to see whether it points into one of the ranges.

## Secrets

The default secrets mode for new installs. You can still change it per install. See [Secrets](./secrets).

- **Write secrets into config files** (works everywhere)
- **Use the app's secure storage where available** (VS Code)

## Updates

Kumi asks GitHub for new releases when it starts and every few hours. Where it can update itself (macOS from the DMG, Windows, AppImage), it downloads the update in the background and installs it when you quit or click **Restart to update**. Homebrew installs show the `brew upgrade` command for their cask, and `.deb` installs link to the new package.

If macOS asked for a password when you dragged Kumi to Applications, your account can't replace the app by itself. Kumi still downloads the update, but installs it only when you click **Install update** and enter an administrator's name and password in the macOS prompt. Cancel, and you stay on the version you have. To update without a password, keep Kumi in the **Applications** folder inside your home folder instead.

- **Check for updates automatically**: on by default. When it's off, Kumi still checks, but only tells you about important and required updates. **Check for updates** on the About page always looks.
- **Channel**: stable releases only, or release candidates too. With Homebrew, the [cask you installed](./installation#homebrew) decides this: `kumi` has stable releases, and `kumi@rc` has release candidates too.

Some releases are marked:

- **Important**: the update banner can't be dismissed, and shows while the update downloads.
- **Required**, for serious security fixes: Kumi shows only an update screen until you update. It still lets you read the release notes, show the log, open About and quit. Kumi remembers this, so it applies from startup, offline included.

## Apps

Every app Kumi supports, whether it was detected on this machine, and where it keeps its global MCP config and its skills. **Open** opens the file in your default editor; the folder button shows it in Finder or Explorer. See [Supported apps](../reference/apps).

## Runtimes

The programs local MCP servers need (`npx`, `uvx`, `docker`, `dnx`), where Kumi found each one, and how to install the missing ones. After installing one, switch back to Kumi or click the refresh button, and Kumi looks again without needing a restart.

## Backups

Every config file Kumi has changed, with a copy from right before each change. Restore puts the file back; the current file is backed up first. See [Backups](./installed#backups).

## Skill backups

Every skill folder Kumi has replaced or removed. Restore shows what changes first, and brings the skill back for the apps that had it. See [Backups](./skills#backups).

## About

The **About** page shows Kumi's version, the Electron, Chromium and Node.js versions it runs on, your platform, and Kumi's [data directory](../reference/data-directory).
