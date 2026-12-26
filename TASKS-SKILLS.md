# Skills: tasks

The work in [PLAN-SKILLS.md](PLAN-SKILLS.md), split into tasks. `§` numbers refer to that file, which has the reasons and the details. Progress is tracked here.

**How to use this file**

- Each task is meant to be one reviewable change with its own tests.
- *Needs* lists the tasks that must be finished first. Tasks that don't need each other can be done in any order.
- Every task ends with `npm run typecheck` and `npm test` passing. That isn't repeated below.
- Phase 1 is detailed. Phases 2 and 3 are lighter on purpose: refine them once Phase 1 is in use.

---

## Phase 1: Install from a repository, globally

**Result:** a user adds `anthropics/skills`, installs `pdf` for all compatible apps or only Claude Code, sees it in those apps, and removes it with every folder back as it was.

| Task | | Needs |
|---|---|---|
| S1-01 | Check the open questions on real apps | |
| S1-02 | Parse and check `SKILL.md` | |
| S1-03 | App folder table, placements and reach | |
| S1-04 | Shared download and safe-path helpers | |
| S1-05 | Folder operations | |
| S1-06 | Folder backups | S1-05 |
| S1-07 | Skill sources | |
| S1-08 | Download and unpack a GitHub repository | S1-04, S1-07 |
| S1-09 | Find and search skills | S1-02, S1-08 |
| S1-10 | Skill records | S1-03 |
| S1-11 | Plan and install | S1-06, S1-09, S1-10 |
| S1-12 | List and remove | S1-11 |
| S1-13 | IPC | S1-12 |
| S1-14 | Settings: skill sources | S1-13 |
| S1-15 | Discover and skill detail | S1-13 |
| S1-16 | Install wizard | S1-15 |
| S1-17 | Installed skills | S1-13 |
| S1-18 | Test the whole flow | S1-01, S1-14, S1-16, S1-17 |
| S1-19 | Documentation | S1-18 |

S1-01 to S1-05 and S1-07 can start right away.

### S1-01 Check the open questions on real apps

Settle §13's list with throwaway test skills, and remove them afterwards.

- [x] VS Code: Copilot mode and `~/.agents/skills/`
- [x] Antigravity app and IDE: `~/.agents/skills/` and `~/.gemini/config/skills/`
- [x] Grok Build: one skill in the shared folder and linked from `~/.claude/skills/`
- [ ] Junie, Cline and Hermes: their folders (none could be run on the test Mac)
- [ ] Windows: Claude Code and a directory junction
- [x] Update the tables in §3 and §4 with the results

**Done when** every row in §3 is marked as seen working, or says why it couldn't be checked. This doesn't block other tasks: a different answer should only change the data in S1-03.

### S1-02 Parse and check `SKILL.md`

`src/shared/skill.ts`, `tests/skill.test.ts` · §6, §8

- [x] Types from §8
- [x] Frontmatter parsing, with the lenient retry for unquoted colons
- [x] Install name: `name`, else a valid repo folder name, else an error; reserved names refused
- [x] Every finding in §6, each with its level and, where useful, the exact text that caused it
- [x] Pure code with no Node imports, so the window can use it too

**Done when** there's a test for every row of the §6 table.

### S1-03 App folder table, placements and reach

`src/main/skills/apps.ts`, `tests/skill-apps.test.ts` · §3, §4

- [x] The §3 tables as data, global and project, keyed by `ClientId`
- [x] Folder paths from `HostEnv`, including `CLAUDE_CONFIG_DIR`, `HERMES_HOME`, `PI_CODING_AGENT_DIR` and `XDG_CONFIG_HOME`
- [x] `placementsFor(availability, scope, detectedApps)`
- [x] `reachOf(placements)`: every app that will see the skill, including ones not picked
- [x] Why an app can't be picked alone (Codex, Zed), as text the wizard can show

**Done when** both options are tested for every supported app, and choosing only Claude Code reports OpenCode, Grok Build and VS Code's Local mode as also reached.

### S1-04 Shared download and safe-path helpers

`src/main/download.ts`, `src/main/bundles/store.ts` · §5

