# Poa community node

Volunteer disk space and bandwidth for any supported Poa organization and optionally the deployed Poa frontend. Each device independently verifies public references and serves content over IPFS. No wallet, signing key, paid account or secrets are required. This standalone CLI is separate from the governance CLI.

## Install (Linux ARM64 or AMD64)

Use 64-bit Raspberry Pi OS or Ubuntu/Debian Linux (including Intel Mac minis running Ubuntu). Run as an ordinary user with wired Internet and sufficient disk space. The installer checks architecture and verifies pinned Node 22.23.2 and Kubo 0.43.2 downloads against publisher checksums before installing; it refuses to overwrite existing installations and doesn't install globally.

From a checkout:

```sh
# Raspberry Pi 3:
sh scripts/poa-node/install.sh --profile pi3
# Intel Mac mini / larger Linux host:
sh scripts/poa-node/install.sh --profile server
# Other Linux machines, balanced defaults:
sh scripts/poa-node/install.sh --profile standard
```

The legacy `install-pi3.sh` entry point remains available and defaults to the Pi profile. A complete ARM64 release bundle may use `--bundled-kubo` for the older pinned Poa fork; the default uses official Kubo. A packed npm archive includes both installer entry points. From its extracted package directory, use `sh install.sh --profile ...`. Dependencies: curl, xz, tar, sha256sum, awk, install, and Python 3 on AMD64 (for parsing official release-asset checksum metadata). On other platforms, manually install Node 22+ and Kubo 0.43.2 and run `node scripts/poa-node/cli.mjs node init --profile standard`. No Linux service installer is provided for macOS itself.

Each installation generates its own private identity and repository in `~/.poa`. Do not clone Kubo configurations across nodes. `POA_HOME` can select a short, private directory for manual installations, but the included user service uses the default location. Never expose Kubo's private Unix control socket or local no-fetch gateway. The default IPFS repository is never taken over.

## Choose organizations and settings

Use the actual registered organization name, not a project-specific alias. Name matching is case-insensitive, normalizes whitespace/hyphens, and accepts arbitrary eligible organizations. If several match, the CLI lists exact chain/ID choices. Names can change; subsequent refreshes check the saved identity. Example:

```sh
export PATH="$HOME/.local/bin:$PATH"
poa node follow "Poa"
poa node follow "Kansas Blockchain"
poa node follow "Decentral Park"
poa node follow "Argus II"
poa node config show
```

These are examples only; there is no built-in list or project-specific alias. Follow entries using the exact indexed name if it differs, or a verified `chainId:organizationId`.

For a 32 GB, 1 TB Linux server hosting additional services, the following is an example rather than a universal default:

```sh
poa node config set sync.interval 15m
poa node config set storage.max 50GB
poa node config set storage.minFree 50GiB
poa node config set resources.memory 512MiB
poa node config set resources.cores 4
poa node config set sync.workers 4
poa node config set frontend.enabled true
poa node config set frontend.keep 3
```

Settings persist in `community.json`; old version 1 configs migrate in memory transparently and are saved in the new schema on the first edit. A profile is selected on initialization. Configuration changes validate together before being saved. Live sync settings are used on the next refresh, and interval changes are re-read within 10 seconds while waiting. Restart the service for Kubo memory, CPU and storage target changes.

| Setting | Pi 3 | Standard | Server |
|---|---:|---:|---:|
| `sync.interval` | 1h | 1h | 1h |
| `sync.workers` | 1 | 3 | 4 |
| `resources.memory` (Go soft memory target) | 160MiB | 256MiB | 512MiB |
| `resources.cores` (Go scheduler parallelism) | 2 | 2 | 4 |
| `sync.batch` (roots/refresh) | 128 | 512 | 512 |
| `sync.budget` (new import bytes/refresh) | 64MiB | 256MiB | 256MiB |
| `sync.maxFile` (UnixFS) | 8MiB | 8MiB | 32MiB |
| `sync.deadline` | 12m | 12m | 12m |
| `storage.max` (Kubo GC target) | 2GB | 2GB | 50GB |
| `storage.minFree` | 1GiB | 1GiB | 10GiB |
| `organizations.max` | 32 | 32 | 32 |
| `frontend.maxBytes` (separate CAR limit) | 128MiB | 256MiB | 512MiB |
| Node heap (installer launcher) | 96MiB | 256MiB | 768MiB |

Sizes: MB/GB (decimal), MiB/GiB (binary); durations: s/m/h/d. Raw files remain capped at 1 MiB. UnixFS max is 64 MiB (Pi 3 limited to 8 MiB and one worker). The node checks at most 10,000 public inventory references per refresh. New imports stop before 90% of the configured/live repo storage target or free-space reserve. These are **soft targets**, not hard quotas, CPU limits, RSS limits or network bandwidth caps. Failed requests, transient blocks, Kubo GC, peer uploads, announcements and other processes consume additional resources. Use an OS/network policy for hard limits if needed. Full paginated authority/inventory reconciliation remains intentional; do not use stale data after a failed lookup.

