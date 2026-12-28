# Architecture

A map of Kumi's insides, so you know where to look before changing something.

Kumi is an Electron app in two halves. The window shows things and asks for changes, and the main process does all the reading and writing.

```mermaid
flowchart TB
  ui["Window: React, sandboxed"] -- "window.kumi" --> ipc["IPC handlers<br>check every argument"]
  ipc --> catalogs["Catalogs<br>servers and skills"]
  ipc --> services["Install and skill services<br>plan, then apply"]
  services --> adapters["App adapters<br>and config-io"]
  services --> state["State, backups<br>and secrets"]
  catalogs --> net[("Registries and<br>skill sources")]
  adapters --> configs[("Your apps' configs<br>and skills folders")]
  state --> data[("~/.kumi")]
```

| Module | What it does |
|---|---|
| `Catalog` | Merged search over every enabled registry, through `ApiRegistry`, `FileRegistry` and a shared `HttpCache` |
| `RegistryStore` | `registries.json`, with encrypted header secrets |
| `SkillCatalog` | Searches and reads the skills of every source, through `SkillSourceStore` and `SkillRepositories` |
| `SkillService` | Plans, applies, lists and removes skills, with `SkillUpdates` and `SkillBackupService` |
| Adapters | One per app: its paths and format |
| `config-io` | JSON, TOML and YAML edits, atomic writes, diffs |
| `InstallService` | Plan, preview, apply, ownership, uninstall |
| `BundleStore` | Downloads, unpacks and cleans up MCP Bundles |
| `BackupService` | A copy before every write, and restoring it |
| `StateStore` | `state.json`: what Kumi installed, and where |
| `SecretBox` | Electron `safeStorage`, backed by the OS keychain |
| `health` | **Test connection**: the MCP handshake and `tools/list` |
| `runtime` | Finds `npx`, `uvx`, `docker` and the rest |
| `updater` | Kumi's own updates |
| `host` | `PATH` and config variables from your login shell |

## The canonical model

Every app describes the same thing differently. Kumi turns registry metadata into one app-independent `ServerSpec`, and each adapter renders it into its app's format:

```mermaid
flowchart LR
  meta["server.json<br>from a registry"] --> variants["Variants and<br>form fields"] --> spec["ServerSpec"]
  spec --> a["Claude Code<br>adapter"] --> fa[("JSON")]
  spec --> b["Codex<br>adapter"] --> fb[("TOML")]
  spec --> c["goose<br>adapter"] --> fc[("YAML")]
```

```ts
interface ServerSpec {
  name: string;                       // config key, e.g. "github"
  transport: 'stdio' | 'streamable-http' | 'sse';
  command?: string;                   // stdio
  args?: string[];
  env?: Record<string, string>;
  url?: string;                       // remote
  headers?: Record<string, string>;
  secretEnv?: string[];               // which values are secrets
  secretHeaders?: string[];
  secretArgs?: number[];
}
```

`src/shared/variants.ts` does the first half: it lists a server's install **variants** (each package and each remote), generates the form **fields** for one, validates the values, and resolves them into a `ServerSpec`. It's pure and shared, so the renderer can show a live preview, and the main process works it out the same way.

## Adapters

An adapter (`src/main/clients/`) knows one app:

```ts
interface ClientAdapter {
  id: ClientId;
  displayName: string;
  scopes: ('user' | 'project' | 'local')[];
  transports: Transport[];            // supported natively
  bridgeable: Transport[];            // reachable through mcp-remote
  needsRestart: boolean;
  configPath(env: HostEnv, scope: ScopeRef): string;
  detect(env: HostEnv): Promise<boolean>;
  readServers(text: string, scope: ScopeRef): Record<string, ServerSpec>;
  upsert(text: string, spec: ServerSpec, scope: ScopeRef, opts: RenderOptions): EditResult;
  remove(text: string, name: string, scope: ScopeRef): string;
  // Optional members cover apps with their own habits, such as reading another app's files.
}
```

Adapters are pure text-in, text-out. They never read or write config files themselves. `HostEnv` gives them the home folder, platform, environment and a `which`, so tests can point everything at a temporary folder.

Most apps use a JSON object with a map of servers, so `createJsonAdapter` in `common.ts` builds them from a small definition. It also handles the shared rules:

- **Bridging** (`adaptTransport`): a transport the app can't use natively but lists in `bridgeable` is rewritten as `npx -y mcp-remote <url> …`, and anything else is rejected.
- **Windows** (`windowsWrap`): `npx` and other `.cmd` shims become `cmd /c npx …`.
- **The guard** (`assertOnlyServerChanged`): the parsed file before and after must be equal once the server entry is removed from both. Otherwise the edit is refused.

