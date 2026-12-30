import MiniSearch from 'minisearch'
import type { VirtualItem, SearchMatch, MatchRange, SearchOptions } from './types.js'

/**
 * Merges a partial option update and keeps mutually-exclusive search modes
 * consistent. Kept in core so custom search UIs get the same behaviour as
 * SearchBar.
 */
export function mergeSearchOptions(
  current: SearchOptions,
  update: Partial<SearchOptions>
): SearchOptions {
  const next = { ...current, ...update }
  if (update.regex === true && current.exactMatch) next.exactMatch = false
  if (update.exactMatch === true && current.regex) next.regex = false
  return next
}

/**
 * Whether `caseSensitive` should actually be honored when resolving
 * highlight ranges / snippets. Only `regex`/`exactMatch` modes extract terms
 * verbatim from the source text — fuzzy/prefix mode's terms come from
 * MiniSearch's tokenizer, which lowercases internally, so they can never
 * match case-sensitively regardless of the option.
 */
export function isHighlightCaseSensitive(options: SearchOptions): boolean {
  return !!(options.caseSensitive && (options.regex || options.exactMatch))
}

/**
 * Whether highlight ranges should be constrained to whole-word boundaries.
 *
 * Fuzzy/prefix mode highlights the fragment the user typed, while MiniSearch
 * may match a longer token ("b" -> "before"). It therefore behaves like a
 * find-in-page highlight unless the caller explicitly enables `wholeWord`.
 * Regex mode owns its boundaries through the supplied pattern.
 */
export function isHighlightWholeWord(options: SearchOptions): boolean {
  if (options.regex) return false
  return !!options.wholeWord
}

function queryFragments(query: string): string[] {
  return query.match(/[\p{L}\p{N}]+/gu) ?? [query]
}

/** Keep a typed prefix for painting, but retain a full token for fuzzy typos. */
function highlightTerm(matchedTerm: string, fragments: string[]): string {
  const normalizedMatch = matchedTerm.toLocaleLowerCase()
  const prefixes = fragments.filter(fragment =>
    normalizedMatch.startsWith(fragment.toLocaleLowerCase())
  )
  if (prefixes.length === 0) return matchedTerm
  return prefixes.reduce((longest, fragment) =>
    fragment.length > longest.length ? fragment : longest
  )
}

export function createSearchIndex<T extends VirtualItem>(
  items: T[],
  fields: string[]
): MiniSearch<T> {
  const index = new MiniSearch<T>({
    fields,
    storeFields: ['id', ...fields],
    searchOptions: {
      boost: { text: 2 },
      fuzzy: 0.15,
      prefix: true,
      combineWith: 'AND',
    },
  })
  index.addAll(items)
  return index
}

export function searchItems<T extends VirtualItem>(
  index: MiniSearch<T>,
  query: string,
  itemIndexMap: Map<string, number>,
  items?: T[],
  fields?: string[],
  options?: SearchOptions
): SearchMatch[] {
  const trimmed = query.trim()
  if (!trimmed) return []

  if (options?.regex && items && fields) {
    return searchItemsByPredicate(items, fields, itemIndexMap, makeRegexMatcher(trimmed, options.caseSensitive))
  }
  if (options?.exactMatch && items && fields) {
    const exactQuery = normalizeExactQuery(trimmed)
    return searchItemsByPredicate(
      items, fields, itemIndexMap,
      makeExactMatcher(exactQuery, options.caseSensitive, options.wholeWord)
    )
  }

  // Fuzzy/prefix mode: wholeWord disables fuzzy and prefix matching so tokens must
  // match a full word instead of just its start.
  const results = index.search(trimmed, options?.wholeWord ? { prefix: false, fuzzy: false } : undefined)
  const fragments = queryFragments(trimmed)
  const fuzzyMatches = results
    .filter(r => itemIndexMap.has(r.id as string))
    .map(r => {
      const itemId = r.id as string
      const fieldToTerms = new Map<string, Set<string>>()
      for (const [term, fields] of Object.entries(r.match as Record<string, string[]>)) {
        const paintedTerm = options?.wholeWord ? term : highlightTerm(term, fragments)
        for (const field of fields) {
          if (!fieldToTerms.has(field)) fieldToTerms.set(field, new Set())
          fieldToTerms.get(field)!.add(paintedTerm)
        }
      }

      const terms = new Map<string, string[]>()
      for (const [field, termSet] of fieldToTerms) {
        terms.set(field, Array.from(termSet))
      }

      return { itemId, index: itemIndexMap.get(itemId)!, score: r.score, terms }
    })
    .sort((a, b) => b.score - a.score)

  // Default search also behaves like browser find: a literal query can match
  // inside a word (`ra` in `vulnerability`). Keep MiniSearch's fuzzy/prefix
  // results, then supplement them with literal substring matches.
  if (items && fields && !options?.wholeWord) {
    const substringMatches = searchItemsByPredicate(
      items,
      fields,
      itemIndexMap,
      makeExactMatcher(trimmed, false, false)
    )
    return mergeSearchMatches(fuzzyMatches, substringMatches)
  }

  return fuzzyMatches
}

function mergeSearchMatches(primary: SearchMatch[], supplemental: SearchMatch[]): SearchMatch[] {
  const byId = new Map(primary.map(match => [match.itemId, match]))
  for (const extra of supplemental) {
    const existing = byId.get(extra.itemId)
    if (!existing) {
      byId.set(extra.itemId, extra)
      continue
    }
    const terms = new Map(existing.terms)
    for (const [field, extraTerms] of extra.terms) {
      terms.set(field, Array.from(new Set([...(terms.get(field) ?? []), ...extraTerms])))
    }
    byId.set(extra.itemId, {
      ...existing,
      score: existing.score + extra.score,
      terms,
    })
  }
  return Array.from(byId.values()).sort((a, b) => b.score - a.score || a.index - b.index)
}