## Start and maintain

```sh
# First run in foreground (Ctrl+C stops cleanly)
poa node start

# Or enable the installed user service (after stopping foreground):
systemctl --user daemon-reload
systemctl --user enable --now poa-node.service
loginctl enable-linger "$USER"
systemctl --user status poa-node.service
journalctl --user -u poa-node.service -f
```

Linger may require administrator approval; it allows the user service to start after boot, even without an SSH session. Use `systemctl --user restart poa-node.service` after Kubo startup settings change, and `systemctl --user disable --now poa-node.service` to stop automatic operation. The repository and follows remain on disk.

- `poa node status`: followed identities, connectivity, pins and last refresh.
- `poa node sync --dry-run`: check current public inventory and preview eligible organization retention; no downloads, state edits or pruning. Does not download the website or preview frontend rotation.
- `poa node sync`: refresh immediately against running Kubo; `--wait` allows startup time. Partial/incomplete refresh exits 2.
- `poa node sync --retry-now`: bypass the 1h/2h/4h per-file retry backoff once. Newly referenced roots get priority without permanently starving retries.
- `poa node exclude unavailable <CID> [CID ...]`: acknowledge investigated, currently missing references. Use `non-ipfs` only for confirmed non-IPFS commitments. This is an explicit local decision, not automatic classification from timeouts.
- `poa node include <CID> [CID ...]`: undo an exclusion so the reference again counts as outstanding work. Run `poa node sync` after either command to refresh metrics.

Exclusions do not delete references or pins and do not bypass inventory authority checks. They only apply to unpinned current roots, are deduplicated across organizations, and remain visible in the status report and audit metrics. Excluded roots retain their diagnostic history but are never automatically retried, even with `sync --retry-now`. Use `poa node include <CID>` to resume retrieval. If one is independently pinned and observed in a future inventory, the exclusion is cleared. New failures are never automatically excluded. A complete sync requires all **eligible** roots to be pinned, successful discovery, and any enabled frontend tracking to succeed. Raw pin coverage remains unchanged: e.g. 175 pinned, 6 acknowledged unavailable, 181 raw references = 175/175 eligible (100%) and 175/181 raw (96.7%).
- `poa node unfollow <chainId:organizationId>`: stop updates. By default existing pins stay.
- `poa node config set retention.mode current`: opt in to removing service-owned organization pins absent from every current follow after `retention.grace` (default 7d, configurable 1–365d). No pruning during failed authority discovery or interrupted scans. Unknown or renamed pins are preserved. Never use this mode if you intend to keep historical files indefinitely.

Pins are identified by the persisted ownership ledger plus Kubo pin names. Existing pins, including previous-version pins without a ledger, are never assumed owned. Rename a pin to a different name before relying on it as a separately managed pin (`ipfs pin add --name=manual <CID>` against the dedicated repo); don't manage pins concurrently with refresh/retention. A crash may leave an extra retained pin, which is preferable to accidentally deleting data. Unpinning only removes protection; GC reclaims unreferenced blocks later.

## Frontend releases

Set `frontend.enabled true` to follow the deployed website. The production Worker serves `https://poa.box/.well-known/poa-release.json` from its actual deployed SITE_CID, with no cache. This endpoint will become live only after a deployment containing the Worker change. The node checks this endpoint each refresh and skips an already pinned release.

A new site is fetched as a CARv1 from a fixed trustless IPFS gateway; the manifest cannot inject a gateway URL. The node streams the archive to a private temporary file, checks its byte/disk budget and deadline, verifies the single expected root, SHA-256 content hashes of all blocks, supported UnixFS/raw codecs and full reachable DAG (no missing or unrelated blocks), then imports and recursively pins through the private Kubo socket. No unrestricted directory traversal is triggered on unverified network input. A gateway may not have the site or may be unavailable; the last known good release stays pinned and the next refresh retries. The configured maximum (and disk reserve) may need adjustment if the site grows. Current plus two prior *successfully acquired* releases are retained by default; only confirmed owned named pins are candidates for rotation, and a failed refresh never removes them. Historical releases never obtained by this node are not fabricated or fetched from untrusted sources.

## Monitoring

`community-status.json` tracks last attempt, completion, last successful refresh, organization inventory, retry data, release pin status, owned pins, disk and repo use. Errors are recorded even if the sync fails before inventory processing. For Prometheus Node Exporter's textfile collector, provision a dedicated collector directory writable by the node user and readable by the exporter, and configure the exporter to watch that directory. Then set:

```sh
poa node config set metrics.path /absolute/collector/directory/poa-community.prom
```

