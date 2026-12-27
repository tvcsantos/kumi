# First run

The first time you open Kumi, it asks where to look for MCP servers and skills. All of it is optional: click **Start** to go on with the defaults.

![Welcome screen: a card for MCP servers with the official registry and one of your own, and a card for skills with suggested sources](../screenshots/welcome.png){.shot .light-only}
![Welcome screen: a card for MCP servers with the official registry and one of your own, and a card for skills with suggested sources](../screenshots/welcome-dark.png){.shot .dark-only}

## MCP servers

Kumi starts with the [Official MCP Registry](https://registry.modelcontextprotocol.io), which lists public MCP servers. This is right for most people.

Click **Add a registry** to add your company's registry or a JSON file that lists servers. Private registries can send headers, such as a token. Adding your first one turns the official registry off; tick **On** to search both. With no registry of your own, the official one stays on, so there is always somewhere to search.

You can change this later in **Settings → MCP registries**. See [MCP registries](./registries) for the details.

## Skills

There is no official list of skills, so Kumi suggests a few repositories to start with. None is added until you click **Add**, and suggesting one doesn't mean Kumi has checked its skills. You can also enter a repository or a folder of your own.

If you skip this, **Discover → Skills** shows the same suggestions. You can change your sources later in **Settings → Skill sources**. See [Skills](./skills#add-a-source) for what you can enter.

## Find your apps

Kumi looks for the AI apps it supports and marks the ones it finds as *detected*. An app counts as detected when its command is on your `PATH` (for example `claude`, `code`, `cursor`, `codex`, `copilot`, `opencode`, `pi`, `hermes`, `agy`, `antigravity-ide`, `kiro-cli`, `devin`, `droid`, `openclaw`, `qwen`, `kilo`) or its config folder exists. Visual Studio only counts by its program, and only shows up on Windows. goose only counts by its config folder or desktop app, because a database migration tool has the same `goose` command.

**Settings → Apps** shows what was found and where each app keeps its MCP configuration. You can still install into an app Kumi didn't detect; it creates the config file.

## Servers you already have

Kumi reads the config files of every supported app, so servers you set up by hand show up in **Installed** right away, marked *added manually*. Kumi won't change or remove them without asking. See [Manage installed servers](./installed).

## Next

- [Discover servers →](./discover)
- [Find and install skills →](./skills)
