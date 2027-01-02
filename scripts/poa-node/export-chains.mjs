// Build-time only. Ship the public chain defaults without the app's dependency tree or API keys.
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'

const require = createRequire(new URL('../../poa-app/package.json', import.meta.url))
const { NETWORKS } = require('@poa-box/core/chains')
const data = Object.fromEntries(['arbitrum', 'gnosis'].map(key => {
  const { chainId, subgraphUrl } = NETWORKS[key]
  const endpoint = new URL(subgraphUrl)
  if (endpoint.origin !== 'https://api.studio.thegraph.com' || endpoint.username || endpoint.password ||
      endpoint.search || endpoint.hash || !endpoint.pathname.startsWith('/query/')) throw Error('Expected public Studio endpoint')
  return [chainId, subgraphUrl]
}))
const source = '// Generated from @poa-box/core/chains by export-chains.mjs\nexport default Object.freeze(' + JSON.stringify(data, null, 2) + ')\n'
const dest = new URL('./chains.mjs', import.meta.url)
if (process.argv.includes('--check')) {
  if (readFileSync(dest, 'utf8') !== source) throw Error('Regenerate the public chain endpoints')
} else writeFileSync(dest, source)
