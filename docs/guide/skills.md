# Skills

An [Agent Skill](https://agentskills.io) teaches an AI agent how to do a task, such as filling in PDF forms or following your team's style guide. It's a folder with a `SKILL.md` file: a name, a description the agent uses to decide when the skill applies, and the instructions. It can also hold scripts, templates and reference files.

An MCP server gives an agent new tools. A skill tells it how to work. Many apps read the same skill format, but from different folders; Kumi puts a skill in the right ones.

::: warning Read a skill before you install it
Agents may follow a skill's instructions and run its scripts, with the same access to your files and accounts that they have. Kumi doesn't check whether a skill is safe. See [Security](./security#installing-a-skill).
:::

## Add a source

Skills come from Git repositories, or from a folder on your computer. Add them on the [welcome screen](./first-run#skills), or later: open **Discover** and switch to **Skills**. Until you have a source, Kumi suggests a few repositories to start with; none is added until you click **Add**, and suggesting one doesn't mean Kumi has checked its skills.

To add another, enter one of these:

| You enter | Kumi looks in |
|---|---|
| `owner/repo` | The default branch |
| `https://github.com/owner/repo` | The default branch |
| `https://github.com/owner/repo/tree/v2` | That branch or tag |
| `https://github.com/owner/repo/tree/main/skills` | Only that folder |
| `https://gitlab.com/group/repo` | A repository on any other host, such as GitLab, Bitbucket, Azure DevOps or your company's server |
| `git@git.example.com:team/repo.git` | The same, over ssh |
| `~/code/my-skills` | A folder on your computer; **Choose folder** picks one for you |

Kumi lists every folder with a `SKILL.md`, up to ten levels down.

**Settings → Skill sources** lists your sources. **Refresh** looks for a newer version right away; otherwise Kumi checks again after ten minutes. **Remove** forgets a source but leaves the skills you installed from it.

### Private repositories and other hosts

Kumi downloads public GitHub repositories by itself. For private ones, and for every other host, it uses the [Git](https://git-scm.com) on your computer, with the sign-in Git already has. If `git clone` works in your terminal, the same link works in Kumi. Kumi never asks for a password or token, and refuses links that contain one.

If Git can't open a repository, run the `git clone` command from the message in a terminal, where Git can ask you to sign in or to trust the host. Then try again in Kumi.

### A folder on your computer

This is handy for trying a skill you're writing. Kumi sees your changes the next time you open the skill, without a refresh. Installing makes a copy, so later changes reach your apps only when you install the skill again.

`.git` and `node_modules` folders are left out. A folder can have up to 10,000 files and 200 MB, so add the folder your skills are in, not your whole home folder.

## Find a skill

![Discover: skills from two repositories, with a filter for each](../screenshots/skills-discover.png){.shot .light-only}
![Discover: skills from two repositories, with a filter for each](../screenshots/skills-discover-dark.png){.shot .dark-only}

Search by name and description. With more than one source, a filter lets you look in just one. Cards can carry these badges:

| Badge | Meaning |
|---|---|
| **part of …** | The skill's folder is inside another skill, so it's usually a piece of that one. |
| **can't be installed** | Something is wrong with it, such as a missing description. Its page says what. |
| **installed** | You installed it with Kumi. |

Click a card to read the skill.

![A skill's page: warnings, license and every file](../screenshots/skill-detail.png){.shot .light-only}
![A skill's page: warnings, license and every file](../screenshots/skill-detail-dark.png){.shot .dark-only}

The page shows the skill's description, license, repository and version, and every file in it. The version is a Git commit, and **View on GitHub** (or the name of another host) opens the skill there. For a folder on your computer, the version is a fingerprint that changes when any file in it does. Files are shown as plain text, never as a web page. Files that aren't text, and those over 1 MB, are listed but not shown.

**Before you install** points out things worth a look:

- Scripts or programs the agent may run.
- Commands that Claude Code runs by itself when the skill is used.
- Commands the skill lets the agent run without asking you.
- Characters you can't see, which can hide instructions. In the file viewer they're written out, for example `‹U+202E›`.
- Parts written for Claude Code that may not work in other apps.
- Problems in `SKILL.md` that may stop some apps from loading the skill.

An empty list doesn't mean a skill is safe. These are only the things Kumi knows how to look for.

## Install a skill

Click **Install** to open the wizard. Nothing is written until the last click.

### 1. Review

The warnings and files again, so you can read them before going on.

### 2. Where

![Install wizard: all compatible apps, or only some](../screenshots/skill-where.png){.shot .light-only}
![Install wizard: all compatible apps, or only some](../screenshots/skill-where-dark.png){.shot .dark-only}

First choose where the skill works:

- **Everywhere**: in every project, only for you.
- **One project**: the files go into the project's folder. If you commit them, your teammates get the skill too.

Then choose the apps. The list shows every app Kumi can install skills for, and which ones will get this one. Apps Kumi didn't find are marked **not detected**:

- **All compatible apps** (recommended) puts one copy in `.agents/skills`, a shared folder that most apps read. Apps that don't read it, such as Claude Code, get their own link or copy if Kumi finds them on your computer. Apps you install later that read the shared folder see the skill too.
- **Only these apps** puts a copy in each chosen app's own folder, and nothing in the shared one.

Some apps also read other apps' folders, so *only* isn't always only: a skill for Claude Code is also seen by OpenCode, for example. As you pick, Kumi marks those apps **will see it too**. Codex and Zed only read the shared folder, so they can't be picked alone; in a project, neither can Antigravity. See [Skills folders](../reference/apps#skills-folders) for who reads what.

### 3. Confirm

![Install wizard: every folder Kumi will write, and every app that will see the skill](../screenshots/skill-confirm.png){.shot .light-only}
![Install wizard: every folder Kumi will write, and every app that will see the skill](../screenshots/skill-confirm-dark.png){.shot .dark-only}

Every folder or link Kumi will create, and every app that will see the skill. If something is already there, Kumi says so:

| Mark | What happens |
|---|---|
| **new** | Nothing is there yet. |
| **already there** | It already has this version, so nothing is written. |
| **replaces the installed version** | Kumi's own copy, unchanged since. It's replaced. |
| **edited since Kumi installed it** | Tick the box to replace it. Your edits stay in the [backup](#backups). |
| **not installed by Kumi** | Tick the box to replace it. |
| **can't be used** | Kumi won't touch it, and says why. |

Click **Install**. Kumi installs exactly the version you reviewed. If a folder changed in the meantime, it stops and asks you to review again.

### 4. Done

The result for each folder. Start a new session in your apps to use the skill; if an open app doesn't show it, restart the app.

## Manage installed skills

![Installed skills across all apps](../screenshots/skills-installed.png){.shot .light-only}
![Installed skills across all apps](../screenshots/skills-installed-dark.png){.shot .dark-only}

**Installed → Skills** lists every skill in your apps' folders, including ones Kumi didn't install. The marks on the right are the apps on your computer that see it.

| Badge | Meaning |
|---|---|
| **added manually** | Kumi didn't install it. |
| **added by the skills CLI** | It was installed with the `skills` command. |
| **edited** | Its files changed since Kumi installed it. |
| **missing** | Something other than Kumi removed it. |
| **replaced** | Something Kumi didn't put there is in its place. |

Expand a skill to see its description and every folder it's in. **Show files** opens a folder in Finder or your file manager.

Skills in projects are listed for the folders under **Project folders**, and for those you installed a skill into. Hermes Agent also keeps skills in subfolders; Kumi doesn't list those.

### Remove a skill

**Remove** takes a skill out of every folder it's in, and names the apps that lose it first. When a skill is installed only for some apps, you can also expand it and remove a single copy. If the skill was edited, or Kumi didn't install it, the question says so.

If a skill is only a link to a folder somewhere else, Kumi removes the link and leaves that folder alone.

### Update a skill

Kumi doesn't tell you about new versions yet. To update, open the skill in Discover and click **Install again**. The Confirm step lists the files that change.

### Change its apps

To switch between *All compatible apps* and *Only these apps*, remove the skill and install it again.

## Backups

Kumi copies a skill's folder before it replaces or removes it, to `backups/skills` in its [data directory](../reference/data-directory#backups-skills). It keeps the last five for each folder. You can't restore them from Kumi yet: copy the folder back to where it was, without the date and code in front of its name.

## Offline

Kumi keeps the last version of each source it could download, so you can read and install those skills without a connection.
