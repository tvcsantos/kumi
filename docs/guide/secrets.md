# Secrets

Many servers need an API key or a token. This page shows where yours ends up after you type it into Kumi.

Kumi knows a setting is secret when the server says so (`isSecret` in its `server.json`). For [custom servers](./custom-servers#secrets), it goes by the name of the environment variable or header.

## Where secrets end up

::: danger Your secrets are saved in plain text
Kumi writes API keys and tokens into each app's config file **unencrypted**, just as if you'd typed them there yourself. Most apps can't read them from anywhere else. Anyone who can read the file can read your key.
:::

The same goes for Kumi's [backups](./installed#backups). They're copies of your config files, so they hold the same keys.

Take extra care with **project** configs, which are usually shared through Git. Kumi warns you in the review step before it writes a secret into a file inside the project. Use the **Global** scope for those servers, or make sure Git ignores the file.

## What Kumi keeps

Kumi remembers what you entered, so you don't have to type it all again when you [edit an install](./install#editing-an-install). It stores this in its own state file:

| Value | How it's stored |
|---|---|
| Plain | As it is |
| Secret | Encrypted with your OS keychain, through Electron's `safeStorage` |

If the keychain isn't available or can't encrypt, Kumi doesn't store the secret at all. The install still works, and Kumi asks for the value again when you edit it.

## Where secrets are hidden

- **Install preview and diff:** secret values show as `••••••••`.
- **What will run:** the command or URL is shown with secrets masked.
- **Test logs:** Kumi leaves out the values of environment variables and headers. Whatever the server itself prints is logged as it is.
- **Registry headers:** a saved secret is never shown again, only its name.

## Registry credentials

Headers you add to a [registry](./registries#headers) are protected the same way. Secret ones are encrypted with the OS keychain, and if the keychain isn't available, Kumi refuses to save them.
