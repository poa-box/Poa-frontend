#!/bin/sh
# Fresh, per-user installation for 64-bit Raspberry Pi OS. No sudo or global installs.
set -eu
umask 077
[ "$(id -u)" != 0 ] && [ "$(uname -s)" = Linux ] && [ "$(uname -m)" = aarch64 ] || {
  echo "Run as your normal user on 64-bit Raspberry Pi OS." >&2
  exit 1
}
src=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
bundled=0
if [ "${1:-}" = --bundled-kubo ]; then
  shift
  bundled=1
  [ -f "$src/kubo-linux-arm64" ] || { echo "Use the complete Poa bundle for --bundled-kubo." >&2; exit 1; }
fi
home="$HOME/.poa"
for path in "$home" "$HOME/.local/bin/poa" "$HOME/.config/systemd/user/poa-node.service"; do
  if [ -e "$path" ] || [ -L "$path" ]; then
    echo "Already present, leaving it untouched — $path" >&2
    exit 1
  fi
done
for tool in tar xz curl sha256sum install; do command -v "$tool" >/dev/null; done
tmp=$(mktemp -d "$HOME/.poa-installer.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cd "$tmp"
if [ "$bundled" = 1 ]; then
  mkdir kubo
  install -m 700 "$src/kubo-linux-arm64" kubo/ipfs
  echo '3ee826b33ba64d918d4f1c811a9032a1cd3e3e24f5026e49884c5a185b7052a5  kubo/ipfs' | sha256sum -c -
else
  curl --proto '=https' --proto-redir '=https' -fsSL --retry 3 -o kubo.tar.gz \
    https://github.com/ipfs/kubo/releases/download/v0.43.2/kubo_v0.43.2_linux-arm64.tar.gz
  echo '5a9115f2d2ce64c60c3a9d0743c3e47d723bcd9b0fff76af730eab0b49c0be62  kubo.tar.gz' | sha256sum -c -
  tar -xzf kubo.tar.gz kubo/ipfs
fi
curl --proto '=https' --proto-redir '=https' -fsSL --retry 3 -o node.tar.xz \
  https://nodejs.org/dist/v22.23.2/node-v22.23.2-linux-arm64.tar.xz
echo 'fff4078c5def658577f92c88db7db3bc0072924bfb93fe52c1e744a54e94abb8  node.tar.xz' | sha256sum -c -
tar -xJf node.tar.xz node-v22.23.2-linux-arm64/bin/node
./node-v22.23.2-linux-arm64/bin/node --version
./kubo/ipfs version
mkdir "$home"
mkdir -p "$home/bin" "$home/community" "$HOME/.local/bin" "$HOME/.config/systemd/user"
install -m 700 node-v22.23.2-linux-arm64/bin/node kubo/ipfs "$home/bin/"
for file in chains cli kubo sync inventory retrieve organizations cid; do
  install -m 600 "$src/$file.mjs" "$home/community/"
done
install -m 600 "$src/poa-node.service" "$HOME/.config/systemd/user/"
cat > "$HOME/.local/bin/poa" <<'SH'
#!/bin/sh
exec "$HOME/.poa/bin/node" --max-old-space-size=96 "$HOME/.poa/community/cli.mjs" "$@"
SH
chmod 700 "$HOME/.local/bin/poa"
unset POA_HOME POA_EXTERNAL_KUBO
"$HOME/.local/bin/poa" node init --profile pi3
for name in "$@"; do "$HOME/.local/bin/poa" node follow "$name"; done
echo 'Ready. Run ~/.local/bin/poa node start or enable the poa-node.service user unit.'
