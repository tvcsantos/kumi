# First run

Open Kumi and it asks one thing: where should it look for MCP servers and skills? You can skip the whole screen. Click **Start** and the defaults will serve you well.

![Welcome screen: a card for MCP servers with the official registry and one of your own, and a card for skills with suggested sources](../screenshots/welcome.png){.shot .light-only}
![Welcome screen: a card for MCP servers with the official registry and one of your own, and a card for skills with suggested sources](../screenshots/welcome-dark.png){.shot .dark-only}

## MCP servers

You start with the [Official MCP Registry](https://registry.modelcontextprotocol.io), a public list of MCP servers. For most people, that's all you need.

Does your company have its own? Click **Add a registry** and point Kumi at it, or at a JSON file that lists servers. Private registries can send headers, such as a token.

::: tip Want both?
Adding your first registry turns the official one off. Tick **On** to search both. Without a registry of your own, the official one stays on, so there's always somewhere to search.
:::

Nothing here is permanent: **Settings → MCP registries** has it all. See [MCP registries](./registries) for the details.

## Skills

There's no official list of skills, so Kumi suggests a few repositories to get you going. You can also enter a repository or a folder of your own.

Nothing is added until you click **Add**, and a suggestion isn't a seal of approval: Kumi hasn't checked these skills.

Not ready to choose? The same suggestions wait in **Discover → Skills**, and **Settings → Skill sources** is where you change your sources later. See [Skills](./skills#add-a-source) for what you can enter.

## Find your apps

No setup needed here. Kumi looks for the AI apps it supports and marks the ones it finds as *detected*, usually by spotting the app's command on your `PATH` or its config folder. The [Supported apps](../reference/apps) reference says exactly how each one is detected.

**Settings → Apps** shows what Kumi found and where each app keeps its MCP configuration. Missing one? You can still install into it, and Kumi creates the config file.

## Servers you already have

You're not starting from zero. Kumi reads the config files of every supported app, so servers you set up by hand show up in **Installed** right away, marked *added manually*. They're still yours: Kumi asks before changing or removing them. See [Manage installed servers](./installed).

## Next

- [Discover servers →](./discover)
- [Find and install skills →](./skills)
