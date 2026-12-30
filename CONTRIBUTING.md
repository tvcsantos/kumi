# Contributing

Thanks for helping improve Kumi. Please read our [Code of Conduct](./CODE_OF_CONDUCT.md) before participating. To report a conduct concern privately, follow the [reporting instructions](./CODE_OF_CONDUCT.md#reporting-an-issue).

## Report a bug

Search [existing issues](https://github.com/tvcsantos/kumi/issues) first. If you find a match, add any new details there. Otherwise, open an issue with the following information.

- The Kumi version, affected AI app and installation scope (global or project), operating system and relevant tools or runtime versions
- The smallest set of steps or sample input that reproduces the problem
- What you expected and what happened instead
- Relevant logs or screenshots with credentials and personal information removed

## Suggest a feature

Describe the task you're trying to complete, how you handle it today and where that approach falls short. A concrete example of the proposed behavior helps others evaluate the idea.

For changes that affect existing users or public interfaces, discuss the approach in an issue before starting work. Small fixes and documentation edits can go straight to a pull request.

## Add support for an app

Follow [Adding an app](docs/contributing/adding-an-app.md). Use `npm run dev:temp` to try configuration changes in an isolated environment.

## Submit a pull request

1. Fork the repository if you need write access. Clone your fork and create a branch from the default branch.
2. Follow the [development instructions](./README.md#development) to set up your environment.
3. Keep the change focused. Update documentation and add or adjust tests when behavior changes.
4. Run the same checks as CI with `npm run typecheck`, `npm test` and `npm run build`. For documentation edits, preview the rendered Markdown and check the links.
5. Open a pull request explaining the problem, your solution and how you verified it. Link related issues and mention any checks you couldn't run.

If a reviewer asks for changes, push updates to the same branch and explain how to verify the revised behavior.
