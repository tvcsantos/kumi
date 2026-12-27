# Tasks

What's left to do in Kumi, and what's done. The design and the reasons are in [PLAN.md](PLAN.md); `§` numbers refer to it. Each task should be one reviewable change with its own tests, and ends with `npm run typecheck` and `npm test` passing.

**Status (2026-12-27):** v0.14.0-rc.3. Kumi installs MCP servers into 22 apps and Agent Skills into 20 of them. The biggest gaps are server updates, turning a server off, copying it to other apps, and signing.

---

## To check on real apps

Built and tested automatically, but not yet seen working in the real app. If skills land in a different folder than expected, only the data in `src/main/skills/apps.ts` should need to change.

**Windows** (needs a real machine; CI only runs the tests there)

- [ ] Claude Desktop: Kumi writes to the folder it reads
- [ ] Claude Code: local servers, and a skill linked with a directory junction
- [ ] Visual Studio: servers in all three scopes, and skills
- [ ] Skills: install, update and remove in the built app
- [ ] Updating Kumi itself from the `.exe`

**Linux**

- [ ] Updating Kumi itself from the AppImage

**Any system**

- [ ] VS Code: a server used in a Copilot chat
- [ ] Grok Build: servers in the `grok` CLI
- [ ] Pi: a moved config folder (`PI_CODING_AGENT_DIR`) set in a real shell profile
- [ ] Skills in Junie, Cline, Hermes Agent, goose, Kiro, Devin, Factory Droid, OpenClaw, Qwen Code and Kilo Code: their folders come from docs and source code
- [ ] Skills in a project: the apps' folders come from their docs

## To build

**Servers**

- [ ] Update detection: a new registry version → update across apps
- [ ] Enable/disable an installed server
- [ ] Import: explicit adopt, and "copy to other apps" as one action (hand-added servers are already listed, and editing one adopts it)
- [ ] Custom servers: paste a JSON entry (§3)
- [ ] Curated overlay repo: icons, overrides, verified, publisher info, compatibility notes, denylist (§3; started in `src/shared/featured.ts`)
- [ ] "Latest" version as an opt-in, instead of the pinned one (§9)

**Secrets and safe edits**

- [ ] Hide other servers' secrets in the install preview (§6)
- [ ] Warn when Claude Code is running before changing `~/.claude.json` (§7)
- [ ] Watch config files and refresh Installed on external changes (§7)
- [ ] `kumi-run` secure-launch shim with the OS keychain (§6)
- [ ] Client-native secrets for Codex (`env_vars`, `bearer_token_env_var`) and `.mcp.json` (`${VAR}`) (§6)

**Skills**

- [ ] Website indexes: `/.well-known/agent-skills/index.json`, known schema versions only, each SHA-256 checked, encrypted request headers for private ones; with tests and docs (§11.3)

**MCP Bundles** (§3)

- [ ] Signatures
- [ ] Pin a Node/Python version found in nvm, fnm, Volta, asdf, mise or pyenv
- [ ] Project scope, through a `kumi-run mcpb` launcher
- [ ] Claude Desktop's own bundle installer

**Apps**

- [ ] More apps: Gemini CLI, Copilot in JetBrains, Continue, LM Studio, the standalone Air app (§2)
- [ ] Use vendor CLIs (`claude mcp`, `code --add-mcp`, `codex mcp`) when present (§2)
- [ ] Warn about app versions Kumi doesn't know (§13)

**Quality and releases**

- [ ] Code signing and notarization (§16)
- [ ] ESLint/Prettier, or Biome
- [ ] Round-trip property tests, and E2E tests with Playwright (§12)
- [ ] Manual smoke check of each real app, per release (§12)

## Later

Not broken down yet:

- Profiles: install several servers at once ("Web dev pack"), and export/import of a setup
- Kits: servers and skills installed together, exported as an Agent Plugin (§11.3)
- Deep links: `kumi://install?server=io.github.foo/bar`, so websites can show an "Install with Kumi" button
- Companion `kumi` CLI for headless and CI use
- Taking over a skill Kumi didn't install
- skills.sh search, if its terms allow it (§11.3)

---

## Done

**Foundations**

- [x] electron-vite, React, TypeScript, Tailwind and Vitest, with the Electron security baseline and a typed IPC bridge
- [x] CI on macOS, Windows and Linux: typecheck, tests and build
- [x] Format-preserving JSON, JSONC, TOML and YAML edits, with atomic writes and backups

**Servers**

- [x] Catalog: the official registry, user-added registries and static files, with headers, encrypted secrets, merged search and a local cache
- [x] Install wizard: configure → test → apps and scopes → review → apply, with a form built from the server's metadata
- [x] Custom servers through a form
- [x] Installed: list, edit, uninstall, open config, project folders, restore a backup, ownership tracking
- [x] Test connection, with OAuth sign-in and SSE fallback; `mcp-remote` for apps without a transport
- [x] MCP Bundles: download and hash check, form from the manifest, cleanup, restore
- [x] Private networks and private package registries (§8)
- [x] 22 apps: Claude Desktop, Claude Code, VS Code, Visual Studio, Grok Build (Cursor), Codex, GitHub Copilot CLI, OpenCode, Pi, Junie, Air in JetBrains IDEs, Zed, Cline, Hermes Agent, Antigravity, goose, Kiro, Devin, Factory Droid, OpenClaw, Qwen Code and Kilo Code

**Skills** (§11)

- [x] Install from a repository, for all compatible apps or only some; list and remove
- [x] Updates with a file-by-file diff, changing apps, adding apps installed later, restoring a backup
- [x] Install into a project
- [x] GitLab and other Git hosts, private repositories and local folders

**Releases and docs**

- [x] Release pipeline (GitHub Releases) and Homebrew casks, `kumi` and `kumi@rc`, which it updates
- [x] App updates (§16): check and notify, in-app on Windows, AppImage and macOS, important and required releases
- [x] Docs site (VitePress on GitHub Pages)
- [x] Log file; OS certificate trust

### Skills seen working in real apps

Checked on 2026-12-26 with skills from `anthropics/skills`, installed by Kumi and then removed. Every folder was back as it was, on macOS and Linux.

| App | *All compatible apps* | *Only Claude Code* |
|---|---|---|
| Claude Code 2.1.352 (macOS, and Linux in a container) | Yes | Yes |
| Codex 0.180.0 (macOS, and Linux in a container) | Yes | No |
| Copilot CLI 1.0.129 | Yes | No |
| Pi 1.11.0 | Yes | No |
| OpenCode 2.6.7 | Yes, once | Yes |
| Antigravity CLI 1.6.4 | Yes, once | No |
| Antigravity 2.43.1, Antigravity IDE 2.10.0 | Yes, once | Not listed |
| VS Code 1.151.1 | Yes, once. In Copilot mode, as far as remembered | Not checked |
| Zed 1.33.0 | Yes, once, in Zed Agent threads only. Its settings page says there are none until such a thread has been opened | Not checked |
| Grok Build 3.36.4 | Yes, once | Not checked |

All as Kumi said beforehand. Sources with no skills, a missing repository or branch, and no network at all were tried too: each says what's wrong, and downloaded skills still install offline.
