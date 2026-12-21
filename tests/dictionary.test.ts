import { describe, expect, it } from 'vitest'
import { OFFLINE_NOT_FOUND, pronunciationOf, translateOffline } from '../src/main/dictionary'

describe('translateOffline', () => {
  it('translates an English word to Indonesian', () => {
    const result = translateOffline('beautiful')
    expect(result.from).toBe('en')
    expect(result.to).toBe('id')
    expect(result.translated).toContain('cantik')
    expect(result.note).toBeUndefined()
  })

  it('translates an Indonesian word to English', () => {
    const result = translateOffline('Rumah')
    expect(result.from).toBe('id')
    expect(result.to).toBe('en')
    expect(result.translated).toContain('house')
  })

  it('handles simple English inflections', () => {
    expect(translateOffline('books').translated).toContain('buku')
  })

  it('translates a phrase word by word with a note', () => {
    const result = translateOffline('the beautiful house')
    expect(result.from).toBe('en')
    expect(result.translated).toContain('beautiful — ')
    expect(result.translated).toContain('rumah')
    expect(result.note).toMatch(/word by word/)
  })

  it('honors a forced direction', () => {
    const forward = translateOffline('house', 'en-id')
    expect(forward.from).toBe('en')
    expect(forward.translated).toContain('rumah')

    const backward = translateOffline('rumah', 'id-en')
    expect(backward.from).toBe('id')
    expect(backward.translated).toContain('house')

    expect(() => translateOffline('rumah', 'en-id')).toThrow(OFFLINE_NOT_FOUND)
  })

  it('returns clean text to speak', () => {
    expect(translateOffline('beautiful').spoken).toBe('cantik')
    expect(translateOffline('the beautiful house').spoken).toBe('cantik rumah')
  })

  it('rejects text it cannot find', () => {
    expect(() => translateOffline('zzzqqq')).toThrow(OFFLINE_NOT_FOUND)
    expect(() => translateOffline('12345 !!!')).toThrow(OFFLINE_NOT_FOUND)
  })
})

describe('pronunciationOf', () => {
  it('returns the IPA of a single English word', () => {
    expect(pronunciationOf('Book')).toBe('/buːk/')
  })

  it('returns nothing for phrases and unknown words', () => {
    expect(pronunciationOf('good book')).toBeUndefined()
    expect(pronunciationOf('zzzqqq')).toBeUndefined()
  })
})
