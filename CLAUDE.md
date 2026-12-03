# CLAUDE.md — the Sealpixel code repository

## What this repository is

Sealpixel is an image editor for the web. A Rust core compiles to WebAssembly
and runs the same edit log in the browser and on the server.

This repository is public. It publishes the `@sealpixel/*` packages and the
`sealpixel` package to npm.

Treat every committed file as public. Never copy non-public specifications,
security findings, credentials, internal notes, customer information or other
private material into this repository.

## Rules for every change

1. Never push to `main`. Put every change on a branch and open a pull request.
2. Stop after opening the pull request. The user tests it and merges it.
3. Write English in every file, commit message and pull request body.
4. Add no attribution trailer to a commit message or pull request body.
5. Avoid unrelated refactors. Keep changes scoped to the task.
6. Read the relevant implementation, tests and documentation before changing
   behavior or making claims about it.

Rule 1 is necessary because `main` deploys on push. `docs.sealpixel.dev` and
`demo.sealpixel.dev` become public shortly after a merge.

## Standards

`CONTRIBUTING.md` holds the standards that every change must meet. The import
below loads it together with this file.

@CONTRIBUTING.md

## Toolchain

| Tool | Version | Where it is set                    |
| ---- | ------- | ---------------------------------- |
| Node | 24      | `.nvmrc`                           |
| pnpm | 12.4.2  | `packageManager` in `package.json` |
| Rust | 1.98.1  | `rust-toolchain.toml`              |

`pnpm setup` installs missing parts and checks the versions. The script is
idempotent. A second run changes nothing.

## Commands

| Command            | What it does                                   |
| ------------------ | ---------------------------------------------- |
| `pnpm build`       | Builds all packages with Turbo                 |
| `pnpm build:wasm`  | Builds the WASM binary only                    |
| `pnpm build:c2pa-sign` | Builds the signing module only             |
| `pnpm test`        | Runs the unit tests with Turbo                 |
| `pnpm lint`        | Runs Biome. `pnpm lint:fix` writes corrections |
| `pnpm typecheck`   | Runs the TypeScript check with Turbo           |
| `pnpm test:parity` | Runs the Playwright suite                      |
| `pnpm test:cli`    | Compares the native CLI hashes against Node    |
| `pnpm test:c2pa`   | Checks the C2PA definitions across runtimes and signs them with c2patool |
| `pnpm check:licences` | Checks the licences of the npm run-time dependencies of the published packages against `about.toml` |
| `pnpm check:export --ref <ref>` | Checks the tree of a ref for secrets and private terms. CI runs it on every pull request |

Four commands need a preparation step:

* `pnpm test:parity` needs the browsers. Install them with
  `pnpm exec playwright install --with-deps chromium webkit firefox`. The suite
  starts nine web servers and can take several minutes.
* `pnpm test:cli` needs the binary. Build it with
  `cargo build -p sealpixel-cli --release`.
* `pnpm test:c2pa` needs the binary too, plus `c2patool` (`cargo install
  c2patool --locked`) and `openssl` on the PATH. It makes its test
  certificates on the spot and commits nothing.
* `pnpm check:export` needs `gitleaks` 8.30 or later on the PATH, or its path
  in `GITLEAKS`. It also needs the private terms list, from `--terms <file>` or
  from `EXPORT_FORBIDDEN_TERMS`. Keep that file outside the repository. The
  script fails without it.

Run the checks relevant to the files you changed before opening a pull request.

## Layout

| Path                | What it holds                                     |
| ------------------- | ------------------------------------------------- |
| `crates/`           | The Rust core, kernel, CLI and WASM bindings      |
| `packages/`         | The published npm packages, including plugins     |
| `apps/docs`         | The VitePress documentation at docs.sealpixel.dev |
| `apps/demo`         | The demos at demo.sealpixel.dev                   |
| `apps/demo/infra`   | The AWS Lambda render endpoint of the demo        |
| `apps/playground`   | The internal test page for the UI                 |
| `examples/starters` | One runnable starter project per framework        |
| `fixtures/`         | The goldens used by the parity tests              |

## Release

The repository uses Changesets. `@sealpixel/*` and `sealpixel` are linked, so
they take the same version number.

1. Add a changeset for every change that reaches a published package.
2. A push to `main` opens or refreshes the pull request
   `Release: version packages`.
3. Merging that pull request publishes the packages to npm.
4. Before the publish, `scripts/publish.mjs` runs
   `scripts/third-party-licences.mjs`. It writes `THIRD_PARTY_LICENSES.txt`
   into `@sealpixel/wasm` and `@sealpixel/c2pa-sign`.
   It needs `cargo-about` 0.9. `about.toml` lists the accepted licences, and CI
   checks them on every pull request.
5. The same run creates the git tag `v<version>` and a GitHub Release. The
   release notes are the changelog entries of each package for that version.
   A prerelease version gives a GitHub prerelease.

The release pull request often waits for workflow approval. Its checks may then
report `action_required` before anything runs.

## Continuous integration

| Workflow          | When it runs                       |
| ----------------- | ---------------------------------- |
| `ci.yml`          | Pull requests and pushes to `main` |
| `release.yml`     | Pushes to `main`                   |
| `deploy-docs.yml` | Pushes to `main`                   |
| `deploy-demo.yml` | Pushes to `main`                   |
| `nightly.yml`     | 03:17 UTC and on request           |
| `dependency-repair.yml` | After a failed `nightly.yml`, after a failed `ci.yml` on a Dependabot pull request, and on request |

`.github/dependabot.yml` opens the weekly update pull requests. The npm updates
change the lockfile only. `dependency-repair.yml` runs Claude to repair a failed audit or
a failed Dependabot pull request. It opens or updates a pull request and never
merges one.

`nightly.yml` has two audit jobs: `pnpm audit --prod` and `cargo audit`. A
failure of either starts `dependency-repair.yml`, but the repair covers npm
advisories only. Fix a Rust advisory by hand: update
`Cargo.lock`, or, when no compatible release has the fix, list the advisory in
`.cargo/audit.toml` with its reason.

The job `export` in `ci.yml` runs `scripts/check-export.mjs` on every pull
request and every push to `main`. It takes the private terms from the secret
`EXPORT_FORBIDDEN_TERMS`. A finding prints the file, the line and the rule, not
the text. Remove the text. Do not add an exception. To change the list, change
the secret.

If a failure appears only on `main`, compare it with the pull request run of the
same commit before changing code.

Four workflows start at the same time on a push to `main`, so runner contention
can make jobs slower or expose timing-sensitive failures. Treat that as one
possible cause, not as an assumption that the failure is a flake.
