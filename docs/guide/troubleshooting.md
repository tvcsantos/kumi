# Troubleshooting

## The server works in Kumi but not in my app

- **Restart the app.** Claude Desktop only reads its config at startup. Other apps may need a new session or a reload.
- **Check the scope.** A project-scoped server only shows up when the app is opened in that folder. Pi reads project configs only after you trust the project.
- **Check the runtime.** Your app starts the server itself, with its own `PATH`. If it was opened from the Dock or a launcher, it may not see a runtime installed through nvm, asdf or similar. Using an absolute path for the command (a [custom server](./custom-servers)) works around this.
- **Bridged servers need Node.js.** Servers routed through `mcp-remote` run `npx -y mcp-remote …`, so `npx` must be available to the app. When it isn't installed, the **Choose apps** step says so on each app that needs the bridge.

## A skill doesn't show up in my app

- **Start a new session**, or restart the app. Most apps look for skills when a session starts.
- **Check that the app sees it.** Expand the skill in **Installed → Skills**: *Seen by* lists the apps that read the folders it's in.
- **Zed: open a Zed Agent thread first.** Until then, its settings page says no global skills are installed. Threads with other agents don't use Zed's skills.
- **Check the project.** A skill installed for one project only works there. Pi, Junie and Hermes Agent also need you to trust the project first.
- **Check the skill's warnings** on its page in Discover. Some apps skip a skill whose `SKILL.md` has problems.
- **Claude Code, Hermes Agent or Kiro was installed later.** They don't read the shared folder (of Kiro, only the CLI does), so *All compatible apps* only adds them if they're there when you install. Click **Install again** on the skill's page.

## "…wasn't installed by Kumi"

There's already a server with that name in the config, and Kumi didn't put it there. Pick another server name, or on the review step tick **Replace existing servers with the same name that Kumi didn't install**. A backup is taken first.

## "The config file changed since the preview"

Something wrote the file between the preview and the install, often the app itself (Claude Code rewrites `~/.claude.json` regularly). Go back and review again; Kumi recomputes the edit against the new file.

## "This preview expired"

Previews are kept for 30 minutes. Review the changes again.

## "Refusing to write: the edit would change content outside this server entry"

A safety check stopped an edit that would have changed something other than the server. Your file was not touched. Please [open an issue](https://github.com/tvcsantos/kumi/issues) with the app and a copy of the config (with secrets removed).

## A config file shows an error in Installed

Kumi couldn't parse the file, usually because of a syntax error from a manual edit. Fix the file in an editor, or restore a backup from **Settings → Backups**. Kumi won't write to a file it can't parse.

## An app isn't detected

Kumi looks for the app's command on your `PATH` and for its config folder. If neither exists yet, the app shows as *not detected*, but you can still install into it; Kumi creates the config file.

If you keep an app's config somewhere else, set the variable the app uses (`CLAUDE_CONFIG_DIR`, `CODEX_HOME` or `XDG_CONFIG_HOME`) in your shell profile and restart Kumi. `PI_CODING_AGENT_DIR` is not read from the shell profile, so Kumi only sees it when it is launched from a terminal that has it set. See [Environment variables](../reference/environment).

## A registry won't save

Kumi checks a registry before saving it. The error says what went wrong:

- *No MCP Registry API found at …*: the URL doesn't serve `/servers`. Check the base URL; it usually ends in `/v0.1`.
- *The URL answered, but not like an MCP Registry*: the URL works, but isn't a registry. For a JSON file, choose **Static JSON file**.
- *401* or *403*: add or fix the registry's [headers](./registries#headers).
- *Secret headers can only be sent over https*: use an `https` URL.
- *Can't store secret headers securely*: the OS keychain isn't available. On Linux, make sure a Secret Service provider (GNOME Keyring, KWallet) is running.

## "unable to get local issuer certificate" or "self-signed certificate"

The server, or a proxy in between, uses a certificate from a CA that isn't public, such as a corporate or internal one. Kumi trusts the CAs your system trusts, so add the CA there:

- **macOS:** add it to the Keychain and mark it trusted ("Always Trust").
- **Windows:** import it into the Trusted Root Certification Authorities store.
- **Linux:** install it with your distro's tool, for example `update-ca-certificates` (Debian, Ubuntu) or `update-ca-trust` (Fedora, RHEL).

Or point `NODE_EXTRA_CA_CERTS` or `SSL_CERT_FILE` at a PEM bundle with the CA. See [Environment variables](../reference/environment#certificates). Restart Kumi afterwards.

This covers **Test connection** and registries. Your apps make their own connections, so they may need the same CA set up separately.

## "Couldn't decrypt the secret headers"

The keychain entry Kumi used is gone, for example after moving to a new machine. Edit the registry and enter the secret values again.

## The macOS app "is damaged and can't be opened"

The build isn't notarized, so Gatekeeper blocks the first launch. Allow it once with **Open Anyway** under **System Settings → Privacy & Security → Security**. Where macOS offers no such button, clear the quarantine flag instead; installing with [Homebrew](./installation#homebrew) does that for you. Step by step: [Installation → Disk image](./installation#disk-image).

## Starting fresh

Kumi keeps everything in its [data directory](../reference/data-directory). Quit Kumi and delete it to reset Kumi itself; your apps' config files are not affected.
