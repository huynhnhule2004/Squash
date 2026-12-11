import 'server-only'
import { getTranslations } from 'next-intl/server'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { writeCsv, writeXlsx, type ExportColumn, type ExportSheet } from '@/lib/excel/write'
import { fieldDef, type ExcelCell, type FormatCtx } from '@/lib/fields/registry'
import type { Actor } from '@/lib/permissions'
import type { ListIssuesQuery } from '@/lib/validators/list'
import { fileUrl } from './attachments'
import { fieldsOf } from './fields'
import { listIssueIds } from './issue-list'
import { readValues } from './issues'
import { listPeople } from './members'
import { statusesOf } from './statuses'
import { requireMember } from '@/lib/permissions'

/** Ngày lịch theo giờ Việt Nam (khớp bộ lọc from/to của danh sách) → Date UTC 00:00 để Excel hiển thị đúng ngày. */
function vnDate(d: Date) {
  const [y, m, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day))
}

/**
 * Export đúng các bug đang lọc (SPEC §4.7) — cùng bộ lọc với danh sách, không phân trang.
 * Cột: ID, Tiêu đề, Trạng thái, Người được giao, Người tạo, Ngày tạo (header theo ngôn ngữ người export — D26),
 * rồi trường tuỳ biến theo order (header = label). IMAGES → URL tuyệt đối (D7).
 */
export async function exportIssues(
  actor: Actor,
  key: string,
  query: ListIssuesQuery,
  opts: { format: 'xlsx' | 'csv'; splitBy?: string; origin: string; locale: string },
) {
  const { project } = await requireMember(actor, key)
  const t = await getTranslations({ locale: opts.locale, namespace: 'export' })
  const [fields, statuses, members] = await Promise.all([fieldsOf(project.id), statusesOf(project.id), listPeople(project.id)])
  const ids = await listIssueIds(actor, key, query)
  const issues = ids.length
    ? await prisma.issue.findMany({
        where: { id: { in: ids.map((i) => i.id) } },
        select: { id: true, number: true, title: true, statusId: true, assigneeId: true, reporterId: true, values: true, createdAt: true },
      })
    : []
  const order = new Map(ids.map((r, i) => [r.id, i]))
  issues.sort((a, b) => order.get(a.id)! - order.get(b.id)!)

  const reporterIds = [...new Set(issues.map((i) => i.reporterId))]
  const reporters = new Map(
    (await prisma.user.findMany({ where: { id: { in: reporterIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]),
  )
  const attIds = new Set<string>()
  for (const i of issues) {
    const v = readValues(i.values)
    for (const f of fields) if (f.type === 'IMAGES' && Array.isArray(v[f.key])) (v[f.key] as unknown[]).forEach((x) => typeof x === 'string' && attIds.add(x))
  }
  const atts = attIds.size
    ? await prisma.attachment.findMany({ where: { id: { in: [...attIds] }, projectId: project.id }, select: { id: true, fileName: true } })
    : []
  const attMap = new Map(atts.map((a) => [a.id, { fileName: a.fileName, url: `${opts.origin}${fileUrl(a.id)}` }]))
  const memberName = (id: string) => members.find((m) => m.id === id)?.name ?? reporters.get(id)
  const ctx: FormatCtx = { memberName, attachment: (id) => attMap.get(id), locale: opts.locale }
  const statusById = new Map(statuses.map((s) => [s.id, s]))

  const columns: ExportColumn[] = [
    { header: t('colId'), width: 12 },
    { header: t('colTitle') },
    { header: t('colStatus') },
    { header: t('colAssignee') },
    { header: t('colReporter') },
    { header: t('colCreatedAt'), width: 14 },
    ...fields.map((f) => ({ header: f.label })),
  ]
  const toRow = (i: (typeof issues)[number]): ExcelCell[] => {
    const v = readValues(i.values)
    const st = statusById.get(i.statusId)
    return [
      { value: `${project.key}-${i.number}` },
      { value: i.title },
      { value: st?.name ?? null, fill: st?.color },
      { value: i.assigneeId ? (memberName(i.assigneeId) ?? null) : null },
      { value: reporters.get(i.reporterId) ?? null },
      { value: vnDate(i.createdAt) },
      ...fields.map((f) => (v[f.key] === undefined ? { value: null } : fieldDef(f.type).toExcel(v[f.key], f, ctx))),
    ]
  }

  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')
  if (opts.format === 'csv') {
    return { data: writeCsv(columns, issues.map(toRow)), fileName: `${project.key}-${stamp}.csv`, contentType: 'text/csv; charset=utf-8' }
  }

  let sheets: ExportSheet[]
  const split = opts.splitBy ? fields.find((f) => f.key === opts.splitBy && f.type === 'SELECT') : undefined
  if (opts.splitBy && !split) throw AppError.validation({ splitBy: { key: 'errors.notInOptions' } })
  if (split) {
    const groups = new Map<string, ExcelCell[][]>()
    for (const o of split.options) groups.set(o.value, [])
    const empty: ExcelCell[][] = []
    for (const i of issues) {
      const val = readValues(i.values)[split.key]
      const bucket = typeof val === 'string' ? groups.get(val) : undefined
      ;(bucket ?? empty).push(toRow(i))
    }
    sheets = [...groups.entries()].filter(([, rows]) => rows.length).map(([name, rows]) => ({ name, columns, rows }))
    if (empty.length) sheets.push({ name: t('emptySheet'), columns, rows: empty })
    if (!sheets.length) sheets = [{ name: project.key, columns, rows: [] }]
  } else {
    sheets = [{ name: project.key, columns, rows: issues.map(toRow) }]
  }
  return {
    data: await writeXlsx(sheets),
    fileName: `${project.key}-${stamp}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }
}
