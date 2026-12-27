---
finding_key: lampa-torrserver-stream-double-slash
status: open
priority: low
component: app.min.js (Torserver url$6, stream)
created: 2026-12-27
---

# A TorrServer link with a trailing slash gives `//stream/`

## Problem

`url$6` (`app.min.js:10084`) keeps a trailing slash of the configured link. The stream URL
builder then adds `/stream/`, so the URL contains `//stream/`. The `/gst/` URL uses the
same function.

API and search requests remove the trailing slash, so they do not have this problem.

## Evidence

Found when the tests for the `/torrserver` base path were added. The TorrServer answer to
`//stream/` is not verified, direct or through the gateway.

## Impact

Unknown. Playback can fail if TorrServer or the gateway does not accept the double slash.

## Workaround

Enter the TorrServer link without a trailing slash.
