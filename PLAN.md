# Kumi — MCP Marketplace & Manager (Desktop)

> *Kumi* (組): "group, set, team"; also "to assemble" or "to braid", as in *kumihimo*, braided cord. Here, one place that assembles your MCP servers into a single set and weaves it into every AI tool you use.

## 1. Goal

A cross-platform Electron desktop app where users can:

1. **Browse** a catalog of MCP (Model Context Protocol) servers from one or more registries (search, featured, categories, details).
2. **Choose target apps**: 22 of them, from Claude Code and VS Code to Zed (§2).
3. **Fill in settings** (env vars, API keys, arguments, URLs, headers) in a form generated from the server's metadata.
4. **Install**: Kumi writes the correct config, in the correct format and location, for each selected app.
5. **Manage**: view what's installed where, test it, edit settings, uninstall, and restore backups.

Kumi also installs **Agent Skills** the same way (§11).

This file is the design and the reasons behind it. What's done and what's left is in [TASKS.md](TASKS.md).

### Non-goals (v1)

- Hosting or running MCP servers ourselves. Apps run them; Kumi only configures them (and briefly starts them for Test connection).
- Running our own registry backend. We use the official MCP Registry, registries the user adds, and a curated overlay.
- Mobile or web versions.

---

## 2. Target apps & config formats

Each app gets an **adapter** that knows where its config lives, its format, and which transports it supports. This table is the core domain knowledge; every row needs fixture-based tests. Formats change between app releases, so check each against current vendor docs when touching its adapter. The full, user-facing reference is `docs/reference/apps.md`. It also covers the apps this table leaves out: Cline, Hermes Agent, Antigravity, goose, Kiro, Devin (formerly Windsurf), Factory Droid, OpenClaw, Qwen Code and Kilo Code.

| App | Scope | Path (macOS / Linux / Windows) | Format | Root key | Notes |
|---|---|---|---|---|---|
| **Claude Desktop** | user | `~/Library/Application Support/Claude/claude_desktop_config.json` / `~/.config/Claude/claude_desktop_config.json` / `%LOCALAPPDATA%\Claude-Data\claude_<publisher>\claude_desktop_config.json` (older versions: its `Packages` copy of `%APPDATA%\Claude`, or that folder itself) | JSON | `mcpServers` | stdio only. Remote servers through `mcp-remote`. Needs an app restart. |
| **Claude Code** | user | `~/.claude.json` (or `$CLAUDE_CONFIG_DIR`) | JSON | `mcpServers` (top level) | `type`: `stdio` \| `http` \| `sse`. The file also holds a lot of unrelated state, so patch it surgically. |
| | local | `~/.claude.json` → `projects["<abs path>"].mcpServers` | JSON | | Per-project, private to the user. The path is the main repository's, also for a subfolder or worktree, with `/` on Windows. |
| | project | `<repo>/.mcp.json` | JSON | `mcpServers` | Shared through git. Supports `${VAR}` expansion. |
| | (alt) | `claude mcp add-json <name> '<json>' --scope …` | CLI | | Not used yet. |
| **VS Code** (**GitHub Copilot**) | user | `~/.copilot/mcp-config.json` (or `$COPILOT_HOME`) | JSON | `mcpServers` | Copilot CLI's files: chats run on its engine. VS Code's own `mcp.json` files (`servers` + `inputs`) are for the Local harness, removed in February 2027; the new one refuses `${input:…}`. |
| | project | `<repo>/.mcp.json` | JSON | `mcpServers` | Shared with Claude Code and Copilot CLI. |
| | (alt) | `code --add-mcp '<json>'` | CLI | | Not used yet. |
| **Grok Build (Cursor)** | user | `~/.cursor/mcp.json` | JSON | `mcpServers` | Remote: `url` + `headers`. |
| | project | `<repo>/.cursor/mcp.json` | JSON | `mcpServers` | |
| **OpenAI Codex** (CLI / IDE ext) | user | `~/.codex/config.toml` (or `$CODEX_HOME`) | **TOML** | `[mcp_servers.<name>]` | `command`, `args`, `env`, `env_vars` (pass-through), `url`, `bearer_token_env_var`, timeouts. |
| | project | `<repo>/.codex/config.toml` | TOML | `[mcp_servers.<name>]` | Read once the project is trusted. |
| | (alt) | `codex mcp add <name> -- <cmd>` | CLI | | Not used yet. |
| **GitHub Copilot CLI** | user | `~/.copilot/mcp-config.json` | JSON | `mcpServers` | Shared with VS Code. |
| | project | `<repo>/.mcp.json` | JSON | `mcpServers` | The same file as Claude Code's, so one entry serves both. `.github/mcp.json` when the project only has that one. |
| **OpenCode** | user | `~/.config/opencode/opencode.json` (follows `XDG_CONFIG_HOME`) | **JSONC** | `mcp.servers` | `type`: `local` (`command` is one array, env in `environment`) \| `remote` (`url`, `headers`, Streamable HTTP only; SSE via `mcp-remote`). |
| | project | `<repo>/opencode.json` | JSONC | `mcp.servers` | Also `opencode.jsonc`, and both in `.opencode/`. Kumi uses the first that exists, like `opencode mcp add`. |
| **Pi** | user | `~/.pi/agent/mcp.json` (or `$PI_CODING_AGENT_DIR`) | JSON | `mcpServers` | Built-in MCP (Pi 0.99+). `command` selects stdio, `url` selects Streamable HTTP; SSE through `mcp-remote`. |
| | project | `<repo>/.pi/mcp.json` | JSON | `mcpServers` | Read only after project trust is granted. |
| **Junie** (CLI + JetBrains plugin) | user | `~/.junie/mcp/mcp.json` | JSON | `mcpServers` | Shared by the CLI and the IDE plugin. `command` or `url`, no `type`; SSE through `mcp-remote`. |
| | project | `<repo>/.junie/mcp/mcp.json` | JSON | `mcpServers` | |
| **Air in JetBrains IDEs** | user | `~/.jetbrains/mcp/mcp.json` | JSON | `mcpServers` | The IDE plugin, not the standalone Air app. One global file, no project scope. Explicitly no SSE, so it goes through `mcp-remote`. |
| **Zed** | user | `~/.config/zed/settings.json` (macOS ignores `XDG_CONFIG_HOME`) / `$XDG_CONFIG_HOME/zed/settings.json` / `%APPDATA%\Zed\settings.json` | **JSONC** | `context_servers` | Shares the file with every other Zed setting. Zed reloads servers on change. Remote is Streamable HTTP only. |
| | project | `<repo>/.zed/settings.json` | JSONC | `context_servers` | |
| **Visual Studio** (GitHub Copilot, Windows only) | user | `%USERPROFILE%\.mcp.json` | JSONC | `servers` | Kumi adds an empty `mcpServers`: without it Claude Code and Copilot CLI report the file as broken. |
| | project | `<solution>/.mcp.json` | JSONC | `servers` | The same file as Claude Code's, but another list in it (`serverList`). Also reads `.cursor/mcp.json`. |
| | local | `<solution>/.vs/mcp.json` | JSONC | `servers` | From Microsoft's docs, not yet tried in Visual Studio. |

