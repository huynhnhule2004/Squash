// Chữ viết tắt cho avatar. Bỏ emoji / ký hiệu, cắt theo grapheme (không theo UTF-16) để không ra "H�".
// "Nguyễn Văn An" → "NA"; "QA Thứ Hai 🐞" → "QH"; "🐞" → "?".
const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const LETTER = /[\p{L}\p{N}]/u

function firstGraphemes(word: string, n: number) {
  return [...seg.segment(word)].map((s) => s.segment).slice(0, n).join('')
}

export function initials(name: string | null | undefined): string {
  const words = (name ?? '')
    .split(/\s+/)
    .map((w) => [...seg.segment(w)].map((s) => s.segment).filter((g) => LETTER.test(g)).join(''))
    .filter(Boolean)
  if (!words.length) return '?'
  const s = words.length === 1 ? firstGraphemes(words[0], 2) : firstGraphemes(words[0], 1) + firstGraphemes(words[words.length - 1], 1)
  return s.toLocaleUpperCase('vi')
}
