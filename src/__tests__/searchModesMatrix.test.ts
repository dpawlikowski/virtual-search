import { describe, expect, it } from 'vitest'
import {
  createSearchIndex,
  isValidRegexQuery,
  resolveRanges,
  searchItems,
} from '../search/miniSearchAdapter'
import type { SearchOptions, VirtualItem } from '../types'

const modeItems: VirtualItem[] = [
  { id: 'lower', text: 'standalone bug' },
  { id: 'upper', text: 'standalone BUG' },
  { id: 'prefix', text: 'buggy release' },
  { id: 'none', text: 'unrelated' },
]

function mapFor(items: VirtualItem[]): Map<string, number> {
  return new Map(items.map((item, index) => [item.id, index]))
}

function idsFor(options: SearchOptions): string[] {
  const index = createSearchIndex(modeItems, ['text'])
  return searchItems(index, 'bug', mapFor(modeItems), modeItems, ['text'], options)
    .map(result => result.itemId)
    .sort()
}

describe('search mode matrix — every boolean option combination', () => {
  const cases: Array<[string, SearchOptions, string[]]> = [
    ['fuzzy', {}, ['lower', 'prefix', 'upper']],
    ['fuzzy + caseSensitive (ignored)', { caseSensitive: true }, ['lower', 'prefix', 'upper']],
    ['fuzzy + wholeWord', { wholeWord: true }, ['lower', 'upper']],
    ['fuzzy + wholeWord + caseSensitive (ignored)', { wholeWord: true, caseSensitive: true }, ['lower', 'upper']],
    ['exact', { exactMatch: true }, ['lower', 'prefix', 'upper']],
    ['exact + caseSensitive', { exactMatch: true, caseSensitive: true }, ['lower', 'prefix']],
    ['exact + wholeWord', { exactMatch: true, wholeWord: true }, ['lower', 'upper']],
    ['exact + wholeWord + caseSensitive', { exactMatch: true, wholeWord: true, caseSensitive: true }, ['lower']],
    ['regex', { regex: true }, ['lower', 'prefix', 'upper']],
    ['regex + caseSensitive', { regex: true, caseSensitive: true }, ['lower', 'prefix']],
    ['regex + wholeWord (ignored)', { regex: true, wholeWord: true }, ['lower', 'prefix', 'upper']],
    ['regex + wholeWord + caseSensitive', { regex: true, wholeWord: true, caseSensitive: true }, ['lower', 'prefix']],
    ['regex wins over exact', { regex: true, exactMatch: true }, ['lower', 'prefix', 'upper']],
    ['regex + exact + caseSensitive', { regex: true, exactMatch: true, caseSensitive: true }, ['lower', 'prefix']],
    ['regex + exact + wholeWord (ignored)', { regex: true, exactMatch: true, wholeWord: true }, ['lower', 'prefix', 'upper']],
    ['all flags: regex wins and wholeWord is ignored', { regex: true, exactMatch: true, wholeWord: true, caseSensitive: true }, ['lower', 'prefix']],
  ]

  it.each(cases)('%s', (_name, options, expected) => {
    expect(idsFor(options)).toEqual(expected)
  })
})

describe('search modes — phrases, fields, special characters and Unicode', () => {
  interface RichItem extends VirtualItem {
    title: string
    body: string
    ignored?: number
  }

  const items: RichItem[] = [
    { id: '1', text: '', title: 'Release Alpha', body: 'price $42.50 — café 東京', ignored: 999 },
    { id: '2', text: '', title: 'Alphabet soup', body: 'CAFÉ 東京駅' },
    { id: '3', text: '', title: 'Other', body: 'release only' },
  ]
  const fields = ['title', 'body']
  const index = createSearchIndex(items, fields)
  const itemMap = mapFor(items)

  it('fuzzy mode combines multiple query tokens with AND across fields', () => {
    const results = searchItems(index, 'release café', itemMap)
    expect(results.map(result => result.itemId)).toEqual(['1'])
    expect(results[0].terms.has('title')).toBe(true)
    expect(results[0].terms.has('body')).toBe(true)
  })

  it('fuzzy mode highlights the typed prefix instead of its expansion', () => {
    const results = searchItems(index, 'alph', itemMap)
    const first = results.find(result => result.itemId === '1')!
    expect(first.terms.get('title')).toEqual(['alph'])
    const ranges = resolveRanges(items[0].title, first.terms.get('title')!)
    expect(ranges.map(range => items[0].title.slice(range.start, range.end))).toEqual(['Alph'])
  })

  it('exact mode treats regex metacharacters as literal text', () => {
    const results = searchItems(index, '$42.50', itemMap, items, fields, { exactMatch: true })
    expect(results.map(result => result.itemId)).toEqual(['1'])
  })

  it('exact whole-word matching uses Unicode letter boundaries', () => {
    const results = searchItems(index, 'café', itemMap, items, fields, { exactMatch: true, wholeWord: true })
    expect(results.map(result => result.itemId)).toEqual(['1', '2'])
  })

  it('whole-word matching excludes a CJK term embedded in a longer token', () => {
    const results = searchItems(index, '東京', itemMap, items, fields, { exactMatch: true, wholeWord: true })
    expect(results.map(result => result.itemId)).toEqual(['1'])
  })

  it('ignores configured fields whose runtime value is not a string', () => {
    const results = searchItems(index, '999', itemMap, items, [...fields, 'ignored'], { exactMatch: true })
    expect(results).toEqual([])
  })

  it('returns no results for empty quoted exact phrases', () => {
    expect(searchItems(index, '""', itemMap, items, fields, { exactMatch: true })).toEqual([])
    expect(searchItems(index, "''", itemMap, items, fields, { exactMatch: true })).toEqual([])
    expect(searchItems(index, '"   "', itemMap, items, fields, { exactMatch: true })).toEqual([])
  })
})

describe('regex validation and Unicode execution', () => {
  it.each([
    ['bug|release', true],
    ['\\bbug\\b', true],
    ['(?<word>bug)', true],
    ['[', false],
    ['(?<', false],
    ['\\p{L}+', true],
  ])('validates %s', (query, expected) => {
    expect(isValidRegexQuery(query)).toBe(expected)
  })

  it('uses Unicode mode so a dot consumes one astral code point', () => {
    const items: VirtualItem[] = [
      { id: 'emoji', text: '😀' },
      { id: 'letters', text: 'ab' },
    ]
    const index = createSearchIndex(items, ['text'])
    const results = searchItems(index, '^.$', mapFor(items), items, ['text'], { regex: true })
    expect(results.map(result => result.itemId)).toEqual(['emoji'])
  })

  it('supports Unicode property escapes', () => {
    const items: VirtualItem[] = [
      { id: 'letters', text: 'Zażółć' },
      { id: 'digits', text: '1234' },
    ]
    const index = createSearchIndex(items, ['text'])
    const results = searchItems(index, '^\\p{L}+$', mapFor(items), items, ['text'], { regex: true })
    expect(results.map(result => result.itemId)).toEqual(['letters'])
  })
})
