import { normalizeVi } from '@/lib/search/normalize'

/** Key dành riêng cho trường hệ thống — trường tuỳ biến không được dùng. */
export const RESERVED_KEYS = new Set(['title', 'status', 'assignee', 'reporter', 'created_at', 'updated_at', 'id', 'number'])

/** "Mức độ (Severity)" → "muc_do_severity". Rỗng → "field". Bắt đầu bằng số → thêm "f_". */
export function labelToKey(label: string): string {
  let key = normalizeVi(label)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 50)
    .replace(/_$/, '')
  if (!key) key = 'field'
  if (/^[0-9]/.test(key)) key = `f_${key}`
  return key
}

/** Sinh key không trùng với `taken` (và không trùng key dành riêng): thêm _2, _3… */
export function uniqueKey(label: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const base = labelToKey(label)
  let key = base
  let n = 2
  while (used.has(key) || RESERVED_KEYS.has(key)) {
    key = `${base}_${n}`
    n += 1
  }
  return key
}

/** Gợi ý key dự án từ tên: chữ cái đầu mỗi từ, 2–6 ký tự in hoa. "OV Friends" → "OVF". */
export function suggestProjectKey(name: string): string {
  const words = normalizeVi(name)
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(' ')
    .filter(Boolean)
  if (words.length === 0) return ''
  let key: string
  if (words.length === 1) key = words[0].slice(0, 3)
  else key = words.map((w) => w[0]).join('').slice(0, 6)
  key = key.replace(/[^a-z]/g, '').toUpperCase()
  if (key.length < 2) key = (words.join('').replace(/[^a-z]/g, '').slice(0, 3) || key).toUpperCase()
  return key.slice(0, 6)
}
