export type ViewportBucket = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

export interface HeightHint {
  p50: number
  n: number
}

export interface ServerHeightHints {
  xs?: HeightHint
  sm?: HeightHint
  md?: HeightHint
  lg?: HeightHint
  xl?: HeightHint
}

export interface VirtualItem {
  id: string
  text: string
  type?: string
  _hints?: ServerHeightHints
}

export interface SearchMatch {
  itemId: string
  index: number
  score: number
  /** matched terms per field — resolve to character ranges via resolveRanges */
  terms: Map<string, string[]>
}

export interface MatchRange {
  start: number
  end: number
}

export interface SearchOptions {
  /** Treat the query as a regular expression instead of fuzzy/prefix tokens. */
  regex?: boolean
  /** Require an exact literal substring instead of fuzzy/prefix tokens. Balanced outer quotes are optional. Ignored if `regex` is set. */
  exactMatch?: boolean
  /** Case-sensitive matching. Only applies to `regex`/`exactMatch` modes — fuzzy search is always case-insensitive. */
  caseSensitive?: boolean
  /**
   * Default mode requires identical tokens. Exact mode uses Unicode letter and number boundaries.
   * Regex supplies its own boundaries.
   */
  wholeWord?: boolean
}

export interface SearchState {
  query: string
  matches: SearchMatch[]
  activeMatchIndex: number
  isSearching: boolean
  options: SearchOptions
}
