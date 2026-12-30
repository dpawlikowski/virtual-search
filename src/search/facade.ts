import { createSearchIndex, searchItems } from './miniSearchAdapter.js'
import type { SearchMatch, SearchOptions, VirtualItem } from './types.js'

export interface SearchEngine<T extends VirtualItem> {
  setItems(items: T[]): void
  search(query: string, options: SearchOptions): SearchMatch[]
}

/** One isolated engine per facade. Implementations own their index. */
export type SearchStrategy<T extends VirtualItem> =
  (items: T[], fields: string[]) => SearchEngine<T>

export function miniSearchStrategy<T extends VirtualItem>(items: T[], fields: string[]): SearchEngine<T> {
  const index = createSearchIndex(items, fields)
  const positions = (rows: T[]) => new Map(rows.map((row, i) => [row.id, i]))
  let offsets = positions(items)
  return {
    setItems(next) {
      if (items === next) return
      // Streamed inserts normally preserve the whole prefix. Reuse its offsets
      // and only index the new rows, avoiding a full Map allocation per batch.
      if (next.length >= items.length && items.every((row, i) => row === next[i])) {
        for (let i = items.length; i < next.length; i++) {
          index.add(next[i])
          offsets.set(next[i].id, i)
        }
        items = next
        return
      }
      const updated = positions(next)
      const removed = items.filter(row => !updated.has(row.id)).map(row => row.id)
      if (removed.length) index.discardAll(removed)
      for (const row of next) {
        const previous = offsets.get(row.id)
        if (previous === undefined) index.add(row)
        else if (items[previous] !== row) index.replace(row)
      }
      items = next
      offsets = updated
    },
    search(query, options) {
      return searchItems(index, query, offsets, items, fields, options)
    },
  }
}

export function createSearchFacade<T extends VirtualItem>({
  items, fields = ['text'], strategy = miniSearchStrategy,
}: {
  items: T[]
  fields?: string[]
  strategy?: SearchStrategy<T>
}) {
  const engine = strategy(items, [...fields])
  return {
    setItems(next: T[]) { engine.setItems(next) },
    search(query: string, options: SearchOptions = {}): SearchMatch[] {
      const trimmed = query.trim()
      return trimmed ? engine.search(trimmed, options) : []
    },
  }
}
