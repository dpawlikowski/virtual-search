import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React, { createRef } from 'react'
import { SearchBar } from '../components/SearchBar'
import type { SearchState } from '../types'

const idle: SearchState = { query: '', matches: [], activeMatchIndex: 0, isSearching: false, options: {} }

function search(overrides: Partial<SearchState> = {}): SearchState {
  return { ...idle, ...overrides }
}

describe('SearchBar', () => {
  it('renders an input with the current query value', () => {
    render(
      <SearchBar
        search={search({ query: 'hello' })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByRole('searchbox')).toHaveValue('hello')
  })

  it('calls onQueryChange when typing', () => {
    const onQueryChange = vi.fn()
    render(
      <SearchBar
        search={search()}
        onQueryChange={onQueryChange}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'foo' } })
    expect(onQueryChange).toHaveBeenCalledWith('foo')
  })

  it('shows match counter when there are matches', () => {
    render(
      <SearchBar
        search={search({ query: 'x', matches: [{ itemId: '1', index: 0, score: 1, terms: new Map() }], activeMatchIndex: 0 })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByText('1 / 1')).toBeInTheDocument()
  })

  it('shows "No results" when query set but no matches', () => {
    render(
      <SearchBar
        search={search({ query: 'xyz', matches: [] })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByText('No results')).toBeInTheDocument()
  })

  it('distinguishes an invalid regex from a valid query with no results', () => {
    render(
      <SearchBar
        search={search({ query: '(unclosed', options: { regex: true } })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByRole('searchbox')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Invalid regex')).toBeInTheDocument()
    expect(screen.queryByText('No results')).not.toBeInTheDocument()
  })

  it('shows "…" while searching', () => {
    render(
      <SearchBar
        search={search({ query: 'abc', isSearching: true })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByText('…')).toBeInTheDocument()
  })

  it('hides match counter when query is empty', () => {
    const { container } = render(
      <SearchBar
        search={search({ query: '' })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(container.querySelector('.vs-search-count')).toBeNull()
  })

  it('Enter calls onNext', () => {
    const onNext = vi.fn()
    render(
      <SearchBar
        search={search({ query: 'a', matches: [{ itemId: '1', index: 0, score: 1, terms: new Map() }] })}
        onQueryChange={vi.fn()}
        onNext={onNext}
        onPrev={vi.fn()}
      />
    )
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' })
    expect(onNext).toHaveBeenCalledOnce()
  })

  it('Shift+Enter calls onPrev', () => {
    const onPrev = vi.fn()
    render(
      <SearchBar
        search={search({ query: 'a', matches: [{ itemId: '1', index: 0, score: 1, terms: new Map() }] })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={onPrev}
      />
    )
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter', shiftKey: true })
    expect(onPrev).toHaveBeenCalledOnce()
  })

  it.each([
    ['no results', search({ query: 'missing', matches: [] })],
    ['an invalid regex', search({ query: '[', matches: [], options: { regex: true } })],
  ])('Enter does not navigate when there are %s', (_case, state) => {
    const onNext = vi.fn()
    const onPrev = vi.fn()
    render(<SearchBar search={state} onQueryChange={vi.fn()} onNext={onNext} onPrev={onPrev} />)
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' })
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter', shiftKey: true })
    expect(onNext).not.toHaveBeenCalled()
    expect(onPrev).not.toHaveBeenCalled()
  })

  it('Escape clears the query', () => {
    const onQueryChange = vi.fn()
    render(
      <SearchBar
        search={search({ query: 'hello' })}
        onQueryChange={onQueryChange}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(onQueryChange).toHaveBeenCalledWith('')
  })

  it('Escape calls onEscape when provided', () => {
    const onEscape = vi.fn()
    const onQueryChange = vi.fn()
    render(
      <SearchBar
        search={search({ query: 'hello' })}
        onQueryChange={onQueryChange}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        onEscape={onEscape}
      />
    )
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(onEscape).toHaveBeenCalledOnce()
  })

  it('clear button calls onQueryChange with empty string', () => {
    const onQueryChange = vi.fn()
    render(
      <SearchBar
        search={search({ query: 'hello' })}
        onQueryChange={onQueryChange}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(onQueryChange).toHaveBeenCalledWith('')
  })

  it('nav buttons are disabled when no matches', () => {
    render(
      <SearchBar
        search={search({ query: 'x', matches: [] })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Previous match' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled()
  })

  it('prev/next buttons are enabled when matches exist', () => {
    render(
      <SearchBar
        search={search({ query: 'x', matches: [{ itemId: '1', index: 0, score: 1, terms: new Map() }] })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Previous match' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next match' })).not.toBeDisabled()
  })

  it('accepts an external inputRef', () => {
    const ref = createRef<HTMLInputElement>()
    render(
      <SearchBar
        search={search()}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        inputRef={ref as React.RefObject<HTMLInputElement>}
      />
    )
    expect(ref.current).toBe(screen.getByRole('searchbox'))
  })

  it('uses provided placeholder', () => {
    render(
      <SearchBar
        search={search()}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        placeholder="Find in page"
      />
    )
    expect(screen.getByPlaceholderText('Find in page')).toBeInTheDocument()
  })

  it('renders inside a role=search landmark', () => {
    render(
      <SearchBar
        search={search()}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByRole('search')).toBeInTheDocument()
  })

  it('active index in counter increments correctly', () => {
    const matches = [
      { itemId: '1', index: 0, score: 1, terms: new Map() },
      { itemId: '2', index: 1, score: 1, terms: new Map() },
      { itemId: '3', index: 2, score: 1, terms: new Map() },
    ]
    render(
      <SearchBar
        search={search({ query: 'a', matches, activeMatchIndex: 1 })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
      />
    )
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
  })
})

describe('SearchBar — search options', () => {
  it('does not render option toggles when onOptionsChange is omitted', () => {
    render(<SearchBar search={search()} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} />)
    expect(screen.queryByRole('group', { name: 'Search options' })).toBeNull()
  })

  it('renders regex/exact/wholeWord/case-sensitive toggles when onOptionsChange is provided', () => {
    render(
      <SearchBar search={search()} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Use regular expression' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exact match' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Whole word' })).toHaveTextContent('Whole word')
    expect(screen.getByRole('button', { name: 'Case sensitive' })).toBeInTheDocument()
  })

  it('clicking Regex calls onOptionsChange with regex: true and clears exactMatch', () => {
    const onOptionsChange = vi.fn()
    render(
      <SearchBar search={search({ options: { exactMatch: true } })} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={onOptionsChange} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Use regular expression' }))
    expect(onOptionsChange).toHaveBeenCalledWith({ regex: true, exactMatch: false, wholeWord: false })
  })

  it('clicking an active toggle turns it back off', () => {
    const onOptionsChange = vi.fn()
    render(
      <SearchBar search={search({ options: { regex: true } })} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={onOptionsChange} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Use regular expression' }))
    expect(onOptionsChange).toHaveBeenCalledWith({ regex: false, exactMatch: false, caseSensitive: false })
  })

  it('enables Exact match and exits Regex mode', () => {
    const onOptionsChange = vi.fn()
    render(
      <SearchBar search={search({ options: { regex: true, caseSensitive: true } })}
        onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={onOptionsChange} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Exact match' }))
    expect(onOptionsChange).toHaveBeenCalledWith({ exactMatch: true, regex: false })
  })

  it('uses an equals sign for Exact match instead of suggesting required quotes', () => {
    render(<SearchBar search={search()} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Exact match' })).toHaveTextContent('=')
  })

  it('toggles Whole word when it is available', () => {
    const onOptionsChange = vi.fn()
    render(<SearchBar search={search()} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={onOptionsChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Whole word' }))
    expect(onOptionsChange).toHaveBeenCalledWith({ wholeWord: true })
  })

  it('toggles Case sensitive in Exact mode', () => {
    const onOptionsChange = vi.fn()
    render(
      <SearchBar search={search({ options: { exactMatch: true } })}
        onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={onOptionsChange} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Case sensitive' }))
    expect(onOptionsChange).toHaveBeenCalledWith({ caseSensitive: true })
  })

  it('disabled modifiers cannot emit option changes', () => {
    const onOptionsChange = vi.fn()
    render(<SearchBar search={search()} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={onOptionsChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Case sensitive' }))
    expect(onOptionsChange).not.toHaveBeenCalled()
  })

  it('turning Exact match off also clears its inactive case-sensitive modifier', () => {
    const onOptionsChange = vi.fn()
    render(
      <SearchBar search={search({ options: { exactMatch: true, caseSensitive: true } })}
        onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={onOptionsChange} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Exact match' }))
    expect(onOptionsChange).toHaveBeenCalledWith({ exactMatch: false, regex: false, caseSensitive: false })
  })

  it('marks the active toggle with aria-pressed and the active class', () => {
    render(
      <SearchBar search={search({ options: { exactMatch: true } })} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={vi.fn()} />
    )
    const exactBtn = screen.getByRole('button', { name: 'Exact match' })
    expect(exactBtn).toHaveAttribute('aria-pressed', 'true')
    expect(exactBtn.className).toContain('vs-search-opt-active')
    expect(screen.getByRole('button', { name: 'Use regular expression' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('case-sensitive toggle is disabled in plain fuzzy mode (no-op there)', () => {
    render(
      <SearchBar search={search()} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Case sensitive' })).toBeDisabled()
  })

  it('case-sensitive toggle is enabled once regex mode is active', () => {
    render(
      <SearchBar search={search({ options: { regex: true } })} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Case sensitive' })).not.toBeDisabled()
  })

  it('case-sensitive toggle is enabled once exact-match mode is active', () => {
    render(
      <SearchBar search={search({ options: { exactMatch: true } })} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Case sensitive' })).not.toBeDisabled()
  })

  it('whole-word toggle is disabled while regex mode is active (ignored there)', () => {
    render(
      <SearchBar search={search({ options: { regex: true } })} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Whole word' })).toBeDisabled()
  })

  it('whole-word toggle is enabled in fuzzy/exact mode', () => {
    render(<SearchBar search={search()} onQueryChange={vi.fn()} onNext={vi.fn()} onPrev={vi.fn()} onOptionsChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Whole word' })).not.toBeDisabled()
  })
})

describe('SearchBar — labels override (i18n)', () => {
  it('overrides the search input aria-label', () => {
    render(
      <SearchBar
        search={search()}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        labels={{ searchInputAriaLabel: 'Szukaj elementów' }}
      />
    )
    expect(screen.getByLabelText('Szukaj elementów')).toBeInTheDocument()
  })

  it('overrides the no-results text', () => {
    render(
      <SearchBar
        search={search({ query: 'xyz', matches: [] })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        labels={{ noResults: 'Brak wyników' }}
      />
    )
    expect(screen.getByText('Brak wyników')).toBeInTheDocument()
  })

  it('overrides the invalid-regex text', () => {
    render(
      <SearchBar
        search={search({ query: '[', options: { regex: true } })}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        labels={{ invalidRegularExpression: 'Niepoprawne wyrażenie regularne' }}
      />
    )
    expect(screen.getByText('Niepoprawne wyrażenie regularne')).toBeInTheDocument()
  })

  it('leaves unspecified labels at their English default', () => {
    render(
      <SearchBar
        search={search()}
        onQueryChange={vi.fn()}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        labels={{ searchInputAriaLabel: 'Custom' }}
      />
    )
    expect(screen.getByLabelText('Previous match')).toBeInTheDocument()
  })
})

describe('accessible search feedback', () => {
  const handlers = { onQueryChange: vi.fn(), onNext: vi.fn(), onPrev: vi.fn() }
  it('keeps a persistent live region and links regex errors to the field', () => {
    const {rerender} = render(<SearchBar {...handlers} search={idle} />)
    const status = screen.getByRole('status')
    rerender(<SearchBar {...handlers} search={search({ query: '[', options: {regex: true} })} />)
    expect(screen.getByRole('status')).toBe(status)
    expect(screen.getByRole('searchbox')).toHaveAccessibleDescription('Invalid regex')
  })

  it('avoids a premature empty message and announces a failed stream', () => {
    const props = { ...handlers, search: search({query: 'hello'}) }
    const {rerender} = render(<SearchBar {...props} serverState={{status:'loading'}} />)
    expect(screen.getByRole('status')).toHaveTextContent('Searching')
    expect(screen.queryByText('No results')).toBeNull()
    rerender(<SearchBar {...props} serverState={{status:'error', error: Error('private')}} />)
    expect(screen.getByRole('status')).toHaveTextContent('Server search failed')
    expect(screen.queryByText('private')).toBeNull()
  })

  it('returns focus after clearing and never submits a surrounding form', () => {
    const submit = vi.fn()
    render(<form onSubmit={submit}><SearchBar {...handlers} search={search({query:'abc'})} /></form>)
    const button = screen.getByRole('button', {name:'Clear search'})
    button.focus()
    fireEvent.click(button)
    expect(screen.getByRole('searchbox')).toHaveFocus()
    expect(submit).not.toHaveBeenCalled()
  })
})
