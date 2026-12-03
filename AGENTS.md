# AGENTS.md

This file is for AI coding agents. Pick the section that fits your task.

## You add Sealpixel to another project

Use the published npm packages. Do not copy code from this repository.

1. Read <https://docs.sealpixel.dev/llms.txt>. It lists the facts an
   integration needs and links every guide, concept, render and plugin page.
2. Read the pages for your task. Each guide, concept, render, plugin and API
   page is available as Markdown. Remove a `#fragment` from the URL, then add
   `.md`, or `index.md` if the URL ends in `/`.
3. Read <https://docs.sealpixel.dev/guide/ai-assistants.md>. It lists the rules
   that agents often get wrong.

Do not guess an API. The documentation follows the `main` branch and can be
ahead of npm. If an API is missing in the installed package, compare the
installed version with the package changelog.

## You change this repository

`CLAUDE.md` and `CONTRIBUTING.md` apply to every agent, not only to Claude.
`CLAUDE.md` holds the toolchain, the commands, the layout and the release
process. `CONTRIBUTING.md` holds the standards that every change must meet.

The rules that matter most:

1. Never push to `main`. A push to `main` deploys the documentation and the
   demo. Put every change on a branch and open a pull request.
2. Stop after you open the pull request. Do not merge it. The team tests and
   merges it.
3. Every committed file is public. Commit no secret, credential or private
   material.
4. The Rust core is the source of truth for rendered output. Do not implement
   image processing again in TypeScript when it belongs in the Rust core.
5. A change that reaches a published package needs a changeset.
6. Run the checks for the files you changed before you open a pull request.
   Say which checks you ran, and which you did not run.

Pull requests from outside the team are not accepted yet. `CONTRIBUTING.md`
gives the reason.
