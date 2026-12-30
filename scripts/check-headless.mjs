import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'

// Run via npm after build:lib. Keep the consumer outside the workspace so
// React and its declarations cannot resolve from the development install.
const npm = process.env.npm_execpath
const cwd = mkdtempSync(join(tmpdir(), 'virtual-search-consumer-'))
const run = (...args) => execFileSync(process.execPath, args, { cwd, stdio: 'inherit' })

try {
  const packed = execFileSync(process.execPath, [
    npm, 'pack', '--json', '--ignore-scripts', '--pack-destination', cwd,
  ], { encoding: 'utf8' })
  const [{ filename }] = JSON.parse(packed)
  writeFileSync(join(cwd, 'package.json'), '{"private":true}')
  run(npm, 'install', '--ignore-scripts', '--no-audit', '--no-fund', './' + filename)

  const consumer = createRequire(join(cwd, 'consumer.mjs'))
  for (const dep of ['react', 'react-dom', '@tanstack/react-virtual']) {
    try {
      consumer.resolve(dep)
    } catch (error) {
      if (error.code === 'MODULE_NOT_FOUND') continue
      throw error
    }
    throw new Error('Unexpected UI dependency: ' + dep)
  }

  writeFileSync(join(cwd, 'consumer.mts'), `
    import { createSearchApi, createSearchFacade, miniSearchStrategy,
      type SearchStrategy, type VirtualItem } from '@virtual-search/core/headless'
    import { createSearchBff } from '@virtual-search/core/bff'

    const strategy: SearchStrategy<VirtualItem> = (rows, fields) => {
      const base = miniSearchStrategy(rows, fields)
      return {
        setItems: next => base.setItems(next),
        search: query => base.search(query, { exactMatch: true }),
      }
    }
    const engine = createSearchFacade<VirtualItem>({ items: [], strategy })
    const handle = createSearchBff(async query => [{ id: 'hit', text: query }])
    const api = createSearchApi({
      endpoint: 'https://example.test/api/v1/search',
      fetch: (url, init) => handle(new Request(url, init)),
    })
    engine.setItems(await api.search('hello', new AbortController().signal))
    if (engine.search('ell')[0]?.itemId !== 'hit') throw new Error('Missing literal match')
  `)
  run(resolve('node_modules/typescript/bin/tsc'), '--strict', '--module', 'nodenext',
    '--target', 'es2022', 'consumer.mts')
  run('consumer.mjs')
  console.log('Headless package works without React.')
} finally {
  rmSync(cwd, { recursive: true, force: true, maxRetries: 3 })
}
