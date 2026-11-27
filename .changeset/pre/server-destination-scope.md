---
'@sealpixel/core': patch
---

server: an `s3` destination follows the host configuration. `destination.bucket` must be the bucket given to `s3Destination` or one listed in its new `allowBuckets` option. `destination.key` needs the new `allowKeyPrefix` option and a key that starts with one of its prefixes and has no `..` segment. Anything else is the new error code `FORBIDDEN_DESTINATION` with status 403, before the replay lookup and before the write. Breaking: a request that named its own key, or a bucket other than the configured one, is now refused until the host allows it. A request that names neither is unchanged.
