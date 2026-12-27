# Skills in Kumi

> **Status (2026-12-26):** Phase 1 is built on `feat/skills`, documented, and tested on macOS and Linux. Windows is still to check. [§13](#13-testing) has the results and the known gaps. Companion to [PLAN.md](PLAN.md); section numbers with a `PLAN §` prefix refer to it.

## 1. Goal

Kumi installs MCP servers into AI apps. This adds **Agent Skills**: folders with a `SKILL.md` that teach an agent how to do a task. A user can:

1. **Browse** skills from Git repositories they choose.
2. **Review** every file of a skill before it's installed, scripts included.
3. **Install** it for *All compatible apps* or *Only these apps*, globally or in a project.
4. **Manage** it: see which apps have it, update it, change where it's available, remove it.

### Principles

- **One format.** Kumi uses the [Agent Skills](https://agentskills.io/specification) standard and installs a skill's files byte for byte. It never converts a skill per app.
- **Shared folder first.** `~/.agents/skills/` is the default place. App folders are used only where an app doesn't read the shared one, or when the user wants specific apps.
- **Tell the truth about reach.** Some folders are read by several apps. The wizard says who will see the skill, including apps the user didn't pick.
- **Same safety as configs** (PLAN §7): preview, conflict check, backup, ownership, read back.

### Not in this plan

- Agent Plugins, hooks, subagents, commands, `AGENTS.md`.
- Kits that install servers and skills together. The records are designed not to block it (§12).
- Writing or editing skills, running their scripts, or testing whether a skill works well.
- Claude Desktop chat (skills are uploaded in the app) and Air in JetBrains IDEs (managed in the IDE).

---

## 2. Decisions

| Topic | Decision | Why |
|---|---|---|
| Format | Agent Skills standard, files unchanged | In a rough scan of 967 published skills, about 95% used only the standard's fields. The rest add optional ones, which most apps tolerate. |
| Where it goes | Both **All compatible apps** and **Only these apps** | Decided by the maintainer. |
| Default | All compatible apps | One main copy to update, and apps added later that read the shared folder get it too. |
| Folder name | The `name` in `SKILL.md`, not the repo's folder name | The standard says they must match, and VS Code's code can skip a skill when they don't. 36 of the 967 didn't match. Renaming the folder fixes it without editing a file. |
| First source | Git repositories | It's where most skills live. |
| Versioning | Pinned to a commit, updated only when the user says so | A skill is instructions the agent follows: a silent change is a security problem. |
| Claude Code in *All* | Link to the shared copy | Its docs support it, and it was confirmed on macOS. One copy to update. |

---

## 3. Which app reads which folder

This table is the core domain knowledge, like PLAN §2. It becomes data in `src/main/skills/apps.ts`, and every row needs a test. Check it against vendor docs when touching it.

**Global**

| App | Reads `~/.agents/skills/` | Its own folder | Also reads |
|---|---|---|---|
| Claude Code | No ✔ | `~/.claude/skills/` (`$CLAUDE_CONFIG_DIR/skills/`) ✔ | |
| Codex | Yes ✔ | None documented | |
| GitHub Copilot CLI | Yes ✔ | `~/.copilot/skills/` ✔ | |
| VS Code | Yes ✔ (Copilot mode) | `~/.copilot/skills/` | `~/.claude/skills/` in Local mode |
| OpenCode | Yes ✔ | `$XDG_CONFIG_HOME/opencode/skills/` | `~/.claude/skills/` ✔ |
| Pi | Yes ✔ | `~/.pi/agent/skills/` (`$PI_CODING_AGENT_DIR/skills/`) | |
| Grok Build (Cursor) | Yes; seen working ✔, but not from which folder | `~/.cursor/skills/` | `~/.claude/skills/`, `~/.codex/skills/` |
| Junie | Yes | `~/.junie/skills/` | |
| Zed | Yes ✔ | None: only the shared folder | |
| Cline | Yes, in its source but not its docs | `~/.cline/skills/` | |
| Antigravity | Yes ✔ (app, IDE and CLI), but not in its docs | `~/.gemini/config/skills/` | |
| Hermes | Only if the user configures `external_dirs` | `~/.hermes/skills/` (`$HERMES_HOME/skills/`) | |
| Claude Desktop, Air | Not supported in this plan | | |

✔ = seen working on macOS on 2026-12-26 with throwaway test skills. Everything else comes from vendor docs or source code.

**Project**

| App | Reads `.agents/skills/` | Its own folder |
|---|---|---|
| Claude Code | No | `.claude/skills/` |
| Codex, Zed, Antigravity | Yes | None |
| Copilot CLI, VS Code | Yes | `.github/skills/` |
| OpenCode | Yes | `.opencode/skills/` |
| Pi | Yes, once the project is trusted | `.pi/skills/` |
| Grok Build (Cursor) | Yes | `.cursor/skills/` |
| Junie | Yes, once the project is trusted | `.junie/skills/` |
| Cline | Yes, in its source | `.cline/skills/` |
| Hermes | Yes, once the project is trusted | `.hermes/skills/` |

Copilot CLI, VS Code, OpenCode, Cline and Grok Build also read `.claude/skills/` in a project.

### What follows from the tables

- **Codex and Zed can't be targeted alone.** Under *Only these apps* they're shown disabled, with the reason. In a project, the same goes for Antigravity.
- **VS Code and Copilot CLI share their own folder**, so picking one also reaches the other.
- **Choosing only Claude Code also reaches** OpenCode, Grok Build and VS Code's Local mode.
- **Reach is computed, not written by hand:** given the folders a skill goes into, list every app that reads any of them.

---

## 4. Where a skill is installed

A **placement** is one folder Kumi creates (or one link), at `<skills folder>/<skill name>`.

### All compatible apps

| Placement | Global | Project |
|---|---|---|
| Shared folder | Copy, always | Copy, always |
| Claude Code | **Link** to the shared copy | **Copy** |
| Hermes | Copy | None: it reads the shared folder |

- The app-specific placements are added only for apps Kumi detects. If Claude Code is installed later, Installed shows one line, "Some apps can't see all your skills", with one **Review** that adds them all.
- In a project, Claude Code gets a copy because links in Git break on Windows checkouts without symlink support.
- On Windows, a global link is a directory junction, which needs no administrator rights. If linking fails, Kumi copies instead and records that.
- If two skills folders are the same real folder (people link `~/.claude/skills` to `~/.agents/skills`), Kumi resolves the real paths first and creates one placement.

### Only these apps

One **copy** in each chosen app's own folder, and nothing in the shared folder. Apps that share a folder produce one placement.

### Switching between them

- **Only → All:** create the shared placements, check them, then remove the per-app copies Kumi made.
- **All → Only:** list the apps that will lose the skill, and ask. Create the per-app copies first, then remove the shared ones.

New placements always come before removals, so a failure never leaves the user with nothing.

---

## 5. Sources

### Git repositories (first)

The user adds a repository as `owner/repo`, or a link to any Git host, optionally with a branch or folder. For a public repository on GitHub, Kumi:

1. **Finds the commit** from the repository's public ref list (`<repo>.git/info/refs?service=git-upload-pack`). This avoids the GitHub API and its limit for signed-out users. Checked against github.com.
2. **Downloads that commit** as `.tar.gz` (`github.com/<owner>/<repo>/archive/<commit>.tar.gz`). Unlike the current zip path in `src/main/bundles/store.ts`, a tarball keeps scripts executable and marks symlinks.
3. **Finds skills:** every folder with a `SKILL.md`, up to 10 levels deep, skipping `.git` and `node_modules`.
4. **Caches** the unpacked commit in `~/.kumi/cache/skills/<source>/<commit>/`, and keeps the last good copy for offline use.

**Private repositories and every other host** go through the user's own `git`, which already knows how to sign in, instead of a downloader for each host:

- `git ls-remote` for step 1, then a fetch of that one commit into a temporary bare repository and `git archive` for step 2. Steps 3 and 4 are the same.
- Only `https` and `ssh`, with prompts off, no hooks, and none of the user's settings while reading files, so a repository can't start a filter.
- `owner/repo` tries GitHub's public address first, then `git` over https and ssh.
- On a Mac without developer tools, `/usr/bin/git` only opens an install dialog, so Kumi checks for a real one first.

**Local folders** are for skill authors. Kumi copies the folder and uses a hash of the copy as its version, so review and install work as for a commit. It looks for changes every time, without a refresh.

Rules for untrusted archives:

- HTTPS only, with limits on download size, unpacked size and file count, as for bundles.
- Refuse entries that would land outside the folder (`safeEntryPath` already does this; move it to a shared helper).
- **Symlinks are followed only inside the repository.** Some repositories use them for whole skill folders (60 in `microsoft/skills`). Kumi copies what they point to and lists each skill once. A link that leaves the repository makes that skill not installable, with the reason shown.

Unpacking uses the `tar` package, version 8: older versions have known security problems with untrusted archives. It only reads the archive. Kumi writes the files itself, never creates a link from an archive, and remembers the links to follow them by its own rules.

### Website indexes (later)

The [discovery draft](https://github.com/cloudflare/agent-skills-discovery-rfc) publishes `/.well-known/agent-skills/index.json`, with a URL and SHA-256 for each skill. Cloudflare, Supabase and Vercel already serve one. It suits private catalogs, and can reuse the encrypted request headers from `RegistryStore`. It's still a draft, so Kumi accepts only the `$schema` versions it knows.

### Later still

- skills.sh search, if its terms allow it. Its [documented API](https://skills.sh/docs/api) signs in with a token for apps hosted on Vercel, which a desktop app doesn't have.

---

## 6. Reading and checking a skill

`src/shared/skill.ts` (pure, used by both processes) parses `SKILL.md` and returns the details plus a list of findings.

| Finding | Level | Behaviour |
|---|---|---|
| No `SKILL.md`, unreadable frontmatter, or no `description` | Error | Can't be installed |
| `name` missing or invalid | Warning | Use the repo's folder name if that is valid; otherwise an error |
| Frontmatter isn't valid YAML but could still be read | Warning | "Some apps may not load this skill" |
| Repo folder name differs from `name` | None | Install under `name`; nothing to tell the user |
| Name reserved by Windows (`con`, `nul`) or Claude Code (`synced`) | Error | Can't be installed |
| Fields outside the standard | Info | "Some apps ignore these" |
| Claude Code-only syntax (`$ARGUMENTS`, `!` commands) | Warning | "Written for Claude Code; may not work elsewhere" |
| Scripts or executable files | Notice | Listed first in the review |
| Commands that run by themselves in Claude Code (`!` commands, `hooks`) | Warning | Shown with the exact command |
| `allowed-tools` that pre-approve a shell | Warning | Shown with the exact value |
| Invisible or text-direction characters | Warning | Can hide instructions from a reviewer |
| Mentions MCP servers | Info | Shown as a hint only; useful for kits later |

YAML parsing is lenient, as the standard's client guide recommends: try again with quotes when an unquoted value contains a colon.

These findings help a reviewer. They're not a malware scan, and the UI must not suggest otherwise.

---

## 7. Install, update, remove

`SkillService` (`src/main/skills/service.ts`) follows `InstallService`: plan, preview, apply. It's a separate class because it writes folders, not entries in a config file.

### Plan

1. Resolve the source to a commit and read the skill.
2. Compute the placements and the reach (§3, §4).
3. Look at each destination:

| What's there | Result |
|---|---|
| Nothing | Create |
| Kumi's own, unchanged | Replace |
| Kumi's own, edited since | Show the differences; ask before replacing |
| Not Kumi's | Refuse unless the user confirms |
| Already this version, in Kumi's own copy | Write nothing |
| A link that leads to the shared copy | Use it as it is, whoever made it |
| Any other link | Refuse. Never write through it |

4. Store the plan with a fingerprint of each destination, valid for 30 minutes like today's plans.

A folder's **fingerprint** is a SHA-256 over its sorted relative paths, file contents and executable bits. `.DS_Store` is ignored.

### Apply

For each placement, shared copy first:

1. Check the fingerprint still matches the plan. If not, stop and ask for a new review.
2. Write the new folder under a temporary name **next to** the skills folder, not inside it, so no app picks up a half-written skill.
3. Copy the old folder to a backup, move it aside, then rename the new one into place. If that rename fails, put the old one back.
4. Read it back, compare fingerprints, and record the placement.

The user confirms folder by folder, and nothing is written until every edited or foreign folder in the plan is confirmed.

Results are reported per placement. If the shared copy fails, Kumi stops there, since links would lead nowhere. If another one fails, the others stay. Only what succeeded is recorded.

### Update

- **Check for updates** compares the source's latest commit with the installed one, then compares fingerprints, so a commit that didn't touch this skill isn't reported.
- The user sees a file-by-file diff before updating, with new scripts and new findings highlighted.
- If the installed files were edited, Kumi offers **Keep mine** or **Replace with the new version**. It doesn't merge.
- Every placement of a skill is updated together.
- If the skill is gone from the source, say so and leave the installed copy alone.

### Remove

- Removes every placement Kumi made, or single per-app copies.
- The confirmation names up to three apps that lose the skill, and counts them when there are more.
- A link is removed only if it still points to Kumi's shared copy.
- Edited copies need a second confirmation. A backup is kept either way.
- Kumi removes a skills folder only if Kumi created it and it's empty.

### Backups

`BackupService` stores single files, so folders get their own store: `~/.kumi/backups/skills/<timestamp>-<id>-<name>/` with its own index, keeping the last 5 per destination. A backup holds Kumi's record of the skill, and equal copies of one skill are backed up once. Restoring is a plan like installing: it shows the changes, backs up what's there, and brings the skill back for the apps that had it.

---

## 8. Data

Added to `src/shared/skill.ts`:

```ts
type SkillAvailability = { kind: 'all' } | { kind: 'only'; apps: ClientId[] };
type SkillScope = { kind: 'user' } | { kind: 'project'; projectDir: string };

interface SkillPlacement {
  path: string;                 // <skills folder>/<name>
  mode: 'copy' | 'link';
  for: 'shared' | ClientId[];   // why this placement exists
  fingerprint: string;          // as installed, to notice edits
  createdFolder?: string;       // topmost folder Kumi had to create, for removing it later
}

interface SkillRecord {
  id: string;
  name: string;                 // the installed folder name
  scope: SkillScope;
  availability: SkillAvailability;
  source: { sourceId: string; repo: string; path: string; ref?: string; commit: string };
  placements: SkillPlacement[];
  installedAt: string;
  skipped?: string;             // fingerprint of a version the user turned down to keep their edits
  updatedAt: string;
}
```

| File | Holds |
|---|---|
| `~/.kumi/state.json` | A new `skills` list, read as empty when missing. Kumi is pre-release, so no migration code |
| `~/.kumi/skill-sources.json` | Repositories the user added |
| `~/.kumi/cache/skills/` | Downloaded repositories, safe to delete |
| `~/.kumi/backups/skills/` | Replaced and removed skills |

### Other tools use these folders too

Vercel's `skills` CLI installs to the same shared folder and keeps its own list in `~/.agents/.skill-lock.json`, or `$XDG_STATE_HOME/skills/.skill-lock.json`. In a project, the list is `skills-lock.json`. Kumi:

- lists those skills as "added by the skills CLI", and others as "added manually"
- reads that file but never writes it
- never replaces or removes a skill it didn't install without the user confirming

---

## 9. Code changes

```
src/shared/
  skill.ts              # new: types, SKILL.md parsing, findings, name rules
  api.ts                # new methods, below
src/main/skills/
  apps.ts               # new: §3 as data; placements and reach (pure)
  sources.ts            # new: skill-sources.json, parsing owner/repo and URLs
  fetch.ts              # new: refs, download, cache
  repository.ts         # new: unpack a commit, follow its links
  scan.ts               # new: find skills in an unpacked repo
  catalog.ts            # new: list, search and read skills across sources
  folder.ts             # new: fingerprint, safe replace, link or copy
  parallel.ts           # new: a few files at a time
  service.ts            # new: plan, apply, remove; updating, changing apps and restoring are plans too
  updates.ts            # new: which installed skills have a newer version
  compare.ts            # new: the lines that change in one file
  temp.ts               # new: a skill's files in a temporary folder
  installed.ts          # new: list what's on this computer
  input.ts              # new: zod checks for what the window sends
  backups.ts            # new: folder backups
src/main/
  state/store.ts        # skills list
  ipc.ts, index.ts      # handlers with zod checks; start the service
  download.ts           # new: safeEntryPath and the capped download, moved out of bundles/store.ts
src/renderer/src/
  components/SkillWizard.tsx     # new; InstallWizard.tsx is already 877 lines
  components/SkillFiles.tsx      # new: file list, viewer
  components/SkillChanges.tsx    # new: changed files and their lines
  components/SkillPlanView.tsx   # new: choosing apps, review and results, for the two dialogs
  components/SkillChangeDialog.tsx  # new: update, change apps, restore
  components/SkillMissingDialog.tsx # new: add skills to apps installed later
  pages/SkillDetail.tsx          # new
  pages/Discover.tsx, Installed.tsx, Settings.tsx   # MCP servers | Skills
```

`ClientAdapter` stays as it is: adapters turn config text into config text, and skills are folders. `apps.ts` is keyed by the same `ClientId` and reuses each adapter's `detect`.

New methods on `KumiApi`:

```ts
skillSourcesList(): Promise<SkillSource[]>;
skillSourcesAdd(location: string): Promise<SkillSource>;      // checks it has skills first
skillSourcesRemove(id: string): Promise<void>;                // installed skills stay
skillSourcesRefresh(id: string): Promise<void>;
skillsSearch(query: string, sourceId?: string): Promise<SkillPage>;
skillsGet(sourceId: string, path: string): Promise<SkillDetail>;
skillsFile(sourceId: string, commit: string, path: string, file: string): Promise<SkillFileContent>;
skillTargets(kind: 'user' | 'project'): Promise<SkillTargets>;  // which apps can be picked, and who else sees the skill
skillPlan(request: SkillInstallRequest): Promise<SkillPlan>;
skillPlanUpdate(id: string): Promise<SkillPlan>;
skillPlanApps(id: string, availability: SkillAvailability): Promise<SkillPlan>;
skillPlanMissing(): Promise<SkillPlan[]>;              // for apps installed later
skillPlanRestore(backupId: string): Promise<SkillPlan>;
skillPlanDiff(planId: string, path: string, file: string): Promise<SkillFileDiff>;
skillKeepMine(planId: string): Promise<void>;           // stop offering this version of an edited skill
skillApply(planId: string, confirmed?: string[]): Promise<SkillApplyResult[]>;  // confirmed: paths from the plan
skillsInstalled(): Promise<SkillsView>;
skillsCheckUpdates(refresh?: boolean): Promise<SkillUpdate[]>;
skillRemove(request: SkillRemoveRequest): Promise<SkillApplyResult[]>;
skillReveal(id: string, location: string): Promise<void>;       // "Show files"
skillBackupsList(): Promise<SkillBackupInfo[]>;
```

As with configs, the window never sends a path to write to. It sends app ids, a scope and a project folder, and the main process works out the paths. Installed skills and their places have ids, so removing one needs no path either. `skillApply` takes back paths from the plan, but only compares them with it.

---

## 10. Interface

**Discover** and **Installed** get a **MCP servers | Skills** switch. The sidebar's "MCP marketplace" line changes to cover both.

**Discover → Skills:** search across sources by name and description, filter by source. When there are no sources yet, suggest a few well-known repositories to add.

**Skill detail:** description, license, source and commit, findings, and every file. Files are shown as plain text, so nothing in a skill is rendered as HTML.

**Install:** Review → Where → Confirm → Done.

```
Where should it work?        [Everywhere | One project]  Choose folder…

Which apps should have it?   [All compatible apps | Only these apps]

[x] Claude Code                 [ ] VS Code        will see it too (Local mode)
[ ] Grok Build  will see it too [–] Codex          can't be picked alone
[ ] OpenCode    will see it too [–] Zed            can't be picked alone
```

- **The app list is always there.** Under *All compatible apps* it's ticked and locked; under *Only these apps* the same rows can be picked. Nothing opens or moves.
- **Project scope** notes that the files are likely to be committed, so teammates get the skill too.
- **Confirm** lists each folder or link to be created, replaced or removed, and the apps that will see the skill.

**Installed → Skills:** one row per skill and scope, labelled "All compatible apps" or with app names. Badges: *Update available*, *Edited*, *Added manually*, *Added by the skills CLI*. Actions: Update, Change apps, Show files, Remove. The sidebar's count covers servers and skills; the switch shows each side's own.

**Settings:** a **Skill sources** section next to **MCP registries**, and each app's skills folder next to its config path.

---

## 11. Security

- A skill can tell the agent to run commands with the user's permissions. The wizard says so, and shows every file before install.
- Kumi never runs anything from a skill.
- Installs are pinned to a commit, and updates always show a diff.
- Repositories are untrusted input: size limits, path checks, symlink rules (§5), and plain-text display.
- Showing a skill's repository isn't an endorsement. No "verified" badge until something backs it.

---

## 12. Phases

Each phase is usable by itself and can ship as one or more pull requests. [TASKS-SKILLS.md](TASKS-SKILLS.md) breaks them into tasks and tracks progress; the lists below are only the scope.

### Phase 1: Install from a repository, globally

- `skill.ts`: parsing, name rules, findings
- `apps.ts`: folder table, placements, reach
- `folder.ts` and `backups.ts`: fingerprint, safe replace, link or copy, folder backups
- `sources.ts`, `fetch.ts`, `scan.ts`: GitHub repositories
- `service.ts`: plan, apply, list, remove
- IPC methods with validation
- Discover, detail, wizard with both options, Installed, Settings sources
- Checks in §13 on the real apps

**Done when** a user can add `anthropics/skills`, install `pdf` for all compatible apps or only Claude Code, see it in those apps, and remove it with every folder back as it was.

### Phase 2: Keep them up to date

- Check for updates, diff, update every placement
- *Edited* detection with Keep or Replace
- Change apps on an installed skill (All ↔ Only)
- One review that adds every skill to apps installed later
- Restore a skill from a backup

### Phase 3: Projects and more sources

- Project scope
- Website indexes, with request headers for private ones
- Done early: other Git hosts and private repositories through the user's `git`, and local folders

### Later

- **Kits:** servers and skills installed together, exported as an [Agent Plugin](https://agent-plugins.org/specification)
- Take over a skill Kumi didn't install
- skills.sh search

Each phase also updates the docs: a skills guide, `reference/apps.md` (folders), `reference/data-directory.md`, `guide/security.md`, `contributing/adding-an-app.md`, and the README.

---

## 13. Testing

**Automated** (Vitest, on a temporary home, like `install-service.test.ts`):

| Suite | Covers |
|---|---|
| `skill.test.ts` | Parsing, lenient YAML, name rules, every finding in §6 |
| `skill-apps.test.ts` | Placements and reach for every app, both options, both scopes, environment variables, skills folders that link to each other |
| `skill-folder.test.ts` | Fingerprints, replace and roll back, links, junctions on Windows, copy when linking fails, executable bits |
| `skill-fetch.test.ts` | Recorded refs and small archives: path escapes, symlinks inside and outside, size limits, offline |
| `skill-service.test.ts` | Plan and apply, a folder changed in between, skills Kumi doesn't own, edited skills, partial failure, switching All ↔ Only, and that removing leaves the folders as they were |

CI already runs on macOS, Windows and Linux. Links, junctions and executable bits need all three.

**In the built app,** driven with Playwright: install and remove one skill with each option.

**Results from 2026-12-26**, with skills from `anthropics/skills`:

| Checked | How | Result |
|---|---|---|
| Whole flow, macOS and Linux | The built app on a throwaway home: add a source, install for all apps, only Claude Code, and three apps, then remove | Every folder back as it was |
| Real apps, macOS | `brand-guidelines` installed into the real home, each app asked for its skills, then removed | See below |
| Real apps, Linux (arm64 container) | `pdf` on the throwaway home | Claude Code follows the link and Codex reads the shared folder; with *Only Claude Code*, Codex doesn't see it |
| Bad sources | No skills, missing repository, missing branch, other host, nonsense | Each says what's wrong, and nothing is added |
| No network | Network blocked for the whole app | Downloaded skills can still be read and installed. Adding and refreshing say GitHub can't be reached |

| Real app on macOS | *All compatible apps* | *Only Claude Code* | Removed |
|---|---|---|---|
| Claude Code 2.1.352 | Yes | Yes | Gone |
| Codex 0.180.0 | Yes | No | Gone |
| Copilot CLI 1.0.129 | Yes | No | Gone |
| Pi 1.11.0 | Yes | No | Gone |
| OpenCode 2.6.7 | Yes, once | Yes | Gone |
| Antigravity CLI 1.6.4 | Yes, once | No | Gone |

Apps with only a window, checked by hand on the same day with *All compatible apps*:

| App | Result |
|---|---|
| VS Code 1.151.1 | Once, from `~/.agents/skills/`. In Copilot mode, as far as remembered |
| Zed 1.33.0 | Once, as a global skill, in Zed Agent threads only. Its settings page says "No global skills installed" until a Zed Agent thread has been opened |
| Grok Build 3.36.4 | Once in the `/` menu and once in its settings, with the skill in the shared folder and linked from `~/.claude/skills/` |
| Antigravity 2.43.1 and Antigravity IDE 2.10.0 | Once. They still list it without the copy in their own folder, and don't list a skill that's only in `~/.claude/skills/`, so they read the shared folder |

All as Kumi said beforehand.

**Known gaps**

- **Windows** hasn't been tried: not the tests, the app, or whether Claude Code follows a junction. CI runs the tests there once the branch is pushed.
- **Apps with only a window** were checked for *All compatible apps* only. That VS Code's Local mode and Grok Build also read `~/.claude/skills/` comes from their docs.
- **Junie, Cline and Hermes** have no runnable app on the test Mac, so their folders come from docs and source code.

**Still open on real apps** (S1-01):

- [x] VS Code: does Copilot mode show skills from `~/.agents/skills/`?
- [x] Antigravity app and IDE: do they read `~/.agents/skills/`, `~/.gemini/config/skills/`, or both? They read the shared one; their own comes from the docs
- [x] Grok Build: does a skill in the shared folder and linked from `~/.claude/skills/` show up twice? No
- [ ] Junie, Cline and Hermes: confirm their folders (not installed on the test Mac)
- [ ] Windows: does Claude Code follow a junction?

If an answer differs from §3, only the data in `apps.ts` should need to change.

---

## 14. Risks

| Risk | Mitigation |
|---|---|
| Apps change which folders they read | The table is data with tests, checked against vendor docs. The trend is towards the shared folder |
| A skill shows up twice in an app | Reach is computed; no extra app copies beyond §4; the check in §13 |
| Losing a user's edits | Fingerprints, backups, and asking before replacing |
| A malicious skill | Review, findings, pinned commits, diffs on update. Kumi can't judge intent, and says so |
| Hermes edits its own skills | Shown as *Edited*; never overwritten silently |
| Very large repositories | Size limits with a clear message; one download per commit |
| Windows links | Junctions, then copies |

---

## 15. Open questions

1. ~~**Suggested repositories:** which ones should Discover offer when there are no sources?~~ Decided on 2026-12-27: `anthropics/skills`, `vercel-labs/agent-skills` and `mattpocock/skills`, as suggestions the user adds, not enabled by default. Not `openai/skills`, which OpenAI has deprecated.
2. **Undetected apps under *Only these apps*:** hide them, or show them? Proposed: show them with a "not detected" badge, as the server wizard does today.
3. ~~**Antigravity copy in *All*:** drop it if §13 shows the app and IDE read the shared folder?~~ Decided on 2026-12-26: dropped. They read it, although Antigravity's docs don't mention it, so check again if a new version stops listing skills.
