# Security

## Report a vulnerability

Report a vulnerability privately. Do not open a public issue.

1. Open the **Security** tab of this repository.
2. Select **Report a vulnerability**.
3. Describe the problem, the affected package and version, and how to
   reproduce it. An edit log or an input file that triggers it helps most.

If the Security tab shows no **Report a vulnerability** button, or you cannot
use GitHub, send the report to hello@9feet.io.

## What happens next

We confirm the report within five working days. We fix the problem in the
current release line and publish a GitHub security advisory when the fix is
on npm. We name you in the advisory, unless you ask us not to.

## Supported versions

Only the latest published version gets security fixes. Update to it before
you report a problem.

## Scope

In scope: the `@sealpixel/*` packages, the `sealpixel` package, the Rust
crates and the WebAssembly binaries in this repository. Report a problem in the
demo at demo.sealpixel.dev or in the documentation site the same way.

`apps/docs/render/security.md` describes what `@sealpixel/render` guarantees,
and what it does not.
