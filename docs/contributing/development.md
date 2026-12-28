# Development

Kumi is an [Electron](https://www.electronjs.org) app written in TypeScript, built with [electron-vite](https://electron-vite.org), with a React UI. This page gets you from a fresh clone to a running app and passing tests.

## Setup

You need Node.js 24 and npm.

Clone with SSH if you have a [key set up on GitHub](https://docs.github.com/en/authentication/connecting-to-github-with-ssh), or with HTTPS if you don't:

::: code-group

```bash [SSH]
git clone git@github.com:tvcsantos/kumi.git
```

```bash [HTTPS]
git clone https://github.com/tvcsantos/kumi.git
```

:::

Then install the dependencies:

```bash
cd kumi
npm install
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Run the app with hot reload. |
| `npm run dev:temp` | The same, with a [temporary home folder](#don-t-touch-your-real-configs). |
| `npm test` | Unit and integration tests (Vitest). |
| `npm run test:watch` | Tests in watch mode. |
| `npm run typecheck` | Type-check the main/preload and renderer projects. |
| `npm run build` | Build the app into `out/`. |
| `npm run dist` | Build and package installers for your platform into `dist/`. |
| `npm run dist:dir` | Build an unpacked app, without installers (faster). |
| `npm run icon` | Regenerate `build/icon.png` and `build/icon.icns` from `build/icon.svg`. |
| `npm run docs:dev` | Run this documentation site locally (see [Documentation](#documentation)). |
| `npm run docs:build` | Build the documentation site into `docs/.vitepress/dist/`. |
| `npm run docs:preview` | Serve the built documentation site. |
| `npm run release` | Bump the version and tag it by hand. See [Releasing](./releasing#by-hand). |

## Don't touch your real configs

::: danger `npm run dev` edits your real configs
It reads and writes the same files your AI apps use, and the same skills folders.
:::

To experiment safely, use a temporary home folder instead:

```bash
npm run dev:temp
```

It's `npm run dev` with its home, data and app config folders moved to `kumi-dev-temp`, inside your system's temporary folder. It prints the path when it starts and keeps the folder between runs, so delete it to start over. See [Environment variables](../reference/environment) for what the app config variables move.

This isn't a full sandbox:

- Apps installed on your computer are still detected.
- **Test connection** runs real programs on your computer.
- A project you pick is the real folder, and installing into it changes its files.
- Git over SSH still uses your real `~/.ssh` folder.
- On Windows and Linux, Kumi still encrypts secrets with your own account's secret storage. On macOS it uses a stand-in for the Keychain whose key is public, so don't type real secrets.

## Project layout

```
src/shared/      types, registry schema, variant → ServerSpec resolution (used by both processes)
src/main/        Electron main: app adapters, config I/O (JSON/JSONC/TOML/YAML), install planner,
                 registry clients (API and static file), skills, MCP Bundles, secrets, backups, state,
                 health check, runtime detection, updater, IPC
src/preload/     the narrow `window.kumi` bridge
src/renderer/    React UI
tests/           Vitest suites with real-world config and registry fixtures
docs/            this site (VitePress, its own npm package); docs/screenshots also feeds the README
```

See [Architecture](./architecture) for how the pieces fit together.

## Tests

Tests live in `tests/` and run in Node, without Electron, so they're quick to run:

| Suite | Covers |
|---|---|
| `adapters.test.ts` | Every app adapter: round-trips, bridging, Windows wrapping, and golden tests against fixture configs. |
| `config-io.test.ts` | Format-preserving JSON/JSONC/TOML/YAML edits, atomic writes. |
| `install-service.test.ts` | Plan, apply, uninstall and backups on a temporary home, including a file changing between plan and apply. |
| `catalog.test.ts` | Registry clients, merged search, registry storage and headers. |
| `variants.test.ts` | `server.json` → form fields → `ServerSpec`. |
| `skill*.test.ts` | Reading `SKILL.md`, which app reads which folder, reading repositories (with a real `git`, on local ones) and folders, and installing, updating, restoring, moving and removing skills on a temporary home. |
| `state-skills.test.ts` | What Kumi records about installed skills. |
| `bundles.test.ts`, `mcpb.test.ts` | Downloading, checking, unpacking and cleaning up MCP Bundles, and reading their manifests. |
| `download.test.ts`, `tls.test.ts` | Downloads and certificate authorities. |
| `health-oauth.test.ts`, `runtime.test.ts` | **Test connection** with OAuth, its error hints, and finding runtimes on `PATH`. |
| `private-network.test.ts`, `package-registry.test.ts` | Private network detection and private package registries. |
| `dev-temp.test.ts` | The environment `npm run dev:temp` starts Kumi with. |
| `log.test.ts` | The log file, and keeping secrets out of it. |
| `updater.test.ts`, `semver.test.ts` | Self-updates and version comparison. |
| `release-levels.test.ts`, `homebrew-cask.test.ts` | The release scripts: important and required updates, and the Homebrew casks. |

Fixtures in `tests/fixtures/` are real-world config samples. They're compared byte for byte, so `.gitattributes` keeps them LF on every platform.

CI runs the typecheck, tests and build on macOS, Windows and Linux for every pull request and every push to `main`.

## Screenshots

`docs/screenshots/` holds a light and a dark version of each screenshot (`name.png` and `name-dark.png`). The README and this site both show the one that matches the reader's theme. Keep both when you update one.

## Documentation

The docs are a [VitePress](https://vitepress.dev) site in `docs/`, with their own `package.json` and lockfile, so the app doesn't depend on VitePress and the docs don't need Electron. Install them once:

```bash
npm --prefix docs install
```

Then run `npm run docs:dev` from the repository root (or `npm run dev` inside `docs/`) and open the URL it prints. A push to `main` that changes `docs/` publishes the site to GitHub Pages.