The node atomically publishes numeric `poa_community_*` metrics (last attempt/success timestamps, completion, file counts, retries, repo/disk bytes, frontend status, ownership). `discovery_ok` is separate from complete pin coverage. Failed CIDs retain sanitized gateway reasons (HTTP status, timeout, verification failure), and `poa node status` shows those reasons alongside the final error. `provider_failed_files` counts currently failed references per provider and bounded reason category; it is a snapshot, not a cumulative counter. The next retry timestamp and configured refresh interval are exported as well. The next planned automatic refetch is the completion time of the last automatic refresh plus the configured interval (not the last manual sync or an individual missing-file retry). Before the first automatic refresh it is not available; a due or overdue time can indicate a running refresh, delayed job, or stopped service. Changing a setting updates the configuration snapshot without changing the last sync result. Numeric resource, storage and concurrency settings show configured targets, not measured resource use; paths and excluded CIDs are not exported. Existing `referenced_files`, `remaining_files`, `failed_files` and provider failure counts preserve their raw meanings. Retry timestamps and deferred counts describe only non-excluded work. `eligible_files`, `outstanding_files`, `excluded_files`, and outstanding retry metrics expose operational versus audit totals. Excluded historical failures are exported separately, with no retry timestamps. When enabled, per-organization metrics expose matching eligible, excluded and outstanding counts without exporting individual CID labels.

When monitoring is enabled, each refresh attempts a bounded, local-only DAG statistics query across the recursive pin roots (including retained and frontend pins). `pinned_block_bytes` and `pinned_unique_blocks` exclude shared-block duplication; the physical repository size includes cache/index/database overhead as well. Direct pins are counted separately and are not included in the recursive DAG measurement. Measurement is limited to 4,096 roots and 20 seconds, or the remaining refresh deadline, whichever is smaller. If the measurement cannot finish, `pin_measurement_ok` is zero and the size metric is omitted rather than falsely reporting zero. No additional content is requested from the network. Connected peer count and daemon lifetime received/sent byte counters are optional snapshots updated each refresh; counters reset when Kubo restarts.

By default, no org names or IDs are exported. To opt in to per-organization Grafana panels, use `poa node config set metrics.organizations true`. This exposes your followed public organization identities to anyone who can read the metrics file or its scraped series. Per-org root DAG bytes sum individual pinned roots and can count shared descendant blocks more than once; use the deduplicated node-wide `pinned_block_bytes` for total storage. Set `metrics.organizations false` to stop emitting these labels (historical Prometheus samples may remain until retention expires). Set the metrics path to an empty string to disable future exports. No additional HTTP server or public admin port is opened. Protect access to the textfile directory and Prometheus; alert on failed/overdue sync, pin measurement failures, and low disk space.

Import [`grafana-dashboard.json`](./grafana-dashboard.json) through Grafana's dashboard import screen and choose the existing Prometheus data source. It includes eligible coverage and pending work in the main panels, separate raw coverage and exclusion audit panels, deduplicated storage, organization coverage (opt-in), repository target usage, retries, provider failure categories, peer count, and transferred bytes. The dashboard deliberately does not treat a missing metric or incomplete inventory as zero pinned storage.

## Safety and data coverage

Only public fields enumerated in the Poa supported-organization inventory are eligible: organization metadata, logos, project folders/projects, original task descriptions, proposals, polls, active learning modules, roles and role images. Excludes member profiles, email, submissions, messages and embedded arbitrary URLs. Each refresh verifies indexed membership authority and a consistent per-chain block, isolates failed organizations, and deduplicates roots across follows. Up to four consecutive follows share a query; standard/server checks can overlap two chains. Pi checks serially.

Files are retrieved from bounded fixed gateways (The Graph and Pinata) and verified by CID and local Kubo read-back before pinning. The peer fallback only reads single canonical root blocks, not arbitrary linked DAGs. CID integrity does not establish that content is benign. Peers can request public data, and requests reveal root IDs to providers. Kubo advertises pinned content, not arbitrary locally cached blocks. Keep the home directory private and leave the gateway local-only.

## Development and verification

The runtime has no external npm dependencies. The exported network mapping comes from the frontend's installed `@poa-box/core/chains`; after chain changes run `node scripts/poa-node/export-chains.mjs`. Run isolated tests with Node 22:

```sh
cd scripts/poa-node
POA_TEST_KUBO="$(command -v ipfs)" node --test *.test.mjs ../../cloudflare-worker/release-manifest.test.mjs
npm pack --dry-run
```

The PR workflow runs the actual per-user installer and isolated Kubo suite on native Linux amd64/server and arm64/Pi-profile runners, including service startup/restart, CID verification, CAR import and named pin retention. Native runner tests verify architectures, not Raspberry Pi 3 performance, thermals, or Intel Mac firmware behavior. Physical-device smoke tests remain required before declaring production readiness.
