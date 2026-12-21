import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const input = process.argv[2]
if (!input) {
  console.error('Usage: node scripts/build-dictionary.mjs <path/to/eng-ind.tei>')
  process.exit(1)
}

const MAX_TRANSLATIONS = 6
const xml = readFileSync(input, 'utf8')

const decode = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()

const POS = { noun: 'n', verb: 'v', adj: 'adj', adv: 'adv', pn: 'n' }

const enToId = {}
const idToEn = {}
const ipa = {}

function add(map, key, pos, value) {
  if (!key || !value || key === value) return
  const list = (map[key] ??= [])
  let group = list.find((g) => g[0] === pos)
  if (!group) list.push((group = [pos, []]))
  if (!group[1].includes(value) && group[1].length < MAX_TRANSLATIONS) group[1].push(value)
}

for (const [, body] of xml.matchAll(/<entry[^>]*>([\s\S]*?)<\/entry>/g)) {
  const orth = body.match(/<orth>([^<]+)<\/orth>/)?.[1]
  if (!orth) continue
  const headword = decode(orth).toLowerCase()
  if (!/^[\p{L}][\p{L}\s'-]*$/u.test(headword)) continue
  if (!headword.includes(' ') && !ipa[headword]) {
    const pronunciation = [...body.matchAll(/<pron>([^<]+)<\/pron>/g)].map((m) => decode(m[1])).find((p) => /^\/.+\/$/.test(p))
    if (pronunciation) ipa[headword] = pronunciation
  }
  const rawPos = body.match(/<pos>([^<]+)<\/pos>/)?.[1] ?? ''
  const pos = POS[rawPos] ?? ''
  if (['prefix', 'suffix', 'infix', 'affix'].includes(rawPos)) continue

  for (const [, quote] of body.matchAll(/<cit type="trans"[^>]*>\s*<quote>([^<]+)<\/quote>/g)) {
    const translation = decode(quote).toLowerCase()
    add(enToId, headword, pos, translation)
    add(idToEn, translation, pos, headword)
  }
}

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'main', 'dictionary-data.json')
writeFileSync(out, JSON.stringify({ enToId, idToEn, ipa }))
console.log(`en->id: ${Object.keys(enToId).length} words, id->en: ${Object.keys(idToEn).length} words, ${Object.keys(ipa).length} pronunciations -> ${out}`)
