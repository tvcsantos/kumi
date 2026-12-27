# Security

## Installing a server runs its code

An MCP server is a program. When you install one, your AI apps start it with your user's permissions. Kumi makes the decision visible, but it can't make a server safe:

- Check who publishes a server and where its source lives (both are on the detail page) before you install it.
- Kumi pins the version the registry lists, so a package can't change without you installing an update.
- **What will run** in the install wizard shows the exact command or URL.
- [Test connection](./test-connection) runs the server too, and the install wizard does it before you choose apps. Only test servers you trust.

## Installing a skill

A [skill](./skills) is instructions, and sometimes scripts, that your agents follow with the same access to your files and accounts that they have. A bad one can do as much harm as a bad server.

- Read a skill before you install it, and only add sources you trust. Kumi shows every file, as plain text, and points out scripts, commands and hidden characters. That isn't a malware scan: a skill with no warnings can still be harmful.
- Kumi installs exactly the version you reviewed, and never updates a skill by itself. An update shows every line that changes, and points out new scripts and commands.
- Kumi never runs anything from a skill.
- Repositories are treated as untrusted input. There are limits on their size and number of files, nothing in one can be written outside its own folder, and a skill with a link that leads outside its source can't be installed.
- For private repositories and hosts other than GitHub, Kumi runs the Git on your computer. Git uses its own sign-in, which Kumi never sees or stores. It may only use `https` and `ssh`, can't ask you anything, and runs no hooks or filters.
- A skill in a project is shared with everyone who gets the project. Skills that others commit reach your agents the same way.

## Secrets

- Secrets are masked in previews and diffs.
- Values Kumi keeps for later edits, and registry header secrets, are encrypted with the OS keychain. If the keychain isn't available, Kumi doesn't store them.
- Registry secret headers are only sent over `https`.
- Apps get their secrets in plain text, in their config file. Kumi warns you when that file is inside a project. See [Secrets](./secrets).

## The app

Kumi follows Electron's security recommendations:

- The window is sandboxed, with context isolation on and Node.js integration off.
- A strict Content Security Policy: scripts only from the app itself, no remote code.
- The window talks to the rest of the app through a narrow, typed API (`window.kumi`). Every call is validated with [zod](https://zod.dev) before it runs.
- Links open in your browser. The app window never navigates away, and permission requests (camera, notifications, …) are denied.
- Commands are started with argument arrays, never through a shell string.
- Registry responses and skill repositories are treated as untrusted input.

## Reporting a vulnerability

Please report security issues privately, from the [Security tab](https://github.com/tvcsantos/kumi/security) of the repository, rather than in a public issue.
