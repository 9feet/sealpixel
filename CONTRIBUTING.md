# Contributing

## Issues and pull requests

Issues are welcome. Report a bug with the smallest edit log or image that shows
it, the package version and the runtime.

Pull requests from outside the team are not accepted yet. Sealpixel is
published under a source-available licence and sold under commercial licences
(`LICENSE.md`, `LICENSE-COMMERCIAL.md`, `LICENSE-PROVENANCE.md`). A
contribution therefore needs a contributor licence agreement first.
That agreement does not exist yet. Open an issue instead, and describe the
change you want.

Do not report a vulnerability in an issue. `SECURITY.md` tells you how to
report it privately.

## How the team works

`CLAUDE.md` covers the toolchain, the commands and the rules for opening a pull
request. This file covers the standards a change is held to.

## Engineering standards

### Change discipline

* Make the smallest correct change that solves the task.
* Do not refactor unrelated code while fixing a bug or adding a feature.
* Preserve public APIs and observable behavior unless the task explicitly
  requires a breaking change.
* Do not silently change defaults, serialization formats, edit-log semantics,
  generated output or error behavior.
* If a change affects a public package, consider backwards compatibility before
  implementation.
* Prefer existing abstractions and patterns over introducing new ones.

### Correctness

* Do not guess about repository behavior. Read the implementation and relevant
  tests first.
* When fixing a bug, add or update a regression test that fails without the fix
  whenever practical.
* Test behavior, not implementation details.
* Do not weaken or delete tests merely to make a change pass.
* Never hide a failing check with `skip`, `only`, ignored errors, broader
  tolerances or disabled validation unless the task explicitly requires it.
* Treat unexpected differences between browser, WASM, native CLI and server
  execution as correctness issues until proven otherwise.

### Rust / WASM / TypeScript parity

* The Rust core is the source of truth for deterministic image-edit behavior.
* Equivalent operations must produce equivalent edit-log semantics across Rust,
  WASM, browser, Node and native CLI integrations.
* Changes that can affect rendered output, hashes or serialization must run the
  relevant parity or golden tests.
* Avoid implementing the same image-processing behavior independently in
  TypeScript when it belongs in the shared Rust core.

### Public API and packages

* Treat every exported symbol, package entry point, documented option and
  serialized format as public API.
* Do not remove, rename or change public behavior without explicit approval.
* New public APIs require documentation and tests.
* Keep package boundaries intact. Do not import internal source files across
  package boundaries when a public entry point exists.
* Do not introduce circular package dependencies.

### Generated files

* Do not manually edit generated files.
* Find and change the source of generation, then regenerate the output.
* Generated output committed to the repository must be reproducible from the
  committed sources.
* If generated output changes unexpectedly, investigate the cause instead of
  normalizing the diff.

### Dependencies

* Do not add a dependency if the repository or platform already provides a
  reasonable solution.
* New runtime dependencies require a concrete justification.
* Prefer established, maintained dependencies over small convenience packages.
* Do not upgrade unrelated dependencies as part of another task.
* Check bundle/runtime impact before adding dependencies to browser-facing
  packages.

### Security

* Never commit secrets, credentials, tokens, private keys, internal URLs or
  non-public security findings.
* Treat file parsing, image decoding, URLs, user-provided configuration and
  server-side rendering inputs as untrusted.
* Do not reduce validation or security boundaries for convenience.
* Avoid dynamic code execution and unsafe shell construction.
* Do not log secrets, authorization headers, full payment data or sensitive
  user input.
* Security-sensitive changes require tests for the relevant failure cases.

### Error handling

* Do not swallow errors silently.
* Preserve useful error context when propagating failures.
* Public error messages must be actionable and must not expose secrets or
  internal infrastructure.
* Do not replace typed errors with generic strings unless required by an
  existing public API.

### Performance

* Avoid unnecessary allocations, copies and image re-encodes in hot paths.
* Do not optimize speculative bottlenecks.
* For performance-sensitive changes, measure before and after when practical.
* Measure the renderer with `node scripts/bench-render.mjs`. It times the Node
  WASM and the native CLI on the demo samples, per operation and for the demo
  pipeline, and prints a Markdown table. It needs `pnpm build` and the release
  CLI. `--cases`, `--samples` and `--runs` narrow a run to one change. Put the
  tables from before and after in the pull request.
* `fixtures/large-plan-goldens.json` renders at sizes the fixture goldens do
  not reach. A speed-up must keep the native and the WASM output identical on
  these cases. `pnpm test:cli` and the wasm tests check this.
* Avoid moving heavy work from Rust/WASM into JavaScript without a concrete
  reason.

### Documentation

* Update documentation when public behavior, configuration or APIs change.
* Code, tests and documentation must describe the same behavior.
* Examples must compile or run against the current public API.
* Do not document planned behavior as if it already exists.

### Code quality

* Follow the existing style before introducing a new pattern.
* Prefer clear code over clever code.
* Keep functions focused and names explicit.
* Avoid premature abstractions.
* Do not add comments that merely repeat the code. Comment invariants, reasons,
  compatibility constraints and non-obvious decisions.
* Remove dead code introduced or made obsolete by the current change.

### Verification before a pull request

Before opening a pull request:

1. Review the diff for unrelated changes.
2. Run formatting/linting and type checks relevant to the changed code.
3. Run targeted tests for the affected area.
4. Run broader parity/golden tests when rendering, serialization or the Rust
   core is affected.
5. Confirm generated files are up to date.
6. Confirm published-package changes have an appropriate changeset.
7. Check that documentation matches the resulting behavior.

Do not claim a check passed unless it was actually run.
If a relevant check cannot be run, say exactly which check was not run and why.
