import {
  useRef,
  useEffect,
  useCallback,
  useMemo,
  useReducer,
  type RefObject,
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type {
  VirtualItem,
  UseSearchableListOptions,
  UseSearchableListReturn,
  SearchState,
  SearchOptions,
  MatchRange,
} from '../types'
import { EMA_DEFAULT_FALLBACK } from '../utils'
import { createSearchFacade } from '../search/facade'
import { searchReducer, defaultMergeServerResults } from '../search/state'
import { mergeSearchOptions, resolveRanges, isHighlightCaseSensitive, isHighlightWholeWord } from '../search/miniSearchAdapter'
import { useServerSearch } from './useServerSearch'
import { useHeightCache, HeightStore } from './useHeightCache'

// Re-exported for consumers that construct their own estimate store.
export { HeightStore, searchReducer }

// ─── Option defaults ────────────────────────────────────────────────────────
const DEFAULT_SERVER_SEARCH_DEBOUNCE_MS = 250
const DEFAULT_SERVER_SEARCH_MIN_LENGTH = 1
const DEFAULT_SERVER_HINT_MIN_SAMPLES = 10
const DEFAULT_PERSIST_DEBOUNCE_MS = 500
const DEFAULT_RESIZE_DEBOUNCE_MS = 200
const DEFAULT_VIRTUALIZER_OVERSCAN = 4
const DEFAULT_SEARCH_FIELDS = ['text']
const DEFAULT_CACHE_STORE_NAME = 'virtual-search-heights'
const DEFAULT_SCROLL_ALIGN = 'center' as const

/** Minimal view of the virtualizer needed to re-measure after async height updates. */
interface Remeasurable {
  measure: () => void
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useSearchableList<T extends VirtualItem>(
  options: UseSearchableListOptions<T>
): UseSearchableListReturn<T> {
  const {
    items: baseItems,
    containerHeight,
    searchStrategy,
    searchFields = DEFAULT_SEARCH_FIELDS,
    onServerSearch,
    serverSearchDebounce = DEFAULT_SERVER_SEARCH_DEBOUNCE_MS,
    serverSearchMinLength = DEFAULT_SERVER_SEARCH_MIN_LENGTH,
    onSearchError,
    mergeServerResults = defaultMergeServerResults,
    serverHintMinSamples = DEFAULT_SERVER_HINT_MIN_SAMPLES,
    onMeasureReport,
    cacheStoreName = DEFAULT_CACHE_STORE_NAME,
    defaultItemHeight = EMA_DEFAULT_FALLBACK,
    cacheTtlMs,
    scrollAlign = DEFAULT_SCROLL_ALIGN,
    persistDebounceMs = DEFAULT_PERSIST_DEBOUNCE_MS,
    resizeDebounceMs = DEFAULT_RESIZE_DEBOUNCE_MS,
    overscan = DEFAULT_VIRTUALIZER_OVERSCAN,
  } = options

  const containerRef = useRef<HTMLDivElement>(null)

  const { serverState, serverItems, isServerSearching, search: runServerSearch, clear: clearServerSearch } =
    useServerSearch<T>({
      onServerSearch,
      debounceMs: serverSearchDebounce,
      minQueryLength: serverSearchMinLength,
      onError: onSearchError,
    })
  const [, forceUpdate] = useReducer((x: number) => x + 1, 0)
  const [searchState, searchDispatch] = useReducer(searchReducer, {
    query: '', matches: [], activeMatchIndex: 0, isSearching: false, options: {},
  })

  const searchOptionsRef = useRef<SearchOptions>({})
  searchOptionsRef.current = searchState.options

  // ── Items merge ───────────────────────────────────────────────────────────
  const items = useMemo<T[]>(
    () => mergeServerResults(baseItems, serverItems),
    [baseItems, serverItems, mergeServerResults]
  )

  const itemsRef = useRef(items)
  itemsRef.current = items


  // ── Match lookup (O(1)) ────────────────────────────────────────────────────
  const matchByItemId = useMemo(() => {
    const m = new Map<string, SearchState['matches'][number]>()
    if (searchState.query.trim()) for (const mt of searchState.matches) m.set(mt.itemId, mt)
    return m
  }, [searchState.query, searchState.matches])

  const matchActiveMap = useMemo(() => {
    const m = new Map<string, number>()
    searchState.matches.forEach((mt, i) => m.set(mt.itemId, i))
    return m
  }, [searchState.matches])

  // ── Height estimation (server hints → IndexedDB → Pretext worker) ─────────
  // Re-measure the virtualizer whenever async heights land. `virtualizerRef`
  // breaks the ordering cycle: the cache is created before the virtualizer,
  // but only ever calls back after mount, once the ref is populated.
  const virtualizerRef = useRef<Remeasurable | null>(null)
  const onHeightsReady = useCallback(() => {
    virtualizerRef.current?.measure()
    forceUpdate()
  }, [])

  const { heightStoreRef, observeItem: persistMeasuredHeight, getHeightSource } = useHeightCache<T>({
    containerRef,
    items,
    defaultItemHeight,
    cacheStoreName,
    cacheTtlMs,
    serverHintMinSamples,
    persistDebounceMs,
    resizeDebounceMs,
    onMeasureReport,
    onHeightsReady,
  })

  // ── Virtualizer ───────────────────────────────────────────────────────────
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => containerRef.current,
    estimateSize: useCallback((i: number) => {
      const item = itemsRef.current[i]
      return heightStoreRef.current.getHeight(item?.id ?? '', item?.type)
    }, [heightStoreRef]),
    overscan,
  })
  virtualizerRef.current = virtualizer

  // ── Item ref — wires TanStack measurement, then persists to the cache ─────
  const observeItem = useCallback((el: HTMLElement | null) => {
    if (!el) return
    virtualizer.measureElement(el)
    persistMeasuredHeight(el)
  }, [virtualizer, persistMeasuredHeight])

  // ── Apply containerHeight, if provided ────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current
    if (!el || containerHeight == null) return
    el.style.height = `${containerHeight}px`
  }, [containerHeight])

  const schema = JSON.stringify(searchFields)
  const engine = useRef<{
    facade: ReturnType<typeof createSearchFacade<T>>
    strategy: typeof searchStrategy
    schema: string
    items: T[]
  } | null>(null)
  useEffect(() => {
    const current = engine.current
    if (!current || current.schema !== schema || current.strategy !== searchStrategy) {
      engine.current = {
        facade: createSearchFacade({ items, fields: searchFields, strategy: searchStrategy }),
        strategy: searchStrategy, schema, items,
      }
    } else if (current.items !== items) {
      current.facade.setItems(items)
      current.items = items
    }
  }, [items, schema, searchFields, searchStrategy])

  // ── Scroll correction ────────────────────────────────────────────────────
  const correctionRafRef = useRef<number | null>(null)
  const scrollToItemIndex = useCallback((itemIndex: number) => {
    if (correctionRafRef.current !== null) {
      cancelAnimationFrame(correctionRafRef.current)
      correctionRafRef.current = null
    }
    virtualizer.scrollToIndex(itemIndex, { align: scrollAlign, behavior: 'auto' })
    // Estimated (unmeasured) item heights can shift the layout once real
    // measurements land. Correct once more after that reflow settles.
    correctionRafRef.current = requestAnimationFrame(() => {
      correctionRafRef.current = null
      virtualizer.scrollToIndex(itemIndex, { align: scrollAlign, behavior: 'auto' })
    })
  }, [virtualizer, scrollAlign])

  // ── setQuery ──────────────────────────────────────────────────────────────
  const runSearch = useCallback((query: string, options: SearchOptions, preserveActive = false): SearchState['matches'] => {
    if (!query.trim()) {
      searchDispatch({ type: 'SET_MATCHES', matches: [] })
      return []
    }
    searchDispatch({ type: 'SET_SEARCHING', value: true })
    const matches = engine.current?.facade.search(query, options) ?? []
    searchDispatch({ type: 'SET_MATCHES', matches, preserveActive })
    return matches
  }, [])

  const setQuery = useCallback((query: string) => {
    searchDispatch({ type: 'SET_QUERY', query })
    const matches = runSearch(query, searchOptionsRef.current)
    if (matches[0]) scrollToItemIndex(matches[0].index)
    if (!query.trim()) clearServerSearch()
    else runServerSearch(query)
  }, [runSearch, scrollToItemIndex, runServerSearch, clearServerSearch])

  const setSearchOptions = useCallback((options: Partial<SearchOptions>) => {
    const next = mergeSearchOptions(searchOptionsRef.current, options)
    searchOptionsRef.current = next
    searchDispatch({ type: 'SET_OPTIONS', options })
    runSearch(searchState.query, next)
  }, [searchState.query, runSearch])

  // ── Re-run the active query when `items` changes shape ────────────────────
  // Covers server results merging in (or a custom mergeServerResults
  // reordering items): the MiniSearch index gets new entries above, but
  // without this, matches/highlights for those entries wouldn't appear
  // until the next keystroke.
  useEffect(() => {
    if (searchState.query.trim()) runSearch(searchState.query, searchState.options, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, schema, searchStrategy])

  // ── Navigate matches ──────────────────────────────────────────────────────
  const scrollToMatch = useCallback((idx: number) => {
    const match = searchState.matches[idx]
    if (!match) return
    scrollToItemIndex(match.index)
  }, [searchState.matches, scrollToItemIndex])

  const nextMatch = useCallback(() => {
    const n = searchState.matches.length
    if (n === 0) return
    const next = (searchState.activeMatchIndex + 1) % n
    searchDispatch({ type: 'NEXT_MATCH' })
    scrollToMatch(next)
  }, [searchState, scrollToMatch])

  const prevMatch = useCallback(() => {
    const n = searchState.matches.length
    if (n === 0) return
    const prev = (searchState.activeMatchIndex - 1 + n) % n
    searchDispatch({ type: 'PREV_MATCH' })
    scrollToMatch(prev)
  }, [searchState, scrollToMatch])

  const goToMatch = useCallback((idx: number) => {
    if (idx < 0 || idx >= searchState.matches.length) return
    searchDispatch({ type: 'SET_ACTIVE', index: idx })
    scrollToMatch(idx)
  }, [searchState.matches.length, scrollToMatch])

  // ── Highlights — lazy, per visible item ───────────────────────────────────
  const highlightsCaseSensitive = isHighlightCaseSensitive(searchState.options)
  // Default fuzzy/prefix highlighting paints the literal fragment the user
  // typed; the wholeWord toggle opts into bounded highlights. Regex owns its
  // own boundaries. See isHighlightWholeWord.
  const highlightsWholeWord = isHighlightWholeWord(searchState.options)

  const getHighlights = useCallback(
    (idx: number): Map<string, MatchRange[]> | undefined => {
      const item = items[idx]
      if (!item) return undefined
      const match = matchByItemId.get(item.id)
      if (!match) return undefined
      const out = new Map<string, MatchRange[]>()
      for (const [field, terms] of match.terms) {
        const val = (item as Record<string, unknown>)[field]
        if (typeof val === 'string') {
          out.set(field, resolveRanges(val, terms, highlightsCaseSensitive, highlightsWholeWord))
        }
      }
      return out
    },
    [items, matchByItemId, highlightsCaseSensitive, highlightsWholeWord]
  )

  const getIsActiveMatch = useCallback(
    (itemId: string) => matchActiveMap.get(itemId) === searchState.activeMatchIndex,
    [matchActiveMap, searchState.activeMatchIndex]
  )

  return {
    items,
    virtualizer,
    search: searchState,
    setQuery,
    setSearchOptions,
    nextMatch,
    prevMatch,
    goToMatch,
    getHighlights,
    getIsActiveMatch,
    observeItem,
    containerRef: containerRef as RefObject<HTMLDivElement>,
    getHeightSource,
    serverState,
    isServerSearching,
  }
}
