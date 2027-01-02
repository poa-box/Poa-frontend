import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

function simulation(t, arch, fail = '') {
  const root = mkdtempSync(join(tmpdir(), 'install-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const bin = join(root, 'mock'); mkdirSync(bin)
  const home = join(root, 'home'); mkdirSync(home)
  const mock = (name, source) => writeFileSync(join(bin, name), '#!/bin/sh\nset -eu\n' + source + '\n', {mode:0o755})
  mock('id', 'echo 1000')
  mock('uname', 'case "$1" in -s) echo Linux;; -m) echo "$TEST_ARCH";; esac')
  mock('curl', `out=; url=
while [ "$#" -gt 0 ]; do
  case "$1" in -o) out=$2; shift 2;; https://*) url=$1; shift;; *) shift;; esac
done
printf '%s\\n' "$url" >> "$TEST_LOG"
case "$out" in
  release.json) printf '{"tag_name":"v0.43.2","assets":[{"name":"kubo_v0.43.2_linux-amd64.tar.gz","browser_download_url":"https://github.com/ipfs/kubo/releases/download/v0.43.2/kubo_v0.43.2_linux-amd64.tar.gz","digest":"sha256:%064d"}]}\\n' 0 > "$out";;
  sums) printf '%064d  node-v22.23.2-linux-x64.tar.xz\\n' 0 > "$out";;
  *) : > "$out";;
esac`)
  for (const n of ['sha256sum','sha512sum']) mock(n, `cat >/dev/null; [ "$TEST_FAIL" != "${n}" ]`)
  mock('tar', `for last do :; done
mkdir -p "$(dirname "$last")"
cat > "$last" <<'SH'
#!/bin/sh
printf '%s\\n' "$*" >> "$TEST_LOG"
SH
chmod 755 "$last"`)
  const env = { ...process.env, HOME:home, PATH:bin + ':' + process.env.PATH, TEST_ARCH:arch, TEST_FAIL:fail, TEST_LOG:join(root,'log') }
  const run = (...args) => spawnSync('sh', [join(import.meta.dirname,'install.sh'), ...args], {env, encoding:'utf8'})
  return { run, home, log: () => readFileSync(env.TEST_LOG,'utf8') }
}
for (const [arch, profile, nodeArch, kuboArch, heap] of [['x86_64','server','x64','amd64',768],['aarch64','pi3','arm64','arm64',96]]) {
  test('installer selects ' + arch + ' downloads, profile, and launcher, refuses overwrite', t => {
    const s = simulation(t, arch)
    const r = s.run('--profile',profile); assert.equal(r.status,0,r.stderr)
    assert.match(s.log(),new RegExp('linux-' + nodeArch + '\\.tar\\.xz'))
    assert.match(s.log(),new RegExp('linux-' + kuboArch + '\\.tar\\.gz'))
    assert.match(s.log(),new RegExp('node init --profile ' + profile))
    assert.match(readFileSync(join(s.home,'.local/bin/poa'),'utf8'),new RegExp('max-old-space-size=' + heap))
    assert.notEqual(s.run('--profile',profile).status,0)
  })
}
test('installer fails on checksum mismatch and unsupported architecture without creating repo', t => {
  for (const [arch, fail] of [['x86_64','sha256sum'],['aarch64','sha256sum'],['armv7l','']]) {
    const s = simulation(t,arch,fail)
    assert.notEqual(s.run().status,0)
    assert.equal(existsSync(join(s.home,'.poa')),false)
  }
})
