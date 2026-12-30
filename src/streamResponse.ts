import { isItem, NDJSON } from './contract.js'
import type { VirtualItem } from './search/types.js'

export type StreamProvider<T extends VirtualItem> =
  (query: string, limit: number, signal: AbortSignal) => AsyncIterable<readonly T[]>

export function streamResponse<T extends VirtualItem>(
  provider: StreamProvider<T>, query: string, limit: number, signal: AbortSignal, headers: HeadersInit
) {
  const controller = new AbortController()
  const encoder = new TextEncoder()
  const encode = (data: unknown) => encoder.encode(JSON.stringify(data) + '\n')
  const iterator = provider(query, limit, controller.signal)[Symbol.asyncIterator]()
  let remaining = limit

  function stop() {
    signal.removeEventListener('abort', abort)
    if (controller.signal.aborted) return
    controller.abort()
    void iterator.return?.().catch(() => {})
  }
  let output: ReadableStreamDefaultController<Uint8Array>
  function abort() {
    output.error(signal.reason)
    stop()
  }
  const body = new ReadableStream<Uint8Array>({
    start(target) {
      output = target
      signal.addEventListener('abort', abort, { once: true })
      if (signal.aborted) abort()
    },
    async pull(target) {
      try {
        // Empty provider pages must not leave a pending read waiting forever.
        let next = await iterator.next()
        while (!controller.signal.aborted && !next.done && !next.value.length) {
          next = await iterator.next()
        }
        if (controller.signal.aborted) return
        if (!next.done) {
          const items = next.value.slice(0, remaining)
          if (!items.every(isItem)) throw new TypeError('Invalid provider result')
          remaining -= items.length
          if (items.length) target.enqueue(encode({ items }))
          if (remaining) return
        }
        target.enqueue(encode({ done: true }))
      } catch {
        if (controller.signal.aborted) return
        target.enqueue(encode({ error: 'search_unavailable' }))
      }
      target.close()
      stop()
    },
    cancel: stop,
  })
  const responseHeaders = new Headers(headers)
  responseHeaders.set('Content-Type', NDJSON + '; charset=utf-8')
  return new Response(body, { headers: responseHeaders })
}
