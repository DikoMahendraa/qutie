import type { LanguageCode, TranslationDirection } from '@shared/types'
import data from './dictionary-data.json'
import { TranslationError, type Translation } from './translator'

type Entry = [pos: string, translations: string[]][]
type Direction = 'en' | 'id'

const dictionaries: Record<Direction, Record<string, Entry>> = {
  en: data.enToId as unknown as Record<string, Entry>,
  id: data.idToEn as unknown as Record<string, Entry>
}

const pronunciations = data.ipa as Record<string, string>

const MAX_WORDS = 40
const MAX_GLOSSES_PER_WORD = 3
const WORD_PATTERN = /[\p{L}]+(?:['’-][\p{L}]+)*/gu

export const OFFLINE_PHRASE_NOTE =
  'Offline mode translates word by word. Connect to the internet for full sentences.'
export const OFFLINE_NOT_FOUND =
  'No offline translation found for this text. Connect to the internet for full translations.'

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(WORD_PATTERN) ?? []).slice(0, MAX_WORDS)
}

function englishStems(word: string): string[] {
  const stems: string[] = []
  if (word.endsWith("'s") || word.endsWith('’s')) stems.push(word.slice(0, -2))
  if (word.endsWith('ies')) stems.push(`${word.slice(0, -3)}y`)
  if (word.endsWith('es')) stems.push(word.slice(0, -2))
  if (word.endsWith('s')) stems.push(word.slice(0, -1))
  for (const suffix of ['ing', 'ed']) {
    if (!word.endsWith(suffix)) continue
    const stem = word.slice(0, -suffix.length)
    stems.push(stem, `${stem}e`)
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) stems.push(stem.slice(0, -1))
  }
  return stems
}

function indonesianStems(word: string): string[] {
  const stems: string[] = []
  const half = word.match(/^([\p{L}]+)-\1$/u)
  if (half) stems.push(half[1])

  const bases = [word]
  for (const suffix of ['nya', 'lah', 'kah', 'ku', 'mu', 'kan', 'an', 'i']) {
    if (word.endsWith(suffix) && word.length > suffix.length + 2) {
      const base = word.slice(0, -suffix.length)
      bases.push(base)
      stems.push(base)
    }
  }
  for (const base of bases) {
    for (const prefix of ['meng', 'mem', 'men', 'me', 'ber', 'ter', 'per', 'pe', 'di', 'ke', 'se']) {
      if (base.startsWith(prefix) && base.length > prefix.length + 2) stems.push(base.slice(prefix.length))
    }
  }
  return stems
}

function lookup(word: string, direction: Direction): Entry | null {
  const dictionary = dictionaries[direction]
  if (Object.hasOwn(dictionary, word)) return dictionary[word]
  const stems = direction === 'en' ? englishStems(word) : indonesianStems(word)
  for (const stem of stems) {
    if (Object.hasOwn(dictionary, stem)) return dictionary[stem]
  }
  return null
}

function detectDirection(tokens: string[], phrase: string): Direction | null {
  if (tokens.length > 1) {
    if (Object.hasOwn(dictionaries.en, phrase)) return 'en'
    if (Object.hasOwn(dictionaries.id, phrase)) return 'id'
  }
  let en = 0
  let id = 0
  for (const token of tokens) {
    if (lookup(token, 'en')) en++
    if (lookup(token, 'id')) id++
  }
  if (en === 0 && id === 0) return null
  return en >= id ? 'en' : 'id'
}

function firstGloss(entry: Entry | null): string | undefined {
  return entry?.flatMap(([, translations]) => translations).find((translation) => !translation.startsWith('-'))
}

function formatEntry(entry: Entry, limit: number): string {
  const groups = entry.map(([pos, translations]) => {
    const text = translations.slice(0, limit).join('; ')
    return pos ? `(${pos}) ${text}` : text
  })
  return groups.join('  ·  ')
}

export function translateOffline(
  rawText: string,
  forced: TranslationDirection = 'auto'
): Translation & { note?: string; spoken: string } {
  const tokens = tokenize(rawText)
  const phrase = tokens.join(' ')
  const direction = forced === 'auto' ? detectDirection(tokens, phrase) : forced === 'en-id' ? 'en' : 'id'
  if (!direction) throw new TranslationError(OFFLINE_NOT_FOUND)

  const to: LanguageCode = direction === 'en' ? 'id' : 'en'
  const dictionary = dictionaries[direction]

  if (tokens.length === 1 || Object.hasOwn(dictionary, phrase)) {
    const entry = lookup(phrase, direction)
    if (entry) {
      const text =
        tokens.length === 1
          ? entry.map(([pos, translations]) => (pos ? `(${pos}) ${translations.join('; ')}` : translations.join('; '))).join('\n')
          : formatEntry(entry, MAX_GLOSSES_PER_WORD)
      return { translated: text, from: direction, to, spoken: firstGloss(entry) ?? '' }
    }
  }

  if (!tokens.some((token) => lookup(token, direction))) throw new TranslationError(OFFLINE_NOT_FOUND)

  const lines = tokens.map((token) => {
    const entry = lookup(token, direction)
    return `${token} — ${entry ? formatEntry(entry, MAX_GLOSSES_PER_WORD) : '?'}`
  })
  const spoken = tokens
    .map((token) => firstGloss(lookup(token, direction)))
    .filter(Boolean)
    .join(' ')
  return { translated: lines.join('\n'), from: direction, to, note: OFFLINE_PHRASE_NOTE, spoken }
}

export function pronunciationOf(text: string): string | undefined {
  const tokens = tokenize(text)
  if (tokens.length !== 1) return undefined
  return Object.hasOwn(pronunciations, tokens[0]) ? pronunciations[tokens[0]] : undefined
}
