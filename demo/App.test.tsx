import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EmailRow, NewsRow, SearchModeGuide } from './App'
import type { MatchRange } from '../src/types'
import type { EmailItem, NewsItem } from './data'

const alice: EmailItem = {
  id: 'email-1',
  text: 'Alice Johnson Status update Body',
  from: 'Alice Johnson',
  subject: 'Status update',
  preview: 'Body',
  date: '15 Jul',
  unread: false,
}

const article: NewsItem = {
  id: 'news-1',
  text: 'TechCrunch AI Headline Body',
  source: 'TechCrunch',
  category: 'AI',
  headline: 'Headline',
  body: 'Body',
  date: '15 Jul',
}

function ranges(field: string, end: number): Map<string, MatchRange[]> {
  return new Map([[field, [{ start: 0, end }]]])
}

describe('demo rows — highlights for searchable metadata', () => {
  it('highlights an email sender', () => {
    render(
      <EmailRow item={alice} index={0} translateY={0} highlights={ranges('from', 5)}
        isActiveMatch={false} measureRef={vi.fn()} />
    )

    expect(screen.getByText('Alice', { selector: 'mark' })).toBeInTheDocument()
  })

  it('highlights a news source', () => {
    render(
      <NewsRow item={article} index={0} translateY={0} highlights={ranges('source', 10)}
        isActiveMatch={false} measureRef={vi.fn()} />
    )

    expect(screen.getByText('TechCrunch', { selector: 'mark' })).toBeInTheDocument()
  })
})

describe('SearchModeGuide', () => {
  it('explains fuzzy mode and searchable fields', () => {
    render(<SearchModeGuide search={{ query: '', options: {} }} fields={['sender', 'subject']} />)
    expect(screen.getByText('Fuzzy + prefix')).toBeInTheDocument()
    expect(screen.getByText(/Matches typos and word prefixes/)).toBeInTheDocument()
    expect(screen.getByText('Fields: sender, subject')).toBeInTheDocument()
  })

  it('explains optional quotes and active exact modifiers', () => {
    render(<SearchModeGuide search={{ query: '"Bug"', options: { exactMatch: true, wholeWord: true, caseSensitive: true } }} fields={['subject']} />)
    expect(screen.getByText('Exact text')).toBeInTheDocument()
    expect(screen.getByText(/Outer quotes are optional/)).toBeInTheDocument()
    expect(screen.getByText('Whole words')).toBeInTheDocument()
    expect(screen.getByText('Case-sensitive')).toBeInTheDocument()
  })

  it('surfaces invalid regex syntax as recoverable guidance', () => {
    render(<SearchModeGuide search={{ query: '(unclosed', options: { regex: true } }} fields={['subject']} />)
    expect(screen.getByRole('status')).toHaveClass('demo__search-guide--error')
    expect(screen.getByText('Pattern is invalid. Fix its syntax to search.')).toBeInTheDocument()
  })
})
