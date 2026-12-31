# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

<!-- Next Version Placeholder -->

## [0.15.0](https://github.com/tvcsantos/kumi/compare/v0.14.0...v0.15.0) - 2026-12-31

### ✨ Features

* Support Codex's own skills folder ([2861f5c](https://github.com/tvcsantos/kumi/commit/2861f5c7c3311b9b376ed4b79aa47af55af90822))

## [0.14.0](https://github.com/tvcsantos/kumi/compare/v0.13.0...v0.14.0) - 2026-12-30

### ✨ Features

* Add npm run dev:temp, and polish the Development page ([1cb3bc5](https://github.com/tvcsantos/kumi/commit/1cb3bc5cd284e5659d56950af1528b3b1efc2575))
* Add project scope for GitHub Copilot CLI ([3b57c66](https://github.com/tvcsantos/kumi/commit/3b57c669e9d9000a0f0fa3aaa3ed77068b5f9c3c))
* Add skills to apps installed later ([85cbb76](https://github.com/tvcsantos/kumi/commit/85cbb76c0e6b7900e51d31dd775be4fffabe0d9f))
* Add support for Devin ([96a0d92](https://github.com/tvcsantos/kumi/commit/96a0d9289240ba351721a21457def0bd55e6bd21))
* Add support for Factory Droid ([6a99013](https://github.com/tvcsantos/kumi/commit/6a990132c0007968aa8a38dd1875fb305c5fe12e))
* Add support for goose ([39fad5c](https://github.com/tvcsantos/kumi/commit/39fad5c5502fe4e320ee0573045b00c86822f38e))
* Add support for Kilo Code ([3c9fcc0](https://github.com/tvcsantos/kumi/commit/3c9fcc08aa0ff8ff0aa0b99c0ad63314883e53f8))
* Add support for Kiro ([e98b9cb](https://github.com/tvcsantos/kumi/commit/e98b9cb76070041b1ecf56fb1343e81eb17c9db0))
* Add support for OpenClaw ([ecc369e](https://github.com/tvcsantos/kumi/commit/ecc369ee4f4b7f50766fbe619173c60d89f876f2))
* Add support for Qwen Code ([c090445](https://github.com/tvcsantos/kumi/commit/c0904456ac3538f6960604456aca9b62acf01d4c))
* Add support for Visual Studio ([4b1f4b5](https://github.com/tvcsantos/kumi/commit/4b1f4b5d6416daf442ecb4728460c9a101af1744))
* Discover, install and remove Agent Skills ([b90d5cd](https://github.com/tvcsantos/kumi/commit/b90d5cdaa37b41d2c6f62bf5d679b765639dd345))
* Include skills in the welcome screen ([bbe4c0e](https://github.com/tvcsantos/kumi/commit/bbe4c0ed7a591535965921ca05ab4827ce710cbe))
* Keep the install wizards still while choosing apps ([f566b4a](https://github.com/tvcsantos/kumi/commit/f566b4a588763da9ecf2c2e76489ea6fd01d34e5))
* Mark Devin on the global servers it imports ([f00ab4c](https://github.com/tvcsantos/kumi/commit/f00ab4c0e3e18eed26ed32cfea5965660782587c))
* Mention skills on the About page ([0f24b3c](https://github.com/tvcsantos/kumi/commit/0f24b3cf17da7b5d1e0daf419bbb1d062f620124))
* Only list apps on this computer when confirming a skill ([a0e2afb](https://github.com/tvcsantos/kumi/commit/a0e2afbf0bda0d115a8ff9c0beaea0fda1621035))
* Read skills from any Git repository and local folders ([2fb4658](https://github.com/tvcsantos/kumi/commit/2fb465811d60e06c1c94044104e2028d7c16dc41))
* Simplify the private networks settings ([4e44cba](https://github.com/tvcsantos/kumi/commit/4e44cba5bdf947594194921a47050809097efc5b))
* Update, restore and change the apps of installed skills ([6c2d720](https://github.com/tvcsantos/kumi/commit/6c2d720e75063f04236ed6ffb73f5aa973b3fba8))

### 🐛 Bug Fixes

* Ask for more characters when a registry rejects a short search ([7721c53](https://github.com/tvcsantos/kumi/commit/7721c53d80c947e69657431c088bf879d180c562))
* Detect Grok Build when only the grok CLI is installed ([bdb88a3](https://github.com/tvcsantos/kumi/commit/bdb88a37c7552cc1d7c8640d79073fc61967dad9))
* Keep up with skills that change in a project ([8025a15](https://github.com/tvcsantos/kumi/commit/8025a155d5957ee0725f78ae4c45371f50063074))
* Leave kumi@rc installs to Homebrew ([708836b](https://github.com/tvcsantos/kumi/commit/708836b2329c9ab4d560f65c3804e2fe98f1e109))
* Name the two backup sections after what they hold ([cb74fe3](https://github.com/tvcsantos/kumi/commit/cb74fe30282cb787f2e75a83410f6601fad4dd42))
* Read XDG_STATE_HOME from the login shell ([2a2eef4](https://github.com/tvcsantos/kumi/commit/2a2eef4c1fcd8d52c70d5d0784e143c1b711a4d5))
* Remove the empty folders of a skill on Windows ([0c50c68](https://github.com/tvcsantos/kumi/commit/0c50c68dfc43760b6118a58651eb0e97de190376))
* Save Claude servers where Claude Desktop and Claude Code look for them ([e47746c](https://github.com/tvcsantos/kumi/commit/e47746c5aa73146ba75e7c0f3f61f4582de58575))
* Shorten the Project folders text on the Installed page ([94cddab](https://github.com/tvcsantos/kumi/commit/94cddabe69eff0b7599495a449f1af25bbae5f89))
* Suggest mattpocock/skills instead of openai/skills ([606db5e](https://github.com/tvcsantos/kumi/commit/606db5e79ac3f00e6baeb94977faf8d10bd218d0))
* Update release candidates to the stable release ([7a8833b](https://github.com/tvcsantos/kumi/commit/7a8833bf81374f123d6558317d8a1fc27f9c4c91))
* Use the files VS Code, Codex, OpenCode and Copilot CLI read today ([bf7d483](https://github.com/tvcsantos/kumi/commit/bf7d48383ac11022685e9b79b29507afe82958cd))
* Update dependencies with known vulnerabilities ([6aa2c86](https://github.com/tvcsantos/kumi/commit/6aa2c86abf4c68ca9e520ea393cbbd236580cf37)) (deps)

### 📝 Documentation

* Add a Changelog page built from CHANGELOG.md ([9dad28a](https://github.com/tvcsantos/kumi/commit/9dad28a8b7be5e5d13803204d1a676ae3aa4d501))
* Describe Kumi as a marketplace for MCP servers and skills ([a186a7c](https://github.com/tvcsantos/kumi/commit/a186a7c8db4d5b3a199f7b088030cbddd6ae541c))
* Keep one plan and one task list ([4ae70bb](https://github.com/tvcsantos/kumi/commit/4ae70bba88d6eebe5dde84780f9018ace7ee647a))
* Note that the install preview can show other servers' secrets ([08761a5](https://github.com/tvcsantos/kumi/commit/08761a5675459d41a96c05795f5904437a766eae))
* Polish the Adding an app page and add the missing variable step ([5244704](https://github.com/tvcsantos/kumi/commit/524470434f45a294173fe3c14cd6741a56a34aca))
* Polish the Architecture page and draw it with Mermaid ([6ec42cc](https://github.com/tvcsantos/kumi/commit/6ec42cc332ea98807c5437db041f5a6f9c2927d3))
* Polish the Custom servers page ([25210bc](https://github.com/tvcsantos/kumi/commit/25210bca68dab22b472035b48f93bf6e1ea7836b))
* Polish the Data directory page and correct what it lists ([42d205e](https://github.com/tvcsantos/kumi/commit/42d205e2c9f426a773f1dce9632bd2199e45cd38))
* Polish the Discover servers page ([7ce7e29](https://github.com/tvcsantos/kumi/commit/7ce7e29e7042cfa78e1e939502cf4e1c969cd7e1))
* Polish the Environment variables page and fix the throwaway home command ([daf555a](https://github.com/tvcsantos/kumi/commit/daf555a9e7e0b5d9d798a20159d4511ff7296b68))
* Polish the First run page ([687974b](https://github.com/tvcsantos/kumi/commit/687974b835f361b9f78fb858b1a32ae672e8b737))
* Polish the How Kumi edits configs page ([2581954](https://github.com/tvcsantos/kumi/commit/2581954707c11f8cb324d545d110b0567c35076f))
* Polish the Install a server page ([71683f6](https://github.com/tvcsantos/kumi/commit/71683f69975b2f020aa79534079c2f38f2ac04c1))
* Polish the install page and offer release candidate downloads ([f3c7707](https://github.com/tvcsantos/kumi/commit/f3c77079d332d90c0a2987344378cf890e15d0ba))
* Polish the Manage installed servers page ([b1efb09](https://github.com/tvcsantos/kumi/commit/b1efb09dc131993d917c10dc76cd5f3e83cc27bc))
* Polish the MCP registries page ([221c530](https://github.com/tvcsantos/kumi/commit/221c53083d0bb556fadd00513ba62b94d0a204db))
* Polish the Registry file format page ([8f70a7d](https://github.com/tvcsantos/kumi/commit/8f70a7d99571fa8052891df8dcc188bab3e115ad))
* Polish the Releasing page and name the token it needs ([e279de1](https://github.com/tvcsantos/kumi/commit/e279de16649baf834e599a8fec71557d5b4c8ee0))
* Polish the Secrets page ([9435a8f](https://github.com/tvcsantos/kumi/commit/9435a8feee1dd12fad554ecec4138c44de51c717))
* Polish the Security page and link the private report form ([aa6ab9b](https://github.com/tvcsantos/kumi/commit/aa6ab9b90b93455e1fd8fb38380aaa266d79ba23))
* Polish the Skills page ([9bf6955](https://github.com/tvcsantos/kumi/commit/9bf6955f8da779be30f32f0bbd8b052bbfe57c60))
* Polish the Supported apps reference ([41abb51](https://github.com/tvcsantos/kumi/commit/41abb51761208399f840198216f2e8fb74102e41))
* Polish the Test a connection page ([31e7635](https://github.com/tvcsantos/kumi/commit/31e76358fd0a041242aaa7e017527d6b3a362c66))
* Polish the Troubleshooting page ([8455e59](https://github.com/tvcsantos/kumi/commit/8455e59ea77c3ee18a278046a26643192a58609a))
* Polish What is Kumi and list all the apps ([cba0763](https://github.com/tvcsantos/kumi/commit/cba076342d8f291556ec48b6d365d9aaed45d154))
* Refresh Kumi README and add community guidelines ([2be1e2d](https://github.com/tvcsantos/kumi/commit/2be1e2dccfdcf04ee385a235509c55fbe0f2c885))
* Tighten the home page ([a5b36c4](https://github.com/tvcsantos/kumi/commit/a5b36c4766a4ea7598165f93c2a9c5244bb0df74))

### 🔁 CI

* Keep the draft's tag when adding update levels ([2586b09](https://github.com/tvcsantos/kumi/commit/2586b092fe6b2b11e63a6c1e34550101d6cf574e))
* Update the kumi@rc Homebrew cask too ([4dcd16a](https://github.com/tvcsantos/kumi/commit/4dcd16a48a8c4f2a163e7bf73fb75cecc4e9c9a1))

## [0.14.0-rc.5](https://github.com/tvcsantos/kumi/compare/v0.14.0-rc.4...v0.14.0-rc.5) - 2026-12-28

### ✨ Features

* Add npm run dev:temp, and polish the Development page ([1cb3bc5](https://github.com/tvcsantos/kumi/commit/1cb3bc5cd284e5659d56950af1528b3b1efc2575))

### 🐛 Bug Fixes

* Ask for more characters when a registry rejects a short search ([7721c53](https://github.com/tvcsantos/kumi/commit/7721c53d80c947e69657431c088bf879d180c562))
* Name the two backup sections after what they hold ([cb74fe3](https://github.com/tvcsantos/kumi/commit/cb74fe30282cb787f2e75a83410f6601fad4dd42))
* Read XDG_STATE_HOME from the login shell ([2a2eef4](https://github.com/tvcsantos/kumi/commit/2a2eef4c1fcd8d52c70d5d0784e143c1b711a4d5))

### 📝 Documentation

* Polish the Adding an app page and add the missing variable step ([5244704](https://github.com/tvcsantos/kumi/commit/524470434f45a294173fe3c14cd6741a56a34aca))
* Polish the Architecture page and draw it with Mermaid ([6ec42cc](https://github.com/tvcsantos/kumi/commit/6ec42cc332ea98807c5437db041f5a6f9c2927d3))
* Polish the Custom servers page ([25210bc](https://github.com/tvcsantos/kumi/commit/25210bca68dab22b472035b48f93bf6e1ea7836b))
* Polish the Data directory page and correct what it lists ([42d205e](https://github.com/tvcsantos/kumi/commit/42d205e2c9f426a773f1dce9632bd2199e45cd38))
* Polish the Discover servers page ([7ce7e29](https://github.com/tvcsantos/kumi/commit/7ce7e29e7042cfa78e1e939502cf4e1c969cd7e1))
* Polish the Environment variables page and fix the throwaway home command ([daf555a](https://github.com/tvcsantos/kumi/commit/daf555a9e7e0b5d9d798a20159d4511ff7296b68))
* Polish the First run page ([687974b](https://github.com/tvcsantos/kumi/commit/687974b835f361b9f78fb858b1a32ae672e8b737))
* Polish the How Kumi edits configs page ([2581954](https://github.com/tvcsantos/kumi/commit/2581954707c11f8cb324d545d110b0567c35076f))
* Polish the Install a server page ([71683f6](https://github.com/tvcsantos/kumi/commit/71683f69975b2f020aa79534079c2f38f2ac04c1))
* Polish the install page and offer release candidate downloads ([f3c7707](https://github.com/tvcsantos/kumi/commit/f3c77079d332d90c0a2987344378cf890e15d0ba))
* Polish the Manage installed servers page ([b1efb09](https://github.com/tvcsantos/kumi/commit/b1efb09dc131993d917c10dc76cd5f3e83cc27bc))
* Polish the MCP registries page ([221c530](https://github.com/tvcsantos/kumi/commit/221c53083d0bb556fadd00513ba62b94d0a204db))
* Polish the Registry file format page ([8f70a7d](https://github.com/tvcsantos/kumi/commit/8f70a7d99571fa8052891df8dcc188bab3e115ad))
* Polish the Releasing page and name the token it needs ([e279de1](https://github.com/tvcsantos/kumi/commit/e279de16649baf834e599a8fec71557d5b4c8ee0))
* Polish the Secrets page ([9435a8f](https://github.com/tvcsantos/kumi/commit/9435a8feee1dd12fad554ecec4138c44de51c717))
* Polish the Security page and link the private report form ([aa6ab9b](https://github.com/tvcsantos/kumi/commit/aa6ab9b90b93455e1fd8fb38380aaa266d79ba23))
* Polish the Skills page ([9bf6955](https://github.com/tvcsantos/kumi/commit/9bf6955f8da779be30f32f0bbd8b052bbfe57c60))
* Polish the Supported apps reference ([41abb51](https://github.com/tvcsantos/kumi/commit/41abb51761208399f840198216f2e8fb74102e41))
* Polish the Test a connection page ([31e7635](https://github.com/tvcsantos/kumi/commit/31e76358fd0a041242aaa7e017527d6b3a362c66))
* Polish the Troubleshooting page ([8455e59](https://github.com/tvcsantos/kumi/commit/8455e59ea77c3ee18a278046a26643192a58609a))
* Polish What is Kumi and list all the apps ([cba0763](https://github.com/tvcsantos/kumi/commit/cba076342d8f291556ec48b6d365d9aaed45d154))
* Tighten the home page ([a5b36c4](https://github.com/tvcsantos/kumi/commit/a5b36c4766a4ea7598165f93c2a9c5244bb0df74))

## [0.14.0-rc.4](https://github.com/tvcsantos/kumi/compare/v0.14.0-rc.3...v0.14.0-rc.4) - 2026-12-27

### ✨ Features

* Add project scope for GitHub Copilot CLI ([3b57c66](https://github.com/tvcsantos/kumi/commit/3b57c669e9d9000a0f0fa3aaa3ed77068b5f9c3c))
* Add support for Devin ([96a0d92](https://github.com/tvcsantos/kumi/commit/96a0d9289240ba351721a21457def0bd55e6bd21))
* Add support for Factory Droid ([6a99013](https://github.com/tvcsantos/kumi/commit/6a990132c0007968aa8a38dd1875fb305c5fe12e))
* Add support for goose ([39fad5c](https://github.com/tvcsantos/kumi/commit/39fad5c5502fe4e320ee0573045b00c86822f38e))
* Add support for Kilo Code ([3c9fcc0](https://github.com/tvcsantos/kumi/commit/3c9fcc08aa0ff8ff0aa0b99c0ad63314883e53f8))
* Add support for Kiro ([e98b9cb](https://github.com/tvcsantos/kumi/commit/e98b9cb76070041b1ecf56fb1343e81eb17c9db0))
* Add support for OpenClaw ([ecc369e](https://github.com/tvcsantos/kumi/commit/ecc369ee4f4b7f50766fbe619173c60d89f876f2))
* Add support for Qwen Code ([c090445](https://github.com/tvcsantos/kumi/commit/c0904456ac3538f6960604456aca9b62acf01d4c))
* Add support for Visual Studio ([4b1f4b5](https://github.com/tvcsantos/kumi/commit/4b1f4b5d6416daf442ecb4728460c9a101af1744))
* Mark Devin on the global servers it imports ([f00ab4c](https://github.com/tvcsantos/kumi/commit/f00ab4c0e3e18eed26ed32cfea5965660782587c))

### 🐛 Bug Fixes

* Detect Grok Build when only the grok CLI is installed ([bdb88a3](https://github.com/tvcsantos/kumi/commit/bdb88a37c7552cc1d7c8640d79073fc61967dad9))
* Save Claude servers where Claude Desktop and Claude Code look for them ([e47746c](https://github.com/tvcsantos/kumi/commit/e47746c5aa73146ba75e7c0f3f61f4582de58575))
* Shorten the Project folders text on the Installed page ([94cddab](https://github.com/tvcsantos/kumi/commit/94cddabe69eff0b7599495a449f1af25bbae5f89))
* Use the files VS Code, Codex, OpenCode and Copilot CLI read today ([bf7d483](https://github.com/tvcsantos/kumi/commit/bf7d48383ac11022685e9b79b29507afe82958cd))

### 📝 Documentation

* Keep one plan and one task list ([4ae70bb](https://github.com/tvcsantos/kumi/commit/4ae70bba88d6eebe5dde84780f9018ace7ee647a))
* Note that the install preview can show other servers' secrets ([08761a5](https://github.com/tvcsantos/kumi/commit/08761a5675459d41a96c05795f5904437a766eae))

## [0.14.0-rc.3](https://github.com/tvcsantos/kumi/compare/v0.14.0-rc.2...v0.14.0-rc.3) - 2026-12-27

### 🐛 Bug Fixes

* Suggest mattpocock/skills instead of openai/skills ([606db5e](https://github.com/tvcsantos/kumi/commit/606db5e79ac3f00e6baeb94977faf8d10bd218d0))

## [0.14.0-rc.2](https://github.com/tvcsantos/kumi/compare/v0.14.0-rc.1...v0.14.0-rc.2) - 2026-12-27

### 🐛 Bug Fixes

* Leave kumi@rc installs to Homebrew ([708836b](https://github.com/tvcsantos/kumi/commit/708836b2329c9ab4d560f65c3804e2fe98f1e109))

### 🔁 CI

* Update the kumi@rc Homebrew cask too ([4dcd16a](https://github.com/tvcsantos/kumi/commit/4dcd16a48a8c4f2a163e7bf73fb75cecc4e9c9a1))

## [0.14.0-rc.1](https://github.com/tvcsantos/kumi/compare/v0.14.0-rc.0...v0.14.0-rc.1) - 2026-12-27

### 🐛 Bug Fixes

* Update release candidates to the stable release ([7a8833b](https://github.com/tvcsantos/kumi/commit/7a8833bf81374f123d6558317d8a1fc27f9c4c91))

## [0.14.0-rc.0](https://github.com/tvcsantos/kumi/compare/v0.13.0...v0.14.0-rc.0) - 2026-12-27

### ✨ Features

* Add skills to apps installed later ([85cbb76](https://github.com/tvcsantos/kumi/commit/85cbb76c0e6b7900e51d31dd775be4fffabe0d9f))
* Discover, install and remove Agent Skills ([b90d5cd](https://github.com/tvcsantos/kumi/commit/b90d5cdaa37b41d2c6f62bf5d679b765639dd345))
* Include skills in the welcome screen ([bbe4c0e](https://github.com/tvcsantos/kumi/commit/bbe4c0ed7a591535965921ca05ab4827ce710cbe))
* Keep the install wizards still while choosing apps ([f566b4a](https://github.com/tvcsantos/kumi/commit/f566b4a588763da9ecf2c2e76489ea6fd01d34e5))
* Mention skills on the About page ([0f24b3c](https://github.com/tvcsantos/kumi/commit/0f24b3cf17da7b5d1e0daf419bbb1d062f620124))
* Only list apps on this computer when confirming a skill ([a0e2afb](https://github.com/tvcsantos/kumi/commit/a0e2afbf0bda0d115a8ff9c0beaea0fda1621035))
* Read skills from any Git repository and local folders ([2fb4658](https://github.com/tvcsantos/kumi/commit/2fb465811d60e06c1c94044104e2028d7c16dc41))
* Simplify the private networks settings ([4e44cba](https://github.com/tvcsantos/kumi/commit/4e44cba5bdf947594194921a47050809097efc5b))
* Update, restore and change the apps of installed skills ([6c2d720](https://github.com/tvcsantos/kumi/commit/6c2d720e75063f04236ed6ffb73f5aa973b3fba8))

### 🐛 Bug Fixes

* Keep up with skills that change in a project ([8025a15](https://github.com/tvcsantos/kumi/commit/8025a155d5957ee0725f78ae4c45371f50063074))
* Remove the empty folders of a skill on Windows ([0c50c68](https://github.com/tvcsantos/kumi/commit/0c50c68dfc43760b6118a58651eb0e97de190376))
* Update dependencies with known vulnerabilities ([6aa2c86](https://github.com/tvcsantos/kumi/commit/6aa2c86abf4c68ca9e520ea393cbbd236580cf37)) (deps)

### 📝 Documentation

* Describe Kumi as a marketplace for MCP servers and skills ([a186a7c](https://github.com/tvcsantos/kumi/commit/a186a7c8db4d5b3a199f7b088030cbddd6ae541c))

### 🔁 CI

* Keep the draft's tag when adding update levels ([2586b09](https://github.com/tvcsantos/kumi/commit/2586b092fe6b2b11e63a6c1e34550101d6cf574e))

## [0.13.0](https://github.com/tvcsantos/kumi/compare/v0.12.0...v0.13.0) - 2026-12-16

### ✨ Features

* Install macOS updates with an administrator's password ([0e7f735](https://github.com/tvcsantos/kumi/commit/0e7f735c5da278ecc59a52cf5f24c184cefd354c))

### 📝 Documentation

* Update the install wizard screenshots ([abbbe7d](https://github.com/tvcsantos/kumi/commit/abbbe7dbbf720d49c2e2f48411c2ef077cb97bcd))

## [0.12.0](https://github.com/tvcsantos/kumi/compare/v0.11.1...v0.12.0) - 2026-12-16

### ✨ Features

* Make testing the connection a step of the install wizard ([24f2954](https://github.com/tvcsantos/kumi/commit/24f2954b024edbccc6a251c9e181beef9ad6c0fa))

### 📝 Documentation

* Improve install documentation ([eeba2cd](https://github.com/tvcsantos/kumi/commit/eeba2cd231451e3639af268d417b37f55b21d8fa))

## [0.11.1](https://github.com/tvcsantos/kumi/compare/v0.11.0...v0.11.1) - 2026-12-04

### 🐛 Bug Fixes

* Let scripts/homebrew-cask.mjs be imported without a script path ([39523a6](https://github.com/tvcsantos/kumi/commit/39523a6020e2e5d359f2be7acf7284eeee4ed898)) (ci)

### 🔁 CI

* Update the Homebrew cask after each stable release ([108856b](https://github.com/tvcsantos/kumi/commit/108856b936f3c0ffdc62c2714b895b3ab19f638b))

### 📦 Chores

* Restore the 0.11.0 version and changelog ([1a8b7c0](https://github.com/tvcsantos/kumi/commit/1a8b7c0ef794f1185b4131354f22ecadba7ee7b8))

## [0.11.0](https://github.com/tvcsantos/kumi/compare/v0.10.1...v0.11.0) - 2026-12-03

### ✨ Features

* Rename Cursor to Grok Build (Cursor) ([642fa46](https://github.com/tvcsantos/kumi/commit/642fa46aeb2337a4ed32f7f59e2f1a9a100b561d))

### 📝 Documentation

* Add the changelog for every release before 0.10.1 ([1e46120](https://github.com/tvcsantos/kumi/commit/1e461209ec157f4ad712aa4b42f6e78dbaf66940))

## [0.10.1](https://github.com/tvcsantos/kumi/compare/v0.10.0...v0.10.1) - 2026-12-02

### 📝 Documentation

* Describe the Versu release flow ([582b45e](https://github.com/tvcsantos/kumi/commit/582b45e36ebe4422cfb8d273f6300005681795c0))

### 🤖 Build

* Drop the Versu config ([59ecfca](https://github.com/tvcsantos/kumi/commit/59ecfca404f9774ba9b049cbd234b57c0f10e696))

### 🔁 CI

* Release with Versu ([3dcf677](https://github.com/tvcsantos/kumi/commit/3dcf677ada26f26ddd091a07b94f0c3eece43285))

## [0.10.0](https://github.com/tvcsantos/kumi/compare/v0.9.0...v0.10.0) - 2026-12-02

### ✨ Features

* Add support for antigravity ([a445d7a](https://github.com/tvcsantos/kumi/commit/a445d7a163e73b10422d1e676f084c254fa3ee39))

### 🐛 Bug Fixes

* Write through symlinks instead of replacing them ([b307384](https://github.com/tvcsantos/kumi/commit/b307384d00fe25cc234150f8b9505453cb32f97b))

### 📝 Documentation

* Move cline out of the roadmap ([3a68dd9](https://github.com/tvcsantos/kumi/commit/3a68dd92dadd5809d960ea8ac89bdeed2326af60))

## [0.9.0](https://github.com/tvcsantos/kumi/compare/v0.8.0...v0.9.0) - 2026-11-28

### ✨ Features

* Add support for hermes ([cd00b2e](https://github.com/tvcsantos/kumi/commit/cd00b2ec322d4001ce3f25e54cea76484e5aaa5c))

## [0.8.0](https://github.com/tvcsantos/kumi/compare/v0.7.0...v0.8.0) - 2026-11-28

### ✨ Features

* Add support for mcpb ([5f3421b](https://github.com/tvcsantos/kumi/commit/5f3421bda44febdaca8741237e046625926e0939))

### ✅ Testing

* Skip executable-bit check on Windows ([fd8851c](https://github.com/tvcsantos/kumi/commit/fd8851c3ee03ee41530e118ca2c7d567528e9681))

## [0.7.0](https://github.com/tvcsantos/kumi/compare/v0.6.0...v0.7.0) - 2026-11-27

### ✨ Features

* Improve runtimes feedback ([adb2896](https://github.com/tvcsantos/kumi/commit/adb289653479aac2bbd3767f0b7dfa5ba8616f73))

## [0.6.0](https://github.com/tvcsantos/kumi/compare/v0.5.0...v0.6.0) - 2026-11-27

### ✨ Features

* Add support for cline ([74f186a](https://github.com/tvcsantos/kumi/commit/74f186a2458a15d472f6f91e817d42ecbf7ee4e5))

## [0.5.0](https://github.com/tvcsantos/kumi/compare/v0.4.0...v0.5.0) - 2026-11-27

### ✨ Features

* Add support for private registries ([aef22f2](https://github.com/tvcsantos/kumi/commit/aef22f2a995edce9514ed83f0106d877ea382d25))

## [0.4.0](https://github.com/tvcsantos/kumi/compare/v0.3.1...v0.4.0) - 2026-11-23

### ✨ Features

* Add force update support ([f4e2680](https://github.com/tvcsantos/kumi/commit/f4e26807764ffdc1cbf91149b5cc222ca321710a))

### 📦 Chores

* Improve release script ([889bc23](https://github.com/tvcsantos/kumi/commit/889bc2368f4d2b1829ac780fe6e7812906d65c99))

## [0.3.1](https://github.com/tvcsantos/kumi/compare/v0.3.0...v0.3.1) - 2026-11-22

### 🐛 Bug Fixes

* Fix interface issues ([54702df](https://github.com/tvcsantos/kumi/commit/54702dfbd618356004c3d54247da40d4f8b63984))

## [0.3.0](https://github.com/tvcsantos/kumi/compare/v0.2.0...v0.3.0) - 2026-11-22

### ✨ Features

* Add support for private networks ([9a653a5](https://github.com/tvcsantos/kumi/commit/9a653a5e9e9da7755192e220fb37a078883a2b47))

## [0.2.0](https://github.com/tvcsantos/kumi/compare/v0.1.14...v0.2.0) - 2026-11-22

### ✨ Features

* Add support for CIMD ([3d864b2](https://github.com/tvcsantos/kumi/commit/3d864b2a81fc8ec48643730f57ed2e715c9dc2f5))
* Expose client-metadata on docs ([8f391e0](https://github.com/tvcsantos/kumi/commit/8f391e0748c61b47a49688be1a9a0991831465d1))

### 📝 Documentation

* Update plan ([ef31f62](https://github.com/tvcsantos/kumi/commit/ef31f629a7b8d183fb2fe7187e06c5be0ed49ad6))

## [0.1.14](https://github.com/tvcsantos/kumi/compare/v0.1.13...v0.1.14) - 2026-11-22

### 🐛 Bug Fixes

* Improve test connection ([270dce4](https://github.com/tvcsantos/kumi/commit/270dce441fd8bea306d45d82a275d6f5ad8f6eb7))

## [0.1.13](https://github.com/tvcsantos/kumi/compare/v0.1.12...v0.1.13) - 2026-11-21

### ✨ Features

* Add log to app ([dcac021](https://github.com/tvcsantos/kumi/commit/dcac0219feaf4e01ba7fb69671ddda8e6f1e472a))

## [0.1.12](https://github.com/tvcsantos/kumi/compare/v0.1.11...v0.1.12) - 2026-11-17

### ✨ Features

* Take into account local machine certificates ([655b832](https://github.com/tvcsantos/kumi/commit/655b832edd813d23e360c0012e2f9f7d8045e068))

## [0.1.11](https://github.com/tvcsantos/kumi/compare/v0.1.10...v0.1.11) - 2026-11-17

### ✨ Features

* Add registry refresh option ([4c43740](https://github.com/tvcsantos/kumi/commit/4c43740165ac0c6cd8d76145a69e027c2a8d402a))

## [0.1.10](https://github.com/tvcsantos/kumi/compare/v0.1.9...v0.1.10) - 2026-11-16

### ✨ Features

* Add zed support ([bdc9345](https://github.com/tvcsantos/kumi/commit/bdc93450b30f1e7f279ff770ea144592a7458890))

## [0.1.9](https://github.com/tvcsantos/kumi/compare/v0.1.8...v0.1.9) - 2026-11-16

### ✨ Features

* Add support for JetBrains Air in IDEs ([9310417](https://github.com/tvcsantos/kumi/commit/9310417d7bcb9353f89ced97f3a74b807859887f))

## [0.1.8](https://github.com/tvcsantos/kumi/compare/v0.1.7...v0.1.8) - 2026-11-16

### ✨ Features

* Add support for Junie ([eaa795d](https://github.com/tvcsantos/kumi/commit/eaa795dd0d3dfdd0bf012d11265eb87253d26c1d))

## [0.1.7](https://github.com/tvcsantos/kumi/compare/v0.1.6...v0.1.7) - 2026-11-13

### ✨ Features

* Improve header placeholders ([7f3e6ba](https://github.com/tvcsantos/kumi/commit/7f3e6ba98b9910fc33abb37b9eb0f150e731f147))

## [0.1.6](https://github.com/tvcsantos/kumi/compare/v0.1.5...v0.1.6) - 2026-11-12

### ✨ Features

* Add auto-updater for application ([a46f840](https://github.com/tvcsantos/kumi/commit/a46f8406f47c19ad9222d5bc081834d69210f6c9))

## [0.1.5](https://github.com/tvcsantos/kumi/compare/v0.1.4...v0.1.5) - 2026-11-12

### ✨ Features

* Check and notify app updates ([be7aad6](https://github.com/tvcsantos/kumi/commit/be7aad6a01051b28c7158b890d4ad80ddf4bd9f1))

## [0.1.4](https://github.com/tvcsantos/kumi/compare/v0.1.3...v0.1.4) - 2026-11-12

### ✨ Features

* Quit app on close all ([861df90](https://github.com/tvcsantos/kumi/commit/861df901171cc7b1a44b17679d77da5a614d46e1))

### 📝 Documentation

* Update documentation with brew cask ([6984091](https://github.com/tvcsantos/kumi/commit/6984091566506c2a6899027b1f95feba9a59dba6))

## [0.1.3](https://github.com/tvcsantos/kumi/compare/v0.1.2...v0.1.3) - 2026-11-12

### ✨ Features

* Default registry off when custom registry added ([27f9cdb](https://github.com/tvcsantos/kumi/commit/27f9cdbf54057d60a8f4a1f0159bb09794181606))

## [0.1.2](https://github.com/tvcsantos/kumi/compare/v0.1.1...v0.1.2) - 2026-11-12

### 🐛 Bug Fixes

* Fix oauth test connection ([ae111c2](https://github.com/tvcsantos/kumi/commit/ae111c2d3efdb805c5b94511e6951a61492caf22))

### 📝 Documentation

* Add download buttons ([cc91dac](https://github.com/tvcsantos/kumi/commit/cc91dac68143cb6d576f298ff9098970d68c3076))
* Add vitepress documentation ([462ffd2](https://github.com/tvcsantos/kumi/commit/462ffd2e8014e6419fdded71c204f04ce7c6fc99))

## [0.1.1](https://github.com/tvcsantos/kumi/compare/v0.1.0...v0.1.1) - 2026-11-11

### 🔁 CI

* Add missing ad-hoc signing ([ba91d52](https://github.com/tvcsantos/kumi/commit/ba91d52e718fceac2ca761e109ed658c5ce11388))

## [0.1.0](https://github.com/tvcsantos/kumi/releases/tag/v0.1.0) - 2026-11-11

### ✨ Features

* Add support for multiple registries ([2b62d0c](https://github.com/tvcsantos/kumi/commit/2b62d0c46d4f892da6c9650dc8d7dfc43d960e65))
* Add support for OpenCode and Pi ([526ed95](https://github.com/tvcsantos/kumi/commit/526ed9540720d4eca31f6323da93d0ff54350e9d))
* Implement initial feature set ([658bfce](https://github.com/tvcsantos/kumi/commit/658bfceed9c877fbd2ae138fca65a672ed648f64))
* Improve registries and about ([a39b4eb](https://github.com/tvcsantos/kumi/commit/a39b4ebba9f48224c96b660594fdbf60bfa022a3))

### 🐛 Bug Fixes

* Fix windows tests ([d8ac396](https://github.com/tvcsantos/kumi/commit/d8ac396fed8656dec239f266892989685afcc747))

### 📝 Documentation

* Add LICENSE ([ce7aa7d](https://github.com/tvcsantos/kumi/commit/ce7aa7deea57e24b7af22c39c12e92f4b55601f2))
* Add showcase ([4313671](https://github.com/tvcsantos/kumi/commit/4313671c1f7d756100c0c05ad62ea9485a673b32))
* Add showcase screenshots ([f95c8c2](https://github.com/tvcsantos/kumi/commit/f95c8c2ca52bf97b5da44f10423dacbe0f1712e7))
* Update screenshots ([b0772dd](https://github.com/tvcsantos/kumi/commit/b0772ddb786c07f8876e7ff1431e53601984a151))

### 🔁 CI

* Add release pipeline ([0393b59](https://github.com/tvcsantos/kumi/commit/0393b595bdce31352725a10486b83f1934f06de5))

### 📦 Chores

* Fix keychain and update docs ([4943154](https://github.com/tvcsantos/kumi/commit/4943154e1094be9a24cd4d8077c918e31e20ce50))

---
*Generated by versu*
