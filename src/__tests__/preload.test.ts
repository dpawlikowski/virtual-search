import { expect, it, vi } from 'vitest'
import { createSearchApi } from '../headless'

const endpoint = 'https://example.test/api/v1/search'
const rows = [{ id: 'a', text: 'alpha' }]
const signal = new AbortController().signal

it('deduplicates speculative, immediate, and interactive work, including stream fallback', async () => {
  const send = vi.fn(async (_url: URL | RequestInfo, _init?: RequestInit) => Response.json({ items: rows }))
  const api = createSearchApi({endpoint, fetch: send})
  const pending = api.prefetch(' alpha ')
  const ready = api.preload('alpha')
  expect(await api.search('alpha', signal)).toEqual(rows)
  expect(await ready).toEqual(rows)
  await pending
  expect((await api.stream('alpha', signal).next()).value).toEqual(rows)
  expect(send).toHaveBeenCalledOnce()
  expect(send.mock.calls[0][1]?.priority).toBe('low')
})

it('expires results and bounds the per-client cache', async () => {
  vi.useFakeTimers()
  try {
    const send = vi.fn(async () => Response.json({items: rows}))
    const api = createSearchApi({endpoint, fetch: send, cacheSize: 1, cacheTtlMs: 50})
    await api.preload('1')
    await api.preload('2')
    await api.search('1', signal)
    await vi.advanceTimersByTimeAsync(51)
    await api.search('2', signal)
    expect(send).toHaveBeenCalledTimes(4)
  } finally { vi.useRealTimers() }
})

it('never caches failures or ordinary searches', async () => {
  const send = vi.fn(async () => Response.json({items: rows}))
    .mockResolvedValueOnce(new Response(null, {status: 503}))
  const api = createSearchApi({endpoint, fetch: send})
  await expect(api.prefetch('x')).resolves.toBeUndefined()
  await api.search('x', signal)
  await api.search('x', signal)
  expect(send).toHaveBeenCalledTimes(3)
})

it('isolates cancellation of consumers and explicitly clears pending work', async () => {
  const send = vi.fn((_url: URL | RequestInfo, init?: RequestInit) =>
    new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
    }))
  const api = createSearchApi({endpoint, fetch: send})
  const preload = api.preload('x')
  const consumer = new AbortController()
  const pending = api.search('x', consumer.signal)
  consumer.abort()
  await expect(pending).rejects.toMatchObject({name:'AbortError'})
  expect(send.mock.calls[0][1]?.signal?.aborted).toBe(false)
  api.clearCache()
  await expect(preload).rejects.toMatchObject({name:'AbortError'})
})

it('does not evict an in-flight interactive search for speculative work', async () => {
  let finish!: (response: Response) => void
  const send = vi.fn((_url: URL | RequestInfo, _init?: RequestInit) =>
    new Promise<Response>(resolve => { finish = resolve }))
  const api = createSearchApi({endpoint, fetch: send, cacheSize: 1})
  const preload = api.preload('a')
  const search = api.search('a', signal)
  const speculative = api.prefetch('b')
  expect(send).toHaveBeenCalledOnce()
  expect(send.mock.calls[0][1]?.priority).toBe('high')
  finish(Response.json({items: rows}))
  await Promise.all([speculative, preload])
  expect(await search).toEqual(rows)
})

it('reuses recently accessed keys and invalidates completed entries', async () => {
  const send = vi.fn(async () => Response.json({items: rows}))
  const api = createSearchApi({endpoint, fetch: send, cacheSize: 2})
  await api.preload('a')
  await api.preload('b')
  await api.search('a', signal)
  await api.preload('c')
  await api.search('a', signal)
  expect(send).toHaveBeenCalledTimes(3)
  await api.search('b', signal)
  api.clearCache()
  await api.search('a', signal)
  expect(send).toHaveBeenCalledTimes(5)
})
