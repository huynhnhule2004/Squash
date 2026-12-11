import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { uniqueKey } from '@/lib/fields/key'
import { fieldDef } from '@/lib/fields/registry'
import { parseOptions, type FieldLike, type FieldOption } from '@/lib/fields/types'
import { requireMember, requireOwner, type Actor } from '@/lib/permissions'
import { buildSearchText } from '@/lib/search/search-text'
import type { FieldInput, UpdateFieldInput } from '@/lib/validators/projects'
import { githubInfo } from './github-info'
import { listPeople } from './members'
import { statusesOf } from './statuses'

export function toFieldLike(f: {
  id: string
  key: string
  label: string
  type: FieldLike['type']
  required: boolean
  options: unknown
  helpText: string | null
  order: number
  showInList: boolean
  rememberValue: boolean
  archivedAt: Date | null
}): FieldLike & { id: string } {
  return { ...f, options: parseOptions(f.options) }
}

export async function fieldsOf(projectId: string, opts: { includeArchived?: boolean } = {}) {
  const rows = await prisma.templateField.findMany({
    where: { projectId, ...(opts.includeArchived ? {} : { archivedAt: null }) },
    orderBy: { order: 'asc' },
  })
  return rows.map(toFieldLike)
}

/** GET /template — `{ fields, statuses }` đã sắp xếp (SPEC §6). */
export async function getTemplate(actor: Actor, key: string, opts: { includeArchived?: boolean } = {}) {
  const { project } = await requireMember(actor, key)
  const [fields, statuses, github] = await Promise.all([fieldsOf(project.id, opts), statusesOf(project.id), githubInfo(project.id)])
  return { fields, statuses, github }
}

