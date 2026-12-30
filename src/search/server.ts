import type { VirtualItem } from './types.js'

export type ServerSearchState =
  | { status: 'idle' | 'debouncing' | 'loading' | 'streaming' | 'success' | 'empty' }
  | { status: 'error', error: unknown }

export interface ServerSearchOptions<T extends VirtualItem> {
  onServerSearch?: (query: string, signal: AbortSignal) => Promise<T[]> | AsyncIterable<readonly T[]>
  debounceMs?: number
  minQueryLength?: number
  onError?: (error: unknown) => void
}

export function createServerSearch<T extends VirtualItem>({
  onResults, onLoading, onState,
}: {
  onResults: (rows: T[]) => void
  onLoading?: (loading: boolean) => void
  onState?: (state: ServerSearchState) => void
}) {
  let pending: ReturnType<typeof setTimeout> | undefined
  let active: AbortController | undefined
  let status: ServerSearchState['status'] = 'idle'

  function update(state: ServerSearchState) {
    if (state.status !== status || state.status === 'error') {
      status = state.status
      onState?.(state)
    }
  }

  function cancel() {
    clearTimeout(pending)
    pending = undefined
    if (active) {
      const current = active
      active = undefined
      current.abort()
      onLoading?.(false)
    }
    update({status:'idle'})
  }

  function clear() {
    cancel()
    onResults([])
  }

  function search(query: string, {
    onServerSearch, debounceMs = 250, minQueryLength = 1, onError,
  }: ServerSearchOptions<T>) {
    clear()
    if (!onServerSearch || !query.trim() || query.trim().length < minQueryLength) return

    update({status:'debouncing'})
    pending = setTimeout(async () => {
      pending = undefined
      const controller = new AbortController()
      const { signal } = controller
      active = controller
      onLoading?.(true)
      update({status:'loading'})
      try {
        const source = onServerSearch(query, signal)
        let rows: T[] = []
        if (Symbol.asyncIterator in source) {
          for await (const batch of source) {
            if (signal.aborted) return
            if (!batch.length) continue
            rows = rows.concat(batch)
            update({status:'streaming'})
            if (signal.aborted) return
            onResults(rows)
          }
        } else {
          rows = await source
          if (!signal.aborted) onResults(rows)
        }
        if (!signal.aborted) update({status: rows.length ? 'success' : 'empty'})
      } catch (error) {
        if (signal.aborted) return
        if ((error as { name?: string })?.name === 'AbortError') update({status:'idle'})
        else {
          update({status:'error', error})
          onError?.(error)
        }
      } finally {
        if (active === controller) {
          active = undefined
          onLoading?.(false)
        }
      }
    }, debounceMs)
  }

  return { search, cancel, clear }
}
