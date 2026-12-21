# Database snapshots (embedded PostgreSQL → Cloud Storage)

The Cloud Run service `wijaha` keeps its PostgreSQL inside the container. The data survives only through `gs://wijaha-state-269097828743/wijaha.dump` (about 316 KB). The service runs with request-based CPU: no always-on CPU and no minimum instances, because the owner requires zero cost. Any work done between requests is throttled, and an upload started there dies (curl exit 16/18/55).

## When a snapshot is taken

| Path | Where | Limits |
| --- | --- | --- |
| After a write | `src/server/snapshot/in-request.ts`. The write's response is held until a snapshot that started after it is saved, so CPU is allocated. A write inside the cost window is held until the window opens; all writes in the window share that one run. | One upload per `SNAPSHOT_MIN_INTERVAL_S` (default 10 s). At most `SNAPSHOT_MAX_UPLOADS_PER_DAY` (default 150) per instance per rolling 24 h. The response is held only when min(30 s, 50 s − handler time) covers the rest of the window or of a run in progress, plus a full run, plus 1 s. A run lasts at most 13 s: 2.5 s for the WAL position query, then the child is killed, with its whole process group, at 10.5 s. A run in progress plus the next one plus the margin is 27 s, under the 30 s cap. |
| Dirty data, on a later request | Same file. The next write saves it, and so does a read once the window is open. | Same limits. |
| Deploy freeze | `/internal/freeze`, called by `cloudbuild.yaml`. It first sends every held write response (its own dump covers them), then waits up to 20 s for running write handlers. | — |
| SIGTERM | `deploy/entrypoint.sh` → `snapshot.sh final`. It waits up to 1.2 s for running write handlers, then kills a request snapshot in flight, whose dead lock is reaped at once. | Skipped when the WAL position has not moved since the last save. Bounded by `timeout -k 0.3 7`: 8.5 s in all, 1.5 s before Cloud Run's SIGKILL at 10 s. |
| Startup, fresh database only | `entrypoint.sh` | A restored database only records its WAL position. |

## Restore at start

`snap_get` reads the snapshot and its generation from one answer. A 404 means a fresh database. Any other failure is tried 3 times and then stops the start: an empty database is never built, and never uploaded, because of a network error.

Migrations and the reference seed run only when the code changed since the restored database last had them (`boot.prepared` against `dist-server/code-id`). The mark itself is saved with the next write's snapshot, so they may run on a few starts after a release

Every path goes through `dump_db` in `deploy/snapshot.sh`, which provides:

- one lock;
- a per-run tmp file and the `pg_restore --list` gate;
- the md5 "landed anyway" check;
- `ifGenerationMatch`, with a superseded copy kept on 412.

## Latency under continuous writes

A write that lands inside the 10 s window waits for the window to open, then for the shared run, which usually takes 1–2 s. Under continuous writes, each response can therefore be held up to about 10 s longer than the run itself. The worst case is about 27 s: the rest of a run in progress, then a full run, plus 1 s. All writes in the burst are answered together when the shared run saves.

## What "dirty" means

A write is answered without waiting for a snapshot, and the data is marked dirty, in two cases:

- its time budget cannot cover the rest of the window plus a full run (for example a long `/api/query`);
- the instance has reached its daily upload cap.

Dirty data is saved by the next of these:

- a write;
- a read once the window is open;
- the deploy freeze;
- SIGTERM.

A save clears the dirty mark only if nothing was marked dirty after that save began reading the database.

## Cost: inside the Cloud Storage free tier

The bucket is in US-CENTRAL1 (Standard), so the free tier applies: 5 GB-month of storage, 5,000 Class A and 50,000 Class B operations a month, and 100 GB of egress from North America a month. Soft delete is 7 days and cannot be changed.

Traffic measured from the Cloud Run request logs, 2026-11-19 to 2026-12-10:

- 417 mutating `/api` requests in 21 days. The busiest day had 153 writes.
- Replaying those writes through the 10 s window, with each burst sharing one run, gives 348 uploads: about **505 a month**, and 123 on the busiest day. This is an upper bound, since writes that changed nothing upload nothing. Without any window it would be 605 a month.
- 284 instance starts and 284 SIGTERMs in 30 days.

Class A operations a month (uploads, `objects.list`, `copyTo`):

| Source | Count |
| --- | --- |
| Uploads after writes | ≤ ~505 |
| SIGTERM final uploads (fewer, since an idle shutdown now skips) | ≤ ~285 |
| `prune_superseded` list at each start | ~285 |
| Deploy freezes | ~30 |
| 412 copies | rare |
| **Total** | **≤ ~1,100 (22 % of 5,000)** |

At 4× the measured write traffic, the total is about 2,600, still inside the free tier. The per-instance cap of 150 uploads per rolling 24 h bounds a runaway client. The busiest measured day needed 123.

Class B operations: two GETs per start, plus rare verification GETs, about 600 a month (1 % of 50,000).

Soft-deleted storage: every overwrite keeps the previous 316 KB version for 7 days.

- At about 1,100 uploads a month, roughly 260 versions are retained at any time. That is about 80 MB, or **~0.08 GB-month**.
- Even at 5,000 uploads a month it would be about 0.37 GB-month, far below 5 GB.

Egress: the restore at each start downloads 316 KB × ~285 starts, about 90 MB a month to europe-west1. This is inside the 100 GB of free egress from North America.

To keep it at zero, do not:

- lower `SNAPSHOT_MIN_INTERVAL_S` below 10;
- raise `SNAPSHOT_MAX_UPLOADS_PER_DAY` above 150;
- move the bucket out of a US free-tier region.

## Residual risks

**Writes that rely on SIGTERM alone.** These are not held for, and nothing saves them until the next snapshot of any kind:

- **Over-budget requests:** a long `/api/query` (LLM pipeline) whose handler leaves less than the window rest + 13 s + 1 s of its 50 s budget.
- **Writes past the daily cap:** more than 150 uploads in 24 h on one instance.
- **Writes made outside a request:** timers such as account purge and rate-limit cleanup, and work a handler leaves running after its response.

The next write, a read once the window is open, or the deploy freeze saves them too. Without any of those, only the SIGTERM snapshot does. If that also fails (it is logged as `SIGTERM: final snapshot FAILED`), these writes are lost.

**Writes made by GET handlers** (rate-limit buckets, telemetry) are not held either. They are saved by the next snapshot of any kind.

**Writes that commit after the final dump at SIGTERM has started** are lost. That was already the case before this change.

**A client that disconnects early** (the 'close' event) decrements the count of running write handlers before its handler finishes. The deploy freeze and SIGTERM wait for that count to reach zero, so they may start their dump without waiting for that handler. Its write is then saved by the next snapshot, if any.
