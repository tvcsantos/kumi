# Installation

Kumi runs on macOS, Windows and Linux.

## Download

<DownloadCards repo="tvcsantos/kumi" />

All installers are also on the [releases page](https://github.com/tvcsantos/kumi/releases/latest). Releases with a suffix such as `-rc.1` are pre-releases.

| Platform | File |
|---|---|
| macOS (Apple silicon) | `Kumi-<version>-arm64.dmg` or `.zip` |
| macOS (Intel) | `Kumi-<version>-x64.dmg` or `.zip` |
| Windows | `Kumi-Setup-<version>.exe` |
| Linux | `Kumi-<version>.AppImage` or `kumi_<version>_amd64.deb` |

## macOS

### Homebrew

```bash
brew install --cask tvcsantos/kumi/kumi
```

This installs Kumi into `/Applications` and picks the right build for your Mac. The cask clears the Gatekeeper quarantine flag after installing, so the app opens without the warning below. Upgrade with:

```bash
brew upgrade --cask kumi
```

To try release candidates, use the `kumi@rc` cask. It moves on to the stable release once that's out. The two casks can't be installed together, so uninstall one first. Your settings are kept:

```bash
brew uninstall --cask kumi
brew install --cask tvcsantos/kumi/kumi@rc
```

### Disk image

Open the `.dmg` and drag **Kumi** to **Applications**.

If macOS asks for a password to do that, it asks again for each [update](./settings#updates). To avoid it, drag Kumi to the **Applications** folder inside your home folder (create it if it isn't there).

The first time you open Kumi, macOS warns that it can't verify the app, because a build without an Apple Developer ID certificate is ad-hoc signed. Nothing is wrong with your download — you only have to allow the app once:

1. Click **Done** on that warning.

   ![The warning that Apple could not verify Kumi is free of malware, with a Done button](../screenshots/macos-cannot-verify.png){.shot width=386}

2. Open **System Settings**, pick **Privacy & Security** in the list on the left, and scroll down to **Security**. Under *"Kumi" was blocked to protect your Mac*, click **Open Anyway**.

   ![Privacy & Security in System Settings, with the Open Anyway button in the Security section](../screenshots/macos-privacy-security.png){.shot}

3. Click **Open Anyway** again, then **Done**. Kumi opens, and from then on it opens like any other app.

   ![The confirmation asking whether to open Kumi, with an Open Anyway button](../screenshots/macos-open-anyway.png){.shot width=410}

**Open Anyway** is listed only while macOS is still blocking the app. If the **Security** section says nothing about Kumi, open the app again to bring the warning back, then go back to **Privacy & Security**.

::: warning The app "is damaged and can't be opened"
Some macOS versions word the block that way and offer no way through from System Settings. Clear the quarantine flag once from the **Terminal** app instead (Homebrew does this for you):

```bash
xattr -dr com.apple.quarantine /Applications/Kumi.app
```
:::

## Windows

Run `Kumi-Setup-<version>.exe`. The installer lets you choose the install folder.

If the installer is unsigned, SmartScreen may warn about an unrecognized app. Choose **More info**, then **Run anyway**.

## Linux

**AppImage**: make it executable and run it.

```bash
chmod +x Kumi-*.AppImage
./Kumi-*.AppImage
```

**Debian / Ubuntu**: install the `.deb` package.

```bash
sudo apt install ./kumi_*_amd64.deb
```

## What Kumi needs on your machine

Kumi itself has no requirements. The servers you install run inside your AI apps, and most of them need a runtime to start:

| Runtime | Used for | Install |
|---|---|---|
| `npx` | npm packages, and the `mcp-remote` bridge | [Node.js](https://nodejs.org) |
| `uvx` | PyPI packages | [uv](https://docs.astral.sh/uv/getting-started/installation/) |
| `docker` | OCI images | [Docker Desktop](https://docs.docker.com/get-docker/) |
| `dnx` | NuGet packages | [.NET 10 SDK](https://dotnet.microsoft.com/download) |

**Settings → Runtimes** shows which ones Kumi found. On macOS and Linux, Kumi reads your `PATH` from your login shell, so tools installed through nvm, Homebrew, asdf and similar are found even when Kumi is opened from the Dock or a launcher.

## Build from source

You need Node.js 24 and npm.

```bash
git clone https://github.com/tvcsantos/kumi.git
cd kumi
npm install
npm run dist
```

The installers for your platform land in `dist/`. See [Development](../contributing/development) for running the app with hot reload.

## Next

[First run →](./first-run)
