// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { createSearchApi, createServerSearch, type VirtualItem } from '../headless'
import { createSearchBff } from '../bff'

const endpoint = 'https://example.test/api/v1/search'
const first = { id: '1', text: 'Łódź' }
const second = { id: '2', text: '🧭' }
const signal = new AbortController().signal
const headers = { 'Content-Type': 'application/x-ndjson' }

it('streams early, caps at the requested limit and closes the provider', async () => {
  const close = vi.fn()
  const handle = createSearchBff(async () => [], async function* (q, limit) {
    expect([q, limit]).toEqual(['ab', 2])
    try {
      yield []
      yield []
      yield [first]
      yield [second, first]
      throw Error('read past limit')
    } finally { close() }
  })
  const api = createSearchApi({ endpoint, limit: 2, fetch: async (url, init) => handle(new Request(url, init)) })
  const results = api.stream('ab', signal)
  expect((await results.next()).value).toEqual([first])
  expect((await results.next()).value).toEqual([second])
  expect((await results.next()).done).toBe(true)
  expect(close).toHaveBeenCalledOnce()
})

it('handles UTF-8 split at every byte and an unterminated final line', async () => {
  const data = JSON.stringify({ items: [first, second] }) + '\r\n{"done":true}'
  const bytes = new TextEncoder().encode(data)
  const body = new ReadableStream({ start(c) {
    for (const byte of bytes) c.enqueue(Uint8Array.of(byte))
    c.close()
  } })
  const api = createSearchApi({endpoint, fetch: async () => new Response(body, {headers})})
  const results = api.stream('a', signal)
  expect((await results.next()).value).toEqual([first, second])
  expect((await results.next()).done).toBe(true)
})

it.each(['', '{}', 'bad', '{"items":[{}]}', '{"error":"search_unavailable"}',
  '{"items":[{"id":"a","text":"ok"}]}', '{"items":[{"id":"a","text":"ok"},{"id":"b","text":"ok"}]}\n{"done":true}'])(
  'rejects invalid or incomplete streams (%s)', async data => {
    const api = createSearchApi({endpoint, limit: 1, fetch: async () => new Response(data, { headers })})
    const collect = async () => { for await (const batch of api.stream('a', signal)) void batch }
    await expect(collect()).rejects.toThrow()
  })

it('falls back to a JSON response', async () => {
  const handle = createSearchBff(async () => [first])
  const api = createSearchApi({endpoint, fetch: async (url, init) => handle(new Request(url, init))})
  expect((await api.stream('x', signal).next()).value).toEqual([first])
})

it('cancels the reader when the consumer stops early', async () => {
  const cancel = vi.fn()
  const body = new ReadableStream({ start(c) {
    c.enqueue(new TextEncoder().encode(JSON.stringify({ items: [first] }) + '\n'))
  }, cancel })
  const api = createSearchApi({endpoint, fetch: async () => new Response(body, {headers})})
  const results = api.stream('x', signal)
  await results.next()
  await results.return(undefined)
  expect(cancel).toHaveBeenCalledOnce()
})

it('preserves partial rows on failure and reports explicit status', async () => {
  vi.useFakeTimers()
  try {
    const onResults = vi.fn()
    const onState = vi.fn()
    const remote = createServerSearch<VirtualItem>({onResults, onState})
    remote.search('x', {onServerSearch: async function* () {
      yield [first]
      yield [second]
      throw Error('interrupted')
    }})
    await vi.runAllTimersAsync()
    expect(onResults).toHaveBeenLastCalledWith([first, second])
    expect(onState.mock.calls.map(([state]) => state.status)).toEqual(['debouncing','loading','streaming','error'])
  } finally { vi.useRealTimers() }
})

it('delivers the first batch before the source completes and forwards cancellation upstream', async () => {
  const close = vi.fn()
  const handle = createSearchBff(async () => [], async function* (_q, _limit, upstream) {
    upstream.addEventListener('abort', close)
    yield [first]
    if (!upstream.aborted) await new Promise<void>(resolve => upstream.addEventListener('abort', () => resolve()))
  })
  const api = createSearchApi({endpoint, fetch: async (url, init) => handle(new Request(url, init))})
  const controller = new AbortController()
  const reader = api.stream('x', controller.signal)
  expect((await reader.next()).value).toEqual([first])
  const next = reader.next()
  controller.abort()
  await expect(next).rejects.toMatchObject({name:'AbortError'})
  expect(close).toHaveBeenCalledOnce()
})

it('redacts exceptions after a partial result', async () => {
  const handle = createSearchBff(async () => [], async function* () {
    yield [first]
    throw new Error('confidential')
  })
  const response = await handle(new Request(endpoint + '?q=test', {headers:{Accept:'application/x-ndjson'}}))
  const body = await response.text()
  expect(body).toContain('Łódź')
  expect(body).toContain('search_unavailable')
  expect(body).not.toContain('confidential')
})
