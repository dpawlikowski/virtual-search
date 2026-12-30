import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useServerSearch } from '../hooks/useServerSearch'

afterEach(() => { vi.useRealTimers() })

it('cancels pending work on clear, short queries and unmount', async () => {
  vi.useFakeTimers()
  const onServerSearch = vi.fn(async () => [])
  const { result, unmount } = renderHook(() => useServerSearch({ onServerSearch, minQueryLength: 2 }))
  for (const cancel of [() => result.current.clear(), () => result.current.search('a'), unmount]) {
    act(() => result.current.search('abc'))
    act(cancel)
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(onServerSearch).not.toHaveBeenCalled()
  }
})

it('invalidates in-flight work before the next debounce expires', async () => {
  vi.useFakeTimers()
  let finish!: () => void
  const onServerSearch = vi.fn((_q: string, _signal: AbortSignal) =>
    new Promise<{id: string, text: string}[]>(resolve => {
      finish = () => resolve([{ id: 'old', text: 'old' }])
    }))
  const { result } = renderHook(() => useServerSearch({ onServerSearch }))
  act(() => result.current.search('old'))
  await act(() => vi.advanceTimersByTimeAsync(250))
  act(() => result.current.search('new'))
  expect(onServerSearch.mock.calls[0][1].aborted).toBe(true)
  await act(async () => finish())
  expect(result.current.serverItems).toEqual([])
  expect(result.current.isServerSearching).toBe(false)
})