- [x] Move `safeEntryPath` and the size-capped HTTPS download out of the bundle store
- [x] Keep bundle error messages the same

**Done when** bundles behave as before and `tests/bundles.test.ts` still passes, with only its imports changed if needed.

### S1-05 Folder operations

`src/main/skills/folder.ts`, `tests/skill-folder.test.ts` · §7

- [x] Fingerprint: sorted paths, contents, executable bits; ignores `.DS_Store`
- [x] Describe a destination: missing, folder, link (and where it points), or something else
- [x] Write next to the skills folder, then rename into place; put the old folder back if that fails
- [x] Link, with a junction on Windows and a copy when linking fails
- [x] Resolve real paths, so two skills folders that are the same place count once
- [x] Never write through a link

**Done when** tests cover a failed rename, a link that isn't Kumi's, and `~/.claude/skills` linked to `~/.agents/skills`, and pass on macOS, Windows and Linux in CI.

*So far run on macOS only. CI still has to confirm Windows and Linux.*

### S1-06 Folder backups

`src/main/skills/backups.ts` · §7

- [x] Move or copy a folder into `~/.kumi/backups/skills/`, also when it's on another disk
- [x] Index file, keeping the last 5 per destination
- [x] Restore, backing up the current folder first (the button comes in S2-05)

**Done when** a backed-up folder restores with the same fingerprint.

### S1-07 Skill sources

`src/main/skills/sources.ts` · §5, §8

- [x] Accept `owner/repo` and GitHub URLs, optionally with a branch and a folder
- [x] Clear errors for anything else, including hosts that aren't supported yet
- [x] Store in `~/.kumi/skill-sources.json`: list, add, remove
- [x] Refuse the same source twice

**Done when** parsing is tested for each accepted form, and for rejected ones.

### S1-08 Download and unpack a GitHub repository

`src/main/skills/fetch.ts`, `src/main/skills/repository.ts`, `tests/skill-fetch.test.ts`, `package.json` · §5

- [x] Find a branch's or the default commit from `info/refs`
- [x] Download the `.tar.gz` for that commit
- [x] Add the `tar` package; unpack with limits on size and file count, keeping executable bits
- [x] Follow links only inside the repository; mark skills whose links leave it as not installable
- [x] Cache per commit, clean up old commits, use the last good copy offline
- [x] Messages for: repository not found or private, no network, too large

**Done when** tests with small recorded archives cover a path escape, links inside and outside, an oversized archive and offline use. Tests don't touch the network.

### S1-09 Find and search skills

`src/main/skills/scan.ts`, `src/main/skills/catalog.ts` · §5

- [x] Find folders with `SKILL.md`, up to 10 levels deep, skipping `.git` and `node_modules`
- [x] List a skill reached through several links once
- [x] Read details, findings and the file list with sizes; mark scripts and binary files
- [x] Search names and descriptions across sources; one failing source doesn't hide the others

**Done when** a fixture shaped like `microsoft/skills` (skill folders that are links) lists each skill once.

### S1-10 Skill records

`src/main/state/store.ts` · §8

- [x] `skills` list in `state.json`, read as empty when missing
- [x] Find by id, and by name and scope; add, replace, remove

**Done when** existing server records are untouched by skill changes, with a test.

### S1-11 Plan and install

`src/main/skills/service.ts`, `tests/skill-service.test.ts` · §7

- [x] Plan: placements, reach, what's at each destination, and a 30-minute expiry
- [x] Apply the table in §7. For an edited skill, list the changed files and ask; the full diff comes in S2-02
- [x] If the skill is already installed with a different choice of apps, say so and ask the user to remove it first, until S2-03
- [x] Apply, shared copy first: check fingerprints, back up, write, read back, record
- [x] Results per placement; keep and record what succeeded

**Done when** tests cover a folder changing after the plan, a skill Kumi doesn't own, an edited skill, and one placement failing while the rest succeed.

### S1-12 List and remove

`src/main/skills/service.ts`, `src/main/skills/installed.ts` · §7, §8

