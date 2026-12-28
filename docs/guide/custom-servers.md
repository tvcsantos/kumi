# Custom servers

Built your own server? Got one from a colleague, or found one that no registry lists? Kumi can install it too. Go to [Installed](./installed) and click **Custom MCP server**.

It's the same wizard as for registry servers, so you still get to test it, pick your apps and review every change. Only the first step differs: instead of a generated form, you fill in a short one yourself.

## Fields

Give the server a **Name**, which is what it's called in each app's config (letters, digits, `-` and `_`). Then pick a **Type**.

### Local command (stdio)

For a server that runs on your computer.

| Field | What to enter |
|---|---|
| **Command** | The program to run, such as `npx`, `uvx`, `docker` or an absolute path. |
| **Arguments** | One per line. A flag and its value go on separate lines. |
| **Environment variables** | `KEY=value`, one per line. |

### Remote

For a server that's already running somewhere. Choose **Streamable HTTP**, or **SSE** for an older server that needs it.

| Field | What to enter |
|---|---|
| **URL** | An `http` or `https` URL. |
| **Headers** | `Name: value`, one per line. |

## Secrets

Kumi spots secrets by name. An environment variable or header counts as one if its name contains `key`, `token`, `secret`, `password`, `passwd`, `auth`, `credential` or `cookie`, in any case. Secrets are masked in the review diff and encrypted where Kumi [keeps them](./secrets).

::: danger Your secrets are saved in plain text
Like any other server, this one has its keys and tokens written **unencrypted** into each app's config file. Anyone who can read the file can read them, so [never commit or share it](./install#secrets).

Keep them in **environment variables** or **headers**. A token typed into **Arguments** or the **URL** isn't recognized as a secret, so Kumi shows it in full.
:::

## Examples

A local server that runs a Python script:

```text
Name:        notes
Type:        Local command (stdio)
Command:     uv
Arguments:   run
             /Users/me/code/notes-mcp/server.py
Environment: NOTES_DIR=/Users/me/notes
```

A hosted server with a bearer token:

```text
Name:    acme
Type:    Remote (Streamable HTTP)
URL:     https://mcp.acme.example/mcp
Headers: Authorization: Bearer sk-…
```

From here, [choose apps, review and install](./install#_3-choose-apps) as usual.
