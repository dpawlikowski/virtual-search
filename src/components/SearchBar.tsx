import React, { useCallback, useId, useRef, type RefObject } from 'react'
import type { ServerSearchState } from '../search/server'
import type { SearchState, SearchOptions } from '../types'
import { isValidRegexQuery } from '../search/miniSearchAdapter'

export interface SearchBarLabels {
  searchRegion?: string
  searchInputAriaLabel?: string
  searching?: string
  serverError?: string
  matchPosition?: (active: number, total: number) => string
  noResults?: string
  invalidRegularExpression?: string
  optionsGroupAriaLabel?: string
  regex?: string
  exactMatch?: string
  wholeWord?: string
  wholeWordDisabledHint?: string
  caseSensitive?: string
  caseSensitiveDisabledHint?: string
  previousMatch?: string
  nextMatch?: string
  clearSearch?: string
}

const DEFAULT_LABELS: Required<SearchBarLabels> = {
  searchRegion: 'Find in list',
  searchInputAriaLabel: 'Search items',
  searching: 'Searching…',
  serverError: 'Server search failed',
  matchPosition: (active, total) => `Match ${active} of ${total}`,
  noResults: 'No results',
  invalidRegularExpression: 'Invalid regex',
  optionsGroupAriaLabel: 'Search options',
  regex: 'Regex',
  exactMatch: 'Exact match',
  wholeWord: 'Whole word',
  wholeWordDisabledHint: 'Whole word (ignored in Regex mode — use \\b yourself)',
  caseSensitive: 'Case sensitive',
  caseSensitiveDisabledHint: 'Case sensitive (enable Regex or Exact match first — fuzzy search is always case-insensitive)',
  previousMatch: 'Previous match',
  nextMatch: 'Next match',
  clearSearch: 'Clear search',
}

interface SearchBarProps {
  search: SearchState
  serverState?: ServerSearchState
  onQueryChange: (q: string) => void
  onNext: () => void
  onPrev: () => void
  /** Toggle regex / exact-match / case-sensitive search modes. Omit to hide the option toggles. */
  onOptionsChange?: (options: Partial<SearchOptions>) => void
  className?: string
  placeholder?: string
  /**
   * Optional external ref for the input. Pass the `inputRef` from
   * useSearchToggle to enable auto-focus on Ctrl+F open.
   */
  inputRef?: RefObject<HTMLInputElement>
  /**
   * Called on Escape. If provided, Escape clears the query AND calls this
   * (e.g. to hide the search bar). If omitted, Escape only clears.
   */
  onEscape?: () => void
  /** Override any of the built-in English strings/aria-labels, e.g. for localization. */
  labels?: SearchBarLabels
}

