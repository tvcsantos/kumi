# Adding an app

Want Kumi to support your favourite app? It's one of the friendliest ways to contribute. Each app is one adapter, and if its config is a JSON or JSONC object with a map of servers, that adapter is only a few lines.

See [Architecture](./architecture#adapters) for where adapters fit.

## 1. Find out how the app reads MCP servers

Check the app's documentation, and ideally a real config file, for:

- Where the file lives on macOS, Windows and Linux, and any environment variable that moves it.
- Whether there's a project-level file.
- The key that holds the servers (`mcpServers`, `servers`, …).
- How a stdio entry and a remote entry look, and whether there's a `type` field.
- Which transports it supports: stdio, Streamable HTTP, SSE.
- Whether it needs a restart to pick up changes.

## 2. Add the id

Add the id to `CLIENT_IDS` in `src/shared/types.ts`:

```ts
export const CLIENT_IDS = [/* … */, 'acme-cli'] as const;
```

## 3. Write the adapter

Create `src/main/clients/acme-cli.ts`:

```ts
import { join } from 'node:path';
import { anyExists, commonEntry, createJsonAdapter, pathVar, requireProjectDir } from './common';
import type { HostEnv } from './types';

function userDir(env: HostEnv): string {
  return pathVar(env, 'ACME_HOME', env.home) ?? join(env.home, '.acme');
}

export const acmeCli = createJsonAdapter({
  id: 'acme-cli',
  displayName: 'Acme CLI',
  scopes: ['user', 'project'],
  // What the app supports natively.
  transports: ['stdio', 'streamable-http'],
  // What Kumi may route through mcp-remote instead.
  bridgeable: ['sse'],
  needsRestart: false,
  configPath: (env, scope) =>
    scope.kind === 'project' ? join(requireProjectDir(scope), '.acme', 'mcp.json') : join(userDir(env), 'mcp.json'),
  detect: async (env) => !!(await env.which('acme')) || anyExists(env, [userDir(env)]),
  serversPath: () => ['mcpServers'],
  // `{ type?, command, args, env }` or `{ type?, url, headers }`.
  render: (spec) => ({
    entry: commonEntry(spec, (t) => (t === 'stdio' ? 'stdio' : 'http')),
    warnings: [],
  }),
});
```

If the app's entry shape differs from the common one, pass your own `render` and `parse` (see `opencode.ts`, where the command is a single array). For a non-JSON format, implement `ClientAdapter` directly (see `codex.ts` for TOML and `hermes.ts` or `goose.ts` for YAML).

If the app only exists on some systems, set `platforms`, and Kumi hides it on the others. If it uses the same file as another app but another key in it, set `serverList`, so Kumi keeps the two lists apart (see `visual-studio.ts` for both). If it uses another app's files as they are, reuse that adapter (see `vscode.ts`).

Then register it in `src/main/clients/index.ts`:

```ts
export const ADAPTERS: ClientAdapter[] = [/* … */, acmeCli];
```

### If a variable moves the config

Kumi opened from the Dock doesn't see your shell profile, so it has to ask for the variable by name:

- Add it to `SHELL_VARS` in `src/main/host.ts`.
- Add it to `CLEARED_VARS` in `scripts/dev-temp.mjs`, so `npm run dev:temp` stays away from your real files. A test fails if you forget.
- List it in [Environment variables](../reference/environment).

## 4. Give it a mark

Add a short label and color for the app's badge in `src/renderer/src/components/bits.tsx`. The typecheck fails until you do. If it has a project-level file, add it to the table under **Project folders** in `docs/guide/installed.md`.

## 5. Add its skills folders

If the app reads [Agent Skills](../guide/skills), find out from its documentation:

- Whether it reads the shared folder, `~/.agents/skills`, and `.agents/skills` in a project.
- Its own skills folder, globally and in a project, and any variable that moves it.
- Which other apps' folders it reads. Many read `.claude/skills`.
- Whether any of that only holds for part of the app, or once a project is trusted.

Then add a row to `SKILL_APPS` in `src/main/skills/apps.ts`:

```ts
'acme-cli': {
  // Its own folder first, then the others it reads.
  user: app((env) => join(userDir(env), 'skills'), [sharedUser]),
  project: app(inProject('.acme'), [sharedProject]),
},
```

Pass `undefined` instead of its own folder if it only reads the shared one. If it doesn't read the shared folder, add `{ withShared: 'link' }` or `{ withShared: 'copy' }`, so *All compatible apps* reaches it too. Leave the app out if it doesn't support skills. The wizard, the reach and the installed list all follow from the table.

Add the row's folders to `tests/skill-apps.test.ts`, and try it with a real skill: install it, and check the app lists it.

## 6. Test it

You get some tests for free. The shared suite in `tests/adapters.test.ts` runs every adapter in `ADAPTERS` through round-trips, bridging and Windows wrapping as soon as it's registered.

Then add golden tests with a real-world config in `tests/fixtures/configs/`:

- Comments, unrelated keys and other servers survive an install.
- Removing the server leaves the rest of the file as it was.
- The exact output for a stdio and a remote server.

```bash
npm run typecheck
npm test
```

Then try it for real.

::: danger Don't try a new adapter on your real configs
A mistake in it can damage a file you care about. Use [`npm run dev:temp`](./development#don-t-touch-your-real-configs), which gives Kumi a temporary home folder.
:::

## 7. Document it

Last step, so people know it's there:

- Add it to the README table.
- Add it to [Supported apps](../reference/apps), with an example of what Kumi writes.
- Add a row to the table in [What is Kumi?](../guide/what-is-kumi#supported-apps).
- Update the app count on those two pages and on the home page.
- If it reads skills, add it to the [skills folders](../reference/apps#skills-folders), and update the count there.
