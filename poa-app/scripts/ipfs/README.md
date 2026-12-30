# Mirror Poa public files

Run from `poa-app/` with Node 22.23.2 and Kubo 0.42.0. Choose a dedicated persistent repository with a few GiB free. Initialize once. Keep its daemon stopped and use one writer during imports.

```sh
export IPFS_PATH="$HOME/poa-public-mirror"
ipfs init --profile=unixfs-v0-2015
node --test scripts/ipfs/mirror.test.mjs
node scripts/ipfs/mirror.mjs --dry-run --email
node scripts/ipfs/mirror.mjs --local --email
ipfs --offline pin verify --verbose
```

Dry run reads only the two manifests from local pins or public gateways and prints JSON without pinning. The CLI checks the reviewed defaults against the prover source, ignores frontend overrides and verifies both UnixFS roots before parsing. Review any default change together with the CLI. Each circuit needs its manifest, WASM and 78 separate parts in zero-based order. The 160 roots cover about 1.3 GB of keys plus WASM and manifests. Verification covers individual files and part sizes. It does not assemble keys or run proofs.

For selected public files replace `--email` with 1–160 explicitly reviewed CIDv0s. For example, to mirror just the V2 manifest and first part:

```sh
node scripts/ipfs/mirror.mjs --local QmU4MJG8rAsfXrGb2sdFCBwcBCosDoVTPKUE5bXowe7Gx4 QmPcrRPKkVg8rN7AfvGSDDjEgrXDvnGoUD7Eq5z14d4eUc
```

Only legacy UnixFS files are supported. Limits are 64 KiB per circuit manifest, 8 MiB per part and 64 MiB per WASM or explicit file. In replication modes, missing files are requested from The Graph then Pinata's public gateway. Requests and logs disclose CIDs. Never pipe visitor input, private records or arbitrary metadata into this command.

Kubo runs offline with explicit legacy import settings. New files must reproduce their CID before import, then pass recursive pin and full byte checks. To serve retained data, run the repository under your own Kubo service after import. Keep RPC private and restrict gateway access to local content. Maintain independent backups.

## Offline static gateway

Use `--export DIR` with a stopped, trusted Kubo repository that already holds recursive pins. Each example creates a separate release. Choose an existing, trusted, single-writer parent outside the repository and web root. Use physical paths without symlinks and a fresh destination name each time.

```sh
release="$HOME/poa-email-release"
node scripts/ipfs/mirror.mjs --export "$release" --email
node scripts/ipfs/mirror.mjs --export "$HOME/poa-selected-release" QmU4MJG8rAsfXrGb2sdFCBwcBCosDoVTPKUE5bXowe7Gx4 QmPcrRPKkVg8rN7AfvGSDDjEgrXDvnGoUD7Eq5z14d4eUc
```

Only export material approved for unrestricted public distribution. Explicit lists accept 1–160 canonical CIDv0 file roots and collapse duplicates. The fixed email set includes the two verified manifests. Export never enumerates the pinset, contacts a gateway, imports content or changes pins. It uses offline recursive pin checks, bounded reads and Kubo's legacy `add --only-hash` for every file. The same size limits and exact part lengths apply.

Any missing pin, invalid file or write failure stops the export. A single rename exposes the complete `DIR/ipfs/` tree after verification. An interruption can leave a private staging directory. Publish only after a successful exit. Inspect interrupted releases offline and retry with a new name.

### Hosting and verification

Serve the finished release as the document root of a dedicated independent HTTPS static host. The release and its inner directory are owner-only by default. Grant the serving account read and directory traversal access to the finished tree only. Deploy the entire release atomically, keeping the previous release live until the switch. Keep the Kubo repository and RPC private. No running IPFS node or pinning service is needed to serve the files.

For a static release, set `NEXT_PUBLIC_IPFS_FILE_MIRROR=https://files.example.org` at frontend build time. Use a bare HTTPS origin. After local cache checks and the worker head start, this host is the first whole-file source for legacy CIDv0 reads. It can see the requested CIDs, including misses. A missing or corrupt file falls through to other verified sources. Leave this setting unset to retain the default order. Reserve `NEXT_PUBLIC_IPFS_GATEWAY` for a full gateway that supports raw blocks. For a circuit-only mirror, use `NEXT_PUBLIC_ZKEMAIL_GATEWAY=https://files.example.org/ipfs` to limit requests to the prover.

Serve anonymous GET and HEAD requests at exactly `/ipfs/<CIDv0>` with case-sensitive names, HTTP 200 and the original bytes. Return 404 for unknown paths without long-lived caching. Disable directory listings, redirects, content transformations, application fallbacks, cookies and authentication. Use these headers for successful files and allow CORS on errors too. Omit `Access-Control-Allow-Credentials`.

```http
Access-Control-Allow-Origin: *
Content-Type: application/octet-stream
X-Content-Type-Options: nosniff
Cache-Control: public, max-age=31536000, immutable
```

Check the status and headers with your actual host and app origin. Compare the downloaded bytes against the verified release. For a complete audit repeat the comparison for each exported filename.

```sh
origin=https://files.example.org
cid=QmU4MJG8rAsfXrGb2sdFCBwcBCosDoVTPKUE5bXowe7Gx4
curl -fsSI -H 'Origin: https://app.example.org' "$origin/ipfs/$cid"
(
  set -eu
  copy=$(mktemp)
  trap 'rm -f "$copy"' EXIT
  curl -fsS "$origin/ipfs/$cid" -o "$copy"
  cmp "$release/ipfs/$cid" "$copy"
)
```

## Optional Pinata copy

Use `node scripts/ipfs/mirror.mjs --pinata --email` with server-only environment variables `PINATA_JWT` (scoped upload and list access) and `PINATA_GATEWAY` (bare hostname allowing anonymous HTTPS reads). Check quota and charges first. The CLI verifies locally, skips existing [account pins](https://docs.pinata.cloud/api-reference/endpoint/ipfs/list-files), [uploads missing bytes](https://docs.pinata.cloud/api-reference/endpoint/ipfs/pin-file-to-ipfs) with CID version 0, checks the returned root, polls for pinned status and compares the entire gateway response. A gateway may fetch from peers. This check cannot establish offline provider retention.

The manual GitHub workflow accepts only the fixed email set on the default branch. Inventory is the default. Enabling replication uses the two repository secrets for that step only. The runner's local copy is temporary. A separate operator account and persistent node give independent storage.

Operations are sequential with 60-second HTTP deadlines and up to three attempts for transient reads or rate limits. Ambiguous upload errors require reconciliation on rerun. A failed inventory stops before writes. Individual failures print the stage and CID, allow remaining files to proceed and produce a nonzero exit. Rerun the same command to recheck existing copies and fill gaps. Investigate damaged local pins offline or restore to a fresh repository. Nothing is automatically deleted.
