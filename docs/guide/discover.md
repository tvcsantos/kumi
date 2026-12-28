# Discover servers

**Discover** is where you go looking for new tricks to teach your AI tools: MCP servers and [skills](./skills). Switch between them at the top right. This page is about servers.

One search covers every registry you've turned on.

![Discover: featured servers, with filters for each registry](../screenshots/discover.png){.shot .light-only}
![Discover: featured servers, with filters for each registry](../screenshots/discover-dark.png){.shot .dark-only}

## Search

Start typing. What a search matches depends on the registry:

- **Official MCP Registry:** server names only, and it needs at least three characters.
- **A JSON file registry:** names, titles and descriptions.
- **Another registry API:** whatever that server matches.

While your search is too short for a registry, Kumi tells you so, and you still get matches from the others.

Servers from registries you added come first, since they're usually the ones you're after. With more than one registry on, each card says where it's from, and a **Registry** filter narrows the search to one.

A registry that's down doesn't spoil the search: you still get results from the others, and Kumi tells you which one failed.

## Featured servers

Not sure what to look for? Before you type anything, Discover shows a few featured servers from the official registry: developer tools, browser automation, productivity, design, payments and databases.

## Server cards

A card tells you the essentials at a glance: name, description, version, and the icons of the apps that already have it. Its badges tell you more:

- **local**: the server has packages you run on your machine (npm, PyPI, Docker, NuGet).
- **hosted**: the server has a remote endpoint you connect to over HTTP.
- A **category** for featured servers.
- **private network**: the server only works on a VPN or office network. See [Servers on a private network](./test-connection#servers-on-a-private-network).
- **private registry**: its package downloads from a company registry. See [Packages from a private registry](./test-connection#packages-from-a-private-registry).

## Server detail

Click a card for the full story: description, version, links to the website and source code, and where it's already installed.

![Server detail with the ways to run it](../screenshots/server-detail.png){.shot .light-only}
![Server detail with the ways to run it](../screenshots/server-detail-dark.png){.shot .dark-only}

### Ways to run it

Many servers can run in more than one way, so pick the one that suits you. Kumi lists each as a **variant**:

| Variant | What runs | Needs |
|---|---|---|
| `npm · <package>@<version>` | `npx -y <package>@<version>` | Node.js |
| `pypi · <package>@<version>` | `uvx <package>@<version>` | uv |
| `oci · <image>` | `docker run -i --rm <image>` | Docker |
| `nuget · <package>@<version>` | `dnx <package>@<version> --yes` | .NET 10 SDK |
| `mcpb · <file>@<version>` | the command in the bundle's manifest, e.g. `node <bundle>/server/index.js` | what the bundle runs on: Node.js, Python or uv, or nothing for a bundled program |
| `Hosted · <host>` | nothing local; your app connects to the URL | — |

Kumi pins the version the registry lists, so your apps don't quietly pick up a newer release. If a package names its own runtime (`runtimeHint`), Kumi uses that instead.

Each variant lists the settings it needs. A variant marked **not supported** can't be installed by Kumi yet, for example a package that runs as a local HTTP server.

An `mcpb` variant is an [MCP Bundle](https://github.com/modelcontextprotocol/mcpb): a zip with the server's code, plus a manifest that says how to run it and which settings it takes.

Because the manifest is inside the zip, the detail page can't list those settings yet. Pick the bundle in the install wizard and Kumi downloads it, checks it against the hash in the registry, and builds the form for you. See [Bundles](../reference/registry-format#bundles-mcpb).

Click **Install** to start the [install wizard](./install).

## Offline

Kumi keeps a copy of what the registries answer. It's fresh for ten minutes, and if a registry can't be reached, Kumi falls back to the last copy it has, so you can keep browsing what you've already seen.

Want the latest right now? Use **Refresh** in **Settings → MCP registries** ([more](./registries#refreshing-a-registry)).
