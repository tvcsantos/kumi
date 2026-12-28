# Test a connection

Does this server actually work? Find out before your AI app does. **Test connection** is a step of the [install wizard](./install#_2-test), and every server in [Installed](./installed) has a **Test** button.

A failed test never stops you. In the wizard, you can continue and sort it out later.

## What it does

Kumi does what your apps would do, then tells you how it went:

- **A local server:** Kumi starts the command with your settings, says hello (the MCP `initialize` handshake), asks for the list of tools and stops the server.
- **A remote server:** Kumi connects to the URL with your headers over Streamable HTTP. If the server answers `404` or `405`, it tries the older SSE transport.

When it works, you see the server's name and version, how long it took and every tool it offers, with descriptions. When it doesn't, you see the error, a hint and the server's stderr output. To read the full output, click the **Show log** button, which takes you to Kumi's log file.

Some servers ask you to sign in first. Those show **Server is up**, explained below.

::: danger Testing runs the server's code
A local server is someone else's code, running on your machine with your permissions, just as it would inside your AI app. Only test servers you trust.
:::

## Servers that sign in with OAuth

Many hosted servers, such as Notion or Figma, don't take an API key. You sign in through your browser instead, using MCP's OAuth sign-in. Each app does that for itself the first time it uses the server, so there's nothing to set up in Kumi.

That's why **Test** doesn't open your browser. If a server answers `401` and you haven't set an `Authorization` header, Kumi checks that it's up and offers OAuth sign-in, and shows **Server is up**.

What comes next depends on the server:

- **Kumi can sign in.** The server lets apps register with it (dynamic client registration), or accepts apps that publish a description of themselves (a *client ID metadata document*). Kumi's is at [`https://tiago.santos.com.pt/kumi/oauth/client-metadata.json`](https://tiago.santos.com.pt/kumi/oauth/client-metadata.json). Either way, you get a **Sign in to list tools** button. Click it and Kumi:
  1. Opens the sign-in page in your browser.
  2. Waits up to 5 minutes for you to approve, catching the redirect on `http://127.0.0.1:<port>/callback`.
  3. Connects again with the new token and lists the tools.

  With a metadata document, the server only checks Kumi when the sign-in page opens. If it rejects Kumi then (for example, because it doesn't accept the random port Kumi listens on), it shows the error in your browser, and Kumi waits until the 5 minutes run out.
- **Only your apps can sign in.** Some servers, Figma among them, only accept apps they approved in advance or don't let new ones register. Kumi says so and stops there. Nothing is wrong on your side, because your apps sign in with their own registration.

After you sign in, Kumi keeps the token in memory until you quit, so testing again lists the tools straight away. The token isn't saved to disk or shared with your apps.

If you set an `Authorization` header, Kumi sends only that header and skips OAuth.

A server that answers with something other than `401`, such as GitHub's hosted server, doesn't offer Kumi a sign-in. Give it a token in the `Authorization` header.

## Servers on a private network

Some servers only answer on a company VPN or office network. You can install one from anywhere, but you can only test it while you're connected.

When Kumi can't reach a remote server at all (its name doesn't resolve, it doesn't answer, or there's no route to it), the result says **Not reachable from this network** instead of a failure, with what happened and what to do:

- If Kumi knows the server is on a private network, it says so, and names the network to connect to when it knows it: *mcp.acme.internal is on a private network (matches \*.internal): connect to your VPN and test again.*
- Otherwise it suggests it: *If this server is on a VPN or private network, connect and test again.*

Kumi knows a server is on a private network in two ways:

- **Its registry says so.** Registries can flag a server as private and name the VPN. See [Kumi's extension](../reference/registry-format#kumi-s-extension-private-network).
- **Its host matches a pattern** in [Settings → Private networks](./settings#private-networks). That can be your own, like `*.acme.com`, or a built-in one, like `*.internal` or `10.0.0.0/8`.

Such servers also show a **private network** badge on Discover, the server page and Installed, and a note in the install wizard.

For a **local** server, the connection to the private service happens inside the server, so Kumi can't see why it failed. If the registry flags the server as private, the failure adds: *This server only works on Acme GlobalProtect. If you're not connected, that may be why.* The same note is added to other failures of a private remote server, for example when a company gateway answers `403` because you're not on the network.

## Packages from a private registry

A package can come from a company registry: npm, PyPI, NuGet or a container registry that only answers inside the company, or only to people who signed in. The registry is written into the command (see [Packages from a private registry](../reference/registry-format#packages-from-a-private-registry)), and the package shows a **private registry** badge on Discover, the server page and Installed, with the VPN's name when the registry's host matches one of your [Private networks](./settings#private-networks). Installed reads the registry from the app's config, so servers added by hand get the badge too.

Only the download needs the registry. Once a pinned version is downloaded, the server may keep working when you're off the VPN.

When the download fails, Kumi reads why from npm, uv, Docker or dnx, and says **Couldn't download the package**:

| Message | What to do |
|---|---|
| *Couldn't download the package from npm.acme.com: the name doesn't resolve* | Shown as **Not reachable from this network**. Connect to your VPN and test again. |
| *npm.acme.com wants you to sign in before it lets you download the package* | Run the sign-in command Kumi shows (for example `npm login --registry=https://npm.acme.com/ --scope=@acme`, or `docker login registry.acme.com`). For uv, add the registry to `~/.netrc`. |
| *npm.acme.com has no such package, or won't show it until you sign in* | Most private registries answer "not found" when you aren't signed in. Sign in, then check the name and version. |
| *npm.acme.com has the package but not its dependency …: the registry doesn't mirror npmjs.org* | An unscoped npm package sends every download to the private registry. Ask its admins to proxy npmjs.org, or publish the package under a scope. |
| *Couldn't verify the certificate of npm.acme.com* | Your company uses its own certificate authority. Point `NODE_EXTRA_CA_CERTS` (npm) or `SSL_CERT_FILE` (uv) at it, or add it to Docker's trusted certificates. |

npm keeps retrying an unreachable registry for a while, so the test may time out first. Kumi then checks the registry itself, and adds *The package is downloaded from npm.acme.com, which isn't reachable from here* when it doesn't answer.

The same messages show for public registries, without the sign-in command: a `401` from npmjs.org usually means an old token in your `.npmrc`.

## Timeouts

A first run can be slow, since a package or image may need downloading. Here's how long Kumi waits before giving up:

| Waiting for | Up to |
|---|---|
| A local server to connect | 90 seconds |
| A remote server to connect | 15 seconds |
| The list of tools | 30 seconds |

## Common errors

| Error | What to check |
|---|---|
| *Is the command installed and on your PATH?* | The runtime (`npx`, `uvx`, `docker`, …) isn't installed, or isn't on your shell's `PATH`. **Settings → Runtimes** shows what Kumi found. |
| *Check your API key or token.* | The server answered `401 Unauthorized`, and it doesn't offer OAuth sign-in. |
| *Sign-in failed: …* | After **Sign in to list tools**, you declined in the browser, or the authorization server returned an error. |
| *Sign-in timed out after 5 minutes* | After **Sign in to list tools**, the browser sign-in wasn't finished. Click the button again to restart it. If it adds *this server may not accept Kumi's sign-in*, look for an error on the sign-in page: the server may have rejected Kumi's metadata document. |
| *The credentials don't have access.* | The server answered `403 Forbidden`. |
| *Timed out after 90s* | The server didn't finish the handshake. Look at its stderr output for clues. |
| *Couldn't find … : the name doesn't resolve* | The host name doesn't exist, or only resolves on a private network. Check the URL, or connect to your VPN. |
| *… didn't answer* | Nothing answered within the time limit. The host may only be reachable on a private network, or a firewall drops the connection. |
| *There's no network route to …* | Your computer has no way to reach that address, which usually means it's on a network you're not connected to. |
| *… refused the connection* | The host answered, but nothing is listening on that port. Check the URL and port. |

## Works in Kumi but not in your app?

A green test is good news: the server can run on your machine. But your app starts it on its own terms, so check the usual suspects:

- **It hasn't reloaded.** Restart the app, or start a new session.
- **You're in the wrong folder.** A project server only shows up when the app is opened in that project.
- **It can't find the runtime.** An app opened from the Dock or a launcher may not see tools installed through nvm, asdf and friends.

Still stuck? [Troubleshooting](./troubleshooting#the-server-works-in-kumi-but-not-in-my-app) has the fixes.
