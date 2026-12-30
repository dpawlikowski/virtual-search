import type { ServerSearchOptions, ServerSearchState } from '../search/server'
import type { Virtualizer } from '@tanstack/react-virtual'

import type { SearchStrategy } from '../search/facade'
import type { VirtualItem, SearchOptions, SearchState, MatchRange, ViewportBucket } from '../search/types'
export * from '../search/types'

export type HeightSource = 'server' | 'indexeddb' | 'pretext' | 'ema' | 'default'

export interface FontConfig {
  font: string
  lineHeight: number
  hash: string
}

export interface UseSearchableListOptions<T extends VirtualItem> {
  items: T[]
  /** Height of the scroll container in px. Applied to the container element's `style.height` — set it here instead of duplicating it in your own CSS/style. */
  containerHeight?: number
  /** Keep the strategy factory stable across renders. Changing it rebuilds the engine. */
  searchStrategy?: SearchStrategy<T>
  searchFields?: Array<keyof T & string>
  /**
   * Transport-agnostic server search hook. Receives the query and an
   * `AbortSignal` — pass the signal to `fetch`/your client so an in-flight
   * request from a stale keystroke can be cancelled. Out-of-order responses
   * are ignored automatically even if the signal isn't wired up.
   */
  onServerSearch?: ServerSearchOptions<T>['onServerSearch']
  serverSearchDebounce?: number
  /** Queries shorter than this never reach `onServerSearch`. Default: 1. */
  serverSearchMinLength?: number
  /** Called when `onServerSearch` rejects, so the host app can surface an error (e.g. a toast). Non-fatal — local search keeps working. */
  onSearchError?: (error: unknown) => void
  /**
   * Controls how `onServerSearch` results are combined with local `items`.
   * Default: append server results not already present (by `id`) to the end
   * of the local list. Override to sort, cap, or otherwise reshape the merge
   * — still no knowledge of any particular API baked in.
   */
  mergeServerResults?: (base: T[], server: T[]) => T[]
  serverHintMinSamples?: number
  onMeasureReport?: (itemId: string, height: number, bucket: ViewportBucket) => void
  cacheStoreName?: string
  defaultItemHeight?: number
  /** How long a cached height stays valid before being treated as stale. Default: 30 days. */
  cacheTtlMs?: number
  /** Alignment used when scrolling to a match (`nextMatch`/`prevMatch`/`goToMatch`). Default: 'center'. */
  scrollAlign?: 'start' | 'center' | 'end' | 'auto'

  // Tuning — sensible defaults, override only if profiling shows a need to.
  /** Debounce before a measured height is written to IndexedDB. Default: 500ms. */
  persistDebounceMs?: number
  /** Debounce before a container resize triggers Pretext re-layout. Default: 200ms. */
  resizeDebounceMs?: number
  /** Extra items rendered outside the viewport on each side, passed to TanStack Virtual. Default: 4. */
  overscan?: number
}

export interface UseSearchableListReturn<T extends VirtualItem> {
  items: T[]
  virtualizer: Virtualizer<HTMLDivElement, Element>
  search: SearchState
  setQuery: (query: string) => void
  setSearchOptions: (options: Partial<SearchOptions>) => void
  nextMatch: () => void
  prevMatch: () => void
  /** Jump directly to a match by its index in `search.matches` (e.g. from a minimap marker). */
  goToMatch: (matchIndex: number) => void
  getHighlights: (itemIndex: number) => Map<string, MatchRange[]> | undefined
  /** O(1) active match check — use instead of reading search.matches[activeMatchIndex] */
  getIsActiveMatch: (itemId: string) => boolean
  /** Ref callback for each item element — wires TanStack measureElement and persists height to cache */
  observeItem: (el: HTMLElement | null) => void
  containerRef: React.RefObject<HTMLDivElement>
  getHeightSource: (itemIndex: number) => HeightSource
  /** True while an `onServerSearch` request is in flight. Independent of `search.isSearching` (local index search). */
  isServerSearching: boolean
  serverState: ServerSearchState
}
