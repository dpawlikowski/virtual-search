// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { createSearchApi } from '../api'
import { createSearchBff } from '../bff'

const endpoint = 'https://example.test/api/v1/search'
const signal = new AbortController().signal

it('passes encoded text and cancellation through the facade and caps the response', async () => {
  const item = { id: '1', text: 'Łódź & C++' }
  const lookup = vi.fn(async () => [item, { ...item, id: '2' }])
  const handle = createSearchBff(lookup)
  const api = createSearchApi({ endpoint, limit: 1, fetch: async (url, init) => {
    expect(init?.signal).toBe(signal)
    return handle(new Request(url, init))
  } })
  expect(await api.search(' Łódź & C++ ', signal)).toEqual([item])
  expect(lookup).toHaveBeenCalledWith(item.text, 1, expect.anything())
})

it.each(['', 'q=+', 'q=x&q=y', 'q=x&limit=0', 'q=x&limit=101', 'q=x&limit=1.5', 'q=' + 'a'.repeat(257)])(
  'rejects invalid parameters before accessing data (%s)', async query => {
    const lookup = vi.fn(async () => [])
    expect((await createSearchBff(lookup)(new Request(endpoint + '?' + query))).status).toBe(400)
    expect(lookup).not.toHaveBeenCalled()
  })

it('restricts methods and hides upstream errors', async () => {
  const handle = createSearchBff(async () => { throw new Error('private') })
  expect((await handle(new Request(endpoint, { method: 'POST' }))).status).toBe(405)
  const response = await handle(new Request(endpoint + '?q=test'))
  expect(response.status).toBe(502)
  expect(await response.text()).not.toContain('private')
})

it('rejects unsuccessful responses and invalid rows', async () => {
  for (const response of [new Response(null, {status: 503}), Response.json({items: [{id: 1}]})]) {
    const api = createSearchApi({endpoint, fetch: async () => response})
    await expect(api.search('a', signal)).rejects.toThrow()
  }
})

it('propagates cancellation to the provider and discards late results', async () => {
  const controller = new AbortController()
  const handle = createSearchBff(async (_q, _limit, upstream) => {
    controller.abort()
    expect(upstream.aborted).toBe(true)
    return []
  })
  await expect(handle(new Request(endpoint + '?q=test', { signal: controller.signal })))
    .rejects.toMatchObject({ name: 'AbortError' })
})