Apps to consider later: Gemini CLI, Continue, LM Studio, Copilot in JetBrains (`servers`, in an `mcp.json` in the plugin's config folder), the standalone Air app. Most JSON apps are a small `createJsonAdapter` definition plus fixtures (see `docs/contributing/adding-an-app.md`).

### Key takeaways

- **Four formats**: JSON, JSONC (with comments), TOML, and YAML (Hermes Agent, goose). All writes must **preserve formatting, comments, and unknown keys**.
- **Different schemas for the same thing**: `mcpServers` vs `servers` vs `context_servers` vs `mcp.servers`, `type` field present or absent, `command` as a string or an array. So Kumi has a **canonical internal model** with one renderer per app.
- **Scopes**: user (global) vs project/workspace vs local. The wizard lets the user pick a scope and, for project and local, a folder.
- **Some apps share files**, or read another app's. An entry then has to suit all of them, and the wizard says who else will see it.
- **Transports differ per app.** A transport an app can't use natively but can reach through `npx mcp-remote` is bridged; anything else marks the app incompatible.
- **Some apps ship a CLI** (`claude mcp`, `code --add-mcp`, `codex mcp`). Kumi edits files directly today; the CLIs remain an option for apps whose files prove too fragile.

---

## 3. Catalog / data source

### Registries
- **Official MCP Registry**: `https://registry.modelcontextprotocol.io/v0.1` (`/v0` timed out). Paginated with a cursor, supports `search`, returns versions. Some lookups take ~15s, so the client uses a 25s timeout.
- **User-added registries** (Settings → MCP registries, or the first-run screen):
  - **MCP Registry API** servers. Pasting just a host probes `/v0.1` then `/v0`.
  - **Static JSON files** listing `server.json` entries, from an `https` URL or a local path. Searched locally; a local file is re-read when it changes.
  - Per-registry **request headers**. Secret ones are encrypted with `safeStorage`, sent only over `https` (or `localhost`), and never sent back to the window. Kumi refuses to save them if the keychain isn't available.
  - Kumi checks a registry answers before saving it.
- The official registry is on by default, switched off when the user adds their own during setup (with a checkbox to keep it), and turned back on if nothing else is configured.
- **Merged search**: `Catalog` queries every enabled registry in parallel. Its cursor is a base64 map of per-registry cursors. A failing registry is reported next to the others' results. Servers whose status isn't `active` are hidden.
- **Cache**: `HttpCache` keeps responses in `~/.kumi/cache/registry.json`. Hits under 10 minutes are served from disk; otherwise it fetches with retries and falls back to the stale copy offline. Each registry has a **Refresh** that bypasses the cache.

Each entry is a `server.json` with:
- `packages[]`: `registryType` (`npm`, `pypi`, `oci`, `nuget`, `mcpb`), `identifier`, `version`, `transport`, `runtimeHint` (`npx`, `uvx`, `docker`, `dnx`, …), `runtimeArguments`, `packageArguments`, and **`environmentVariables[]`** (`name`, `description`, `isRequired`, `isSecret`, `default`, `format`, `choices`).
- `remotes[]`: `type` (`streamable-http` \| `sse`), `url`, and `headers[]` (with the same input metadata as env vars).

**The install form is generated from these fields** (`src/shared/variants.ts`), so no hand-written forms are needed for most servers. Package versions are pinned (`pkg@1.2.3`).

### MCP Bundles (`mcpb`)
- The registry entry only names the bundle: `identifier` (an https URL), `fileSha256` (required, checked before unpacking) and `transport: stdio`. The bundle's `manifest.json` (spec: `modelcontextprotocol/mcpb`, `MANIFEST.md`) decides the command and settings, so `runtimeHint`, `runtimeArguments`, `packageArguments`, `registryBaseUrl` and `version` are ignored; `environmentVariables` are only a hint on the detail page.
- `src/main/bundles/store.ts` downloads (any https host, size-capped), checks the hash, unpacks with `fflate` (refusing entries that escape the folder; zip-bomb caps) into `~/.kumi/bundles/<sha256>/`, and keeps `index.json` (hash → URL). The wizard calls `bundlePrepare` when the variant is picked.
- `src/shared/mcpb.ts` (pure): `user_config` → form fields, and manifest + values + folder → an ordinary stdio `ServerSpec`, so adapters, diff, backups and Test connection are unchanged. Unspecified in the spec, so decided here: platform overrides replace `command`/`args` and add to `env`; an empty optional setting drops its argument or env var; a `multiple` value spreads into arguments, and is joined with the path delimiter elsewhere.
- Cleanup: folders no config points at are deleted at startup and after install, uninstall and restore (configs are scanned, not records, since a restore can bring back an entry Kumi has no record of; folders prepared this session are kept). Restoring a backup downloads missing bundles again from the index, or refuses.
- Runtime versions: `compatibility.runtimes` (node, python) is shown in the wizard, with a warning when the `node` / `python3` on Kumi's PATH is out of range (`src/shared/semver.ts`). Only a warning: with nvm, fnm, pyenv & co. several versions coexist, and each app resolves `node` its own way (the terminal's active version for CLIs, the login shell for editors, a minimal PATH for Dock-launched apps), so Kumi's PATH proves nothing either way.
- Later, **pin a matching runtime**: find installed versions where version managers keep them (nvm `~/.nvm/versions/node/*`, fnm `$FNM_DIR` or `~/.local/share/fnm/node-versions/*`, Volta, asdf, mise; pyenv for Python), offer "Use Node v22.11.0 from nvm" in the wizard, and write that absolute path as the command. Fixes GUI apps that find no `node` at all too. Costs: uninstalling that version breaks the server (Installed should detect it and offer to re-pin), fnm's `fnm_multishells` paths are temporary (use the install dir), one scanner per manager. Opt-in, never silent.
- **No project scope.** The config holds an absolute path into `~/.kumi/bundles/`, which a teammate (or your other machine) doesn't have, and nothing tells their side to download it. MCPB doesn't hit this: the host app (e.g. Claude Desktop) unpacks the bundle into its own folder and fills in `${__dirname}` when it starts the server, so a resolved path is never written to a shared file; the registry's portable unit is the reference (URL + hash). So the wizard disables Project for bundles and `InstallService.plan` refuses it (`PROJECT_BUNDLE_ERROR`). Ways to support it later:
  - **Launcher (preferred):** the config holds the reference, e.g. `npx -y kumi-run mcpb <url> --sha256 <hash>`, and the launcher downloads, checks, caches and runs the bundle on whichever machine starts it, like an npm package. Settings come from env vars or the app's `${VAR}` expansion, not from the shared file. Fits the planned `kumi-run` shim (§6), but is a package to publish and maintain.
  - **Allow with a warning:** "teammates need to install it with Kumi too". Cheap, but the shared config is broken for everyone else until they do.
  - **Vendor into the repo:** unpack under e.g. `<repo>/.kumi/bundles/` and use a relative path. Portable, but commits the server's code to the repo, and relative paths depend on the working directory each app starts servers in, which differs.
