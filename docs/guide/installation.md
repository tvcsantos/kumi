# Installation

Kumi runs on macOS, Windows and Linux. Grab an installer, open it, and you're a few minutes from your first server.

## Download

<DownloadCards repo="tvcsantos/kumi" />

**Stable** is the safe pick. **Release candidate** gets you what's coming next, before it's final. Looking for an older version or a specific file? It's all on the [releases page](https://github.com/tvcsantos/kumi/releases).

Not sure which file is yours when you get there? Match it to your computer:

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

The easiest way on a Mac. Homebrew picks the right build, puts Kumi in `/Applications` and clears the Gatekeeper quarantine flag, so you skip the warning described under [Disk image](#disk-image). Upgrade with:

```bash
brew upgrade --cask kumi
```

Want new features early? The `kumi@rc` cask has the release candidates, and moves on to the stable release once that's out.

::: warning One cask at a time
`kumi` and `kumi@rc` can't be installed side by side. To switch from stable to release candidates, uninstall `kumi` first. Your settings stay.
:::

```bash
brew uninstall --cask kumi
brew install --cask tvcsantos/kumi/kumi@rc
```

### Disk image

Open the `.dmg` and drag **Kumi** to **Applications**. That's the install done.

::: tip Does macOS ask for a password here?
Then it will ask again at every [update](./settings#updates). Drag Kumi to the **Applications** folder inside your home folder instead, creating it if it isn't there.
:::

### First launch

Open Kumi and macOS will stop you: it can't verify the app. Don't worry, your download is fine. The build just isn't signed with an Apple Developer ID certificate. Let it through once and you're set:

1. **Dismiss the warning.** Click **Done**.

   ![The warning that Apple could not verify Kumi is free of malware, with a Done button](../screenshots/macos-cannot-verify.png){.shot width=386}

2. **Find the block.** Go to **System Settings → Privacy & Security** and scroll down to **Security**. Next to *"Kumi" was blocked to protect your Mac*, click **Open Anyway**.

   ![Privacy & Security in System Settings, with the Open Anyway button in the Security section](../screenshots/macos-privacy-security.png){.shot}

3. **Confirm.** Click **Open Anyway** again, then **Done**. Kumi opens, and from now on it behaves like any other app.

   ![The confirmation asking whether to open Kumi, with an Open Anyway button](../screenshots/macos-open-anyway.png){.shot width=410}

**No mention of Kumi under Security?** The button only shows while macOS is still blocking the app. Open Kumi again to bring the warning back, then return to **Privacy & Security**.

::: warning The app "is damaged and can't be opened"
Some macOS versions word the block that way and offer no way through from System Settings. Clear the quarantine flag once from the **Terminal** app instead (Homebrew does this for you):

```bash
xattr -dr com.apple.quarantine /Applications/Kumi.app
```
:::

## Windows

Run `Kumi-Setup-<version>.exe`, choose where to install it, and you're done.

::: tip Did Windows stop the installer?
SmartScreen may warn about an unrecognized app, which happens with unsigned installers. Choose **More info**, then **Run anyway**.
:::

## Linux

Two ways in, both for 64-bit x86. Pick the AppImage if you want Kumi to [update itself](./settings#updates), or the `.deb` if you'd rather install it like any other package.

### AppImage

Nothing to install: make it executable and run it.

```bash
chmod +x Kumi-*.AppImage
./Kumi-*.AppImage
```

### Debian and Ubuntu

Install the `.deb` package:

```bash
sudo apt install ./kumi_*_amd64.deb
```

When there's a new version, Kumi links you to the new package.

## What Kumi needs on your machine

Nothing: Kumi runs on its own. Your servers are another story. Your AI apps are the ones that start them, and a server that runs on your computer usually needs a tool to launch it:

| If a server comes as | You need | Get it from |
|---|---|---|
| An npm package | `npx` | [Node.js](https://nodejs.org) |
| A PyPI package | `uvx` | [uv](https://docs.astral.sh/uv/getting-started/installation/) |
| A container (OCI) image | `docker` | [Docker Desktop](https://docs.docker.com/get-docker/) |
| A NuGet package | `dnx` | [.NET 10 SDK](https://dotnet.microsoft.com/download) |

No need to install them all, only what your servers use. You'll also want Node.js if Kumi has to [bridge a remote server](../reference/apps#transports) for one of your apps, and [Git](https://git-scm.com) for skills from a private repository or one that isn't on GitHub.

::: tip Already installed?
**Settings → Runtimes** shows what Kumi found. On macOS and Linux it reads your login shell's `PATH`, so tools from nvm, Homebrew, asdf and the like show up even when you open Kumi from the Dock or a launcher.
:::

## Build from source

Rather build it yourself? With [Git](https://git-scm.com), Node.js 24 and npm, it takes four commands. First, clone the repository. Use SSH if you have a [key set up on GitHub](https://docs.github.com/en/authentication/connecting-to-github-with-ssh):

::: code-group

```bash [SSH]
git clone git@github.com:tvcsantos/kumi.git
```

```bash [HTTPS]
git clone https://github.com/tvcsantos/kumi.git
```

:::

No key? HTTPS works without one, or a GitHub account. Then install and build:

```bash
cd kumi
npm install
npm run dist
```

You'll find the installers for your platform in `dist/`.

::: tip Want to hack on Kumi?
[Development](../contributing/development) shows how to run it with hot reload, so you see your changes as you make them.
:::

## Next

[First run →](./first-run)
