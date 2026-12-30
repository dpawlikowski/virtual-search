interface Entry<T> {
  controller: AbortController
  result: Promise<T[]>
  expires: number
  demanded: boolean
}

/** A consumer may leave without cancelling a preload shared with another consumer. */
function subscribe<T>(result: Promise<T[]>, signal: AbortSignal): Promise<T[]> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    result.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

export function createWarmCache<T>(
  load: (query: string, signal: AbortSignal, priority: 'high' | 'low') => Promise<T[]>,
  capacity: number, ttl: number
) {
  if (!Number.isSafeInteger(capacity) || capacity < 1 || !Number.isFinite(ttl) || ttl < 0) {
    throw new RangeError('Invalid search cache configuration')
  }
  const entries = new Map<string, Entry<T>>()

  function get(key: string) {
    const entry = entries.get(key)
    if (!entry) return
    entries.delete(key)
    if (entry.expires <= Date.now()) return
    entries.set(key, entry)
    return entry
  }

  function warm(query: string, priority: 'high' | 'low'): Promise<T[]> {
    const key = query.trim()
    if (!key) return Promise.resolve([])
    const existing = get(key)
    if (existing) {
      if (priority === 'high') existing.demanded = true
      return existing.result
    }
    if (entries.size >= capacity) {
      // Only evict completed rows or unclaimed speculation.
      const candidate = [...entries].find(([, e]) => e.expires !== Infinity || !e.demanded)
      if (!candidate) {
        if (priority === 'low') return Promise.resolve([])
        return load(key, new AbortController().signal, priority)
      }
      const [oldest, evicted] = candidate
      entries.delete(oldest)
      if (evicted.expires === Infinity) evicted.controller.abort()
    }
    const controller = new AbortController()
    const result = load(key, controller.signal, priority)
    const entry = { controller, result, expires: Infinity, demanded: priority === 'high' }
    entries.set(key, entry)
    result.then(
      () => { entry.expires = Date.now() + ttl },
      () => { if (entries.get(key) === entry) entries.delete(key) },
    )
    return result
  }

  return {
    read(key: string, signal: AbortSignal) {
      const entry = get(key)
      if (!entry) return
      signal.throwIfAborted()
      entry.demanded = true
      return subscribe(entry.result, signal)
    },
    preload: (query: string) => warm(query, 'high'),
    async prefetch(query: string) {
      try { await warm(query, 'low') } catch { /* Speculative misses are retried on demand. */ }
    },
    clearCache() {
      for (const entry of entries.values()) entry.controller.abort()
      entries.clear()
    },
  }
}
