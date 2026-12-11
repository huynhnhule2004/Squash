// Chuyển query string → object thuần, AN TOÀN với ô nhiễm prototype (security review GĐ2–6 #1).
// Dùng chung cho Route Handler (URLSearchParams) và trang (searchParams của Next).
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])
const GROUP_RE = /^([A-Za-z0-9_]+)\[([^\]]+)\]$/

/**
 * key lặp → mảng; `f[severity]=High` → { f: { severity: ['High'] } }.
 * Mọi object tạo bằng Object.create(null); key nguy hiểm bị bỏ qua.
 */
export function queryToObject(entries: Iterable<[string, string | string[] | undefined]>): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null)
  for (const [rawKey, rawVal] of entries) {
    if (rawVal === undefined) continue
    const vals = Array.isArray(rawVal) ? rawVal : [rawVal]
    if (/__proto__|constructor|prototype/.test(rawKey)) continue
    const m = rawKey.match(GROUP_RE)
    if (m) {
      const [, group, sub] = m
      if (FORBIDDEN.has(group) || FORBIDDEN.has(sub)) continue
      const existing = Object.prototype.hasOwnProperty.call(out, group) ? out[group] : undefined
      const g = (existing && typeof existing === 'object' && !Array.isArray(existing)
        ? existing
        : (out[group] = Object.create(null))) as Record<string, string[]>
      g[sub] = Object.prototype.hasOwnProperty.call(g, sub) ? [...g[sub], ...vals] : [...vals]
      continue
    }
    if (FORBIDDEN.has(rawKey)) continue
    const prev = Object.prototype.hasOwnProperty.call(out, rawKey) ? out[rawKey] : undefined
    if (prev === undefined) out[rawKey] = vals.length === 1 ? vals[0] : [...vals]
    else out[rawKey] = [...(Array.isArray(prev) ? prev : [prev as string]), ...vals]
  }
  // trả object thường (có prototype) để zod / spread hoạt động bình thường — sau khi đã lọc key
  return JSON.parse(JSON.stringify(out))
}
