import { pipeline } from 'node:stream/promises'
import { createServer } from 'node:http'
import { createSearchBff } from '@virtual-search/core/bff'
import { EMAIL_ITEMS, NEWS_ITEMS } from './data.ts'

const records = [...EMAIL_ITEMS, ...NEWS_ITEMS].map(({ id, text, type }) => ({
  row: { id, text, type }, normalized: text.toLowerCase(),
}))

async function* batches(query, limit, signal) {
  const term = query.toLowerCase()
  let batch = []
  for (const { row, normalized } of records) {
    if (signal.aborted) return
    if (!normalized.includes(term)) continue
    batch.push(row)
    if (batch.length === 8 || batch.length === limit) {
      yield batch
      limit -= batch.length
      if (!limit) return
      batch = []
    }
  }
  if (batch.length) yield batch
}

const handle = createSearchBff(async (...args) => {
  const rows = []
  for await (const batch of batches(...args)) rows.push(...batch)
  return rows
}, batches)

export const server = createServer(async (req, res) => {
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  try {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname !== '/api/v1/search') return res.writeHead(404).end()
    const response = await handle(new Request(url, {
      method: req.method, headers: { Accept: req.headers.accept ?? "application/json" }, signal: controller.signal,
    }))
    res.writeHead(response.status, Object.fromEntries(response.headers))
    await pipeline(response.body, res)
  } catch {
    if (res.headersSent) res.destroy()
    else if (!res.destroyed) res.writeHead(500).end()
  }
})

if (import.meta.main) {
  server.listen(8787, '127.0.0.1', () =>
    console.log('Search BFF listening at http://127.0.0.1:8787/api/v1/search'))
}