- Not yet: signature verification, Claude Desktop's own bundle installer.

### Curated overlay
- Today: `src/shared/featured.ts`, shipped with the app (featured servers and their categories).
- Planned: a JSON file in a GitHub repo, fetched and cached, with icons, screenshots, a "verified" badge, better descriptions, **overrides** for incomplete `server.json` (missing env vars, wrong runtime hints), per-app compatibility notes, and a denylist.

### Custom servers
- **Custom MCP server** in Installed opens the same wizard with a plain form first: name, type (stdio / Streamable HTTP / SSE), command + args + env, or URL + headers. Env vars and headers are treated as secrets by name (`key`, `token`, `secret`, `auth`, …).
- Not yet: paste a JSON entry.

---

## 4. Architecture

```
┌──────────────────────────── Electron ─────────────────────────────┐
│ Renderer (React, sandboxed, context isolation)                    │
│   Discover · Detail pages · Install wizards · Installed · Settings│
│                     │  window.kumi (typed, zod-validated IPC)     │
│ Preload  ───────────┘                                             │
│                                                                   │
│ Main process (Node)                                               │
│  ├─ Catalog          merged search over every enabled registry    │
│  │   ├─ ApiRegistry   MCP Registry API client                     │
│  │   ├─ FileRegistry  static JSON file (URL or path)              │
│  │   └─ HttpCache     retries + disk cache, shared by all         │
│  ├─ RegistryStore    registries.json, encrypted header secrets    │
│  ├─ SkillCatalog     search and read the skills of every source   │
│  │   ├─ SkillSourceStore   skill-sources.json                     │
│  │   └─ SkillRepositories  download and unpack a commit           │
│  ├─ SkillService     skills: plan → apply, list, remove           │
│  │   ├─ SkillUpdates        newer versions of installed skills    │
│  │   └─ SkillBackupService  copies of folders before every change │
│  ├─ Adapters         one per app: paths, format, render, parse    │
│  ├─ config-io        JSON/TOML/YAML edits, atomic write, diff     │
│  ├─ InstallService   plan → preview → apply, ownership, uninstall │
│  ├─ BackupService    copies before every write, restore           │
│  ├─ StateStore       state.json: what Kumi installed, where       │
│  ├─ SecretBox        Electron safeStorage (OS keychain)           │
│  ├─ health           MCP handshake + tools/list                   │
│  └─ host             PATH and config vars from the login shell    │
└───────────────────────────────────────────────────────────────────┘
```

### Tech stack
- **Electron** + **electron-vite**, **TypeScript** everywhere.
- **React** + **TanStack Query** + **Tailwind**, with Kumi's own components (`components/ui.tsx`) and **lucide** icons.
- **Forms**: built at runtime by `src/shared/variants.ts` from `environmentVariables`, `packageArguments`, and `headers` (fields, validation, resolution into a `ServerSpec`). It's pure and shared, so the renderer shows a live preview and main can trust the result.
- **Config I/O**:
  - JSON / JSONC: `jsonc-parser` (`modify` + `applyEdits`).
  - TOML: `smol-toml` for parsing. Kumi only removes whole `[mcp_servers.<name>]` sections it owns and appends freshly rendered ones, so the rest of the file stays byte-identical.
  - YAML: `js-yaml` for parsing, with text edits that leave the rest of the file byte-identical, like TOML.
- **MCP client** for health checks: `@modelcontextprotocol/sdk`.
- **Secrets**: Electron `safeStorage`.
- **Packaging**: `electron-builder` (dmg + zip for x64 and arm64, NSIS, AppImage + deb). Updates through `electron-updater` on Windows/Linux and a custom macOS updater (§16).
- **Testing**: Vitest. No E2E yet.
- **Checks**: `tsc` typecheck. No linter or formatter configured yet.

### Decisions made while building
- Registry API is `/v0.1`, with a 25s timeout and a disk cache; featured cards load one by one.
- JSON/JSONC edits may reformat lines next to the edit; TOML stays byte-identical outside Kumi's sections. Every write is guarded.
- Edits are written directly to config files. Vendor CLIs are not used.
- On launch, `PATH` and the variables that move apps' configs (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `COPILOT_HOME`, …) are read from the user's login shell, because GUI launches don't inherit them.
- No signing certificates, so macOS builds are ad-hoc signed and Windows builds unsigned; app updates are designed around that (§16).
- Node only trusts its bundled CAs, so Kumi adds the OS trust store at startup.

### Canonical model

```ts
type Transport = 'stdio' | 'streamable-http' | 'sse';

interface ServerSpec {
  name: string;                       // config key, e.g. "github"
  transport: Transport;
  command?: string;                   // stdio
  args?: string[];
  env?: Record<string, string>;
  url?: string;                       // remote
  headers?: Record<string, string>;
  secretEnv?: string[];               // which values are secrets
  secretHeaders?: string[];
  secretArgs?: number[];
}

interface ClientAdapter {
  id: ClientId;
  displayName: string;
  scopes: ('user' | 'project' | 'local')[];
  transports: Transport[];            // supported natively
  bridgeable: Transport[];            // reachable through mcp-remote
  needsRestart: boolean;
  resolveScope?(scope: ScopeRef): ScopeRef;                   // the folder the app itself would use
  alsoReads?(env: HostEnv, projectDir?: string): string[];    // other apps' files it reads
  sideEffects?(env: HostEnv, scope: ScopeRef): Promise<string[]>; // shown in the review
  configPath(env: HostEnv, scope: ScopeRef): string;
  detect(env: HostEnv): Promise<boolean>;
  readServers(text: string, scope: ScopeRef): Record<string, ServerSpec>;
  upsert(text: string, spec: ServerSpec, scope: ScopeRef, opts: RenderOptions): EditResult;
  remove(text: string, name: string, scope: ScopeRef): string;
}
```

