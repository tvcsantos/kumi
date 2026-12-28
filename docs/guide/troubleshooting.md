# Troubleshooting

Something not behaving? Find your problem below. The headings match what you see in the app where possible.

## The server works in Kumi but not in my app

A server that passes its test but is missing or failing in your app usually comes down to one of these:

- **Restart the app.** Claude Desktop only reads its config at startup. Other apps may need a new session or a reload.
- **Check the scope.** A project-scoped server only shows up when the app is opened in that folder. Pi reads project configs only after you trust the project.
- **Check the runtime.** Your app starts the server itself, with its own `PATH`. If it was opened from the Dock or a launcher, it may not see a runtime installed through nvm, asdf or similar. To get around this, add it as a [custom server](./custom-servers) with the full path to the command.
- **Bridged servers need Node.js.** Servers routed through `mcp-remote` run `npx -y mcp-remote …`, so `npx` must be available to the app. When it isn't installed, the **Choose apps** step says so on each app that needs the bridge.

## A skill doesn't show up in my app

- **Start a new session**, or restart the app. Most apps look for skills when a session starts.
- **Check that the app sees it.** Expand the skill in **Installed → Skills**: *Seen by* lists the apps that read the folders it's in.
- **Zed: open a Zed Agent thread first.** Until then, its settings page says no global skills are installed. Threads with other agents don't use Zed's skills.
- **Check the project.** A skill installed for one project only works there. Pi, Junie and Hermes Agent also need you to trust the project first.
- **Check the skill's warnings** on its page in Discover. Some apps skip a skill whose `SKILL.md` has problems.
- **Claude Code, Hermes Agent or Kiro was installed later.** They don't read the shared folder (of Kiro, only the CLI does), so *All compatible apps* only adds them if they're there when you install. Click **Install again** on the skill's page.

## "…wasn't installed by Kumi"

Your config already has a server with that name, and Kumi didn't put it there, so it won't overwrite it without asking. Pick another server name, or tick **Replace existing servers with the same name that Kumi didn't install** on the review step. Kumi backs the file up first.

## "The config file changed since the preview"

Something else saved the file while you were reviewing. It's often the app itself, since Claude Code rewrites `~/.claude.json` regularly. Go back and review again, and Kumi works out the edit against the new file.

## "This preview expired"

Kumi keeps a preview for 30 minutes. Review the changes again to get a fresh one.

## "Refusing to write: the edit would change content outside this server entry"

Your file is safe and hasn't been touched. A safety check stopped an edit that would have changed something other than the server. Please [open an issue](https://github.com/tvcsantos/kumi/issues) with the app and a copy of the config (with secrets removed).

## A config file shows an error in Installed

Kumi couldn't read the file, usually because a manual edit left a syntax error in it. Fix it in an editor, or restore a backup from **Settings → MCP config backups**. Until then, Kumi won't write to it.

## An app isn't detected

Kumi looks for the app's command on your `PATH` and for its config folder. If it finds neither, the app shows as *not detected*. You can still install into it, and Kumi creates the config file.

If you keep an app's config somewhere else, set the variable the app uses (for example `CLAUDE_CONFIG_DIR`, `CODEX_HOME` or `XDG_CONFIG_HOME`) in your shell profile and restart Kumi. See [Environment variables](../reference/environment).

## A registry won't save

Kumi checks a registry before saving it. The error says what went wrong:

| Error | What to do |
|---|---|
| *No MCP Registry API found at …* | The URL doesn't serve `/servers`. Check the base URL, which usually ends in `/v0.1`. |
| *The URL answered, but not like an MCP Registry* | The URL works but isn't a registry. For a JSON file, choose **Static JSON file**. |
| *401* or *403* | Add or fix the registry's [headers](./registries#headers). |
| *Secret headers can only be sent over https* | Use an `https` URL. |
| *Can't store secret headers securely* | The OS keychain isn't available. On Linux, make sure GNOME Keyring, KWallet or another Secret Service provider is running. |

## "unable to get local issuer certificate" or "self-signed certificate"

The server, or a proxy in between, uses a certificate from a CA that isn't public, such as a corporate or internal one. Kumi trusts the CAs your system trusts, so add the CA there:

- **macOS:** add it to the Keychain and mark it trusted ("Always Trust").
- **Windows:** import it into the Trusted Root Certification Authorities store.
- **Linux:** install it with your distro's tool, for example `update-ca-certificates` (Debian, Ubuntu) or `update-ca-trust` (Fedora, RHEL).

Or point `NODE_EXTRA_CA_CERTS` or `SSL_CERT_FILE` at a PEM bundle with the CA. See [Environment variables](../reference/environment#certificates). Restart Kumi afterwards.

::: tip Your apps need it too
This fixes **Test connection** and registries. Your apps make their own connections, so you may need to set up the same CA for them.
:::

## "Couldn't decrypt the secret headers"

The key Kumi used to encrypt them is gone, which can happen when you move to a new machine. Edit the registry and enter the secret values again.

## The macOS app "is damaged and can't be opened"

The build isn't notarized, so Gatekeeper blocks the first launch. Allow it once with **Open Anyway** under **System Settings → Privacy & Security → Security**. No such button? Clear the quarantine flag instead, or install with [Homebrew](./installation#homebrew), which does it for you. [Installation](./installation#first-launch) has every step.

## Starting fresh

Want to reset Kumi? Quit it and delete its [data directory](../reference/data-directory). Your apps' config files aren't touched.

::: danger This deletes your backups too
The data directory holds every backup Kumi made. It also holds the [MCP Bundles](../reference/registry-format#bundles-mcpb) that some servers run from, so those servers stop working until you install them again.
:::
