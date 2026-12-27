---
finding_key: lampa-torrserver-missing-accs-db
status: open
priority: medium
component: devops/docker-compose.server.yaml, .github/workflows/deploy-docker.yaml
created: 2026-12-27
---

# A missing `accs.db` leaves TorrServer streams open with auth on

## Problem

The server Compose file sets `TS_HTTPAUTH=1`. TorrServer reads `<config>/accs.db` only at
start. If the file is missing or unreadable, `/stream` and `/play` accept any torrent
without a login.

Nothing in the deployment stops in this case. The `/echo` healthcheck also passes.

## Evidence

Read from the TorrServer MatriX.150 source. Not tested on a live server.

## Impact

With the public route enabled, any person can use the server to stream any torrent.

## Current protection

Manual steps only: create `accs.db` before the deployment, and keep the public route
disabled until the authentication checks pass on LAN and Tailscale.

## Constraint

The project instructions do not permit new release-time checks without an explicit request
from the owner.
