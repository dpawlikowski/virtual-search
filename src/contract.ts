import type { VirtualItem } from './search/types.js'

export const DEFAULT_LIMIT = 25
export const MAX_QUERY = 256
export const validLimit = (n: number) => Number.isInteger(n) && n >= 1 && n <= 100

export function isItem(value: unknown): value is VirtualItem {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<VirtualItem>
  if (typeof row.id !== 'string' || !row.id || typeof row.text !== 'string') return false
  if (row.type !== undefined && typeof row.type !== 'string') return false
  const hints = row._hints
  return hints === undefined || (!!hints && typeof hints === 'object' && !Array.isArray(hints) &&
    Object.values(hints).every(h => h && Number.isFinite(h.p50) && h.p50 > 0 &&
      Number.isSafeInteger(h.n) && h.n >= 0))
}
export const NDJSON = 'application/x-ndjson'
