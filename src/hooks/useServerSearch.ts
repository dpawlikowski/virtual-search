import { useCallback, useEffect, useState } from 'react'
import type { VirtualItem } from '../types'
import { createServerSearch, type ServerSearchState, type ServerSearchOptions } from '../search/server'

export type UseServerSearchOptions<T extends VirtualItem> = ServerSearchOptions<T>

export interface UseServerSearchResult<T extends VirtualItem> {
  serverItems: T[]
  isServerSearching: boolean
  serverState: ServerSearchState
  search: (query: string) => void
  clear: () => void
}

export function useServerSearch<T extends VirtualItem>({
  onServerSearch, debounceMs, minQueryLength, onError,
}: UseServerSearchOptions<T>): UseServerSearchResult<T> {
  const [serverItems, setServerItems] = useState<T[]>([])
  const [serverState, setState] = useState<ServerSearchState>({ status: 'idle' })
  const isServerSearching = serverState.status === 'loading' || serverState.status === 'streaming'
  const [remote] = useState(() => createServerSearch<T>({
    onResults: rows => setServerItems(previous => !rows.length && !previous.length ? previous : rows),
    onState: setState,
  }))

  useEffect(() => remote.cancel, [remote])
  const search = useCallback((query: string) => {
    remote.search(query, { onServerSearch, debounceMs, minQueryLength, onError })
  }, [remote, onServerSearch, debounceMs, minQueryLength, onError])

  return { serverState, serverItems, isServerSearching, search, clear: remote.clear }
}