/** Returns the literal matched substrings found in `text`, or null if none. */
type FieldMatcher = (text: string) => string[] | null

function normalizeExactQuery(query: string): string {
  if (query.length < 2) return query
  const quote = query[0]
  if ((quote === '"' || quote === "'") && query[query.length - 1] === quote) {
    return query.slice(1, -1).trim()
  }
  return query
}

export function isValidRegexQuery(query: string): boolean {
  try {
    new RegExp(query, 'u')
    return true
  } catch {
    return false
  }
}

function makeRegexMatcher(query: string, caseSensitive?: boolean): FieldMatcher | null {
  let re: RegExp
  try {
    re = new RegExp(query, caseSensitive ? 'gu' : 'giu')
  } catch {
    return null
  }
  return (text: string) => {
    re.lastIndex = 0
    const found: string[] = []
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      // Zero-length matches (e.g. `a?`, `x*` against non-matching text) would
      // otherwise flag every item as a "match" — skip them, just advance.
      if (m[0] === '') {
        re.lastIndex++
        continue
      }
      found.push(m[0])
    }
    return found.length ? found : null
  }
}

function makeExactMatcher(query: string, caseSensitive?: boolean, wholeWord?: boolean): FieldMatcher {
  if (!query) return () => null

  if (wholeWord) {
    // Stateless `test` (no `g` flag) so there's no lastIndex to reset between items.
    const re = new RegExp(wholeWordPattern(query), caseSensitive ? 'u' : 'iu')
    return (text: string) => (re.test(text) ? [query] : null)
  }

  const needle = caseSensitive ? query : query.toLowerCase()
  return (text: string) => {
    const haystack = caseSensitive ? text : text.toLowerCase()
    return haystack.includes(needle) ? [query] : null
  }
}

function searchItemsByPredicate<T extends VirtualItem>(
  items: T[],
  fields: string[],
  itemIndexMap: Map<string, number>,
  matcher: FieldMatcher | null
): SearchMatch[] {
  if (!matcher) return []
  const out: SearchMatch[] = []
  for (const item of items) {
    const itemIndex = itemIndexMap.get(item.id)
    if (itemIndex === undefined) continue
    const terms = new Map<string, string[]>()
    let total = 0
    for (const field of fields) {
      const val = (item as Record<string, unknown>)[field]
      if (typeof val !== 'string') continue
      const found = matcher(val)
      if (found) {
        terms.set(field, Array.from(new Set(found)))
        total += found.length
      }
    }
    if (terms.size > 0) {
      out.push({ itemId: item.id, index: itemIndex, score: total, terms })
    }
  }
  return out.sort((a, b) => a.index - b.index)
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Wraps a literal term so it only matches as a *whole word*. Unicode-aware: a
 * "word" is a maximal run of letters/numbers (`\p{L}\p{N}`), which mirrors
 * MiniSearch's tokenizer (it splits on punctuation and whitespace) far better
 * than the ASCII-only `\b`. `\b` mishandles accented text — e.g. it refuses to
 * bound "café" because `é` isn't an ASCII word char. Callers must compile the
 * returned pattern with the `u` flag.
 */
function wholeWordPattern(term: string): string {
  return `(?<![\\p{L}\\p{N}])${escapeRegex(term)}(?![\\p{L}\\p{N}])`
}

/**
 * Resolve character ranges for highlighted terms against real field text.
 * Called lazily — only for visible items.
 */
export function resolveRanges(
  text: string,
  terms: string[],
  caseSensitive = false,
  wholeWord = false
): MatchRange[] {
  const filtered = terms.filter(Boolean)
  if (!filtered.length || !text) return []
  const ranges: MatchRange[] = []
  for (const term of filtered) {
    const pattern = wholeWord ? wholeWordPattern(term) : escapeRegex(term)
    const flags = (caseSensitive ? 'g' : 'gi') + (wholeWord ? 'u' : '')
    const re = new RegExp(pattern, flags)
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      ranges.push({ start: m.index, end: m.index + m[0].length })
    }
  }
  return mergeRanges(ranges)
}

export interface MatchSnippet {
  before: string
  match: string
  after: string
}

const SNIPPET_CONTEXT_CHARS = 28

/**
 * Builds a short "…before [match] after…" excerpt around the first
 * occurrence of any of `terms` in `text` — for tooltips/previews where the
 * full item text isn't shown (e.g. a minimap marker).
 */
export function buildMatchSnippet(
  text: string,
  terms: string[],
  caseSensitive = false,
  wholeWord = false,
  contextChars = SNIPPET_CONTEXT_CHARS
): MatchSnippet | null {
  const ranges = resolveRanges(text, terms, caseSensitive, wholeWord)
  if (!ranges.length) return null
  const { start, end } = ranges[0]

  const beforeStart = Math.max(0, start - contextChars)
  const afterEnd = Math.min(text.length, end + contextChars)

  return {
    before: (beforeStart > 0 ? '…' : '') + text.slice(beforeStart, start),
    match: text.slice(start, end),
    after: text.slice(end, afterEnd) + (afterEnd < text.length ? '…' : ''),
  }
}

function mergeRanges(ranges: MatchRange[]): MatchRange[] {
  if (ranges.length <= 1) return ranges
  const sorted = [...ranges].sort((a, b) => a.start - b.start)
  const merged: MatchRange[] = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1]
    if (sorted[i].start <= last.end) {
      last.end = Math.max(last.end, sorted[i].end)
    } else {
      merged.push(sorted[i])
    }
  }
  return merged
}
