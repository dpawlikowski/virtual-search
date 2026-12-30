import { streamResponse, type StreamProvider } from './streamResponse.js'
export type { StreamProvider } from './streamResponse.js'
import type { VirtualItem } from './search/types.js'
import { DEFAULT_LIMIT, isItem, MAX_QUERY, validLimit, NDJSON } from './contract.js'

export type SearchProvider<T extends VirtualItem> =
  (query: string, limit: number, signal: AbortSignal) => Promise<readonly T[]>

/** Mount on GET /api/v1/search. The provider owns authorization and DTO projection. */
export function createSearchBff<T extends VirtualItem>(lookup: SearchProvider<T>, stream?: StreamProvider<T>) {
  return async (request: Request): Promise<Response> => {
    const headers = { 'Cache-Control': 'no-store', Vary: 'Accept' }
    if (request.method !== 'GET') {
      return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } })
    }
    const params = new URL(request.url).searchParams
    const q = params.get('q')?.trim()
    const raw = params.get('limit')
    const limit = raw === null ? DEFAULT_LIMIT : Number(raw)
    if (!q || q.length > MAX_QUERY || params.getAll('q').length !== 1 ||
        params.getAll('limit').length > 1 || (raw !== null && !/^\d+$/.test(raw)) || !validLimit(limit)) {
      return Response.json({ error: 'invalid_search' }, { status: 400, headers })
    }
    try {
      request.signal.throwIfAborted()
      if (stream && request.headers.get('accept')?.split(',').some(value => value.trim() === NDJSON)) {
        return streamResponse(stream, q, limit, request.signal, headers)
      }
      const rows = await lookup(q, limit, request.signal)
      request.signal.throwIfAborted()
      const items = rows.slice(0, limit)
      if (!items.every(isItem)) throw new TypeError('Invalid provider result')
      return Response.json({ items }, { headers })
    } catch (error) {
      if (request.signal.aborted) throw error
      return Response.json({ error: 'search_unavailable' }, { status: 502, headers })
    }
  }
}
