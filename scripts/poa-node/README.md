# Poa community node

Keep a local copy of an organization's public files and serve them to IPFS peers. Each volunteer chooses which organizations to follow. No wallet, signing key, API key or paid pinning account is needed. This is a standalone CLI. If you already use the separate Poa governance CLI, use an explicit path for the community CLI so the two commands don't conflict.

## Raspberry Pi 3 on Ethernet

Use a fresh 64-bit Raspberry Pi OS installation with wired Internet and several GiB free. Run as your regular user. From the root of a source checkout, install the node and follow four organizations with

```sh
sh scripts/poa-node/install-pi3.sh poa dcp argus-ii kubi
```

If you downloaded the release archive, use this installation command sequence instead.

```sh
tar -xzf poa-community-node-0.3.0.tgz
cd package
sh install-pi3.sh poa dcp argus-ii kubi
```

After either installation, start the node in the foreground.

```sh
export PATH="$HOME/.local/bin:$PATH"
poa node start
```

The installer requires curl, xz, tar, sha256sum and install. It downloads the pinned ARM64 builds of [Node 22.23.2](https://nodejs.org/dist/v22.23.2/) and [Kubo 0.43.2](https://github.com/ipfs/kubo/releases/tag/v0.43.2), checks both SHA-256 digests, then installs inside your home directory. It refuses to overwrite an existing installation. Omit the four names to start with no follows. Each device generates its own identity. Never copy another node's Kubo configuration.

The complete Poa bundle also includes a Linux ARM64 build of the [Poa Kubo fork](https://github.com/hudsonhrh/kubo/tree/perf/poa-0.43.2). To opt in on a fresh Pi, run `sh install-pi3.sh --bundled-kubo poa dcp argus-ii kubi` from the bundle's `pi3` folder. This uses the adjacent `kubo-linux-arm64` binary after checking its SHA-256 digest. The fork adds garbage collection and Go client changes to Kubo 0.43.2. It requires separate maintenance when upstream releases fixes. The standalone archive and the default command use the official release.

The foreground process refreshes immediately, then hourly. To keep the Pi serving after logout or reboot, stop the foreground process with Ctrl+C and enable the installed user service. The last command may require administrator approval on the Pi.

```sh
systemctl --user daemon-reload
systemctl --user enable --now poa-node.service
loginctl enable-linger "$USER"
```

Use `systemctl --user status poa-node.service` to inspect it and `systemctl --user disable --now poa-node.service` to stop it. The service keeps the repository and subscriptions on disk. A router or firewall can limit incoming peer connections. The node uses a random TCP swarm port. Never expose the local gateway or control socket to the Internet.

## Other Linux and macOS hosts

Install Node 22 and Kubo 0.43.2. From this repository, run `npm install --global ./scripts/poa-node` if you want the standalone executable and have no other `poa` command. To avoid installing globally, replace `poa` with `node scripts/poa-node/cli.mjs` below.

```sh
poa node init
poa node follow poa
poa node follow dcp
poa node follow argus-ii
poa node follow kubi
poa node start
```

Use `poa node init --profile pi3` on a small fresh host. Profile selection is fixed at initialization. By default the node creates a private repository at `~/.poa/ipfs`. Set `POA_HOME` to a short absolute path in a private directory for a separate installation. An existing conventional `~/.ipfs` is never used. The earlier Poa snapshot can be adopted only if its inventory, private socket, local gateway and pinned-only advertising settings are present.

## Manage your subscriptions

- `poa node status` prints identities, current daemon connectivity and the last refresh results. The total pin count includes any earlier snapshot.
- `poa node follow "Kansas Blockchain"` and `poa node follow kubi` identify the same organization. DCP means Decentral Park. Argus 2 resolves to Argus II. The legacy Argus is excluded by its authority status. The CLI supports other eligible organizations too. When names collide, use the exact chain and ID the CLI prints.
- `poa node sync --dry-run` compares live public references to the local pin list without downloading files or changing the retry schedule. `poa node sync` refreshes immediately. Both require the running daemon. A launch scheduler can use `sync --wait` to wait up to a minute for startup. A partial refresh exits with code 2. Successful pins remain available.
- If providers cannot supply a file, the node waits one hour before retrying, then two hours, then four hours between attempts. It checks the schedule at each refresh. Newly listed files get priority and the node still checks all organizations every hour. Use `poa node sync --retry-now` to bypass the wait for one pass. The current public inventory, verification and resource limits still apply.
- `poa node unfollow <chainId:organizationId>` stops future updates. Existing pins remain on disk, including files shared across organizations. Review stored files before manually removing any pins.

## What gets shared

Each follow saves the chain and organization ID. Each pass verifies indexed membership authority and reads a consistent snapshot from Poa's public Arbitrum and Gnosis indexes. The inventory covers explicit public file references for organization metadata, logos, project folders, projects, original task descriptions, proposals, polls, active learning modules, roles and role images. It excludes member profiles, email, submissions, messages and arbitrary links inside content. It never follows embedded URLs, follows a redirect to a different organization, or falls back to a prior inventory after an authority check fails.

Up to four consecutive follows on one chain share a lookup. Standard nodes can check two independent chains concurrently. The Pi checks one at a time. Oversized queries and responses split into smaller requests. A failed shared request can leave that group unrefreshed until the next scan. An invalid authority or file row excludes only its own organization.

The node does not clone the blockchain, the index database, or every upload. It does not install the separate Poa website and email verification snapshot. Index availability, public gateways and source data determine coverage. A public reference can point to unavailable or untrusted bytes. A matching CID proves the bytes match the reference. Treat the contents as untrusted.

The node asks The Graph and Pinata for files missing from its pin list. A bounded peer fallback handles raw images and single-block files. Requests reveal the identifiers to providers and the node advertises pins on the public IPFS network. Peers can request public content. Kubo may temporarily cache requested blocks, even if rejected. Pinning requires a matching UnixFS or raw identifier and byte-for-byte local read-back. Kubo advertises pinned content, binds its no-fetch gateway to 127.0.0.1 port 8180 and uses a private Unix control socket. Keep the home directory private.

| Resource | Standard | Pi 3 |
| --- | ---: | ---: |
| Concurrent file requests | 3 | 1 |
| Kubo Go memory target | 256 MiB | 160 MiB |
| File attempts per refresh | 512 | 128 |
| New file bytes per refresh, up to | 256 MiB | 64 MiB |
| Connection manager low / high | 20 / 40 | 12 / 24 |

Memory and connection targets are soft. The Pi profile also uses two announcement workers with four provider connections each, batches announcements, and limits the Node heap to 96 MiB in its launcher. See [Kubo provider configuration](https://github.com/ipfs/kubo/blob/v0.43.2/docs/config.md#providedhtmaxworkers). Downloads stay in memory until validated. Only active pins, Kubo's working data and a small status file need persistent storage. Actual network traffic includes failed requests, public peer traffic and announcements. Outgoing bandwidth is uncapped.

Both profiles use 8 MiB per UnixFS file, 1 MiB per raw image, up to 32 follows, 10,000 file references per pass, and a 12-minute sync deadline. New imports stop before reaching the 90% watermark of Kubo's 2 GB storage target or the 1 GiB free disk reserve. These checks cannot limit other processes or automatically reclaim pinned data. See `community.json` for follows and `community-status.json` for the most recent public inventory, missing files and retry cursor.

## Development

Run from the repository root with Node 22. The runtime has no external npm dependencies. The network map is exported from the frontend's installed `@poa-box/core/chains` for the two supported production networks. Run `node scripts/poa-node/export-chains.mjs` after network changes. The integration test uses an isolated local-only Kubo repository and checks shutdown, restart, content verification and storage.

```sh
POA_TEST_KUBO="$(command -v ipfs)" node --test scripts/poa-node/*.test.mjs
```
