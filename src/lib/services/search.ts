import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { valuesSearchText } from '@/lib/fields/registry'
import type { FieldLike, IssueValues } from '@/lib/fields/types'
import { normalizeVi } from '@/lib/search/normalize'
import { requireMember, type Actor } from '@/lib/permissions'
import { fieldsOf } from './fields'
import { listPeople } from './members'

/** D6: "OVF-12" → { key, number } */
export function parseIssueCode(q: string): { key: string; number: number } | null {
  const m = q.trim().match(/^([A-Za-z][A-Za-z0-9]{1,5})-(\d{1,9})$/)
  return m ? { key: m[1].toUpperCase(), number: Number(m[2]) } : null
}

/** Escape % và _ cho ILIKE (skill search-vi). */
export function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/** Điều kiện SQL: mỗi từ (đã normalizeVi) phải xuất hiện trong searchText. Có tham số — không nối chuỗi. */
export function searchTextCondition(q: string, alias = 'i'): Prisma.Sql | null {
  const words = normalizeVi(q).split(' ').filter(Boolean).slice(0, 8)
  if (!words.length) return null
  const col = Prisma.raw(`${alias}."searchText"`)
  return Prisma.join(
    words.map((w) => Prisma.sql`${col} ILIKE ${'%' + escapeLike(w) + '%'}`),
    ' AND ',
  )
}

/**
 * Đoạn trích ≤ 160 ký tự quanh chỗ khớp đầu tiên — trên văn bản GỐC (skill search-vi):
 * normalize từng ký tự, giữ ánh xạ chỉ số chuẩn hoá → chỉ số gốc.
 */
export function makeSnippet(text: string, q: string, max = 160): string {
  const src = text.normalize('NFC')
  const words = normalizeVi(q).split(' ').filter(Boolean)
  if (!src) return ''
  let norm = ''
  const map: number[] = []
  for (let i = 0; i < src.length; i++) {
    const n = normalizeVi(src[i]) || (/\s/.test(src[i]) ? ' ' : '')
    for (let k = 0; k < n.length; k++) {
      norm += n[k]
      map.push(i)
    }
  }
  let hit = -1
  for (const w of words) {
    const at = norm.indexOf(w)
    if (at >= 0 && (hit < 0 || at < hit)) hit = at
  }
  const center = hit >= 0 ? map[hit] : 0
  let start = Math.max(0, center - Math.floor(max / 3))
  const end = Math.min(src.length, start + max)
  if (end - start < max) start = Math.max(0, end - max)
  const body = src.slice(start, end).replace(/\s+/g, ' ').trim()
  return `${start > 0 ? '…' : ''}${body}${end < src.length ? '…' : ''}`
}

type SnippetRefs = { fields: FieldLike[]; memberName: (id: string) => string | undefined }

/**
 * Text gốc để làm đoạn trích: tiêu đề + giá trị trường qua field registry (cùng nguồn với searchText) —
 * không nối thẳng values vì USER / IMAGES lưu id (lộ "cmw…" trong đoạn trích).
 */
function rawTextOf(title: string, values: unknown, refs: SnippetRefs | undefined) {
  if (!refs || !values || typeof values !== 'object' || Array.isArray(values)) return title
  const text = valuesSearchText(refs.fields, values as IssueValues, { memberName: refs.memberName })
  return text ? `${title} · ${text}` : title
}

/** Trường (kể cả đã archive) + tên thành viên của các dự án có trong kết quả — để dựng đoạn trích. */
async function snippetRefs(projectIds: string[]): Promise<Map<string, SnippetRefs>> {
  const ids = [...new Set(projectIds)]
  // người của từng dự án (gồm người đã rời còn trong trường USER — D42), không tra tên user ngoài dự án
  const [fieldLists, peopleLists] = await Promise.all([
    Promise.all(ids.map((id) => fieldsOf(id, { includeArchived: true }))),
    Promise.all(ids.map((id) => listPeople(id))),
  ])
  return new Map(
    ids.map((id, i) => {
      const names = new Map(peopleLists[i].map((m) => [m.id, m.name]))
      return [id, { fields: fieldLists[i], memberName: (uid: string) => names.get(uid) }]
    }),
  )
}

export type SearchHit = {
  key: string
  projectName: string
  number: number
  code: string
  title: string
  status: { name: string; color: string; category: string }
  snippet: string
}

/**
 * GET /api/search?q= — tìm toàn cục trong mọi dự án mình tham gia (chưa archive), tối đa 30 (SPEC §4.6).
 * Mã bug khớp chính xác đặt đầu (D6), sau đó tìm trigram theo từng từ.
 */