- [x] List every skill in every known folder, once per real folder, with the apps that see it
- [x] Label where each came from: Kumi, the `skills` CLI (reading its lock file, never writing it), or added manually
- [x] Remove all placements, or one per-app copy
- [x] Extra confirmation for edited skills and skills Kumi didn't install; always back up
- [x] Remove a link only if it still points to Kumi's copy; remove a skills folder only if Kumi created it and it's empty
- [x] When the skill that created a folder is removed first, pass its `createdFolder` on to another skill in that folder

**Done when** installing and then removing leaves a temporary home exactly as it was, for both options, apart from Kumi's own data folder.

### S1-13 IPC

`src/shared/api.ts`, `src/main/ipc.ts`, `src/main/index.ts` · §9

- [x] Phase 1 methods from §9: sources, search, get, file, plan, apply, installed, remove
- [x] zod checks on every argument; the window never sends a path to write to
- [x] `skillsFile` can't read outside the skill's folder
- [x] "Show files" opens only folders Kumi knows about
- [x] Start the service, and clean up old cached commits

**Done when** bad ids, relative paths and `..` are refused, with tests where the logic can be tested without Electron.

### S1-14 Settings: skill sources

`src/renderer/src/pages/Settings.tsx` · §10

- [x] List, add, refresh and remove sources, with progress and errors
- [x] Adding checks that the repository has skills
- [x] Say that removing a source keeps its installed skills
- [x] Show each app's skills folder next to its config path

### S1-15 Discover and skill detail

`Discover.tsx`, `SkillDetail.tsx`, `SkillFiles.tsx`, `App.tsx` · §10

- [x] **MCP servers | Skills** switch that keeps each side's search and scroll position
- [x] Skill list with search and source filter
- [x] Suggested repositories when there are no sources (§15, question 1)
- [x] Detail: description, license, source, commit, findings, files
- [x] File viewer: plain text only, with a message for binary or very large files
- [x] Change the sidebar's "MCP marketplace" line

**Done when** no content from a skill is ever rendered as HTML.

### S1-16 Install wizard

`src/renderer/src/components/SkillWizard.tsx` · §10

- [x] Steps: Review, Where, Confirm, Done
- [x] Review: scripts and warnings first, and a clear note on what a skill can make an agent do
- [x] Where: *All compatible apps* (default) and *Only these apps*, in one list that's always shown, with "will see it too" and the reason for disabled apps
- [x] Confirm: every folder or link to create or replace, and every app that will see the skill
- [x] Ask before replacing something Kumi doesn't own
- [x] Done: result per placement, and apps that need a restart or a new session

### S1-17 Installed skills

`src/renderer/src/pages/Installed.tsx` · §10

- [x] **MCP servers | Skills** switch
- [x] One row per skill, labelled "All compatible apps" or with app names
- [x] Badges: *Edited*, *Added manually*, *Added by the skills CLI*
- [x] Show files, and Remove with a confirmation that says which apps lose it, or how many
- [x] Decide whether the sidebar count includes skills: it does, and the switch shows each side's own count

### S1-18 Test the whole flow

§13

- [x] Drive the built app with Playwright on a throwaway home: add a source, install and remove with each option
- [x] Install a real skill into the real apps on macOS and check it shows up: six command-line apps; the ones with only a window are left to S1-01
- [x] Try Linux with Claude Code and one app that reads the shared folder (Codex)
- [ ] Try Windows with the same. CI only runs the tests there for `main` and pull requests, so not yet for this branch; the app and a junction need a real machine
- [x] Try a repository with no skills, one that doesn't exist, and no network

**Done when** the Phase 1 result at the top is true on macOS, with known gaps on other systems written down.

### S1-19 Documentation

- [x] New `docs/guide/skills.md`, linked in the sidebar
- [x] `docs/reference/apps.md` (skills folders), `docs/reference/data-directory.md`, `docs/guide/security.md`
- [x] `docs/contributing/architecture.md`, `docs/contributing/adding-an-app.md`
- [x] README, and the roadmap in PLAN.md
- [x] Screenshots

---

## Phase 2: Keep them up to date

**Result:** a user sees which skills have updates, reviews the changes, and can change which apps have a skill.

