# Data directory

Everything Kumi remembers lives in one folder, `~/.kumi` by default, so it's easy to inspect, back up or wipe. Set [`KUMI_DATA_DIR`](./environment#kumi-data-dir) to use another one. The **About** page shows the folder in use.

Your apps' config files don't live here. Kumi edits them where they are, and only keeps [backup copies](#backups) in this folder.

::: danger Some files here hold secrets in plain text
Backups are exact copies of your config files, API keys and tokens included. Don't share this folder, sync it or attach it to an issue without checking what's in it.
:::

```
~/.kumi/
├─ settings.json       theme, updates, private networks, first-run done
├─ registries.json     the registries you added, and whether the official one is on
├─ skill-sources.json  the repositories and folders you added for skills
├─ state.json          what Kumi installed, where, and the project folders it knows
├─ cache/
│  ├─ registry.json    cached registry responses
│  └─ skills/          copies of the skill repositories and folders
├─ bundles/
│  ├─ index.json       where each bundle was downloaded from
│  └─ <sha256>/        one unpacked MCP Bundle, which app configs point at
├─ backups/
│  ├─ index.json       list of backups
│  ├─ <app>/           one copy of a config file per write
│  │  └─ <timestamp>-<id>-<file>
│  └─ skills/          copies of skills Kumi replaced or removed
│     ├─ index.json    where each one was
│     └─ <timestamp>-<id>-<skill>/
└─ logs/
   └─ kumi.log         what went wrong, such as a failed test
```

Kumi writes these files atomically, as it does config files, so a crash can't leave one half-written. New files are only readable by you (`0600`).

## settings.json

```json
{
  "theme": "system",
  "setupDone": true,
  "autoCheckUpdates": true,
  "updateChannel": "stable",
  "privateNetworks": [],
  "privateNetworkBuiltIns": true
}
```

| Key | Values |
|---|---|
| `theme` | `system`, `light` or `dark` |
| `setupDone` | Whether the first-run screen was completed |
| `autoCheckUpdates` | Whether Kumi tells you about every new release and downloads it. Important and required updates come through either way. |
| `updateChannel` | `stable`, or `prerelease` to also get release candidates |
| `privateNetworks` | Hosts you marked as [private networks](../guide/settings#private-networks) |
| `privateNetworkBuiltIns` | Whether names and addresses that can only be private count too |

## registries.json

The registries you added. Plain header values are stored as they are, while secret ones are stored together in `encryptedSecrets`, encrypted with the OS keychain.

```json
{
  "version": 1,
  "officialEnabled": true,
  "registries": [
    {
      "id": "…",
      "name": "Acme internal",
      "kind": "api",
      "location": "https://registry.acme.example/v0.1",
      "enabled": true,
      "headers": [{ "name": "Authorization", "secret": true }],
      "encryptedSecrets": "…"
    }
  ]
}
```

## skill-sources.json

The repositories and folders you added under **Settings → Skill sources**. A repository has its branch or tag and folder if you gave one, and the link Git uses when it isn't on GitHub. No passwords or tokens are stored.

## state.json

One record per server Kumi installed, per app and scope. This is how Kumi knows which entries it [owns](../guide/safe-edits#ownership). It also lists the project folders shown in [Installed](../guide/installed#project-folders).

Each record holds the app, scope, config path and server name, where the server came from (registry, version and variant), the form values you entered (secret ones encrypted with the OS keychain), and when it was installed and last updated.

Deleting a record doesn't touch your config. Kumi just treats that entry as added by hand.

Skills have their own records: the name, scope and apps you chose, the source and version it came from, and every folder or link Kumi made, with a hash of its files. The hash is how Kumi knows a skill was edited. Deleting a record leaves the skill in place, listed as *added manually*.

`updateMarkers` lists releases newer than this Kumi that were marked important or required, so the requirement still applies offline. Each entry drops out once Kumi is on that version.

## cache/registry.json

Registry responses, keyed by URL. An entry is fresh for ten minutes, and older ones are used only when the registry can't be reached. The cache keeps the 500 most recent responses. It's safe to delete.

## cache/skills/

The version of each skill source that Kumi last downloaded, unpacked. It's safe to delete: Kumi downloads the sources again, and installed skills are copies that don't depend on it.

## bundles/

[MCP Bundles](./registry-format#bundles-mcpb) Kumi downloaded, one folder per bundle, named by its SHA-256. Your apps run the server from here, so don't delete a folder an installed server uses. Installing the same bundle into several apps uses one folder, and an update gets a new one.

Kumi deletes folders no config points at any more: when it starts, and after an install, an uninstall or a restore. `index.json` keeps each bundle's download URL even after its folder is gone, so restoring an older backup can download it again.

## backups/

A copy of each config file from right before every write, grouped by app. Kumi keeps the last 20 per file and deletes older ones. Restore them from **Settings → MCP config backups**, or copy one back by hand.

### backups/skills/ {#backups-skills}

A copy of each skill's folder from right before Kumi replaced or removed it. Kumi keeps the last five for each folder. Restore them from **Settings → Skill folder backups**. `index.json` says where each one was (`originalPath`) and which apps had the skill.

## logs/

`kumi.log` records things worth reading later, such as why a **Test connection** failed. Once it reaches 2 MB, it becomes `kumi.old.log` and a new one starts.

Kumi hides environment values, headers and URL queries in what it writes about a server. The server's own error output is logged as it is, so read the log before you share it.

## Resetting Kumi

Quit Kumi and delete the folder. Kumi starts again at the first-run screen. Servers and skills it installed stay in your apps, now listed as *added manually*.

::: danger This deletes your backups too
The folder holds every backup Kumi made. It also holds the [bundles](#bundles) that some servers run from, so those servers stop working until you install them again.
:::
