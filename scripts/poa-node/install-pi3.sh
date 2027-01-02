#!/bin/sh
# Per-user installer for Linux x86_64 and aarch64, including Pi 3.
set -eu
umask 077
src=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
profile=pi3
bundled=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --profile) [ "$#" -ge 2 ] || exit 2; profile=$2; shift 2;;
    --bundled-kubo) bundled=1; shift;;
    --) shift; break;;
    -*) echo "Unknown option: $1" >&2; exit 2;;
    *) break;;
  esac
done
case "$profile" in pi3) heap=96;; standard) heap=256;; server) heap=768;; *) echo "Invalid profile" >&2; exit 2;; esac
[ "$(id -u)" != 0 ] && [ "$(uname -s)" = Linux ] || {
  echo "Run as your normal Linux user." >&2; exit 1;
}
case "$(uname -m)" in
  aarch64|arm64) nodearch=arm64; kuboarch=arm64;;
  x86_64|amd64) nodearch=x64; kuboarch=amd64;;
  *) echo "64-bit ARM or x86 Linux required" >&2; exit 1;;
esac
if [ "$bundled" = 1 ]; then
  [ "$kuboarch" = arm64 ] && [ -f "$src/kubo-linux-arm64" ] || {
    echo "Bundled Kubo is available only with the complete ARM64 bundle." >&2; exit 1;
  }
fi
home="$HOME/.poa"
for path in "$home" "$HOME/.local/bin/poa" "$HOME/.config/systemd/user/poa-node.service"; do
  if [ -e "$path" ] || [ -L "$path" ]; then
    echo "Already present, leaving it untouched — $path" >&2; exit 1
  fi
done
for tool in tar xz curl sha256sum install awk; do command -v "$tool" >/dev/null; done
tmp=$(mktemp -d "$HOME/.poa-installer.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cd "$tmp"
download() { curl --proto '=https' --proto-redir '=https' -fsSL --connect-timeout 15 --max-time 600 --retry 3 -o "$1" "$2"; }
if [ "$bundled" = 1 ]; then
  mkdir kubo
  install -m 700 "$src/kubo-linux-arm64" kubo/ipfs
  echo '3ee826b33ba64d918d4f1c811a9032a1cd3e3e24f5026e49884c5a185b7052a5  kubo/ipfs' | sha256sum -c -
else
  asset="kubo_v0.43.2_linux-$kuboarch.tar.gz"
  if [ "$kuboarch" = arm64 ]; then
    download "$asset" "https://github.com/ipfs/kubo/releases/download/v0.43.2/$asset"
    echo "5a9115f2d2ce64c60c3a9d0743c3e47d723bcd9b0fff76af730eab0b49c0be62  $asset" | sha256sum -c -
  else
    # The dist.ipfs.tech host is not reachable from every network.
    # Obtain the publisher's SHA-256 release-asset digest from GitHub's
    # official release metadata; validate the unique name and fixed URL.
    command -v python3 >/dev/null
    base="https://github.com/ipfs/kubo/releases/download/v0.43.2/$asset"
    download release.json https://api.github.com/repos/ipfs/kubo/releases/tags/v0.43.2
    digest=$(python3 - "$asset" "$base" <<'PYTHON'
import json, re, sys
with open("release.json", encoding="utf-8") as f:
    release = json.load(f)
assets = [a for a in release["assets"] if a.get("name") == sys.argv[1]]
if release.get("tag_name") != "v0.43.2" or len(assets) != 1:
    sys.exit("Unexpected Kubo release metadata")
asset = assets[0]
digest = asset.get("digest") or ""
if asset.get("browser_download_url") != sys.argv[2] or not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
    sys.exit("Missing or invalid official Kubo asset digest")
print(digest.split(":", 1)[1])
PYTHON
)
    download "$asset" "$base"
    printf '%s  %s\n' "$digest" "$asset" | sha256sum -c -
  fi
  tar -xzf "$asset" kubo/ipfs
fi
asset="node-v22.23.2-linux-$nodearch.tar.xz"
download "$asset" "https://nodejs.org/dist/v22.23.2/$asset"
if [ "$nodearch" = arm64 ]; then
  echo "fff4078c5def658577f92c88db7db3bc0072924bfb93fe52c1e744a54e94abb8  $asset" | sha256sum -c -
else
  download sums https://nodejs.org/dist/v22.23.2/SHASUMS256.txt
  digest=$(awk -v f="$asset" '$2==f {d=$1; n++} END {if(n!=1) exit 1; print d}' sums)
  [ "${#digest}" = 64 ] || exit 1
  case "$digest" in *[!0-9a-fA-F]*) exit 1;; esac
  printf '%s  %s\n' "$digest" "$asset" | sha256sum -c -
fi
tar -xJf "$asset" "node-v22.23.2-linux-$nodearch/bin/node"
"./node-v22.23.2-linux-$nodearch/bin/node" --version
./kubo/ipfs version
# Verify the source package before writing anything to the installation.
for file in chains cli config kubo sync inventory retrieve organizations cid frontend maintenance; do
  [ -f "$src/$file.mjs" ] || { echo "Incomplete Poa source package" >&2; exit 1; }
done
mkdir "$home"
mkdir -p "$home/bin" "$home/community" "$HOME/.local/bin" "$HOME/.config/systemd/user"
install -m 700 "node-v22.23.2-linux-$nodearch/bin/node" kubo/ipfs "$home/bin/"
for file in chains cli config kubo sync inventory retrieve organizations cid frontend maintenance; do
  install -m 600 "$src/$file.mjs" "$home/community/"
done
install -m 600 "$src/poa-node.service" "$HOME/.config/systemd/user/"
cat > "$HOME/.local/bin/poa" <<SH
#!/bin/sh
exec "\$HOME/.poa/bin/node" --max-old-space-size=$heap "\$HOME/.poa/community/cli.mjs" "\$@"
SH
chmod 700 "$HOME/.local/bin/poa"
unset POA_HOME POA_EXTERNAL_KUBO
"$HOME/.local/bin/poa" node init --profile "$profile"
for name in "$@"; do "$HOME/.local/bin/poa" node follow "$name"; done
echo 'Ready. Run ~/.local/bin/poa node start or enable the poa-node.service user unit.'
