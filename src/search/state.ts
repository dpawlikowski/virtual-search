import { mergeSearchOptions } from './miniSearchAdapter.js'
import type { SearchOptions, SearchState, VirtualItem } from './types.js'

export type SearchAction =
  | { type: 'SET_QUERY'; query: string }
  | { type: 'SET_MATCHES'; preserveActive?: boolean; matches: SearchState['matches'] }
  | { type: 'NEXT_MATCH' }
  | { type: 'PREV_MATCH' }
  | { type: 'SET_SEARCHING'; value: boolean }
  | { type: 'SET_OPTIONS'; options: SearchOptions }
  | { type: 'SET_ACTIVE'; index: number }

export function searchReducer(s: SearchState, a: SearchAction): SearchState {
  switch (a.type) {
    case 'SET_QUERY':     return { ...s, query: a.query, activeMatchIndex: 0 }
    case 'SET_MATCHES': {
      const current = a.preserveActive && s.matches[s.activeMatchIndex]?.itemId
      const position = current ? a.matches.findIndex(match => match.itemId === current) : 0
      return { ...s, matches: a.matches, activeMatchIndex: Math.max(0, position), isSearching: false }
    }
    case 'NEXT_MATCH': { const n = s.matches.length; return { ...s, activeMatchIndex: n === 0 ? 0 : (s.activeMatchIndex + 1) % n } }
    case 'PREV_MATCH': { const n = s.matches.length; return { ...s, activeMatchIndex: n === 0 ? 0 : (s.activeMatchIndex - 1 + n) % n } }
    case 'SET_SEARCHING': return { ...s, isSearching: a.value }
    case 'SET_OPTIONS':   return { ...s, options: mergeSearchOptions(s.options, a.options) }
    case 'SET_ACTIVE':    return { ...s, activeMatchIndex: a.index }
    default: return s
  }
}

export function defaultMergeServerResults<T extends VirtualItem>(base: T[], server: T[]): T[] {
  if (server.length === 0) return base
  const baseIds = new Set(base.map(i => i.id))
  let merged = base
  for (const item of server) {
    if (baseIds.has(item.id)) continue
    baseIds.add(item.id)
    if (merged === base) merged = [...base]
    merged.push(item)
  }
  return merged
}
