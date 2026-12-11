// So khớp messages/vi.json và messages/en.json: cùng bộ key, không rỗng, cùng biến ICU.
import { readFileSync } from 'node:fs'

const load = (l) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'))

export function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') flatten(v, key, out)
    else out[key] = v
  }
  return out
}

export function icuVars(s) {
  // Lấy tên biến cấp ngoài: {name}, {count, plural, ...}
  const vars = new Set()
  let depth = 0
  let buf = ''
  for (const ch of String(s)) {
    if (ch === '{') {
      if (depth === 0) buf = ''
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0) vars.add(buf.split(',')[0].trim())
    } else if (depth === 1) buf += ch
  }
  return [...vars].sort().join(',')
}

export function compare(vi, en) {
  const a = flatten(vi)
  const b = flatten(en)
  const problems = []
  for (const k of Object.keys(a)) if (!(k in b)) problems.push(`thiếu trong en.json: ${k}`)
  for (const k of Object.keys(b)) if (!(k in a)) problems.push(`thiếu trong vi.json: ${k}`)
  for (const [name, m] of [['vi', a], ['en', b]])
    for (const [k, v] of Object.entries(m)) if (typeof v !== 'string' || !v.trim()) problems.push(`rỗng (${name}): ${k}`)
  for (const k of Object.keys(a))
    if (k in b && icuVars(a[k]) !== icuVars(b[k])) problems.push(`biến ICU khác nhau: ${k}`)
  return problems
}

if (process.argv[1]?.endsWith('i18n-check.mjs')) {
  const problems = compare(load('vi'), load('en'))
  if (problems.length) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log(`i18n OK: ${Object.keys(flatten(load('vi'))).length} key`)
}
