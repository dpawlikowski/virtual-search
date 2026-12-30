// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { createSearchFacade, createServerSearch, type SearchStrategy, type VirtualItem } from '../headless'

const rows = [{ id: 'a', text: 'alpha' }, { id: 'b', text: 'beta' }]

it('updates positions, edits and removals without a DOM', () => {
  const engine = createSearchFacade({ items: rows })
  expect(engine.search('alp')[0].index).toBe(0)
  engine.setItems([...rows, { id: 'c', text: 'omega' }])
  expect(engine.search('omega')[0].index).toBe(2)
  engine.setItems([rows[1], { id: 'a', text: 'gamma' }])
  expect(engine.search('alpha')).toEqual([])
  expect(engine.search('gam')[0].index).toBe(1)
  engine.setItems([rows[1]])
  expect(engine.search('gamma')).toEqual([])
  expect(engine.search('^be', { regex: true })[0].itemId).toBe('b')
})

it('isolates strategy instances and passes trimmed queries and options', () => {
  const search = vi.fn(() => [])
  const strategy: SearchStrategy<VirtualItem> = vi.fn(() => ({ search, setItems: vi.fn() }))
  const first = createSearchFacade({ items: rows, strategy })
  createSearchFacade({ items: [], strategy })
  expect(strategy).toHaveBeenCalledTimes(2)
  first.search(' ')
  first.search(' beta ', { exactMatch: true })
  expect(search).toHaveBeenCalledOnce()
  expect(search).toHaveBeenCalledWith('beta', { exactMatch: true })
})

it('supports remote search outside React and cancels pending work', async () => {
  vi.useFakeTimers()
  try {
    const receive = vi.fn()
    const remote = createServerSearch({ onResults: receive })
    const onServerSearch = vi.fn(async () => rows)
    remote.search('a', { onServerSearch })
    remote.cancel()
    await vi.runAllTimersAsync()
    expect(onServerSearch).not.toHaveBeenCalled()
    remote.search('b', { onServerSearch })
    await vi.runAllTimersAsync()
    expect(receive).toHaveBeenLastCalledWith(rows)
  } finally { vi.useRealTimers() }
})
