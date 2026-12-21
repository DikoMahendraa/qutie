import { describe, expect, it } from 'vitest'
import { SpeechError, speak } from '../src/main/speech'

describe('speak', () => {
  it('refuses to read empty text', async () => {
    await expect(speak('   ', 'en')).rejects.toThrow(SpeechError)
  })
})
