import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { server } from '../demo/bff.mjs'
import { createSearchApi } from '@virtual-search/core/headless'

server.listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  const endpoint = `http://127.0.0.1:${server.address().port}/api/v1/search`
  let requests = 0
  const api = createSearchApi({
    endpoint, limit: 21,
    fetch(...args) {
      requests++
      return fetch(...args)
    },
  })
  const signal = AbortSignal.timeout(10000)
  const batches = []
  for await (const batch of api.stream('a', signal)) batches.push(batch)
  assert.deepEqual(batches.map(batch => batch.length), [8, 8, 5])
  assert.deepEqual(await api.search('a', signal), batches.flat())
  const speculative = api.prefetch('team')
  const ready = api.preload('team')
  const rows = await api.search('team', signal)
  await speculative
  assert.ok(rows.length)
  assert.deepEqual(await ready, rows)
  assert.equal(requests, 3)
  assert.equal((await fetch(endpoint + '?q=test&limit=101')).status, 400)
  console.log('HTTP passed: NDJSON [8, 8, 5], JSON parity, shared warm request, invalid limit.')
} finally {
  server.close()
  server.closeAllConnections()
}
