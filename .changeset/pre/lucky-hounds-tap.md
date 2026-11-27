---
'@sealpixel/core': minor
---

Put the original in the store when it is too large to send inside the request

A request body has a ceiling that has nothing to do with the image. A Lambda
Function URL refuses anything over 6 MB, and an inline source travels
base64-encoded, a third larger again, so an original much past 4.4 MB never
reached the renderer — neither for a render nor for the server proxy that a
large image needs to preview at all.

Past `server.uploadOver`, which defaults to 4 MB, the session now asks the
endpoint for a presigned form, puts the file in the store itself, and names it
in the request instead. The proxy and the render that follows it share one
upload, and loading another image forgets it.

Nothing needs configuring on the client. The endpoint needs the `/upload` route
from `@sealpixel/server`, and its `s3Source` should be restricted to the prefix
that route writes. An endpoint without the route answers 404 and the original
goes inline after all, so an older server keeps working up to its own ceiling.

`server.uploadEndpoint` overrides where the route lives. The default takes the
render endpoint and swaps a trailing `/render` for `/upload`, or appends
`/upload`. Set `uploadOver` to `Number.POSITIVE_INFINITY` to never upload, or 0
to always. Passing `source` to `requestServerRender` still bypasses all of it.
