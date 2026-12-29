---
finding_key: lampa-torrserver-cgroup-oom-under-memory-cap
status: open
priority: high
component: TorrServer integration
created: 2026-12-27
---

# Prevent TorrServer process loss at the configured memory limit

On December 24, 2026, Linux killed the TorrServer process because its container reached the memory limit. This was a container-level out-of-memory event, not a host-wide OOM. Docker started TorrServer again. This confirms an interruption of the process. The active streams and the time until playback could resume are unknown.

The deployment definition sets `mem_limit: 4g` and `memswap_limit: 4g`. The running container had a 4 GiB memory limit, but its live `memory.swap.max` was `max` after the restart. This does not establish the effective swap limit at the time of the kill or why the values differ. Do not use the Compose values alone to verify the live limits.

This item concerns the running limit and the process failure under that limit. Do not restore the retired migration or the general capacity review. See the [completed migration plan](../plans/completed/20261108-parallel-playback-and-container-migration.md).

## Acceptance criteria

- Verify the effective `memory.max` and `memory.swap.max` values after creation and after a restart in an isolated environment. Document any difference from the Compose settings. Keep the intended host memory protection.
- Use the pinned TorrServer image and nonprivate test media. Measure memory and playback for one stream, two streams of the same torrent, and two streams of different torrents. Verify that an agreed supported workload does not cause an OOM kill or a process restart. Check startup, seek recovery, and stalls. Record the supported limits.
- In a separate test, exceed the supported workload. Verify a bounded response or an explicit capacity error. Preserve evidence of a process kill even if the next health check passes after a restart.
- Preserve the previous image and full configuration for rollback. Test the rollback in isolation before any rollout. Do not increase or remove the memory limit without a separate decision.
