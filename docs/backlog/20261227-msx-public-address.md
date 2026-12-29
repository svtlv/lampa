---
finding_key: lampa-msx-public-address
status: open
priority: low
component: .github/workflows/deploy-docker.yaml, Dockerfile, msx/start.json
created: 2026-12-27
---

# MSX cannot use the deployed start file from the public address

## Problem

The deploy workflow builds the web image with `domain=svtlv:8092` and `prefix=http://`.
The `Dockerfile` writes these values into `msx/start.json` at build time.

Thus `https://svtlvtv.fly.dev/msx/start.json` points MSX to `http://svtlv:8092`. A device
outside the LAN and the tailnet cannot open that address.

## Evidence

Read from the source files. Not tested with an MSX device.

## Impact

MSX setup through the public address does not work. LAN and Tailscale setup is not changed.
The browser application is not affected.

## Constraint

One static file holds one address. A change to the public address can break MSX on a device
that uses the LAN or Tailscale address and cannot reach the public one.