export async function globalSearch(actor: Actor, q: string, limit = 30): Promise<SearchHit[]> {
  const query = q.trim()
  if (!query) return []
  const raw: RawHit[] = []
  const seen = new Set<string>()

  const code = parseIssueCode(query)
  if (code) {
    const rows = await prisma.$queryRaw<RawHit[]>`
      SELECT i.id, i.number, i.title, i.values, i."projectId", p.key, p.name AS "projectName", s.name AS "statusName", s.color, s.category
      FROM "Issue" i
      JOIN "Project" p ON p.id = i."projectId"
      JOIN "ProjectMember" m ON m."projectId" = p.id AND m."userId" = ${actor.id}
      JOIN "Status" s ON s.id = i."statusId"
      WHERE i."deletedAt" IS NULL AND p."archivedAt" IS NULL AND p.key = ${code.key} AND i.number = ${code.number}
      LIMIT 1`
    for (const r of rows) {
      seen.add(r.id)
      raw.push(r)
    }
  }

  const cond = searchTextCondition(query)
  if (cond) {
    const nq = normalizeVi(query)
    const rows = await prisma.$queryRaw<RawHit[]>`
      SELECT i.id, i.number, i.title, i.values, i."projectId", p.key, p.name AS "projectName", s.name AS "statusName", s.color, s.category
      FROM "Issue" i
      JOIN "Project" p ON p.id = i."projectId"
      JOIN "ProjectMember" m ON m."projectId" = p.id AND m."userId" = ${actor.id}
      JOIN "Status" s ON s.id = i."statusId"
      WHERE i."deletedAt" IS NULL AND p."archivedAt" IS NULL AND ${cond}
      ORDER BY similarity(i."searchText", ${nq}) DESC, i."updatedAt" DESC
      LIMIT ${limit}`
    for (const r of rows) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
      raw.push(r)
    }
  }
  const hits = raw.slice(0, limit)
  const refs = hits.length ? await snippetRefs(hits.map((r) => r.projectId)) : new Map<string, SnippetRefs>()
  return hits.map((r) => toHit(r, query, refs.get(r.projectId)))
}

type RawHit = {
  id: string
  number: number
  title: string
  values: unknown
  projectId: string
  key: string
  projectName: string
  statusName: string
  color: string
  category: string
}

function toHit(r: RawHit, q: string, refs: SnippetRefs | undefined): SearchHit {
  return {
    key: r.key,
    projectName: r.projectName,
    number: r.number,
    code: `${r.key}-${r.number}`,
    title: r.title,
    status: { name: r.statusName, color: r.color, category: r.category },
    snippet: makeSnippet(rawTextOf(r.title, r.values, refs), q),
  }
}

export type SimilarIssue = {
  number: number
  code: string
  title: string
  status: { name: string; color: string; category: string }
  score: number
}

/**
 * D48: ngưỡng word_similarity — đo thật: tiêu đề gần giống / đảo từ ≈ 0.72–0.91, khác hẳn ≈ 0.19–0.25.
 * Đo trên tiêu đề đã bỏ dấu.
 */
export const SIMILAR_THRESHOLD = 0.6

/** Tiêu đề đủ dài để so (≥ 2 từ và ≥ 6 ký tự sau chuẩn hoá) — tránh báo nhiễu khi mới gõ 1 từ. */
export function similarQueryOf(title: string): string | null {
  const nq = normalizeVi(title).slice(0, 300)
  const words = nq.split(' ').filter(Boolean)
  return words.length >= 2 && nq.length >= 6 ? nq : null
}

/**
 * D48 — bug có tiêu đề gần giống trong CÙNG dự án (kể cả đã đóng), tối đa 5, để cảnh báo trùng khi log.
 * Không phải thành viên → 404 (requireMember).
 */
export async function findSimilarIssues(actor: Actor, key: string, title: string, limit = 5): Promise<SimilarIssue[]> {
  const { project } = await requireMember(actor, key)
  const nq = similarQueryOf(title)
  if (!nq) return []
  type Row = { number: number; title: string; statusName: string; color: string; category: string; score: number }
  // So với TIÊU ĐỀ đã bỏ dấu (lower + unaccent ≈ normalizeVi) — trùng được nhận ra qua tiêu đề; so cả searchText
  // (giá trị các trường) vừa nhiễu vừa chậm (10.000 bug ≈ 450ms). Tiêu đề ngắn → ≈ 200ms.
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT number, title, "statusName", color, category, score FROM (
      SELECT i.number, i.title, s.name AS "statusName", s.color, s.category, i."updatedAt",
             word_similarity(${nq}, lower(unaccent(i.title)))::float8 AS score
      FROM "Issue" i
      JOIN "Status" s ON s.id = i."statusId"
      WHERE i."projectId" = ${project.id} AND i."deletedAt" IS NULL
    ) x
    WHERE score >= ${SIMILAR_THRESHOLD}
    ORDER BY score DESC, "updatedAt" DESC
    LIMIT ${limit}`
  return rows.map((r) => ({
    number: r.number,
    code: `${project.key}-${r.number}`,
    title: r.title,
    status: { name: r.statusName, color: r.color, category: r.category },
    score: Math.round(r.score * 100) / 100,
  }))
}
