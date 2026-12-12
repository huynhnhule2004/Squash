// D52 — nhận diện tag "@Tên" / "@all" trong văn bản. Thuần, dùng chung server (gửi thông báo) + client (tô màu, gợi ý).

export type MentionMember = { id: string; name: string }
/** userIds: mọi thành viên trùng tên đó (trùng tên → báo cả hai); 'all' = cả dự án */
export type MentionHit = { start: number; end: number; userId: string | 'all'; userIds: string[]; text: string }

export const ALL_ALIASES = ['all', 'tatca', 'tat ca', 'everyone']

/** Bỏ dấu + chữ thường, GIỮ độ dài theo từng ký tự (để ánh xạ vị trí về văn bản gốc). */
function foldChar(c: string) {
  if (c === 'đ' || c === 'Đ') return 'd'
  const f = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return f.length === 1 ? f : c.toLowerCase().slice(0, 1) || c
}
export function fold(s: string) {
  let out = ''
  for (const ch of s) out += foldChar(ch)
  return out
}

const WORD = /[\p{L}\p{N}_]/u

/**
 * Tìm tag trong `text`. `@` phải ở đầu hoặc sau ký tự không phải chữ/số; tên khớp dài nhất trước,
 * sau tên không được là chữ/số (tránh "@Như" khớp trong "@Nhưng").
 */
export function findMentions(text: string, members: MentionMember[]): MentionHit[] {
  const chars = [...text]
  const folded = chars.map(foldChar).join('')
  // chars và folded có cùng số "ký tự" (code point) — làm việc trên mảng code point
  const fChars = [...folded]
  const byKey = new Map<string, string[]>()
  for (const m of members) {
    const key = fold(m.name.trim().replace(/\s+/g, ' '))
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), m.id])
  }
  const cands = [
    ...[...byKey].map(([key, ids]) => ({ id: ids[0], ids, key })),
    ...ALL_ALIASES.map((a) => ({ id: 'all', ids: members.map((m) => m.id), key: a })),
  ].sort((a, b) => b.key.length - a.key.length)
  const hits: MentionHit[] = []
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] !== '@') continue
    if (i > 0 && WORD.test(chars[i - 1])) continue
    const rest = fChars.slice(i + 1)
    for (const c of cands) {
      const k = [...c.key]
      if (k.length > rest.length) continue
      let ok = true
      for (let j = 0; j < k.length; j++) {
        const a = rest[j]
        const b = k[j]
        if (a === b || (b === ' ' && /\s/.test(a))) continue
        ok = false
        break
      }
      if (!ok) continue
      const after = rest[k.length]
      if (after !== undefined && WORD.test(after)) continue
      hits.push({ start: i, end: i + 1 + k.length, userId: c.id, userIds: c.ids, text: chars.slice(i, i + 1 + k.length).join('') })
      i += k.length
      break
    }
  }
  return hits
}

/** Người được tag (đã mở rộng @all, bỏ trùng). */
export function mentionedUserIds(text: string, members: MentionMember[]): string[] {
  return [...new Set(findMentions(text, members).flatMap((h) => h.userIds))]
}

/** Đang gõ tag ở vị trí con trỏ? → { from: vị trí "@", query } (query chưa có xuống dòng, ≤ 40 ký tự). */
export function activeMentionQuery(text: string, caret: number): { from: number; query: string } | null {
  const before = text.slice(0, caret)
  const at = before.lastIndexOf('@')
  if (at < 0) return null
  if (at > 0 && WORD.test(before[at - 1])) return null
  const q = before.slice(at + 1)
  if (q.length > 40 || /[\n@]/.test(q) || /\s\s/.test(q)) return null
  return { from: at, query: q }
}

/** Lọc thành viên cho danh sách gợi ý (tên / email, có dấu hoặc không). */
export function filterMembers<T extends { name: string; email?: string }>(list: T[], query: string, limit = 8): T[] {
  const q = fold(query.trim())
  const out = list.filter((m) => !q || fold(m.name).includes(q) || fold(m.email ?? '').includes(q))
  out.sort((a, b) => Number(!fold(a.name).startsWith(q)) - Number(!fold(b.name).startsWith(q)))
  return out.slice(0, limit)
}
