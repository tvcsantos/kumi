# Security

Kumi helps you add code and instructions to tools that can reach your files and accounts. Here's what that means for you, what Kumi does to protect you and what it can't do.

## Installing a server runs its code

::: danger A server can do whatever you can
An MCP server is a program. Your AI apps start it with your user's permissions. Kumi shows you what will run, but it can't tell you whether a server is safe.
:::

Before you install one:

- **Check who publishes it** and where its source lives. Both are on the detail page.
- **Read What will run** in the install wizard. It shows the exact command or URL.
- **Only test servers you trust.** [Test connection](./test-connection) runs the server too, and the install wizard does it before you choose apps.

Kumi pins the version the registry lists, so a package can't change until you install an update. Pinning doesn't cover hosted servers. Whoever runs one can change it at any time, and it sees whatever your agent sends it.

## Installing a skill

A [skill](./skills) is instructions, and sometimes scripts, that your agents follow with the same access to your files and accounts that they have. A bad one can do as much harm as a bad server.

::: danger Read a skill before you install it
Only add sources you trust. Kumi shows every file as plain text and points out scripts, commands and hidden characters, but that isn't a malware scan. A skill with no warnings can still be harmful.
:::

What Kumi does for you:

- It installs exactly the version you reviewed, and never updates a skill by itself. An update shows every line that changes, and points out new scripts and commands.
- It never runs anything from a skill.
- It treats repositories as untrusted input. There are limits on their size and number of files, nothing in one can be written outside its own folder, and a skill with a link that leads outside its source can't be installed.
- For private repositories and hosts other than GitHub, Kumi runs the Git on your computer. Git uses its own sign-in, which Kumi never sees or stores. It may only use `https` and `ssh`, can't ask you anything, and runs no hooks or filters.
- A skill in a project is shared with everyone who gets the project. Skills that others commit reach your agents the same way.

## Secrets

::: danger Your secrets are saved in plain text
Your apps' config files hold API keys and tokens **unencrypted**, and so do Kumi's backups of those files. Anyone who can read them can read your keys, so never commit or share them. Kumi warns you when a secret is going into a file inside a project.
:::

Within Kumi itself, your secrets are protected:

- Secrets are masked in previews and diffs.
- Values Kumi keeps for later edits, and registry header secrets, are encrypted with the OS keychain. If the keychain isn't available, Kumi doesn't store them.
- Registry secret headers are only sent over `https`, or to `localhost`.

See [Secrets](./secrets) for the details.

## The app

Kumi itself is locked down too, following Electron's security recommendations:

- The window is sandboxed, with context isolation on and Node.js integration off.
- A strict Content Security Policy only allows scripts from the app itself, with no remote code.
- The window talks to the rest of the app through a narrow, typed API (`window.kumi`). Every call is validated with [zod](https://zod.dev) before it runs.
- Links open in your browser. The app window never navigates away, and permission requests (camera, notifications, …) are denied.
- Commands are started with argument arrays, never through a shell string.
- Registry responses and skill repositories are treated as untrusted input.

## Reporting a vulnerability

Found a security problem? Please don't open a public issue. [Report it privately on GitHub](https://github.com/tvcsantos/kumi/security/advisories/new) instead. You need a GitHub account, and only the maintainers can see your report.
