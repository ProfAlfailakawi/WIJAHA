# Database snapshots (embedded PostgreSQL → Cloud Storage)

The Cloud Run service `wijaha` keeps its PostgreSQL inside the container. The data survives only through `gs://wijaha-state-269097828743/wijaha.dump` (about 316 KB). The service runs with request-based CPU: no always-on CPU and no minimum instances, because the owner requires zero cost. Any work done between requests is throttled, and an upload started there dies (curl exit 16/18/55).

## When a snapshot is taken

| Path | Where | Limits |
| --- | --- | --- |
| After a write | `src/server/snapshot/in-request.ts`. The write's response is held until the snapshot is saved, so CPU is allocated. | One upload per `SNAPSHOT_MIN_INTERVAL_S` (default 60 s). At most `SNAPSHOT_MAX_UPLOADS_PER_DAY` (default 150) per instance per rolling 24 h. The response is held only when min(30 s, 50 s − handler time) covers the worst case. A run is killed, with its whole process group, after 15 s. |
| Dirty data, on a later request | Same file. A read saves dirty data at most once per window. | Same limits. |
| Deploy freeze | `/internal/freeze`, called by `cloudbuild.yaml`. It first waits up to 20 s for running write handlers. | — |
| SIGTERM | `deploy/entrypoint.sh` → `snapshot.sh final`. It waits up to 1.5 s for running write handlers, then kills a request snapshot in flight, whose dead lock is reaped at once. | Skipped when the WAL position has not moved since the last save. Bounded by `timeout 7.5`, so it always finishes before Cloud Run's SIGKILL at 10 s. |
| Startup, fresh database only | `entrypoint.sh` | A restored database only records its WAL position. |

Every path goes through `dump_db` in `deploy/snapshot.sh`, which provides:

- one lock;
- a per-run tmp file and the `pg_restore --list` gate;
- the md5 "landed anyway" check;
- `ifGenerationMatch`, with a superseded copy kept on 412.

## What "dirty" means

A write inside the 60 s window is not held, and neither is a write with no time budget left. Either one marks the data dirty, and the next of these saves it:

- a write after the window;
- a read after the window;
- the deploy freeze;
- SIGTERM.

## Cost: inside the Cloud Storage free tier

The bucket is in US-CENTRAL1 (Standard), so the free tier applies: 5 GB-month of storage, 5,000 Class A and 50,000 Class B operations a month, and 100 GB of egress from North America a month. Soft delete is 7 days and cannot be changed.

Traffic measured from the Cloud Run request logs, 2026-11-19 to 2026-12-10:

- 417 mutating `/api` requests in 21 days. The busiest day had 153 writes.
- With a 60 s minimum interval, those writes give 135 uploads, about **190 a month**. The busiest day gives 49.
- 284 instance starts and 284 SIGTERMs in 30 days.

Class A operations a month (uploads, `objects.list`, `copyTo`):

| Source | Count |
| --- | --- |
| Uploads after writes | ~190 |
| SIGTERM final uploads (fewer, since an idle shutdown now skips) | ≤ ~285 |
| `prune_superseded` list at each start | ~285 |
| Deploy freezes | ~30 |
| 412 copies | rare |
| **Total** | **~800 (16 % of 5,000)** |

At 10× the measured write traffic, the total is about 2,700, still inside the free tier. The per-instance cap of 150 uploads a day bounds a runaway client.

Class B operations: two GETs per start, plus rare verification GETs, about 600 a month (1 % of 50,000).

Soft-deleted storage: every overwrite keeps the previous 316 KB version for 7 days.

- At about 800 uploads a month, roughly 190 versions are retained at any time. That is about 60 MB, or **~0.06 GB-month**.
- Even at 5,000 uploads a month it would be about 0.37 GB-month, far below 5 GB.

Egress: the restore at each start downloads 316 KB × ~285 starts, about 90 MB a month to europe-west1. This is inside the 100 GB of free egress from North America.

To keep it at zero, do not:

- lower `SNAPSHOT_MIN_INTERVAL_S` below 60;
- raise `SNAPSHOT_MAX_UPLOADS_PER_DAY` above 150;
- move the bucket out of a US free-tier region.

## Residual risks

These writes are not held for, and are saved by the next snapshot of any kind:

- **Writes made outside a request:** timers such as account purge and rate-limit cleanup, and work a handler leaves running after its response.
- **Writes made by GET handlers:** rate-limit buckets and telemetry.
- **Writes deferred by the cost guard or the time budget:** these are saved by the next write after the window, a read after the window, the deploy freeze, or SIGTERM.

If the instance stops and the SIGTERM snapshot also fails (it is logged as `SIGTERM: final snapshot FAILED`), these writes are lost.

Writes that commit after the final dump at SIGTERM has started are also lost. That was already the case before this change.