| Task | | Needs |
|---|---|---|
| S2-01 | Check for updates | Phase 1 |
| S2-02 | File-by-file diff | Phase 1 |
| S2-03 | Change apps on an installed skill | Phase 1 |
| S2-04 | Add an app installed later | S2-03 |
| S2-05 | Restore from a backup | Phase 1 |
| S2-06 | Update a skill | S2-01, S2-02 |
| S2-07 | Tests and documentation | S2-04, S2-05, S2-06 |

- [x] **S2-01 Check for updates.** Compare the latest commit, then the skill's fingerprint, so unrelated commits aren't reported. Say when a skill is gone from its source. Done in `updates.ts`. Runs when Installed → Skills opens.
- [x] **S2-02 File-by-file diff.** Reuse `src/main/config-io/diff.ts` for text; for binary files show only that they changed. Use it in the wizard for edited skills too. Done in `compare.ts`, shown by `SkillChanges.tsx`.
- [x] **S2-03 Change apps.** All ↔ Only (§4): create first, check, then remove. Going to *Only* lists the apps that lose the skill. Replaces the "remove it first" message from S1-11. Works from the installed files, so it needs no source. A skill's availability now follows from its placements.
- [x] **S2-04 Add an app installed later.** One line above the list, "Some apps can't see all your skills", with **Review**. One review adds every missing link and copy at once, for all those apps. It never happens by itself. No names or counts in the line, so it stays the same as Kumi supports more apps.
- [x] **S2-05 Restore from a backup.** List and restore, next to config backups. A restore is a plan like the others, so it shows the changes and brings back the right apps.
- [x] **S2-06 Update a skill.** Diff with new scripts and findings highlighted, then update every placement together. Edited skills get **Keep mine** or **Replace with the new version**. **Keep mine** is remembered per version.
- [x] **S2-07 Tests and documentation.** Switching both ways, a failure halfway through, updating an edited skill, and a skill removed from its source.

---

## Phase 3: Projects and more sources

**Result:** skills can be installed into a project, and come from more places than public GitHub repositories.

| Task | | Needs |
|---|---|---|
| S3-01 | Project scope | Phase 2 |
| S3-02 | GitLab repositories | Phase 1 |
| S3-03 | Website indexes | Phase 1 |
| S3-04 | Private repositories | Phase 1 |
| S3-05 | Local folder sources | Phase 1 |
| S3-06 | Tests and documentation | S3-01 to S3-05 |

- [x] **S3-01 Project scope.** Project folders from §3, copies instead of links, the note about teammates, and the project list Kumi already keeps. Updating, restoring, changing apps and removing are tested in a project, also with a real Git repository. After a teammate's update is pulled, Kumi's record catches up by itself. The apps' project folders still come from their docs, not from trying them.
- [x] **S3-02 GitLab repositories.** URL parsing with nested groups. Done with S3-04 for every Git host, without GitLab's archive URL.
- [ ] **S3-03 Website indexes.** Read `/.well-known/agent-skills/index.json`, accept only known schema versions, check each SHA-256, and send encrypted request headers for private ones. Read the draft again first, as it may have changed.
- [x] **S3-04 Private repositories.** Use the user's own `git` with prompts disabled, after checking it's a real one and not the macOS install prompt.
- [x] **S3-05 Local folder sources.** For skill authors. The version is a hash of the folder's content, and Kumi looks for changes every time.
- [ ] **S3-06 Tests and documentation.**

---

## Later

Not broken down yet:

- Kits: servers and skills installed together, exported as an Agent Plugin
- Taking over a skill Kumi didn't install
- skills.sh search, if its terms allow it

---

## Decisions needed

| Question (§15) | Needed by | Proposed |
|---|---|---|
| Which repositories does Discover suggest? | S1-15 | `anthropics/skills`, `openai/skills`, `vercel-labs/agent-skills`, added by the user |
| Show apps Kumi doesn't detect? | S1-16 | Yes, with a "not detected" badge |
| Keep the separate Antigravity copy? | S1-03, after S1-01 | Decided: dropped. S1-01 showed it isn't needed |
