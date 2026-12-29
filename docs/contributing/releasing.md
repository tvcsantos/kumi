# Releasing

Releasing Kumi is one command, and two GitHub workflows do the rest. [`release.yml`](https://github.com/tvcsantos/kumi/blob/main/.github/workflows/release.yml) picks the version with [Versu](https://versuhq.github.io) and pushes its tag. That tag starts [`publish.yml`](https://github.com/tvcsantos/kumi/blob/main/.github/workflows/publish.yml), which builds the installers and publishes the release.

```mermaid
flowchart TB
  subgraph rel["release.yml"]
    direction LR
    version["Pick the version"] --> check["Typecheck, test, build"] --> tag["Commit, tag and<br>draft release"]
  end
  subgraph pub["publish.yml"]
    direction LR
    ci["Checks on macOS,<br>Windows and Linux"] --> package["Build the<br>installers"] --> publish["Upload and<br>publish"] --> brew["Update Homebrew<br>casks"]
  end
  rel -- "tag pushed" --> pub
```

## Make a release

Run **Release** from the Actions tab, or use the GitHub CLI. Start with a dry run to see which version you'd get:

```bash
gh workflow run release.yml -f dry-run=true      # preview the next version in the run's summary
gh workflow run release.yml                      # release it
gh workflow run release.yml -f prerelease=true   # a release candidate, vX.Y.Z-rc.N
```

::: warning Set `RELEASE_TOKEN` first
The workflow needs this repository secret, a token with **Contents: Read and write**. GitHub doesn't start other workflows for tags pushed with its default token, so `publish.yml` would never run.
:::

Versu picks the version from the [Conventional Commits](https://www.conventionalcommits.org) since the last stable `vX.Y.Z` tag: a breaking change bumps the major, `feat` the minor, any other type the patch. It updates `package.json`, `package-lock.json` and `CHANGELOG.md`, and the workflow runs the typecheck, tests and build on the bumped tree. Nothing is pushed if a check fails. Then Versu pushes a `chore(release)` commit and the `vX.Y.Z` tag, and creates the **Kumi X.Y.Z** GitHub release as a draft, with release notes from the commits. Release candidates are marked as pre-releases.

`publish.yml` then:

1. Checks the tag matches the version in `package.json`.
2. Runs the CI checks (typecheck, tests, build) on macOS, Windows and Linux.
3. Packages each platform:
   - macOS: `.dmg` and `.zip`, for x64 and arm64
   - Windows: NSIS installer
   - Linux: AppImage and `.deb`
4. Uploads the installers to the draft and publishes it.
5. Points the [Homebrew casks](#homebrew-casks) at it.

The installers go up with the `latest*.yml` and `.blockmap` files that Kumi's updater reads.

Kumi skips drafts, so it never offers a release whose files aren't all up. Re-running `publish.yml` after a partial failure uploads to the same release instead of failing.

### By hand

If you'd rather tag it yourself, start from a clean working tree:

```bash
npm run release -- minor
git push --follow-tags
```

In place of `minor` you can pass `patch`, `major`, a version such as `0.2.0-rc.1`, or `prerelease --preid rc`. The script bumps the version, commits and creates an annotated tag, but it doesn't update `CHANGELOG.md`. With no release for the tag, `publish.yml` creates one itself, with GitHub's generated notes. Tags with a suffix such as `-rc.1` become pre-releases.

## Important and required updates

Some fixes can't wait, such as one for a security hole. To make users update, set the release workflow's `update-level` input. The reason and platforms are optional.

::: danger You can't take a requirement back
Kumi remembers it, offline too, and applies it even when automatic checks are off. A `required` release locks people out of everything but the update, so check the level and platforms before you run it.
:::

```bash
gh workflow run release.yml -f update-level=required -f update-reason="Fixes a token leak in OAuth refresh"
gh workflow run release.yml -f update-level=important -f update-reason="Fixes installs failing for Zed" -f update-platforms=windows,linux
```

| Input | Values |
|---|---|
| `update-level` | `important`: a banner that can't be dismissed. `required`: Kumi blocks everything but the update until it's installed. |
| `update-reason` | Optional. One line shown to users, up to 300 characters. It can't contain `--`. |
| `update-platforms` | Optional: `mac`, `windows`, `linux`, separated by commas. All platforms when left out. |

The workflow checks them before bumping anything. By hand, release with `release:important` or `release:required`:

```bash
npm run release:required -- patch "Fixes a token leak in OAuth refresh"
npm run release:important -- minor "Fixes installs failing for Zed" --platforms windows,linux
git push --follow-tags
```

These add the same values as trailers to the tag's message (`Kumi-Update`, `Kumi-Update-Reason`, `Kumi-Update-Platforms`), which `publish.yml` checks before building.

Every release's notes start with hidden lines listing the requirements still in force, one per level (and per platform set):

```
<!-- kumi:required 3.0.0 platforms=mac Fixes keychain access on macOS -->
<!-- kumi:required 2.0.0 Fixes a token leak in OAuth refresh -->
<!-- kumi:important 2.2.0 platforms=windows Fixes installs failing for Zed -->
```

A line means every version older than the one it names must update, on those platforms, to the latest release. The workflow that creates the release (`release.yml`, or `publish.yml` for a tag pushed by hand) copies the previous release's lines, adds this release's, and drops any line a newer one covers (at least as severe, at least as new, on the same platforms or more). So an ordinary release still carries an earlier requirement, and the newest release alone tells Kumi what applies: someone on 1.0.0 is forced past a required 2.0.0 even when the newest release is an ordinary 3.0.0.

To add a requirement to a published release, add a line to the newest release's notes on GitHub, and the next release carries it forward.

A stable release only carries lines from stable releases, so a requirement set on a release candidate stays on the release candidate channel. To require the fix for stable users too, tag the stable release as required. The format and the carrying rules are in [`scripts/release-levels.mjs`](https://github.com/tvcsantos/kumi/blob/main/scripts/release-levels.mjs). Kumi reads the lines in [`src/main/updater/levels.ts`](https://github.com/tvcsantos/kumi/blob/main/src/main/updater/levels.ts).

## Homebrew casks

Homebrew users get new versions from the casks in [tvcsantos/homebrew-kumi](https://github.com/tvcsantos/homebrew-kumi):

| Cask | Updated by |
|---|---|
| `kumi` | Stable releases |
| `kumi@rc` | Release candidates and stable releases, so people on a release candidate move on to the final release |

Once a release is published, `publish.yml`'s **Update Homebrew casks** job sets the `version` and both `sha256` values from the arm64 and x64 `.dmg` it just uploaded, and pushes a `build: update version to X.Y.Z` commit to the tap. [`scripts/homebrew-cask.mjs`](https://github.com/tvcsantos/kumi/blob/main/scripts/homebrew-cask.mjs) does the edit. The rest of a cask is edited by hand in the tap.

- Pre-releases other than `-rc.N` aren't published to either cask.
- A release older than a cask's version leaves that cask alone. So a fix to 0.13 while 0.14.0-rc.1 is out only updates `kumi`.
- Re-running `publish.yml` rebuilds the DMGs, so the job updates the checksums again.
- If a cask's layout changes so that there isn't exactly one `version`, `arm:` checksum and `intel:` checksum, the job fails without pushing either cask. The release itself is already published by then.

The job needs the `HOMEBREW_TAP_TOKEN` repository secret: a fine-grained personal access token limited to `tvcsantos/homebrew-kumi`, with **Contents: Read and write**. Without it, the job warns and skips. To update the casks by hand, run the script on a checkout of the tap, with the two DMGs in a folder:

```bash
node scripts/homebrew-cask.mjs ../homebrew-kumi 0.10.1 dist
```

## Code signing

Signing is optional. Without these repository secrets, the Windows installer is unsigned and the macOS app is ad-hoc signed. It still runs on Apple silicon, but Gatekeeper doesn't trust it.

| Secret | Purpose |
|---|---|
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD` | Developer ID Application certificate (`.p12`, base64) and its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Notarization (needs the macOS certificate too) |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | Windows code signing certificate (`.pfx`, base64) and its password |

To open an ad-hoc signed build after installing it, clear the quarantine flag. Users can also allow the app once from **Privacy & Security**, which is what [the installation guide](../guide/installation#disk-image) walks through:

```bash
xattr -dr com.apple.quarantine /Applications/Kumi.app
```

## Documentation

The docs site is deployed separately, by [`.github/workflows/docs.yml`](https://github.com/tvcsantos/kumi/blob/main/.github/workflows/docs.yml), on every push to `main` that changes `docs/` or `CHANGELOG.md`. The [Changelog](../changelog) page is built from `CHANGELOG.md`, so each release updates it. The workflow needs GitHub Pages enabled with **Source: GitHub Actions** in the repository settings.
