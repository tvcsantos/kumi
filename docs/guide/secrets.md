# Secrets

Many servers need an API key or a token. Kumi marks those settings as secret (from `isSecret` in the server's `server.json`, or by name for [custom servers](./custom-servers#secrets)) and handles them carefully.

## Where secrets end up

Kumi writes secrets into each app's config file, in plain text. That is what you'd get setting a server up by hand, and most AI apps can't read them from anywhere else.

A **project** config is usually shared through Git, secrets included. Kumi warns you in the review step when it's about to write a secret into a file inside the project. Use the global scope for those servers, or check that Git ignores the file.

## What Kumi keeps

So you can [edit an install](./install#editing-an-install) later without retyping everything, Kumi keeps the values you entered in its own state file:

- Plain values are stored as they are.
- Secret values are encrypted with the OS keychain through Electron's `safeStorage`.

If the keychain isn't available or can't encrypt, Kumi doesn't store the secret values at all. The install still works; editing it later just asks for them again.

## Where secrets are hidden

- In the install preview and diff, secret values are replaced with `••••••••`.
- In **What will run**, the command or URL is shown with secrets masked.
- Saved registry header secrets are never sent back to the window, only their names.

## Registry credentials

Headers you add to a [registry](./registries#headers) work the same way: secret ones are encrypted with the OS keychain, and Kumi refuses to save them if the keychain isn't available.
