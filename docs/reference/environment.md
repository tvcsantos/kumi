# Environment variables

Most of the time you don't need to set anything. These variables are for when you've moved something from its usual place, or your network needs a certificate of its own.

## Kumi

### `KUMI_DATA_DIR`

Where Kumi keeps its state, backups, cache and logs. Default: `~/.kumi`. See [Data directory](./data-directory).

## App config locations

Some apps let you move their config with an environment variable. Kumi follows the same variables, so it reads and writes the files your app actually uses.

::: tip Changed one?
Set it in your shell profile and restart Kumi.
:::

| Variable | App | Effect |
|---|---|---|
| `CLAUDE_CONFIG_DIR` | Claude Code | Global config is `$CLAUDE_CONFIG_DIR/.claude.json` instead of `~/.claude.json`. |
| `CODEX_HOME` | OpenAI Codex | Config is `$CODEX_HOME/config.toml` instead of `~/.codex/config.toml`. |
| `COPILOT_HOME` | GitHub Copilot CLI, VS Code | Global config is `$COPILOT_HOME/mcp-config.json` instead of `~/.copilot/mcp-config.json`. |
| `XDG_CONFIG_HOME` | OpenCode, goose, Devin, Kilo Code, and on Linux also Claude Desktop, Zed and VS Code detection | Replaces `~/.config`. |
| `CLINE_MCP_SETTINGS_PATH` | Cline | The MCP settings file itself, instead of `~/.cline/data/settings/cline_mcp_settings.json`. |
| `CLINE_DATA_DIR` | Cline | Replaces `~/.cline/data`. |
| `CLINE_DIR` | Cline | Replaces `~/.cline`. |
| `HERMES_HOME` | Hermes Agent | Config is `$HERMES_HOME/config.yaml` instead of `~/.hermes/config.yaml`. |
| `GOOSE_PATH_ROOT` | goose | Config is `$GOOSE_PATH_ROOT/config/config.yaml` instead of `~/.config/goose/config.yaml`. Must be an absolute path. |
| `KIRO_HOME` | Kiro | Global config is `$KIRO_HOME/settings/mcp.json` instead of `~/.kiro/settings/mcp.json`. Must be an absolute path, and not your home folder or one above it. |
| `OPENCLAW_CONFIG_PATH` | OpenClaw | The config file itself, instead of `~/.openclaw/openclaw.json`. |
| `OPENCLAW_STATE_DIR` | OpenClaw | Replaces `~/.openclaw`. |
| `OPENCLAW_PROFILE` | OpenClaw | A named profile uses `~/.openclaw-<name>` instead of `~/.openclaw`. |
| `OPENCLAW_HOME` | OpenClaw | Replaces your home folder in the paths above. |
| `QWEN_HOME` | Qwen Code | Global config is `$QWEN_HOME/settings.json` instead of `~/.qwen/settings.json`. |
| `PI_CODING_AGENT_DIR` | Pi | Global config is `$PI_CODING_AGENT_DIR/mcp.json` instead of `~/.pi/agent/mcp.json`. |
| `ProgramFiles` | Windows | Where Visual Studio is detected. |
| `APPDATA`, `LOCALAPPDATA` | Windows | Where Claude Desktop, Zed, Hermes Agent, goose and Devin keep their config, and where Claude Desktop, VS Code, goose, Kiro and Devin are detected. |

`CLAUDE_CONFIG_DIR`, `COPILOT_HOME`, `XDG_CONFIG_HOME`, `CLINE_DIR`, `HERMES_HOME`, `GOOSE_PATH_ROOT`, `KIRO_HOME`, `OPENCLAW_STATE_DIR`, `OPENCLAW_PROFILE`, `OPENCLAW_HOME`, `QWEN_HOME` and `PI_CODING_AGENT_DIR` also move the app's own [skills folder](./apps#skills-folders).

The OpenClaw paths, `COPILOT_HOME`, `PI_CODING_AGENT_DIR` and `QWEN_HOME` must be absolute or start with `~`. Kumi ignores relative ones.