Codex (TOML), Hermes Agent and goose (YAML) have their own adapters with the same guard.

## Install flow

`InstallService` (`src/main/install/service.ts`) works in two phases, so nothing is written until you've seen the change:

```mermaid
sequenceDiagram
  participant W as Window
  participant S as InstallService
  participant F as Config file
  W->>S: plan(spec, targets)
  S->>F: read
  S-->>W: masked diff and plan id
  Note over W: You review the change
  W->>S: apply(plan id)
  S->>F: unchanged since the plan?
  S->>F: back up, then write atomically
  S->>F: read back
  S-->>W: result for each app
```

1. **Plan.** For each target app and scope, read the config, check for a name collision and whether Kumi owns the existing entry, compute the new text with the adapter, and compute a diff from a copy with secrets masked. Several targets can share a file (Claude Code's global and local scopes both live in `~/.claude.json`), so edits to the same file are chained. A plan expires after 30 minutes. The plan stores the new text and a hash of the original, and returns only the masked diff to the window.
2. **Apply.** For each file, check the hash still matches, back the file up, write it atomically, read it back to confirm the server is there, and record ownership in `state.json`.

Uninstalling checks ownership, backs up and removes the entry. **Installed** is built by reading every adapter's config for the global scope and each known project folder.

## Catalog

`Catalog` searches every enabled registry in parallel and merges the pages. Its cursor is a base64 map of per-registry cursors, so paging continues each registry independently. A failure in one registry is reported alongside the results of the others.

`HttpCache` serves fresh cache hits (under ten minutes), otherwise fetches with retries, and falls back to a stale copy if the network fails.

## Skills

An [Agent Skill](https://agentskills.io) is a folder, not a config entry, so skills have their own code in `src/main/skills/` and share little with servers beyond `HostEnv` and `StateStore`.

```mermaid
flowchart LR
  gh["Public GitHub<br>repository"] --> snap[("Snapshot<br>on disk")]
  other["Private or other<br>repository, through git"] --> snap
  folder["Local folder"] --> snap
  snap --> scan["Find skills"] --> plan["Plan"] --> apply["Apply"] --> places[("Skills folders")]
```

- **Which app reads which folder** is one table, `SKILL_APPS` in `apps.ts`. From it, `placementsFor` works out where a skill goes, and `reachOf` lists every app that will see it, picked or not. The window never decides either.
- **Parsing** (`src/shared/skill.ts`) is pure: it reads `SKILL.md`, picks the folder name and lists the findings shown before an install.
- **Sources** (`sources.ts`, `fetch.ts`) are read in one of three ways, and all end up as a snapshot on disk (`repository.ts`), with limits on size and number of files:
  - Public GitHub repositories come from the same public addresses `git clone` uses, not GitHub's API, whose limit for signed-out users is easy to hit.
  - Every other repository goes through the user's `git` (`git.ts`): private ones on GitHub, once the public address answers 401 or 404, and all other hosts. It fetches a single commit into a temporary bare repository and reads it with `git archive`, away from the user's settings, so no hook or filter runs.
  - A local folder (`local.ts`) is copied. Its version is a hash of the copy, made again only when a file's size, date or mode changes.
- **Finding skills** (`scan.ts`) works on a snapshot, so installing uses exactly the files that were reviewed.
- **Placements.** A placement is one copy or link of a skill. Copies are identified by a fingerprint: a hash of their paths, contents and executable bits. That's how Kumi tells its own copy, an edited one and someone else's folder apart.

`SkillService` works like `InstallService`. **Plan** compares each destination with the version to install and says whether it's new, the same, replaced, edited or not Kumi's. **Apply** checks the fingerprints again, writes each new folder next to the skills folder, backs up the old one, renames the new one into place, and reads it back. Copies come before the links that lead to them. **Installed** is built by reading every skills folder and matching it with the records in `state.json`.

The window sends ids, a scope and app names, never a path to write to. Paths come back only as confirmation, and are compared with the plan.

## IPC

`src/shared/api.ts` defines the `KumiApi` interface. The preload exposes exactly those methods as `window.kumi`, each on a `kumi:<method>` channel. `src/main/ipc.ts` validates every argument with zod before calling a service. File paths sent from the window must be absolute and must belong to a known config or backup. Paths inside a skill can't lead out of it. Every call gets an answer back in the same shape. When it works, you get `{ ok: true, value }`, and when it fails, `{ ok: false, error }` with the message.