The interface is shortened; `src/main/clients/types.ts` has all of it. Editing a config is pure text-in, text-out; finding the file may look at the disk. An adapter's `alsoReads` lists other apps' files its app reads as well (e.g. a project's `.mcp.json` for Qwen Code); the UI marks those apps, but Kumi never writes there for them. `HostEnv` gives them the home folder, platform, environment and a `which`, so tests point everything at a temporary folder. `createJsonAdapter` (`clients/common.ts`) builds most of them and applies the shared rules:

- **Bridging** (`adaptTransport`): a `bridgeable` transport becomes `npx -y mcp-remote <url> …`; anything else is rejected.
- **Windows** (`windowsWrap`): `npx` and other `.cmd` shims become `cmd /c npx …`.
- **The guard** (`assertOnlyServerChanged`): the parsed file before and after must be equal once the server entry is removed from both, or the edit is refused. Codex (TOML), Hermes Agent and goose (YAML) have their own adapters with the same guard.

---

## 5. Install flow (UX)

1. **First run (Welcome)**: choose registries (official, your own, or both). Apps are detected by command on `PATH` or config folder.
2. **Discover**: search across registries, featured servers by category, cards with badges.
3. **Server detail**: description, variants (packages and remotes), required settings, source repo, version.
4. **Install wizard**:
   1. **Configure**: pick a variant if there are several (for example `npx` vs `docker` vs hosted remote), then a generated form with required/optional fields, secrets masked, defaults, validation, help text. Editable server name with collision detection. Says so when `npx`/`uvx`/`docker` is missing.
   2. **Test connection**: if it fails, the user can go back, test again or continue anyway.
   3. **Choose apps**: detected apps first; undetected ones can still be chosen (Kumi creates the file). Compatibility per app, including bridging, and which other apps will see the server.
   4. **Scope** per app: Global, Project or Local (folder picker), as far as the app has them.
   5. **Review**: per-file **diff preview**, secrets masked, plus "What will run".
   6. **Apply**: back up → write atomically → re-read and validate → record ownership.
   7. **Result**: per app, a restart hint where needed, and the test result, with Test again.
5. **Installed**: every server in every app's config (global scope and known project folders), grouped by name and marked *managed*, *partly managed* or *added manually*. Actions: Test connection, Edit (reopens the wizard prefilled, can add more apps), Remove everywhere, and per entry open config / remove. Project folders can be added or untracked. Backups and restore live in Settings.
6. **Import / discover**: hand-added servers show up in Installed right away; editing one adopts it. Still to do: explicit "adopt", "copy to other apps" as one action, enable/disable, updates.

---

## 6. Secrets strategy

Most apps expect secret values **inline in their config file** (plaintext). Kumi does the same, and warns when the file is inside a project. The options looked at:

| Mode | How | Status |
|---|---|---|
| **Inline** | Write the value into the app config. | Done, all apps. |
| **Client-native secure** | A reference that the app resolves itself. | Dropped: VS Code's `inputs` were the only one, and its Copilot harness doesn't take them. Possible: Codex `env_vars` / `bearer_token_env_var`, `.mcp.json` `${VAR}`. |
| **Kumi secure launch** (opt-in) | Config points to `kumi-run <server-id>`, a launcher that reads secrets from the OS keychain and `exec`s the real command. | Planned. |

Rules:
- Never log secret values. Mask them in diffs, "What will run", backups metadata, and the UI.
- Not yet: mask **other servers' secrets** in the install preview. `InstallService.plan` masks only the secrets of the server being installed, but the diff includes up to three unchanged lines around each change, so a neighbouring server's `env` or `headers` values can show in plain text. This affects every app, and only the preview: what Kumi writes is right. To reproduce, install a server with a secret, then review a second one going into the same file.
  - Idea: read the file with the parser for its format, and mask every value under `env` and `headers`, plus values whose name looks secret (`SECRET_KEY` in `CustomServerForm.tsx`). Mask short values such as `true` only next to their key.
  - Arguments and URLs need patterns (the value after `--api-key`, `?token=`, `user:pass@host`), so a secret argument with no name next to it would still show.
  - Until then, "Secrets are hidden" in `docs/guide/install.md` and "Where secrets are hidden" in `docs/guide/secrets.md` say more than Kumi does.
- So installs can be edited later, Kumi's `state.json` keeps entered values: plain ones as is, secret ones encrypted with `safeStorage`. Without a working keychain, secret values aren't kept and editing asks for them again.
- Show the user clearly which mode is in use and where the secret ends up.

---

## 7. Safe config editing (critical)

Users' config files hold hand-tuned state. Breaking them destroys trust.

- **Read → edit → write**, never regenerate a whole file. JSON/JSONC edits go through `jsonc-parser`: comments and unrelated keys survive, but lines next to the edit may be reformatted. TOML outside Kumi's sections stays byte-identical. Every write passes the guard (§4).
- **Atomic writes**: temp file in the same dir, `fsync`, `rename`, original mode kept. New files are `0600`.
- **Backups** before every write: `~/.kumi/backups/<app>/<timestamp>-<id>-<file>`, indexed in `backups/index.json`, last 20 per file. Restore backs up the current file first, so it can be undone. A backup of a file that didn't exist restores by deleting it.
- **Concurrency**: the plan stores a hash of each file. If it changed before apply, apply stops and asks the user to review again.
- **Ownership tracking** (`~/.kumi/state.json`): which entries Kumi created (app, scope, path, key). Kumi asks before replacing or removing entries it doesn't own.
- **Validation after write**: re-read and confirm the entry is there.
- **Several targets in one file** (Claude Code's user and local scopes both live in `~/.claude.json`): edits are chained in one write.
- Not yet: warn when Claude Code is running before patching `~/.claude.json`; watch config files and refresh Installed on external changes (today it re-reads every time it's shown).

---

## 8. Health check / "Test connection"

- **stdio**: spawn the command with the resolved env, run `initialize`, call `tools/list`, shut down. Timeout, stderr captured.
- **Remote**: Streamable HTTP with headers; on `404`/`405`, retry with SSE.
- Shows server name and version, tools with descriptions, duration, and errors with hints and stderr.
- Warns that this **runs the server's code locally**.
- **OAuth servers**: on a `401` without an `Authorization` header, Kumi doesn't open the browser. It checks the server offers OAuth and shows **Server is up**. If the server supports a client ID metadata document (CIMD) or dynamic client registration, **Sign in to list tools** runs the MCP OAuth flow (discovery, client, PKCE, browser sign-in with a loopback redirect). The SDK prefers CIMD: Kumi's client ID is `https://tiago.santos.com.pt/kumi/oauth/client-metadata.json`, served from `docs/public/oauth/`, with a port-less loopback redirect (`http://127.0.0.1/callback`, RFC 8252 §7.3). With CIMD the server checks Kumi only when the browser opens, so a rejection shows there and Kumi's wait times out with a hint. Tokens stay in memory for the app session.
- Failures are written to `~/.kumi/logs/kumi.log` (rotated at 2 MB to `kumi.old.log`).
- TLS trusts the OS certificate store (macOS Keychain, Windows store, Linux system bundles) and the bundles named by `NODE_EXTRA_CA_CERTS` / `SSL_CERT_FILE`, so servers and registries behind a corporate CA work.

### Private networks (VPN-only servers)

Apps connect to servers, not Kumi, so a server that only answers on a VPN installs fine. Kumi's job is to say "not reachable from here" instead of "broken", and to warn before the user relies on it.

1. **Failure causes.** A remote test failure is sorted by its system error: `dns` (`ENOTFOUND`, `EAI_AGAIN`), `timeout`, `route` (`EHOSTUNREACH`, `ENETUNREACH`), `refused`, `tls`. `dns`, `timeout` and `route` show in amber as *not reachable from this network*, with a VPN hint; the others stay red, with the real reason instead of `fetch failed`. Remote tests time out after 15s (no download to wait for). `HealthResult.unreachable` carries the cause, host and, when known, why the host is private.
2. **Settings → Private networks.** Host patterns (`*.acme.com`, `mcp`) and IP ranges (`10.42.0.0/16`), each with an optional VPN label. Built-in patterns are only the certain ones (single-label names, `*.internal`, `*.local`, `*.home.arpa`, RFC 1918, `100.64.0.0/10`, `fc00::/7`) and can be switched off. IP ranges match an IP in the URL, or the address the name resolves to after a timeout.
3. **Registry flag.** `pt.com.santos.tiago/kumi: { "private": true, "vpn"?: "…" }` means the server only works on a private network, however it runs (remote, or a package that calls an internal API). Read from the server's `_meta["io.modelcontextprotocol.registry/publisher-provided"]` (the publisher's; the only place the official registry keeps; it refuses other `_meta` keys with a 422) and from the response-level `_meta` (the registry operator's; static files and other registry software). Either marks it private; the operator's `vpn` label wins. A server mixing public and private forms is published as two servers.

A server is private when its registry flags it or a remote's host matches a pattern. That shows as a badge on Discover, the detail page and Installed, a note in the install wizard, and a specific hint when a test fails (for packages, where Kumi can't see the cause, a "may be why" hint). Not covered: system proxies and PAC files.

### Private package registries

A package can come from a registry only reachable inside a company (Artifactory, Nexus, Verdaccio, a private PyPI index, an internal container registry). The official registry only accepts public package registries, so these servers come from Kumi's own sources: a static file or a self-hosted registry.

1. **Launch command.** When `registryBaseUrl` isn't a public registry (npmjs, PyPI, nuget.org), Kumi always writes the registry into the config, so a project-scope config shared through git works for teammates: npm scoped `--@scope:registry=URL` (only that scope), npm unscoped `--registry=URL` (the whole run, so the registry must mirror npmjs), pypi `uvx --index URL` (PyPI stays for dependencies), nuget `dnx --add-source URL`. OCI images name their registry in the identifier; a bare identifier with a private `registryBaseUrl` gets the host prefixed. With a non-default `runtimeHint` (bunx, pnpm dlx), Kumi adds nothing and warns.
2. **Sign-in stays with each tool**: `.npmrc`, `~/.netrc` for uv, `NuGet.Config`, `docker login`. Kumi never writes registry credentials; a `registryBaseUrl` with `user:token@` is used without them, with a warning. The install wizard shows how to sign in.
3. **Badge.** *private registry*, separate from *private network*: the download needs the registry, but the server may run off the VPN once it's cached. The registry host is matched against Settings → Private networks for the VPN label. Shown on Discover, the detail page (per variant), Installed (read from the config's flags, so it works for servers Kumi didn't install) and the install wizard.
4. **Test.** Download failures are read from the package manager's output (npm, uv, docker, dnx): *unreachable* (amber, VPN hint), *sign-in needed* (`401`, `403`, and a `404` for the package itself on a private registry, which is what most answer when you're not signed in), *doesn't mirror npmjs* (the package was found but a dependency `404`s on the private registry), *certificate* (points to the OS certificate trust). This works for public registries too, minus the sign-in advice.

Not covered: mirror or proxy settings, editing `.npmrc` and other tool config, a default registry for a whole source.

---

## 9. Security considerations

- Installing an MCP server means **running third-party code** with the user's privileges. Show the source repo, registry, and the exact command before install. Versions are pinned. Still to do: publisher and verification status (needs the overlay), "latest" opt-in.
- Electron hardening: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, a strict CSP, external links opened in the browser. If READMEs are rendered later, sanitize them (`DOMPurify`).
- IPC: narrow, typed, zod-validated. File paths from the window must be absolute and belong to a known config or backup. No shell commands from the renderer.
- Spawning: `execFile`/`spawn` with arg arrays, never shell strings.
- Registry and overlay data are untrusted input; validate against the schema.
- Signed builds and signed auto-updates once there are certificates (§16).
- The OAuth client metadata document (§8) is Kumi's identity on authorization servers: whoever can change it can change Kumi's redirect URIs. Its URL must never change and must be served without a redirect, so keep the custom domain on the `tvcsantos.github.io` user site, keep the domain renewed, keep the repo named `kumi` and the docs base `/kumi/`, and set no custom domain on the `kumi` repo.

---

## 10. Project structure

```
kumi/
├─ PLAN.md · TASKS.md · README.md · LICENSE (MIT)
├─ package.json · electron.vite.config.ts · electron-builder.yml · vitest.config.mts
├─ build/                       # icons (icon.svg → png/icns via `npm run icon`)
├─ scripts/                     # release, Homebrew casks, release levels, icon
├─ .github/workflows/           # ci.yml, release.yml (Versu), publish.yml, docs.yml
├─ src/
│  ├─ main/
│  │  ├─ index.ts               # app lifecycle, windows
│  │  ├─ ipc.ts                 # handlers + zod schemas
│  │  ├─ host.ts                # login-shell PATH and config vars
│  │  ├─ settings.ts · tls.ts · log.ts · download.ts
│  │  ├─ bundles/               # MCP Bundles: download, check, unpack, clean up
│  │  ├─ catalog/               # catalog, registry (API), file, http cache, sources
│  │  ├─ clients/               # types, common, one file per app
│  │  ├─ config-io/             # json, toml, yaml, fs (atomic write), diff
│  │  ├─ install/               # service: plan, apply, uninstall
│  │  ├─ secrets/
│  │  ├─ runtime/               # detect npx/uvx/docker
│  │  ├─ health/                # check, oauth, network and download failures
│  │  ├─ skills/                # sources, git, scan, plan and apply, updates, backups
│  │  ├─ state/                 # store, backups
│  │  └─ updater/               # github feed, version, install kind, installers, service
│  ├─ preload/
│  ├─ renderer/src/
│  │  ├─ pages/                 # Welcome, Discover, ServerDetail, SkillDetail, Installed, InstalledSkills, Settings, About
│  │  ├─ components/            # InstallWizard, SkillWizard, CustomServerForm, RegistryDialog, Updates, ui, …
│  │  └─ lib/
│  └─ shared/                   # api, types, registry schema, variants, featured, mcpb, skill, private networks and registries
├─ tests/
│  ├─ fixtures/configs/ · fixtures/registry/
│  └─ *.test.ts
└─ docs/                        # VitePress site (own package): guide, reference, contributing
```

`packages/kumi-run/` will hold the secure-launch shim (§6) once it's built.

---

## 11. Agent Skills

Skills are folders with a `SKILL.md` that teach an agent how to do a task. Users browse them from sources they choose, review every file, install them for *All compatible apps* or *Only these apps*, globally or in a project, and then update, move or remove them. The code is described in `docs/contributing/architecture.md`.

**Principles**

- **One format.** Kumi uses the [Agent Skills](https://agentskills.io/specification) standard and installs a skill's files byte for byte. It never converts a skill per app. In a rough scan of 967 published skills, about 95% used only the standard's fields, and most apps tolerate the rest.
- **Shared folder first.** `~/.agents/skills/` is the default place: one main copy to update, and apps added later that read it get the skill too. App folders are used only where an app doesn't read the shared one, or when the user wants specific apps.
- **Tell the truth about reach.** Some folders are read by several apps. The wizard says who will see the skill, including apps the user didn't pick.
- **Same safety as configs** (§7): preview, conflict check, backup, ownership, read back.
- **Pinned to a commit**, updated only when the user says so. A skill is instructions the agent follows, so a silent change is a security problem.

**Not planned:** hooks, subagents, commands and `AGENTS.md`; writing or editing skills, running their scripts, or testing whether a skill works well; Claude Desktop chat (skills are uploaded in the app) and Air in JetBrains IDEs (managed in the IDE).

### 11.1 Which app reads which folder

The core domain knowledge, like §2. It's data in `src/main/skills/apps.ts`, covers 20 apps, and every row needs a test. The full tables, global and project, are in `docs/reference/apps.md`, which also says which rows were seen working and which come from docs or source code. Check them against vendor docs when touching them. What follows from the data:

- **Zed can't be targeted alone**, because it only reads the shared folder. Under *Only these apps* it's shown disabled, with the reason. In a project, the same goes for Antigravity and OpenClaw.
- **VS Code, Copilot CLI and Visual Studio share `~/.copilot/skills/`**, so picking one also reaches the others.
- **Codex still reads `.codex/skills`**, although its docs only name the shared folder and its source calls the global one deprecated. Grok Build and Devin read it too. Check again if a new version stops listing skills.
- **Choosing only Claude Code also reaches** Grok Build, OpenCode, goose, Devin, Visual Studio, VS Code's Local mode and Kilo Code's CLI.
- **Reach is computed, not written by hand:** given the folders a skill goes into, list every app that reads any of them.
- **Antigravity reads the shared folder** although its docs don't say so. Check again if a new version stops listing skills.

### 11.2 Where a skill is installed

A **placement** is one folder Kumi creates (or one link), at `<skills folder>/<skill name>`. The name is the one in `SKILL.md`, not the repository's folder name: the standard says they must match, and VS Code can skip a skill when they don't.

**All compatible apps**

| Placement | Global | Project |
|---|---|---|
| Shared folder | Copy, always | Copy, always |
| Claude Code | **Link** to the shared copy | **Copy**: links in Git break on Windows checkouts without symlink support |
| Hermes Agent | Copy | None: it reads the shared folder |
| Kiro | Copy: only its CLI reads the shared folder, and Kiro IDE doesn't follow links | Copy |

- The app-specific placements are added only for apps Kumi detects. If one is installed later, Installed shows one line, "Some apps can't see all your skills", with one **Review** that adds them all. It never happens by itself.
- On Windows, a global link is a directory junction, which needs no administrator rights. If linking fails, Kumi copies instead and records that.
- If two skills folders are the same real folder (people link `~/.claude/skills` to `~/.agents/skills`), Kumi resolves the real paths first and creates one placement.

**Only these apps:** one copy in each chosen app's own folder, and nothing in the shared folder. Apps that share a folder produce one placement.

**Switching between them:** new placements always come before removals, so a failure never leaves the user with nothing. *All → Only* first lists the apps that will lose the skill, and asks. It works from the installed files, so it needs no source.

### 11.3 Sources

**Public GitHub repositories**, as `owner/repo` or a link, optionally with a branch or folder:

1. **Find the commit** from the public ref list (`<repo>.git/info/refs?service=git-upload-pack`), which avoids the GitHub API and its limit for signed-out users.
2. **Download that commit** as `.tar.gz`. Unlike a zip, a tarball keeps scripts executable and marks symlinks.
3. **Find skills:** every folder with a `SKILL.md`, up to 10 levels deep, skipping `.git` and `node_modules`.
4. **Cache** the unpacked commit in `~/.kumi/cache/skills/`, and keep the last good copy for offline use.

**Private repositories and every other host** go through the user's own `git`, which already knows how to sign in, instead of a downloader for each host:

- `git ls-remote` for step 1, then a fetch of that one commit into a temporary bare repository and `git archive` for step 2.
- Only `https` and `ssh`, with prompts off, no hooks, and none of the user's settings while reading files, so a repository can't start a filter.
- `owner/repo` tries GitHub's public address first, then `git` over https and ssh.
- On a Mac without developer tools, `/usr/bin/git` only opens an install dialog, so Kumi checks for a real one first.

**Local folders** are for skill authors. Kumi copies the folder and uses a hash of the copy as its version, so review and install work as for a commit. It looks for changes every time, without a refresh.

**Untrusted archives:** HTTPS only, with limits on download size, unpacked size and file count. Entries that would land outside the folder are refused. **Symlinks are followed only inside the repository**: some repositories use them for whole skill folders (60 in `microsoft/skills`), so Kumi copies what they point to and lists each skill once. A link that leaves the repository makes that skill not installable, with the reason shown. The `tar` package (version 8; older ones have known problems with untrusted archives) only reads the archive: Kumi writes the files itself and never creates a link from one.

**Suggested repositories** when there are no sources: `anthropics/skills`, `vercel-labs/agent-skills` and `mattpocock/skills`. The user adds them; none is on by default. Not `openai/skills`, which OpenAI has deprecated.

**Ideas for later**

- **Website indexes.** The [discovery draft](https://github.com/cloudflare/agent-skills-discovery-rfc) publishes `/.well-known/agent-skills/index.json`, with a URL and SHA-256 for each skill. Cloudflare, Supabase and Vercel already serve one. It suits private catalogs, and can reuse the encrypted request headers from `RegistryStore`. It's still a draft, so read it again first, and accept only the `$schema` versions Kumi knows.
- **skills.sh search**, if its terms allow it. Its [documented API](https://skills.sh/docs/api) signs in with a token for apps hosted on Vercel, which a desktop app doesn't have.
- **Kits:** servers and skills installed together, exported as an [Agent Plugin](https://agent-plugins.org/specification). The records are designed not to block it.

### 11.4 Reading and checking a skill

`src/shared/skill.ts` (pure, used by both processes) parses `SKILL.md` and returns the details plus a list of findings.

| Finding | Level | Behaviour |
|---|---|---|
| No `SKILL.md`, unreadable frontmatter, or no `description` | Error | Can't be installed |
| `name` missing or invalid | Warning | Use the repo's folder name if that is valid; otherwise an error |
| Frontmatter isn't valid YAML but could still be read | Warning | "Some apps may not load this skill" |
| Repo folder name differs from `name` | None | Install under `name`; nothing to tell the user |
| Name reserved by Windows (`con`, `nul`) or Claude Code (`synced`) | Error | Can't be installed |
| Fields outside the standard | Info | "Some apps ignore these" |
| Claude Code-only syntax (`$ARGUMENTS`, `!` commands) | Warning | May not work elsewhere |
| Scripts or executable files | Notice | Listed first in the review |
| Commands that run by themselves in Claude Code (`!` commands, `hooks`) | Warning | Shown with the exact command |
| `allowed-tools` that pre-approve a shell | Warning | Shown with the exact value |
| Invisible or text-direction characters | Warning | Can hide instructions from a reviewer |
| Mentions MCP servers | Info | Shown as a hint only; useful for kits later |

YAML parsing is lenient, as the standard's client guide recommends: try again with quotes when an unquoted value contains a colon.

These findings help a reviewer. They're not a malware scan, and the UI must not suggest otherwise.

### 11.5 Install, update, remove

`SkillService` follows `InstallService`: plan, preview, apply. It's a separate class because it writes folders, not entries in a config file. Updating, changing apps and restoring a backup are plans too.

**Plan.** Resolve the source to a commit, read the skill, compute placements and reach, then look at each destination:

| What's there | Result |
|---|---|
| Nothing | Create |
| Kumi's own, unchanged | Replace |
| Kumi's own, edited since | Show the differences; ask before replacing |
| Not Kumi's | Refuse unless the user confirms |
| Already this version, in Kumi's own copy | Write nothing |
| A link that leads to the shared copy | Use it as it is, whoever made it |
| Any other link | Refuse. Never write through it |

A plan is valid for 30 minutes and keeps a **fingerprint** of each destination: a SHA-256 over its sorted relative paths, file contents and executable bits, ignoring `.DS_Store`.

**Apply.** The user confirms folder by folder, and nothing is written until every edited or foreign folder is confirmed. Then, for each placement, shared copy first:

1. Check the fingerprint still matches the plan. If not, stop and ask for a new review.
2. Write the new folder under a temporary name **next to** the skills folder, not inside it, so no app picks up a half-written skill.
3. Copy the old folder to a backup, move it aside, then rename the new one into place. If that rename fails, put the old one back.
4. Read it back, compare fingerprints, and record the placement.

Results are reported per placement. If the shared copy fails, Kumi stops there, since links would lead nowhere. If another one fails, the others stay. Only what succeeded is recorded.

**Update.** Compares the source's latest commit with the installed one, then fingerprints, so a commit that didn't touch this skill isn't reported. The user sees a file-by-file diff, with new scripts and findings highlighted, and every placement is updated together. For edited files Kumi offers **Keep mine** (remembered for that version) or **Replace with the new version**; it doesn't merge. If the skill is gone from the source, say so and leave the installed copy alone. In a project, Kumi's record catches up by itself after a teammate's update is pulled.

**Remove.** Removes every placement Kumi made, or single per-app copies, and says which apps lose the skill. A link is removed only if it still points to Kumi's shared copy. Edited copies need a second confirmation, and a backup is kept either way. A skills folder is removed only if Kumi created it and it's empty.

**Backups** are whole folders in `~/.kumi/backups/skills/` with their own index, the last 5 per destination. A backup holds Kumi's record of the skill, so restoring brings it back for the apps that had it.

### 11.6 Data

Types are in `src/shared/skill.ts`. `~/.kumi/state.json` has a `skills` list next to the servers, `~/.kumi/skill-sources.json` the sources the user added.

**Other tools use these folders too.** Vercel's `skills` CLI installs to the same shared folder and keeps its own list in `~/.agents/.skill-lock.json` or `$XDG_STATE_HOME/skills/.skill-lock.json`, and `skills-lock.json` in a project. Kumi reads that file to show "added by the skills CLI" ("added manually" for others), never writes it, and never replaces or removes a skill it didn't install without the user confirming.

### 11.7 Interface

- **Discover** and **Installed** have a **MCP servers | Skills** switch. The sidebar's Installed count covers both.
- **Install:** Review → Where → Confirm → Done. The app list is always there: under *All compatible apps* it's ticked and locked, under *Only these apps* the same rows can be picked. Nothing opens or moves. Apps that aren't detected are shown with a badge.
- **Project scope** notes that the files are likely to be committed, so teammates get the skill too.
- The window sends app ids, a scope and a project folder, never a path to write to.

### 11.8 Security

- A skill can tell the agent to run commands with the user's permissions. The wizard says so, and shows every file before install. Files are shown as plain text, never as HTML.
- Kumi never runs anything from a skill.
- Showing a skill's repository isn't an endorsement. No "verified" badge until something backs it.

---

## 12. Testing strategy

Current suites (`tests/`, Vitest, run in Node without Electron):

| Suite | Covers |
|---|---|
| `adapters.test.ts` | Every adapter: round-trips, bridging, Windows wrapping, golden tests against fixture configs (compared byte for byte; `.gitattributes` keeps them LF). |
| `config-io.test.ts` | Format-preserving JSON/JSONC/TOML/YAML edits, atomic writes. |
| `install-service.test.ts` | Plan, apply, uninstall and backups on a temp home, including a file changing between plan and apply. |
| `catalog.test.ts` | Registry clients against recorded responses, merged search, registry storage and headers. |
| `variants.test.ts` | `server.json` → form fields → `ServerSpec`. |
| `health-oauth.test.ts` | OAuth detection and sign-in flow. |
| `mcpb.test.ts`, `bundles.test.ts` | MCP Bundles: manifest → form → `ServerSpec`, download and hash check, cleanup, restore. |
| `private-network.test.ts`, `package-registry.test.ts` | Host patterns and the registry flag; launch commands and sign-in advice for private registries. |
| `skill*.test.ts`, `state-skills.test.ts` | Skills: parsing and findings, placements and reach for every app, links and junctions, sources and Git, untrusted archives, plan and apply, updates, backups, and that removing leaves the folders as they were. |
| `updater.test.ts` | Version comparison, channels, install kind, downloads, macOS blockers, password install, service state machine. |
| `release-levels.test.ts`, `homebrew-cask.test.ts` | Important and required releases; the casks. |
| `runtime.test.ts`, `semver.test.ts`, `download.test.ts`, `tls.test.ts`, `log.test.ts` | `PATH` and runtimes, version ranges, downloads, certificate loading, log rotation. |

Planned:
- **Round-trip property tests**: `readServers(upsert(spec)) == spec` for generated specs on every adapter.
- **E2E (Playwright + Electron)**: browse → install into a fake home → assert files written → uninstall → assert byte-identical.
- **Manual smoke matrix** per release: open each real app and confirm the server shows up and works.

---

## 13. Risks & mitigations

| Risk | Mitigation |
|---|---|
| App config formats change without notice | Isolated adapters, fixture tests, fast release cadence. Later: vendor CLIs, version detection with a warning on unknown versions. |
| Corrupting a user's config | Format-preserving edits, the guard, atomic writes, backups, diff preview, ownership tracking. |
| `~/.claude.json` races with a running Claude Code | Minimal patch and the hash check. Still to do: warn if it's running, or use the `claude` CLI. |
| Plaintext secrets | Clear disclosure, a warning for files inside a project, secure launch later (§6). |
| Malicious or low-quality servers in the registry | Pinned versions, command shown before install. Later: verified badges, publisher info, overlay denylist. |
| Incomplete registry metadata (missing env vars) | Custom servers today; overlay overrides later. |
| Windows path and quoting quirks (`npx` → `npx.cmd`, `cmd /c`) | `windowsWrap` in adapters, Windows CI. |
| Corporate networks (TLS interception, internal CAs) | OS trust store added at startup. |
| Apps change which skills folders they read | One table with tests (§11.1), checked against vendor docs. |
| A malicious skill | Review, findings, pinned commits, diffs on update. Kumi can't judge intent, and says so. |
| Losing a user's edits to a skill | Fingerprints, backups, and asking before replacing. Hermes edits its own skills, so they show as *Edited*. |
| Very large skill repositories | Size limits with a clear message; one download per commit. |
| No signing certificates | Ad-hoc / unsigned builds, custom macOS updater, quarantine instructions in docs. |

---

## 14. Open questions

Settled: distribution is GitHub Releases plus Homebrew casks; the license is MIT; secrets go inline into the config files (§6); the name is Kumi.

1. **More distribution**: winget, Snap/Flatpak?
2. **Catalog scope**: also index other sources (Smithery, Glama, mcp.so) where their terms allow, or leave that to user-added registries?
3. **Claude Code scope default**: user, or ask every time?
4. **Telemetry**: none, or opt-in anonymous install counts (useful for "popular" ranking)?
5. **Overlay hosting**: separate repo, or a file in this one?

---

## 15. Definition of done (MVP)

A user on macOS, Windows, or Linux can open Kumi, search "github", click Install, tick Claude Code + Cursor + VS Code, paste a token, review the diff, and click Apply. Then the GitHub MCP server works in all three tools without the user touching a config file, and they can uninstall it from all three with one click, leaving their configs otherwise byte-identical.

---

## 16. App updates

Releases go to GitHub with electron-builder's `latest.yml`, `latest-mac.yml`, `latest-linux.yml`, the mac `.zip`s and blockmaps, so an updater has what it needs. What shapes the design: there are **no signing certificates**. macOS builds are ad-hoc signed and not notarized, and Windows builds are unsigned.

| Install | Update path |
|---|---|
| Windows NSIS (`.exe`) | In-app, via `electron-updater`. It skips signature checks when `publisherName` isn't set. A UAC prompt may appear for Program Files installs. |
| Linux AppImage | In-app, via `electron-updater` (AppImageUpdater). |
| Linux `.deb` | Notify only. Updating needs root, so Kumi links to the new `.deb`. |
| macOS, DMG download | In-app, via a custom updater. Squirrel.Mac rejects ad-hoc signed apps, because the designated requirement is the cdhash, which changes every build. |
| macOS, Homebrew cask | **Notify only, leave it to brew**. Kumi shows `brew upgrade --cask kumi` (or `kumi@rc`) with a copy button. The cask keeps no `auto_updates`, so brew's version record stays correct. Detected by `Caskroom/kumi` or `Caskroom/kumi@rc` under `/opt/homebrew` or `/usr/local`, for a copy in `/Applications` or `~/Applications` (where the cask puts it). A second copy elsewhere updates itself. The cask decides the channel, not the setting: `kumi` has stable releases, `kumi@rc` also has release candidates. |
| Dev build, app run from the DMG or a read-only location | Notify only. |

**Custom macOS updater.** Read `latest-mac.yml` and pick the zip for `process.arch`. Download it with Node's `fetch`, which leaves no quarantine flag, and check its size and `sha512`. Unzip with `ditto -x -k` into a temp dir, then run `codesign --verify --deep --strict` (an ad-hoc signature still seals the bundle) and check `CFBundleShortVersionString`. When the user quits or clicks "Restart to update", a detached script waits for Kumi to exit, swaps `Kumi.app` (keeping the old copy until the swap succeeds) and relaunches it. Refuse when the app is translocated or on a read-only disk. Integrity rests on HTTPS to GitHub plus the yml hash, the same trust as the first download. With an Apple Developer ID, drop this and use electron-updater's standard path.

**Accounts that can't write to `/Applications`** (standard users, for whom Finder asks for a password on install) get the same background download, but the swap needs an administrator. "Install update" runs `ADMIN_SCRIPT` as root through `osascript`'s `with administrator privileges`, so Kumi never sees the password. The script is passed inline with an empty environment, copies the zip into a root-only folder next to the app, and checks its `sha512` there before unpacking, so nothing the user's account can change reaches `/Applications`. It swaps the app while Kumi is still open: a cancelled prompt or a failure leaves the old version running. Quitting never prompts. The verified zip is kept in the temp folder, so later starts don't download it again.

**Never restart on its own.** Kumi edits config files, so it must not quit in the middle of the install wizard. Updates install on quit or when the user clicks "Restart to update".

### How it works
- **Check and notify, everywhere.** `src/main/updater/` checks GitHub Releases on startup and every 6 hours (packaged builds only). Settings: `autoCheckUpdates` (on) and `updateChannel` (`stable` / `prerelease`, since `-rc` tags become prereleases). About has "Check for updates". A dismissible banner offers release notes plus Download (opens the release page) or the brew command.
- **In-app on Windows and AppImage.** `ElectronInstaller` (`NsisUpdater` / `AppImageUpdater`) behind the `Installer` interface. The service downloads in the background once a check finds a newer release, then shows "Restart to update". `autoInstallOnAppQuit` installs on quit.
- **Custom macOS updater** (`MacInstaller`, described above), for non-Homebrew installs. Tested end to end with packaged builds: 0.1.5 → 0.1.6, both through "Restart to update" and by quitting.
- **Important and required updates.** `Kumi-Update` trailers on the tag (`important` / `required`, optional reason and platforms; `npm run release:required`). Every release's notes start with hidden lines for the requirements still in force (`<!-- kumi:required 2.0.0 platforms=mac reason -->`), which the workflow carries forward from the previous release and prunes (`scripts/release-levels.mjs`, used by the workflow and the release script; Kumi reads the lines with its own parser in `src/main/updater/levels.ts`, and a contract test keeps the two in step). So the newest release alone forces someone several releases behind; Kumi updates to the latest. Markers are remembered in `state.json`, never withdrawn, and acted on even with `autoCheckUpdates` off, which now only silences ordinary releases. The first check runs at startup. `important`: a banner that can't be dismissed. `required`: a full-window screen (update, release notes, log, About, Quit), and IPC refuses everything else (`ALLOWED_WHILE_UPDATE_REQUIRED`). Dev builds ignore markers unless `KUMI_UPDATE_FEED` is set.
- **Homebrew.** The publish workflow updates the casks in `tvcsantos/homebrew-kumi` (version and both hashes): `kumi@rc` for a release candidate, both casks for a stable release.

**Testing.** Unit tests cover version comparison, channel selection, install-kind detection, the yml/zip choice, download verification, the macOS blockers, the password install (the real script, run without root) and the service's state machine. For a run end to end, set `KUMI_UPDATE_FEED` to a local server. It answers `/releases` like GitHub's API and serves `/download/v<version>/<file>`: `latest-mac.yml` and the zip for macOS, `latest.yml` / `latest-linux.yml` and the installer elsewhere (electron-updater uses a generic feed there). Build the old and new apps with `electron-builder --mac dir -c.extraMetadata.version=<new>`.