export const SearchBar: React.FC<SearchBarProps> = ({
  search,
  serverState,
  onQueryChange,
  onNext,
  onPrev,
  onOptionsChange,
  className = '',
  placeholder = 'Search…',
  inputRef: externalRef,
  onEscape,
  labels: labelsOverride,
}) => {
  const statusId = useId()
  const internalRef = useRef<HTMLInputElement>(null)
  const inputRef = externalRef ?? internalRef
  const labels = labelsOverride ? { ...DEFAULT_LABELS, ...labelsOverride } : DEFAULT_LABELS

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Enter') {
        e.preventDefault()
        if (search.matches.length > 0) {
          if (e.shiftKey) onPrev()
          else onNext()
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        onQueryChange('')
        onEscape?.()
      }
    },
    [onNext, onPrev, onQueryChange, onEscape, search.matches.length]
  )

  const count = search.matches.length
  const active = count > 0 ? search.activeMatchIndex + 1 : 0
  const invalidRegex = !!(
    search.options.regex &&
    search.query.trim() &&
    !isValidRegexQuery(search.query.trim())
  )

  const pending = search.isSearching || serverState?.status === 'debouncing' ||
    serverState?.status === 'loading' || serverState?.status === 'streaming'
  const failed = serverState?.status === 'error'
  const feedback = invalidRegex ? labels.invalidRegularExpression
    : failed ? labels.serverError
    : pending ? labels.searching
    : count === 0 ? labels.noResults : ''
  const position = count && !invalidRegex ? labels.matchPosition(active, count) : ''

  return (
    <div className={`vs-search-bar ${className}`} role="search" aria-label={labels.searchRegion}>
      <input
        ref={inputRef}
        className="vs-search-input"
        type="search"
        value={search.query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={labels.searchInputAriaLabel}
        aria-describedby={invalidRegex ? statusId : undefined}
        aria-invalid={invalidRegex || undefined}
        autoComplete="off"
        spellCheck={false}
      />

      {onOptionsChange && (
        <span className="vs-search-options" role="group" aria-label={labels.optionsGroupAriaLabel}>
          <button
            type="button"
            className={`vs-search-opt ${search.options.regex ? 'vs-search-opt-active' : ''}`}
            onClick={() => {
              const enabled = !search.options.regex
              onOptionsChange(enabled
                ? { regex: true, exactMatch: false, wholeWord: false }
                : { regex: false, exactMatch: false, caseSensitive: false })
            }}
            aria-pressed={!!search.options.regex}
            aria-label={labelsOverride?.regex ?? 'Use regular expression'}
            title={labels.regex}
          >
            .*
          </button>
          <button
            type="button"
            className={`vs-search-opt ${search.options.exactMatch ? 'vs-search-opt-active' : ''}`}
            onClick={() => {
              const enabled = !search.options.exactMatch
              onOptionsChange(enabled
                ? { exactMatch: true, regex: false }
                : { exactMatch: false, regex: false, caseSensitive: false })
            }}
            aria-pressed={!!search.options.exactMatch}
            aria-label={labels.exactMatch}
            title={labels.exactMatch}
          >
            =
          </button>
          <button
            type="button"
            className={`vs-search-opt ${search.options.wholeWord ? 'vs-search-opt-active' : ''}`}
            onClick={() => onOptionsChange({ wholeWord: !search.options.wholeWord })}
            disabled={!!search.options.regex}
            aria-pressed={!!search.options.wholeWord}
            aria-label={labels.wholeWord}
            title={search.options.regex ? labels.wholeWordDisabledHint : labels.wholeWord}
          >
            {labels.wholeWord}
          </button>
          <button
            type="button"
            className={`vs-search-opt ${search.options.caseSensitive ? 'vs-search-opt-active' : ''}`}
            onClick={() => onOptionsChange({ caseSensitive: !search.options.caseSensitive })}
            disabled={!search.options.regex && !search.options.exactMatch}
            aria-pressed={!!search.options.caseSensitive}
            aria-label={labels.caseSensitive}
            title={
              search.options.regex || search.options.exactMatch
                ? labels.caseSensitive
                : labels.caseSensitiveDisabledHint
            }
          >
            {labels.caseSensitive}
          </button>
        </span>
      )}

      <span id={statusId} role="status" aria-live="polite" aria-atomic="true">
        {search.query.trim() && (
          <span className="vs-search-count">
            {search.isSearching && <span aria-hidden="true">…</span>}
            {search.isSearching ? <span className="vs-sr-only">{feedback}</span> : feedback}
            {position && <>
              <span className="vs-sr-only"> {position}</span>
              <span aria-hidden="true">{`${feedback ? ' · ' : ''}${active} / ${count}`}</span>
            </>}
          </span>
        )}
      </span>

      <button
        type="button"
        className="vs-search-nav"
        onClick={onPrev}
        disabled={count === 0}
        aria-label={labels.previousMatch}
        title="Previous (Shift+Enter)"
      >
        ↑
      </button>
      <button
        type="button"
        className="vs-search-nav"
        onClick={onNext}
        disabled={count === 0}
        aria-label={labels.nextMatch}
        title="Next (Enter)"
      >
        ↓
      </button>

      {search.query && (
        <button
          type="button"
          className="vs-search-clear"
          onClick={() => { inputRef.current?.focus(); onQueryChange('') }}
          aria-label={labels.clearSearch}
        >
          ✕
        </button>
      )}
    </div>
  )
}
