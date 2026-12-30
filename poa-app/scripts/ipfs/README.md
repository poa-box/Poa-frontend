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

Only legacy UnixFS files are supported. Limits are 64 KiB per circuit manifest, 8 MiB per part and 64 MiB per WASM or explicit file. Missing files are requested from The Graph then Pinata's public gateway. Requests and logs disclose CIDs. Never pipe visitor input, private records or arbitrary metadata into this command.

Kubo runs offline with explicit legacy import settings. New files must reproduce their CID before import, then pass recursive pin and full byte checks. To serve retained data, run the repository under your own Kubo service after import. Keep RPC private and restrict gateway access to local content. Maintain independent backups.

## Optional Pinata copy

Use `node scripts/ipfs/mirror.mjs --pinata --email` with server-only environment variables `PINATA_JWT` (scoped upload and list access) and `PINATA_GATEWAY` (bare hostname allowing anonymous HTTPS reads). Check quota and charges first. The CLI verifies locally, skips existing [account pins](https://docs.pinata.cloud/api-reference/endpoint/ipfs/list-files), [uploads missing bytes](https://docs.pinata.cloud/api-reference/endpoint/ipfs/pin-file-to-ipfs) with CID version 0, checks the returned root, polls for pinned status and compares the entire gateway response. A gateway may fetch from peers. This check cannot establish offline provider retention.

The manual GitHub workflow accepts only the fixed email set on the default branch. Inventory is the default. Enabling replication uses the two repository secrets for that step only. The runner's local copy is temporary. A separate operator account and persistent node give independent storage.

Operations are sequential with 60-second HTTP deadlines and up to three attempts for transient reads or rate limits. Ambiguous upload errors require reconciliation on rerun. A failed inventory stops before writes. Individual failures print the stage and CID, allow remaining files to proceed and produce a nonzero exit. Rerun the same command to recheck existing copies and fill gaps. Investigate damaged local pins offline or restore to a fresh repository. Nothing is automatically deleted.