function normalizeOptions(type: FieldLike['type'], options: FieldOption[] | undefined): FieldOption[] | undefined {
  if (!fieldDef(type).hasOptions) return undefined
  const seen = new Set<string>()
  const out = (options ?? []).filter((o) => {
    const k = o.value.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  return out
}

function assertOptionsValid(type: FieldLike['type'], options: FieldOption[] | undefined) {
  if (fieldDef(type).hasOptions && (!options || options.length === 0)) {
    throw new AppError('VALIDATION', 'errors.optionsRequired', undefined, { options: { key: 'errors.optionsRequired' } })
  }
}

export async function createField(actor: Actor, key: string, input: FieldInput) {
  const { project } = await requireOwner(actor, key, { write: true })
  const options = normalizeOptions(input.type, input.options)
  assertOptionsValid(input.type, options)
  return prisma.$transaction(async (tx) => {
    const existing = await tx.templateField.findMany({ where: { projectId: project.id }, select: { key: true, order: true } })
    const fieldKey = uniqueKey(input.label, existing.map((f) => f.key))
    const order = existing.reduce((m, f) => Math.max(m, f.order), -1) + 1
    const row = await tx.templateField.create({
      data: {
        projectId: project.id,
        key: fieldKey,
        label: input.label,
        type: input.type,
        required: input.type === 'CHECKBOX' ? false : input.required,
        helpText: input.helpText || null,
        showInList: input.showInList,
        rememberValue: input.rememberValue,
        options: options ?? Prisma.DbNull,
        order,
      },
    })
    return toFieldLike(row)
  })
}

/** Số bug (chưa xoá) có giá trị cho trường key. */
async function countIssuesWithKey(projectId: string, key: string) {
  const r = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n FROM "Issue" WHERE "projectId" = ${projectId} AND "values" ? ${key}`
  return Number(r[0]?.n ?? 0)
}

/** Đếm bug đang dùng từng option (SELECT: values->>key; MULTISELECT: values->key ? value). */
async function optionUsage(projectId: string, field: FieldLike, values: string[]) {
  const usage: Record<string, number> = {}
  for (const v of values) {
    const r =
      field.type === 'MULTISELECT'
        ? await prisma.$queryRaw<{ n: bigint }[]>`
            SELECT COUNT(*)::bigint AS n FROM "Issue"
            WHERE "projectId" = ${projectId} AND "deletedAt" IS NULL AND ("values" -> ${field.key}) ? ${v}`
        : await prisma.$queryRaw<{ n: bigint }[]>`
            SELECT COUNT(*)::bigint AS n FROM "Issue"
            WHERE "projectId" = ${projectId} AND "deletedAt" IS NULL AND ("values" ->> ${field.key}) = ${v}`
    const n = Number(r[0]?.n ?? 0)
    if (n > 0) usage[v] = n
  }
  return usage
}

/**
 * Sửa trường (SPEC §3 + §4.3, skill field-type):
 * - không đổi `key`; đổi `type` chỉ khi chưa có dữ liệu (409 FIELD_HAS_DATA)
 * - bỏ option đang dùng → 409 OPTION_IN_USE kèm số bug, trừ khi gửi `mergeOptions` để gộp
 * - `renameOptions` cập nhật values của bug
 * - archive = set archivedAt
 */
export async function updateField(actor: Actor, key: string, id: string, input: UpdateFieldInput) {
  const { project } = await requireOwner(actor, key, { write: true })
  const row = await prisma.templateField.findFirst({ where: { id, projectId: project.id } })
  if (!row) throw AppError.notFound()
  const field = toFieldLike(row)
  const nextType = input.type ?? field.type

  if (input.type && input.type !== field.type) {
    if ((await countIssuesWithKey(project.id, field.key)) > 0) throw new AppError('FIELD_HAS_DATA', 'errors.fieldHasData')
  }

  const renames = input.renameOptions ?? {}
  const merges = input.mergeOptions ?? {}
  let nextOptions: FieldOption[] | undefined = field.options
  if (input.options !== undefined || input.type !== undefined) {
    nextOptions = normalizeOptions(nextType, input.options ?? field.options)
    assertOptionsValid(nextType, nextOptions)
  }

  // option bị bỏ (không còn, không được đổi tên)
  if (fieldDef(field.type).hasOptions && nextType === field.type && nextOptions) {
    const kept = new Set(nextOptions.map((o) => o.value))
    const removed = field.options.map((o) => o.value).filter((v) => !kept.has(v) && !(v in renames))
    const unmerged = removed.filter((v) => !(v in merges))
    const usage = await optionUsage(project.id, field, unmerged)
    if (Object.keys(usage).length) {
      throw new AppError('OPTION_IN_USE', 'errors.optionInUse', undefined, undefined, { usage })
    }
    for (const [from, to] of [...Object.entries(merges), ...Object.entries(renames)]) {
      if (!kept.has(to)) throw new AppError('VALIDATION', 'errors.notInOptions')
      if (from === to) continue
    }
  }

  return prisma.$transaction(async (tx) => {
    const mapping = { ...merges, ...renames }
    if (Object.keys(mapping).length && fieldDef(field.type).hasOptions) {
      const issues = await tx.issue.findMany({
        where: { projectId: project.id, values: { path: [field.key], not: Prisma.AnyNull } },
        select: { id: true, number: true, title: true, values: true },
      })
      // searchText phải tính lại (giá trị option góp chữ vào searchText — skill search-vi)
      const allFields = (await tx.templateField.findMany({ where: { projectId: project.id, archivedAt: null } })).map(toFieldLike)
      const searchFields = allFields.map((f) => (f.id === field.id ? { ...f, options: nextOptions ?? f.options } : f))
      // tên người ở trường USER cũng nằm trong searchText — thiếu memberName thì tính lại sẽ làm mất tên (D42)
      const names = new Map((await listPeople(project.id)).map((m) => [m.id, m.name]))
      const fmt = { memberName: (id: string) => names.get(id) }
      for (const issue of issues) {
        const values = (issue.values ?? {}) as Record<string, unknown>
        const cur = values[field.key]
        let next: unknown = cur
        if (field.type === 'SELECT' && typeof cur === 'string' && cur in mapping) next = mapping[cur]
        if (field.type === 'MULTISELECT' && Array.isArray(cur)) {
          next = [...new Set(cur.map((v) => (typeof v === 'string' && v in mapping ? mapping[v] : v)))]
        }
        if (JSON.stringify(next) !== JSON.stringify(cur)) {
          const nextValues = { ...values, [field.key]: next }
          await tx.issue.update({
            where: { id: issue.id },
            data: {
              values: nextValues as Prisma.InputJsonValue,
              searchText: buildSearchText(project.key, issue.number, issue.title, searchFields, nextValues, fmt),
            },
          })
          await tx.activity.create({
            data: {
              issueId: issue.id,
              actorId: actor.id,
              type: 'FIELD_CHANGED',
              data: {
                field: field.key,
                label: field.label,
                from: Array.isArray(cur) ? cur.join(', ') : cur,
                to: Array.isArray(next) ? (next as string[]).join(', ') : next,
              } as Prisma.InputJsonValue,
            },
          })
        }
      }
    }
    const updated = await tx.templateField.update({
      where: { id },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.required !== undefined ? { required: nextType === 'CHECKBOX' ? false : input.required } : {}),
        ...(input.helpText !== undefined ? { helpText: input.helpText || null } : {}),
        ...(input.showInList !== undefined ? { showInList: input.showInList } : {}),
        ...(input.rememberValue !== undefined ? { rememberValue: input.rememberValue } : {}),
        ...(input.options !== undefined || input.type !== undefined ? { options: nextOptions ?? Prisma.DbNull } : {}),
        ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}),
      },
    })
    return toFieldLike(updated)
  })
}

/** DELETE = archive (xoá mềm; dữ liệu cũ vẫn xem được — SPEC §3). */
export async function archiveField(actor: Actor, key: string, id: string) {
  return updateField(actor, key, id, { archived: true })
}

export async function reorderFields(actor: Actor, key: string, ids: string[]) {
  const { project } = await requireOwner(actor, key, { write: true })
  const all = await prisma.templateField.findMany({ where: { projectId: project.id, archivedAt: null }, select: { id: true } })
  const valid = new Set(all.map((f) => f.id))
  if (ids.length !== valid.size || ids.some((i) => !valid.has(i)) || new Set(ids).size !== ids.length) {
    throw new AppError('VALIDATION', 'errors.reorderMismatch')
  }
  await prisma.$transaction(ids.map((id, order) => prisma.templateField.update({ where: { id }, data: { order } })))
}