## The `skills` command

Kumi reads the [`skills` command's](../guide/skills#manage-installed-skills) list of installed skills, so it can mark those skills *added by the skills CLI*. For global skills, `XDG_STATE_HOME` moves where Kumi looks: `$XDG_STATE_HOME/skills/.skill-lock.json` instead of `~/.agents/.skill-lock.json`. In a project, Kumi always reads `skills-lock.json` in the project folder.

## Your login shell

Apps opened from the Dock, Finder or a desktop launcher on macOS and Linux start with a bare environment. They miss what nvm, Homebrew or asdf add to your `PATH`, and every variable you export in your shell profile.

So at startup Kumi asks your login shell (`$SHELL -ilc`, falling back to `/bin/zsh`) for:

- `PATH`, merged with the one Kumi started with, to find `npx`, `uvx`, `docker`, `dnx` and the app commands it uses for detection.
- `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `COPILOT_HOME`, `PI_CODING_AGENT_DIR`, `HERMES_HOME`, `GOOSE_PATH_ROOT`, `KIRO_HOME`, `OPENCLAW_HOME`, `OPENCLAW_STATE_DIR`, `OPENCLAW_CONFIG_PATH`, `OPENCLAW_PROFILE`, `QWEN_HOME`, `CLINE_DIR`, `CLINE_DATA_DIR`, `CLINE_MCP_SETTINGS_PATH` and `XDG_CONFIG_HOME`, if Kumi didn't already have them.
- `XDG_STATE_HOME`, to find the [`skills` command's list](#the-skills-command), if Kumi didn't already have it.
- the [certificate variables](#certificates) below, if Kumi didn't already have them.
- `SSH_AUTH_SOCK` and `GIT_SSH_COMMAND`, so Git can sign in to [private skill repositories](../guide/skills#private-repositories-and-other-hosts) the way it does in your terminal.

This takes at most five seconds, and the window opens while it runs. Windows apps already see your environment, so Kumi skips this step there.

## Certificates

Kumi trusts the certificate authorities your system trusts, on top of the public ones it ships with. So registries and remote servers behind a corporate proxy, or signed by an internal CA, just work. Here's where it looks:

| Platform | Where Kumi looks |
|---|---|
| macOS | The Keychain: certificates you've marked as trusted. |
| Windows | The Windows certificate store, including CAs set by group policy. |
| Linux | The system bundle, for example `/etc/ssl/certs/ca-certificates.crt` (Debian, Ubuntu) or `/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem` (Fedora, RHEL). |

It also trusts the PEM bundles named by these variables:

| Variable | Used by |
|---|---|
| `NODE_EXTRA_CA_CERTS` | Kumi, and Node.js servers started by **Test connection**. |
| `SSL_CERT_FILE` | Kumi, and OpenSSL-based tools such as Python and curl. |
| `SSL_CERT_DIR`, `REQUESTS_CA_BUNDLE`, `CURL_CA_BUNDLE` | Not read by Kumi, only passed on to the servers that **Test connection** starts. |

## Trying Kumi without touching your configs

Want to experiment safely? On macOS or Linux, point Kumi at a throwaway home and data directory. This is mostly useful for development:

```bash
env \
  -u CLAUDE_CONFIG_DIR \
  -u CODEX_HOME \
  -u COPILOT_HOME \
  -u PI_CODING_AGENT_DIR \
  -u HERMES_HOME \
  -u CLINE_DIR -u CLINE_DATA_DIR -u CLINE_MCP_SETTINGS_PATH \
  -u GOOSE_PATH_ROOT \
  -u KIRO_HOME \
  -u OPENCLAW_HOME -u OPENCLAW_STATE_DIR \
  -u OPENCLAW_CONFIG_PATH -u OPENCLAW_PROFILE \
  -u QWEN_HOME \
  -u XDG_CONFIG_HOME -u XDG_STATE_HOME \
  HOME=/tmp/kumi-home \
  KUMI_DATA_DIR=/tmp/kumi-home/.kumi \
  npm run dev
```
