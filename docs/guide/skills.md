# Skills

Teach your agent a trick once, and it knows it from then on: filling in PDF forms, following your team's style guide, shipping a release your way. That's an [Agent Skill](https://agentskills.io). It's just a folder with a `SKILL.md` file, holding a name, a description the agent uses to decide when the skill applies, and the instructions. It can also carry scripts, templates and reference files.

An MCP server gives an agent new tools. A skill tells it how to work. Many apps read the same skill format, but from different folders, and Kumi puts each skill in the right ones.

::: danger Read a skill before you install it
An agent may follow a skill's instructions and run its scripts, with the same access to your files and accounts that it has. Kumi doesn't check whether a skill is safe. See [Security](./security#installing-a-skill).
:::

## Add a source

Skills come from Git repositories or from folders on your computer. Add one on the [welcome screen](./first-run#skills), or later under **Discover → Skills**.

Not sure where to start? Until you have a source, Kumi suggests a few repositories. None is added until you click **Add**, and a suggestion doesn't mean Kumi has checked its skills.

To add your own, enter one of these:

| You enter | Kumi looks in |
|---|---|
| `owner/repo` | The default branch |
| `https://github.com/owner/repo` | The default branch |
| `https://github.com/owner/repo/tree/v2` | That branch or tag |
| `https://github.com/owner/repo/tree/main/skills` | Only that folder |
| `https://gitlab.com/group/repo` | A repository on any other host, such as GitLab, Bitbucket, Azure DevOps or your company's server |
| `git@git.example.com:team/repo.git` | The same, over ssh |
| `~/code/my-skills` | A folder on your computer. **Choose folder** picks one for you. |

Kumi lists every folder with a `SKILL.md`, up to ten levels down.

**Settings → Skill sources** lists your sources. **Refresh** looks for a newer version right away. Otherwise Kumi checks again after ten minutes. **Remove** forgets a source but leaves the skills you installed from it.

### Private repositories and other hosts

Got a company repository? No problem. Kumi downloads public GitHub repositories by itself. For private ones, and for every other host, it uses the [Git](https://git-scm.com) on your computer, with the sign-in Git already has. If `git clone` works in your terminal, the same link works in Kumi. Kumi never asks for a password or token, and refuses links that contain one.

If Git can't open a repository, run the `git clone` command from the message in a terminal, where Git can ask you to sign in or to trust the host. Then try again in Kumi.

### A folder on your computer

Writing your own skill? Point Kumi at its folder to try it out. Kumi sees your changes the next time you open the skill, without a refresh. Installing makes a copy, so later changes reach your apps only when you [update the skill](#update-a-skill).

`.git` and `node_modules` folders are left out. A folder can have up to 10,000 files and 200 MB, so add the folder your skills are in, not your whole home folder.

## Find a skill

![Discover: skills from two repositories, with a filter for each](../screenshots/skills-discover.png){.shot .light-only}
![Discover: skills from two repositories, with a filter for each](../screenshots/skills-discover-dark.png){.shot .dark-only}

Search by name or description. With more than one source, a filter lets you look in just one. Cards can carry these badges:

| Badge | Meaning |
|---|---|
| **part of …** | The skill's folder is inside another skill, so it's usually a piece of that one. |
| **can't be installed** | Something is wrong with it, such as a missing description. Its page says what. |
| **installed** | You installed it with Kumi. |

Click a card to read the skill, all of it, before it goes anywhere near your agent.

![A skill's page: warnings, license and every file](../screenshots/skill-detail.png){.shot .light-only}
![A skill's page: warnings, license and every file](../screenshots/skill-detail-dark.png){.shot .dark-only}

The page shows the skill's description, license, repository and version, and every file in it. The version is a Git commit, and **View on GitHub** (or the name of another host) opens the skill there. For a folder on your computer, the version is a fingerprint that changes when any file in it does. Files are shown as plain text, never as a web page. Files that aren't text, and those over 1 MB, are listed but not shown.

The page also has a section called **Before you install**. It lists anything in the skill that you should check first:

- Scripts or programs the agent may run.
- Commands that Claude Code runs by itself when the skill is used.
- Commands the skill lets the agent run without asking you.
- Characters you can't see, which can hide instructions. In the file viewer they're written out, for example `‹U+202E›`.
- Parts written for Claude Code that may not work in other apps.
- Problems in `SKILL.md` that may stop some apps from loading the skill.

::: warning An empty list doesn't mean safe
These are only the things Kumi knows how to look for.
:::

## Install a skill

Found a skill you like? Click **Install** and the wizard walks you through the rest. You decide where it goes and which apps get it, and nothing is written until you confirm.

### 1. Review

Kumi shows you the warnings and files once more. It's worth reading them, since your agent will follow what's in there.

### 2. Where

![Install wizard: all compatible apps, or only some](../screenshots/skill-where.png){.shot .light-only}
![Install wizard: all compatible apps, or only some](../screenshots/skill-where-dark.png){.shot .dark-only}

First choose where the skill works:

- **Everywhere**: in every project, only for you.
- **One project**: the files go into the project's folder. If you commit them, your teammates get the skill too.

Then choose the apps. The list shows every app Kumi can install skills for, and which ones will get this one. Apps Kumi didn't find are marked **not detected**:

- **All compatible apps** (recommended) puts one copy in `.agents/skills`, a shared folder that most apps read. Apps that don't read it, such as Claude Code, get their own link or copy if Kumi finds them on your computer. Apps you install later that read the shared folder see the skill too.
- **Only these apps** puts a copy in each chosen app's own folder, and nothing in the shared one.

Some apps also read other apps' folders, so *only* isn't always only: a skill for Claude Code is also seen by OpenCode, for example. As you pick, Kumi marks those apps **will see it too**. Zed only reads the shared folder, so it can't be picked alone, and neither can Antigravity and OpenClaw in a project. See [Skills folders](../reference/apps#skills-folders) for who reads what.

### 3. Confirm

![Install wizard: every folder Kumi will write, and every app that will see the skill](../screenshots/skill-confirm.png){.shot .light-only}
![Install wizard: every folder Kumi will write, and every app that will see the skill](../screenshots/skill-confirm-dark.png){.shot .dark-only}

Before anything is written, you see every folder or link Kumi will create, and every app that will see the skill. If something is already there, Kumi says so:

| Mark | What happens |
|---|---|
| **new** | Nothing is there yet. |
| **already there** | It already has this version, so nothing is written. |
| **replaces the installed version** | Kumi's own copy, unchanged since. It's replaced. |
| **takes the place of the link** (or **of its copy**) | The app keeps the skill, but as a copy instead of a link, or the other way around. |
| **will be removed** | You chose other apps for a skill that's already installed. |
| **edited since Kumi installed it** | Tick the box to replace it. Your edits stay in the [backup](#backups). |
| **not installed by Kumi** | Tick the box to replace it. |
| **can't be used** | Kumi won't touch it, and says why. |

For a folder that gets replaced, pick a file to see which lines change.

Click **Install**. Kumi installs exactly the version you reviewed. If a folder changed in the meantime, it stops and asks you to review again.

### 4. Done

That's it. Kumi shows the result for each folder. Start a new session in your apps to put the skill to work, and restart any app that doesn't show it.

## Manage installed skills

![Installed skills across all apps](../screenshots/skills-installed.png){.shot .light-only}
![Installed skills across all apps](../screenshots/skills-installed-dark.png){.shot .dark-only}

**Installed → Skills** shows what your agents already know: every skill in your apps' folders, including ones Kumi didn't install. The marks on the right are the apps on your computer that see it.

| Badge | Meaning |
|---|---|
| **added manually** | Kumi didn't install it. |
| **added by the skills CLI** | It was installed with the `skills` command. |
| **edited** | Its files changed since Kumi installed it. |
| **missing** | Something other than Kumi removed it. |
| **replaced** | Something Kumi didn't put there is in its place. |
| **update available** | Its source has a newer version. See [Update a skill](#update-a-skill). |
| **update skipped** | You kept your own version instead of the newest one. |
| **gone from its source** | Its source doesn't have it any more. Your copy stays. |

Expand a skill to see its description and every folder it's in. **Show files** opens a folder in Finder or your file manager. In a small window, the buttons are icons, so point at one to see what it does.

Skills in projects are listed for the folders under **Project folders**, and for those you installed a skill into. Hermes Agent also keeps skills in subfolders, which Kumi doesn't list.

### Remove a skill

**Remove** takes a skill out of every folder it's in, and first says which apps lose it, or how many. Expand the skill to see all their names. When a skill is installed only for some apps, you can also expand it and remove a single copy. If the skill was edited, or Kumi didn't install it, the question says so.

If a skill is only a link to a folder somewhere else, Kumi removes the link and leaves that folder alone.

### Update a skill

![Updating a skill: what's new in this version, and the lines that change in each file](../screenshots/skill-update.png){.shot .light-only}
![Updating a skill: what's new in this version, and the lines that change in each file](../screenshots/skill-update-dark.png){.shot .dark-only}

When you open **Installed → Skills**, Kumi checks whether the sources of your skills have newer versions. It asks a source again after ten minutes, and **Refresh** asks right away. A skill is marked **update available** only when its own files changed, not when something else in its repository did.

Click **Update** to review the new version. Nothing changes until you confirm:

- **New in this version** lists scripts, commands and other warnings the installed version didn't have.
- Every file that's added, changed or removed is listed. Pick one to see its lines. For files that aren't text, or are over 1 MB, Kumi only says that they changed.

Every copy of the skill is updated together, and backed up first.

If you edited the skill, Kumi can't combine your edits with the new version, so you choose:

- **Keep mine** leaves your version alone. The skill is marked **update skipped** until there's another version. **Update** stays there in case you change your mind.
- **Replace with the new version** installs it. Your edits stay in the [backup](#backups).

Kumi never updates a skill by itself.

### Change its apps

**Change apps** switches a skill between *All compatible apps* and *Only these apps*, or changes which apps have it. Its files stay the same, edits included, and it works without a connection.

Before anything changes, Kumi shows which folders it adds and removes, and which apps won't see the skill any more. It adds first and removes last: if it can't add one, it removes nothing.

### Apps you install later

Most apps read the shared folder, so a newly installed app sees your *All compatible apps* skills right away. A few, such as Claude Code, need their own link or copy. If you install one of those after your skills, **Installed → Skills** says *Some apps can't see all your skills*, with the icons of those apps.

Click **Review** to see which apps, and how many skills each one gets, then **Add** to add them all at once. Nothing that's already there is replaced: if an app has another skill by the same name, it keeps that one. If you installed the app while Kumi was open, click **Refresh** first.

Skills installed for *Only these apps* aren't included. Use **Change apps** for those.

### Skills in a project

You can update, restore, change and remove a project's skill like any other. It's separate from the same skill installed everywhere: changing one leaves the other alone. Kumi changes the files, and never commits them.

If a teammate updates the skill and you pull that, Kumi notices that you already have the newest version. On a branch without the skill, it's marked **missing** until you switch back.

Kumi's records stay on your computer. A teammate who gets the skill from the repository sees it as **added manually**, and Kumi doesn't check it for updates there.

## Backups

Kumi copies a skill's folder before it replaces or removes it. **Settings → Skill folder backups** lists the copies, newest first. **edited** marks a copy with changes made after Kumi installed it.

Click **Restore** to review what changes, then confirm. The skill comes back as it was, for the apps that had it then. What's there now is backed up first, so you can undo a restore too. A skill Kumi didn't install only goes back to the folder it was in, and removed links to it don't come back.

Kumi keeps the last five backups for each folder, in its [data directory](../reference/data-directory#backups-skills).

## Offline

On a plane, or is your network having a bad day? You can carry on. Kumi keeps the last version of each source it downloaded, so you can still read its skills and install them.
