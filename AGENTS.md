# AGENTS.md

This file is for AI coding agents. Pick the section that fits your task.

## You add Sealpixel to another project

Use the published npm packages. Do not copy code from this repository.

1. Read <https://docs.sealpixel.dev/llms.txt>. It lists the facts an
   integration needs and links every guide, concept, render and plugin page.
2. Read the pages for your task. Each page is available as Markdown: add `.md`
   to its URL, or `index.md` to a URL that ends in `/`.
3. Read <https://docs.sealpixel.dev/guide/ai-assistants.md>. It lists the rules
   that agents often get wrong.

Do not guess an API. The documentation describes the current release.

## You change this repository

`CLAUDE.md` and `CONTRIBUTING.md` apply to every agent, not only to Claude.
`CLAUDE.md` holds the toolchain, the commands, the layout and the release
process. `CONTRIBUTING.md` holds the standards that every change must meet.

The rules that matter most:

1. Never push to `main`. A push to `main` deploys the documentation and the
   demo. Put every change on a branch and open a pull request.
2. Every committed file is public. Commit no secret, credential or private
   material.
3. The Rust core is the source of truth for rendered output. Do not implement
   image processing again in TypeScript when it belongs in the Rust core.
4. A change that reaches a published package needs a changeset.
5. Run the checks for the files you changed before you open a pull request.
   Say which checks you ran, and which you did not run.

Pull requests from outside the team are not accepted yet. `CONTRIBUTING.md`
gives the reason.
