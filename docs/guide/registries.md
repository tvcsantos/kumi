# MCP registries

A registry is the list of servers Kumi searches. You start with the [Official MCP Registry](https://registry.modelcontextprotocol.io), and you can add your own, such as your company's registry, a private catalog or a JSON file on your computer. Your servers then show up in Discover next to everyone else's.

Manage them in **Settings → MCP registries**, or on the [first-run screen](./first-run).

## Kinds of registry

| Kind | What it is | Location |
|---|---|---|
| **MCP Registry API** | A server that implements the [MCP Registry API](https://registry.modelcontextprotocol.io/docs), like the official one. Search and paging happen on the server. | Base URL, for example `https://registry.example.com/v0.1` |
| **Static JSON file** | One JSON file that lists `server.json` entries. Kumi loads it and searches it locally. | An `https` URL, or an absolute path on disk |

### MCP Registry API

Enter the registry's base URL. Not sure of the full path? Paste just the host, such as `https://registry.example.com`. Kumi tries `/v0.1` and `/v0` and saves the one that answers.

If you're building a registry, these are the two endpoints Kumi calls:

```http
GET <base>/servers?limit=30&version=latest&search=<query>&cursor=<cursor>
GET <base>/servers/<name>/versions/<version>
```

Servers whose registry status isn't `active` (for example `deprecated` or `deleted`) are hidden.

### Static JSON file

Want to share a few servers with your team without running anything? A static file is the simplest way. Commit it to a repository, host it anywhere or keep it on a shared drive. [Registry file format](../reference/registry-format) shows what goes in it.

Kumi reads a local file again whenever it changes, so you can edit it and see the result right away.

## Adding a registry

Click **Add a registry**, give it a name, pick the kind and enter the location. Kumi checks that the registry answers before saving it, so you find out about a typo or a missing token right away.

![Add a registry with request headers](../screenshots/registry-headers.png){.shot .light-only}
![Add a registry with request headers](../screenshots/registry-headers-dark.png){.shot .dark-only}

## Headers

Private registries usually ask who you are. Add whatever request headers yours needs, for example:

| Header | Example |
|---|---|
| `Authorization` | `Bearer <token>` |
| `X-API-Key` | `<key>` |
| `X-Tenant` | `acme` |

Each header is **secret** or plain. New ones start as secret, which is what you want for anything like a token or a key.

- **Secret** values are encrypted with the OS keychain (Keychain on macOS, DPAPI on Windows, the Secret Service or kwallet on Linux) and never shown again. To keep a saved secret when editing, leave its value empty (**Keep saved value**). To change it, type a new one.
- **Plain** values are stored and shown as they are.

To keep you out of trouble, Kumi enforces a few rules:

- Secret headers are only sent over `https`. The exception is `localhost`, where plain `http` works.
- A header can only appear once, and its value must be a single line.
- Headers that belong to the HTTP connection itself (`Host`, `Content-Length`, `Connection` and similar) can't be set.
- If the keychain isn't available, Kumi refuses to save secret headers rather than storing them in plain text.

## Turning registries on and off

Each registry has a switch, and Discover only searches the ones that are on.

The official registry can be turned off, but not edited or removed. Registries you add can be edited and removed.

Turning a registry off doesn't affect what you've already installed from it, and you can still edit those servers. If you remove the registry, Kumi asks you to add it again before you edit them.

## Offline and failures

You can keep browsing even when a registry is down. Kumi saves what each registry sends back and reuses it for ten minutes before asking again.

| When this happens | Kumi |
|---|---|
| A registry can't be reached | Shows the last copy it saved, however old |
| One of several registries fails and there's no copy | Shows results from the others and tells you which one failed |
| A registry is slow to answer | Waits up to 25 seconds, since the official registry can take a while |

## Refreshing a registry

Just published a server and can't see it yet? Click **Refresh** next to the registry, and Kumi fetches it again right away. This works for registries that are turned on. If Kumi can't reach one, it shows the error and keeps the copy it had.

Local files have no **Refresh** button, since Kumi already reads them again whenever they change.
