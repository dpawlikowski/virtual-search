import { createWarmCache } from './warmCache.js'
import type { VirtualItem } from './search/types.js'
import { DEFAULT_LIMIT, isItem, MAX_QUERY, validLimit, NDJSON } from './contract.js'

interface ApiOptions {
  endpoint?: string
  limit?: number
  fetch?: typeof fetch
  cacheSize?: number
  cacheTtlMs?: number
}

export interface SearchApi<T> {
  preload(query: string): Promise<T[]>
  prefetch(query: string): Promise<void>
  clearCache(): void
  search(query: string, signal: AbortSignal): Promise<T[]>
  stream(query: string, signal: AbortSignal): AsyncGenerator<T[], void>
}

async function* frames(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const cancel = () => { void reader.cancel().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  let buffer = ''
  try {
    while (true) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      signal.throwIfAborted()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : lines.pop()!
      for (const line of lines) {
        if (line.length > 1048576) throw new RangeError('Search frame too large')
        if (line.trim()) yield JSON.parse(line) as unknown
      }
      if (done) return
      if (buffer.length > 1048576) throw new RangeError('Search frame too large')
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    try { await reader.cancel() } finally { reader.releaseLock() }
  }
}

export function createSearchApi<T extends VirtualItem>(
  options: ApiOptions & { isResult: (value: unknown) => value is T }
): SearchApi<T>
export function createSearchApi(options?: ApiOptions): SearchApi<VirtualItem>
export function createSearchApi({
  endpoint = '/api/v1/search', limit = DEFAULT_LIMIT, fetch: send = fetch, isResult,
  cacheSize = 8, cacheTtlMs = 15000,
}: ApiOptions & { isResult?: (value: unknown) => boolean } = {}): SearchApi<VirtualItem> {
  if (!validLimit(limit)) throw new RangeError('Invalid search limit')

  async function request(q: string, signal: AbortSignal, accept: string, priority: RequestPriority = 'auto') {
    signal.throwIfAborted()
    if (q.length > MAX_QUERY) throw new RangeError('Search query too long')
    const url = new URL(endpoint, globalThis.location?.href)
    url.searchParams.set('q', q)
    url.searchParams.set('limit', String(limit))
    const response = await send(url, { signal, priority, headers: { Accept: accept } })
    if (!response.ok) throw new Error(`Search failed (HTTP ${response.status})`)
    return response
  }

  function validate(payload: unknown, remaining: number): VirtualItem[] {
    const items = (payload as { items?: unknown } | null)?.items
    if (!Array.isArray(items) || items.length > remaining ||
      !items.every(item => isItem(item) && (!isResult || isResult(item)))) {
      throw new TypeError('Invalid search response')
    }
    return items
  }

  async function load(q: string, signal: AbortSignal, priority: RequestPriority = 'auto') {
    const response = await request(q, signal, 'application/json', priority)
    const payload: unknown = await response.json()
    signal.throwIfAborted()
    return validate(payload, limit)
  }

  const cache = createWarmCache(load, cacheSize, cacheTtlMs)
  return {
    preload: cache.preload,
    prefetch: cache.prefetch,
    clearCache: cache.clearCache,
    async search(query, signal) {
      const q = query.trim()
      if (!q) return []
      return cache.read(q, signal) ?? load(q, signal)
    },
    async *stream(query, signal) {
      const q = query.trim()
      if (!q) return
      const cached = cache.read(q, signal)
      if (cached) {
        const rows = await cached
        if (rows.length) yield rows
        return
      }
      const response = await request(q, signal, NDJSON)
      if (response.headers.get('content-type')?.split(';')[0].trim() !== NDJSON) {
        const items = validate(await response.json(), limit)
        if (items.length) yield items
        return
      }
      if (!response.body) throw new Error('Missing stream')
      let remaining = limit
      for await (const frame of frames(response.body, signal)) {
        signal.throwIfAborted()
        if (frame && typeof frame === 'object') {
          if ('error' in frame) throw new Error('Search stream failed')
          if ('done' in frame && frame.done === true && !('items' in frame)) return
        }
        const items = validate(frame, remaining)
        remaining -= items.length
        if (items.length) yield items
      }
      throw new Error('Incomplete search stream')
    },
  }
}
