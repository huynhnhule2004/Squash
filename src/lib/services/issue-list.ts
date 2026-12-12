import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { fieldDef } from '@/lib/fields/registry'
import type { FieldLike, IssueValues } from '@/lib/fields/types'
import { requireMember, type Actor } from '@/lib/permissions'
import { normalizeVi } from '@/lib/search/normalize'
import type { ListIssuesQuery } from '@/lib/validators/list'
import { fileUrl } from './attachments'
import { fieldsOf } from './fields'
import { readValues } from './issues'
import { listPeople } from './members'
import { parseIssueCode, searchTextCondition } from './search'
import { statusesOf } from './statuses'

export const PAGE_SIZE = 50

/** Cột hệ thống sắp xếp được. Cột trường tuỳ biến: sort=f.<key> (key phải thuộc template — D4 whitelist). */
const SYSTEM_SORTS = ['number', 'title', 'status', 'assignee', 'reporter', 'createdAt', 'updatedAt'] as const

export type ListResult = Awaited<ReturnType<typeof listIssues>>

/**
 * Danh sách bug có lọc / sắp xếp / phân trang (SPEC §4.5, §6, D1, D4, D6).
 * Mọi điều kiện ghép bằng Prisma.sql có tham số; key trường tuỳ biến chỉ nhận từ TemplateField của dự án.
 */
export async function listIssues(actor: Actor, key: string, query: ListIssuesQuery) {
  const { project } = await requireMember(actor, key)
  const [fields, statuses, members] = await Promise.all([
    fieldsOf(project.id, { includeArchived: true }),
    statusesOf(project.id),
    listPeople(project.id), // gồm người đã rời còn trong trường USER (D42)
  ])
  const where = buildWhere(project.id, project.key, actor.id, query, fields)
  const page = query.page ?? 1
  const pageSize = query.pageSize ?? PAGE_SIZE
  const orderBy = buildOrder(query, fields, project.key)

  const [countRows, quickRows, rows] = await Promise.all([
    prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Issue" i WHERE ${where}`,
    // D56: số đếm cạnh lọc nhanh "Đang mở / Giao cho tôi / Tôi tạo" (mỗi số tính riêng trên toàn dự án)
    prisma.$queryRaw<{ open: bigint; mine: bigint; reported: bigint }[]>`
      SELECT COUNT(*) FILTER (WHERE s.category <> 'DONE')::bigint AS open,
             COUNT(*) FILTER (WHERE i."assigneeId" = ${actor.id})::bigint AS mine,
             COUNT(*) FILTER (WHERE i."reporterId" = ${actor.id})::bigint AS reported
      FROM "Issue" i JOIN "Status" s ON s.id = i."statusId"
      WHERE i."projectId" = ${project.id} AND i."deletedAt" IS NULL`,
    prisma.$queryRaw<{ id: string }[]>`
      SELECT i.id FROM "Issue" i
      LEFT JOIN "Status" s ON s.id = i."statusId"
      LEFT JOIN "User" ua ON ua.id = i."assigneeId"
      LEFT JOIN "User" ur ON ur.id = i."reporterId"
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
  ])
  const ids = rows.map((r) => r.id)
  const issues = ids.length
    ? await prisma.issue.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          number: true,
          title: true,
          statusId: true,
          assigneeId: true,
          reporterId: true,
          values: true,
          githubIssueNumber: true,
          githubIssueUrl: true,
          createdAt: true,
          updatedAt: true,
        },
      })
    : []
  const byId = new Map(issues.map((i) => [i.id, i]))
  const ordered = ids.map((id) => byId.get(id)!).filter(Boolean)

  // Ảnh cho các cột IMAGES đang hiện
  const imageFieldKeys = fields.filter((f) => f.type === 'IMAGES').map((f) => f.key)
  const attIds = new Set<string>()
  for (const i of ordered) {
    const v = readValues(i.values)
    for (const k of imageFieldKeys) if (Array.isArray(v[k])) (v[k] as unknown[]).forEach((x) => typeof x === 'string' && attIds.add(x))
  }
  const atts = attIds.size
    ? await prisma.attachment.findMany({
        where: { id: { in: [...attIds] }, projectId: project.id },
        select: { id: true, fileName: true, mimeType: true },
      })
    : []

  return {
    project: { key: project.key, name: project.name, archived: !!project.archivedAt },
    fields,
    statuses,
    members,
    total: Number(countRows[0]?.n ?? 0),
    quick: {
      open: Number(quickRows[0]?.open ?? 0),
      mine: Number(quickRows[0]?.mine ?? 0),
      reported: Number(quickRows[0]?.reported ?? 0),
    },
    page,
    pageSize,
    files: Object.fromEntries(atts.map((a) => [a.id, { ...a, url: fileUrl(a.id) }])),
    items: ordered.map((i) => ({
      id: i.id,
      number: i.number,
      code: `${project.key}-${i.number}`,
      title: i.title,
      statusId: i.statusId,
      assigneeId: i.assigneeId,
      reporterId: i.reporterId,
      values: readValues(i.values) as IssueValues,
      githubIssueNumber: i.githubIssueNumber,
      githubIssueUrl: i.githubIssueUrl,
      createdAt: i.createdAt,
      updatedAt: i.updatedAt,
    })),
  }
}

/** Chỉ id + number theo bộ lọc (export, chọn tất cả). */
export async function listIssueIds(actor: Actor, key: string, query: ListIssuesQuery, limit = 50000) {
  const { project } = await requireMember(actor, key)
  const fields = await fieldsOf(project.id, { includeArchived: true })
  const where = buildWhere(project.id, project.key, actor.id, query, fields)
  const orderBy = buildOrder(query, fields, project.key)
  return prisma.$queryRaw<{ id: string; number: number }[]>`
    SELECT i.id, i.number FROM "Issue" i
    LEFT JOIN "Status" s ON s.id = i."statusId"
    LEFT JOIN "User" ua ON ua.id = i."assigneeId"
    LEFT JOIN "User" ur ON ur.id = i."reporterId"
    WHERE ${where}
    ORDER BY ${orderBy}
    LIMIT ${limit}`
}

const resolveMe = (vals: string[] | undefined, actorId: string) => vals?.map((v) => (v === 'me' ? actorId : v))

export function buildWhere(projectId: string, projectKey: string, actorId: string, q: ListIssuesQuery, fields: FieldLike[]): Prisma.Sql {
  const conds: Prisma.Sql[] = [Prisma.sql`i."projectId" = ${projectId}`, Prisma.sql`i."deletedAt" IS NULL`]

  if (q.q) {
    const code = parseIssueCode(q.q)
    const text = searchTextCondition(q.q)
    // D6: mã bug của chính dự án → khớp số; vẫn OR với tìm chữ để "OVF-2" cũng thấy bug nhắc tới mã đó
    if (code && code.key === projectKey) {
      conds.push(text ? Prisma.sql`(i.number = ${code.number} OR (${text}))` : Prisma.sql`i.number = ${code.number}`)
    } else if (text) {
      conds.push(Prisma.sql`(${text})`)
    }
  }
  if (q.status?.length) conds.push(Prisma.sql`i."statusId" IN (${Prisma.join(q.status)})`)
  if (q.open) {
    conds.push(Prisma.sql`i."statusId" IN (SELECT id FROM "Status" WHERE "projectId" = ${projectId} AND category <> 'DONE')`)
  }
  const assignees = resolveMe(q.assignee, actorId)
  if (assignees?.length) {
    const ids = assignees.filter((a) => a !== 'none')
    const parts: Prisma.Sql[] = []
    if (ids.length) parts.push(Prisma.sql`i."assigneeId" IN (${Prisma.join(ids)})`)
    if (assignees.includes('none')) parts.push(Prisma.sql`i."assigneeId" IS NULL`)
    conds.push(Prisma.sql`(${Prisma.join(parts, ' OR ')})`)
  }
  const reporters = resolveMe(q.reporter, actorId)
  if (reporters?.length) conds.push(Prisma.sql`i."reporterId" IN (${Prisma.join(reporters)})`)
  // from/to theo ngày tạo, múi giờ VN (ngày lịch người dùng thấy)
  if (q.from) conds.push(Prisma.sql`(i."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ${q.from}::date`)
  if (q.to) conds.push(Prisma.sql`(i."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date <= ${q.to}::date`)
  if (q.batch) conds.push(Prisma.sql`i."importBatchId" = ${q.batch}`)

  // f[key]=v — chỉ key thuộc template (whitelist) và kiểu lọc được
  for (const [key, vals] of Object.entries(q.f ?? {})) {
    const field = fields.find((f) => f.key === key)
    if (!field || !vals.length) continue
    const kind = fieldDef(field.type).filter
    if (kind === 'options') {
      if (field.type === 'MULTISELECT') {
        conds.push(Prisma.sql`(i."values" -> ${key}) ?| ARRAY[${Prisma.join(vals)}]::text[]`)
      } else {
        conds.push(Prisma.sql`(i."values" ->> ${key}) IN (${Prisma.join(vals)})`)
      }
    } else if (kind === 'user') {
      conds.push(Prisma.sql`(i."values" ->> ${key}) IN (${Prisma.join(resolveMe(vals, actorId)!)})`)
    } else if (kind === 'boolean') {
      const want = vals[0] === '1' || vals[0] === 'true'
      conds.push(
        want
          ? Prisma.sql`(i."values" -> ${key}) = 'true'::jsonb`
          : Prisma.sql`COALESCE((i."values" -> ${key}) = 'true'::jsonb, false) = false`,
      )
    } else if (kind === 'dateRange') {
      const [from, to] = vals[0].split('..')
      if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) conds.push(Prisma.sql`(i."values" ->> ${key}) >= ${from}`)
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) conds.push(Prisma.sql`(i."values" ->> ${key}) <= ${to}`)
    }
  }
  return Prisma.join(conds, ' AND ')
}

/** D6: gõ đúng mã bug của dự án → bug đó luôn đứng đầu, rồi mới tới thứ tự đã chọn. */
function buildOrder(q: ListIssuesQuery, fields: FieldLike[], projectKey: string): Prisma.Sql {
  const code = q.q ? parseIssueCode(q.q) : null
  const base = buildBaseOrder(q, fields)
  return code && code.key === projectKey ? Prisma.sql`(i.number = ${code.number}) DESC, ${base}` : base
}

function buildBaseOrder(q: ListIssuesQuery, fields: FieldLike[]): Prisma.Sql {
  const dir = Prisma.raw(q.order === 'asc' ? 'ASC' : 'DESC')
  const nulls = Prisma.raw(q.order === 'asc' ? 'NULLS LAST' : 'NULLS LAST')
  const sort = q.sort ?? 'number'
  const tie = Prisma.sql`i.number ${dir}`
  if ((SYSTEM_SORTS as readonly string[]).includes(sort)) {
    switch (sort) {
      case 'title':
        return Prisma.sql`lower(i.title) ${dir}, ${tie}`
      case 'status':
        return Prisma.sql`s."order" ${dir}, ${tie}` // D4: theo Status.order
      case 'assignee':
        return Prisma.sql`lower(ua.name) ${dir} ${nulls}, ${tie}`
      case 'reporter':
        return Prisma.sql`lower(ur.name) ${dir}, ${tie}`
      case 'createdAt':
        return Prisma.sql`i."createdAt" ${dir}, ${tie}`
      case 'updatedAt':
        return Prisma.sql`i."updatedAt" ${dir}, ${tie}`
      default:
        return tie
    }
  }
  if (sort.startsWith('f.')) {
    const key = sort.slice(2)
    const field = fields.find((f) => f.key === key)
    if (field && fieldDef(field.type).sortable) {
      if (field.type === 'NUMBER') return Prisma.sql`(i."values" ->> ${key})::numeric ${dir} ${nulls}, ${tie}`
      if (field.type === 'CHECKBOX') return Prisma.sql`COALESCE((i."values" ->> ${key})::boolean, false) ${dir}, ${tie}`
      if (field.type === 'SELECT') {
        // theo thứ tự option trong template
        const opts = field.options.map((o) => o.value)
        if (opts.length) return Prisma.sql`array_position(ARRAY[${Prisma.join(opts)}]::text[], i."values" ->> ${key}) ${dir} ${nulls}, ${tie}`
      }
      if (field.type === 'MULTISELECT') {
        // vị trí nhỏ nhất (option đứng đầu theo thứ tự template) trong các giá trị đã chọn
        const opts = field.options.map((o) => o.value)
        if (opts.length) {
          return Prisma.sql`(SELECT MIN(array_position(ARRAY[${Prisma.join(opts)}]::text[], v))
            FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(i."values" -> ${key}) = 'array' THEN i."values" -> ${key} ELSE '[]'::jsonb END) AS v) ${dir} ${nulls}, ${tie}`
        }
      }
      if (field.type === 'USER') {
        return Prisma.sql`(SELECT lower(u.name) FROM "User" u WHERE u.id = i."values" ->> ${key}) ${dir} ${nulls}, ${tie}`
      }
      return Prisma.sql`lower(i."values" ->> ${key}) ${dir} ${nulls}, ${tie}`
    }
  }
  return tie
}

export function normalizedQuery(q?: string) {
  return q ? normalizeVi(q) : ''
}
