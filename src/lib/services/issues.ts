import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { buildValuesSchema, mergeValues } from '@/lib/fields/build-schema'
import { fieldDef, type FormatCtx } from '@/lib/fields/registry'
import type { FieldLike, IssueValues } from '@/lib/fields/types'
import { markIssueNotificationsRead } from './notifications'
import { requireMember, type Actor } from '@/lib/permissions'
import { buildSearchText } from '@/lib/search/search-text'
import type { AttachToIssueInput, BulkUpdateInput, CreateIssueInput, UpdateIssueInput } from '@/lib/validators/issues'
import { fileUrl, pruneIssueAttachments } from './attachments'
import { fieldsOf } from './fields'
import { syncGithubStatus } from './github'
import { githubInfo } from './github-info'
import { listPeople } from './members'
import { statusesOf } from './statuses'

type Tx = Prisma.TransactionClient

export const ACTIVITY = {
  CREATED: 'CREATED',
  FIELD_CHANGED: 'FIELD_CHANGED',
  STATUS_CHANGED: 'STATUS_CHANGED',
  ASSIGNED: 'ASSIGNED',
  COMMENTED: 'COMMENTED',
  IMPORTED: 'IMPORTED',
  TITLE_CHANGED: 'TITLE_CHANGED',
  DELETED: 'DELETED',
} as const

export { buildSearchText }

/** Đọc cột Json `values` an toàn. */
export function readValues(raw: unknown): IssueValues {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as IssueValues) : {}
}

async function projectRefs(projectId: string) {
  const [fields, statuses, people] = await Promise.all([
    fieldsOf(projectId, { includeArchived: true }),
    statusesOf(projectId),
    listPeople(projectId),
  ])
  // members: chọn được (thành viên hiện tại); people: + người đã rời còn trong trường USER (D42) — tên vẫn vào
  // searchText / lịch sử để sửa bug khác không làm mất tên họ.
  const members = people.filter((p) => !p.former)
  const memberIds = new Set(members.map((m) => m.id))
  const names = new Map(people.map((p) => [p.id, p.name]))
  const memberName = (id: string) => names.get(id)
  return { fields, activeFields: fields.filter((f) => !f.archivedAt), statuses, members, people, memberIds, memberName }
}

/** Ảnh trong values phải thuộc đúng dự án và (chưa gắn bug nào | gắn chính bug này). */
async function allowedAttachmentIds(tx: Tx | typeof prisma, projectId: string, values: Record<string, unknown>, fields: FieldLike[], issueId?: string) {
  const ids = new Set<string>()
  for (const f of fields) {
    if (f.type !== 'IMAGES') continue
    const v = values[f.key]
    if (Array.isArray(v)) v.forEach((x) => typeof x === 'string' && ids.add(x))
  }
  if (ids.size === 0) return new Set<string>()
  const rows = await tx.attachment.findMany({
    where: { id: { in: [...ids] }, projectId, postId: null, OR: [{ issueId: null }, ...(issueId ? [{ issueId }] : [])] },
    select: { id: true },
  })
  return new Set(rows.map((r) => r.id))
}

async function attachImages(tx: Tx, projectId: string, issueId: string, fields: FieldLike[], values: IssueValues) {
  const pairs: { id: string; fieldKey: string }[] = []
  for (const f of fields) {
    if (f.type !== 'IMAGES') continue
    const v = values[f.key]
    if (Array.isArray(v)) for (const id of v) if (typeof id === 'string') pairs.push({ id, fieldKey: f.key })
  }
  for (const p of pairs) {
    await tx.attachment.updateMany({
      where: { id: p.id, projectId, postId: null, OR: [{ issueId: null }, { issueId }] },
      data: { issueId, fieldKey: p.fieldKey },
    })
  }
}

/** Tạo bug (SPEC §4.4): number = ++issueCounter trong transaction; Activity CREATED; searchText. */
export async function createIssue(actor: Actor, key: string, input: CreateIssueInput) {
  const { project } = await requireMember(actor, key, { write: true })
  const refs = await projectRefs(project.id)
  const attachmentIds = await allowedAttachmentIds(prisma, project.id, input.values, refs.activeFields)
  const values = buildValuesSchema(refs.activeFields, {
    mode: 'create',
    memberIds: refs.memberIds,
    attachmentIds,
  }).parse(input.values)

  const statusId = input.statusId ?? refs.statuses.find((s) => s.isDefault)?.id ?? refs.statuses[0]?.id
  if (!statusId || !refs.statuses.some((s) => s.id === statusId)) {
    throw AppError.validation({ statusId: { key: 'errors.notInOptions' } })
  }
  if (input.assigneeId && !refs.memberIds.has(input.assigneeId)) {
    throw AppError.validation({ assigneeId: { key: 'errors.notMember' } })
  }

  return prisma.$transaction(async (tx) => {
    const p = await tx.project.update({
      where: { id: project.id },
      data: { issueCounter: { increment: 1 }, updatedAt: new Date() },
      select: { issueCounter: true },
    })
    const number = p.issueCounter
    const issue = await tx.issue.create({
      data: {
        projectId: project.id,
        number,
        title: input.title,
        statusId,
        assigneeId: input.assigneeId ?? null,
        reporterId: actor.id,
        values: values as Prisma.InputJsonValue,
        searchText: buildSearchText(project.key, number, input.title, refs.activeFields, values, { memberName: refs.memberName }),
      },
      select: { id: true, number: true, title: true },
    })
    await attachImages(tx, project.id, issue.id, refs.activeFields, values)
    await tx.activity.create({ data: { issueId: issue.id, actorId: actor.id, type: ACTIVITY.CREATED, data: {} } })
    return { ...issue, key: project.key, code: `${project.key}-${number}` }
  })
}

async function findIssue(projectId: string, number: number, opts: { includeDeleted?: boolean } = {}) {
  const issue = await prisma.issue.findUnique({
    where: { projectId_number: { projectId, number } },
  })
  if (!issue || (!opts.includeDeleted && issue.deletedAt)) throw AppError.notFound()
  return issue
}

/**
 * D66 — tải file nền: bug đã lưu trước khi file tải xong → file xong thì gắn vào trường ảnh qua hàm này.
 * Chỉ người tải file lên mới gắn được (file chưa gắn bug nào, cùng dự án); khoá dòng Issue (FOR UPDATE) để nhiều file
 * xong cùng lúc không ghi đè nhau. Gắn lại file đã có → không đổi gì (gọi lại an toàn khi mạng chập chờn).
 */
export async function attachToIssue(actor: Actor, key: string, number: number, input: AttachToIssueInput) {
  const { project } = await requireMember(actor, key, { write: true })
  const issue = await findIssue(project.id, number)
  const refs = await projectRefs(project.id)
  const field = refs.activeFields.find((f) => f.key === input.fieldKey && f.type === 'IMAGES')
  if (!field) throw AppError.validation({ fieldKey: { key: 'errors.notInOptions' } })

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Issue" WHERE id = ${issue.id} FOR UPDATE`
    const fresh = await tx.issue.findUniqueOrThrow({ where: { id: issue.id }, select: { values: true, title: true, deletedAt: true } })
    if (fresh.deletedAt) throw AppError.notFound()
    const values = readValues(fresh.values)
    const list = Array.isArray(values[field.key]) ? (values[field.key] as unknown[]).filter((x): x is string => typeof x === 'string') : []
    if (list.includes(input.attachmentId)) return { count: list.length, changed: false }

    const att = await tx.attachment.findFirst({
      where: { id: input.attachmentId, projectId: project.id, postId: null, issueId: null, uploadedBy: actor.id },
      select: { id: true },
    })
    if (!att) throw AppError.notFound()
    if (list.length >= 50) throw AppError.validation({ [field.key]: { key: 'errors.tooManyFiles' } })

    const next = { ...values, [field.key]: [...list, att.id] }
    await tx.issue.update({
      where: { id: issue.id },
      data: {
        values: next as Prisma.InputJsonValue,
        searchText: buildSearchText(project.key, issue.number, fresh.title, refs.activeFields, next, { memberName: refs.memberName }),
      },
    })
    await tx.attachment.update({ where: { id: att.id }, data: { issueId: issue.id, fieldKey: field.key } })
    await tx.activity.create({
      data: {
        issueId: issue.id,
        actorId: actor.id,
        type: ACTIVITY.FIELD_CHANGED,
        data: { field: field.key, label: field.label, type: field.type, from: null, to: null, fromCount: list.length, toCount: list.length + 1 },
      },
    })
    return { count: list.length + 1, changed: true }
  })
}

/** Chi tiết bug kèm attachments, comments, activities (SPEC §6). */
export async function getIssue(actor: Actor, key: string, number: number) {
  const { project, role } = await requireMember(actor, key)
  const issue = await findIssue(project.id, number)
  await markIssueNotificationsRead(actor.id, issue.id) // D53: mở bug = đã đọc thông báo tag của bug
  const [refs, attachments, comments, activities, reporter, assignee] = await Promise.all([
    projectRefs(project.id),
    prisma.attachment.findMany({
      where: { issueId: issue.id },
      select: { id: true, fileName: true, mimeType: true, fieldKey: true, size: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.comment.findMany({
      where: { issueId: issue.id, deletedAt: null },
      select: {
        id: true,
        body: true,
        createdAt: true,
        updatedAt: true,
        author: { select: { id: true, name: true, image: true } },
        githubAuthor: true,
        githubUrl: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.activity.findMany({
      where: { issueId: issue.id },
      select: { id: true, type: true, data: true, createdAt: true, actor: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.user.findUnique({ where: { id: issue.reporterId }, select: { id: true, name: true, image: true } }),
    issue.assigneeId
      ? prisma.user.findUnique({ where: { id: issue.assigneeId }, select: { id: true, name: true, image: true } })
      : null,
  ])
  return {
    project: { key: project.key, name: project.name, archived: !!project.archivedAt },
    role,
    canDelete: role === 'OWNER' || issue.reporterId === actor.id,
    issue: {
      id: issue.id,
      number: issue.number,
      code: `${project.key}-${issue.number}`,
      title: issue.title,
      statusId: issue.statusId,
      assigneeId: issue.assigneeId,
      reporterId: issue.reporterId,
      values: readValues(issue.values),
      githubIssueNumber: issue.githubIssueNumber,
      githubIssueUrl: issue.githubIssueUrl,
      createdAt: issue.createdAt,
      updatedAt: issue.updatedAt,
    },
    github: await githubInfo(project.id),
    reporter,
    assignee,
    fields: refs.fields,
    statuses: refs.statuses,
    members: refs.people,
    attachments: attachments.map((a) => ({ ...a, url: fileUrl(a.id) })),
    // D59: bình luận / sự kiện từ GitHub không có user Squash → author / actor null, kèm tên GitHub
    comments: comments.map(({ githubAuthor, githubUrl, ...c }) => ({
      ...c,
      github: githubAuthor ? { login: githubAuthor, url: githubUrl } : null,
    })),
    activities: activities.map((a) => {
      const data = (a.data ?? {}) as Record<string, unknown>
      const gh = typeof data.githubUser === 'string' ? data.githubUser : null
      return { ...a, data, actor: a.actor ?? { id: `github:${gh ?? '?'}`, name: gh ?? '?' }, fromGithub: !a.actor }
    }),
  }
}

/**
 * PATCH một phần (SPEC §6): ghi Activity cho từng trường đổi — FIELD_CHANGED { field, label, from, to }
 * với from/to là text hiển thị (skill field-type); STATUS_CHANGED; ASSIGNED; TITLE_CHANGED. Cập nhật searchText.
 */
export async function updateIssue(actor: Actor, key: string, number: number, input: UpdateIssueInput) {
  const { project } = await requireMember(actor, key, { write: true })
  const issue = await findIssue(project.id, number)
  const refs = await projectRefs(project.id)
  const fmt: FormatCtx = { memberName: refs.memberName }

  let patchValues: IssueValues = {}
  if (input.values) {
    const attachmentIds = await allowedAttachmentIds(prisma, project.id, input.values, refs.activeFields, issue.id)
    patchValues = buildValuesSchema(refs.activeFields, { mode: 'patch', memberIds: refs.memberIds, attachmentIds }).parse(
      input.values,
    )
  }
  if (input.statusId !== undefined && !refs.statuses.some((s) => s.id === input.statusId)) {
    throw AppError.validation({ statusId: { key: 'errors.notInOptions' } })
  }
  if (input.assigneeId && !refs.memberIds.has(input.assigneeId)) {
    throw AppError.validation({ assigneeId: { key: 'errors.notMember' } })
  }

  const prevValues = readValues(issue.values)
  const nextValues = mergeValues(prevValues, patchValues)
  const activities: { type: string; data: Record<string, unknown> }[] = []

  if (input.title !== undefined && input.title !== issue.title) {
    activities.push({ type: ACTIVITY.TITLE_CHANGED, data: { from: issue.title, to: input.title } })
  }
  if (input.statusId !== undefined && input.statusId !== issue.statusId) {
    const from = refs.statuses.find((s) => s.id === issue.statusId)
    const to = refs.statuses.find((s) => s.id === input.statusId)
    activities.push({ type: ACTIVITY.STATUS_CHANGED, data: { from: from?.name ?? null, to: to?.name ?? null, fromId: issue.statusId, toId: input.statusId } })
  }
  if (input.assigneeId !== undefined && (input.assigneeId ?? null) !== issue.assigneeId) {
    activities.push({
      type: ACTIVITY.ASSIGNED,
      data: {
        from: issue.assigneeId ? (refs.memberName(issue.assigneeId) ?? null) : null,
        to: input.assigneeId ? (refs.memberName(input.assigneeId) ?? null) : null,
        fromId: issue.assigneeId,
        toId: input.assigneeId ?? null,
      },
    })
  }
  for (const f of refs.activeFields) {
    if (!(f.key in patchValues)) continue
    const def = fieldDef(f.type)
    const a = prevValues[f.key]
    const b = nextValues[f.key]
    if (!def.diff(a, b)) continue
    const fromText = a === undefined ? null : def.formatText(a, f, fmt) || null
    const toText = b === undefined ? null : def.formatText(b, f, fmt) || null
    // IMAGES: formatText cần URL file (không có ở đây) → lưu số file để lịch sử hiển thị "2 → 3 tệp" thay vì "(trống)"
    const counts =
      f.type === 'IMAGES'
        ? { fromCount: Array.isArray(a) ? a.length : 0, toCount: Array.isArray(b) ? b.length : 0 }
        : {}
    activities.push({
      type: ACTIVITY.FIELD_CHANGED,
      data: { field: f.key, label: f.label, type: f.type, from: fromText, to: toText, ...counts },
    })
  }

  if (activities.length === 0) return { number: issue.number, changed: 0 }

  const title = input.title ?? issue.title
  await prisma.$transaction(async (tx) => {
    await tx.issue.update({
      where: { id: issue.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.statusId !== undefined ? { statusId: input.statusId } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId ?? null } : {}),
        ...(input.values ? { values: nextValues as Prisma.InputJsonValue } : {}),
        searchText: buildSearchText(project.key, issue.number, title, refs.activeFields, nextValues, fmt),
      },
    })
    if (input.values) await attachImages(tx, project.id, issue.id, refs.activeFields, nextValues)
    await tx.activity.createMany({
      data: activities.map((a) => ({ issueId: issue.id, actorId: actor.id, type: a.type, data: a.data as Prisma.InputJsonValue })),
    })
    await tx.project.update({ where: { id: project.id }, data: { updatedAt: new Date() } })
  })
  if (input.values) {
    // D49: ảnh bị thay (chú thích) / gỡ khỏi trường → xoá file, không để bản gốc (có thể chứa thông tin đã che mờ) nằm lại
    const keep = new Set<string>()
    for (const f of refs.fields) {
      if (f.type !== 'IMAGES') continue
      const v = nextValues[f.key]
      if (Array.isArray(v)) v.forEach((id) => typeof id === 'string' && keep.add(id))
    }
    await pruneIssueAttachments(issue.id, keep)
  }
  if (input.statusId !== undefined && input.statusId !== issue.statusId) {
    // D47: sau khi commit — lỗi GitHub không làm hỏng việc đổi trạng thái
    await syncGithubStatus(actor, project.id, [
      { issueId: issue.id, githubIssueNumber: issue.githubIssueNumber, githubRepoId: issue.githubRepoId, githubIssueUrl: issue.githubIssueUrl, fromStatusId: issue.statusId, toStatusId: input.statusId },
    ])
  }
  return { number: issue.number, changed: activities.length }
}

/** Xoá mềm (SPEC §4.4) — chỉ Owner hoặc người tạo. */
export async function deleteIssue(actor: Actor, key: string, number: number) {
  const { project, role } = await requireMember(actor, key, { write: true })
  const issue = await findIssue(project.id, number)
  if (role !== 'OWNER' && issue.reporterId !== actor.id) throw AppError.forbidden()
  await prisma.$transaction([
    prisma.issue.update({ where: { id: issue.id }, data: { deletedAt: new Date() } }),
    prisma.activity.create({ data: { issueId: issue.id, actorId: actor.id, type: ACTIVITY.DELETED, data: {} } }),
  ])
}

/** PATCH /issues/bulk { numbers, statusId?, assigneeId? } — ghi Activity cho từng bug đổi. */
export async function bulkUpdate(actor: Actor, key: string, input: BulkUpdateInput) {
  const { project } = await requireMember(actor, key, { write: true })
  if (input.statusId === undefined && input.assigneeId === undefined) return { updated: 0 }
  const refs = await projectRefs(project.id)
  if (input.statusId !== undefined && !refs.statuses.some((s) => s.id === input.statusId)) {
    throw AppError.validation({ statusId: { key: 'errors.notInOptions' } })
  }
  if (input.assigneeId && !refs.memberIds.has(input.assigneeId)) {
    throw AppError.validation({ assigneeId: { key: 'errors.notMember' } })
  }
  const issues = await prisma.issue.findMany({
    where: { projectId: project.id, number: { in: input.numbers }, deletedAt: null },
  })
  let updated = 0
  await prisma.$transaction(async (tx) => {
    for (const issue of issues) {
      const acts: { type: string; data: Record<string, unknown> }[] = []
      if (input.statusId !== undefined && input.statusId !== issue.statusId) {
        acts.push({
          type: ACTIVITY.STATUS_CHANGED,
          data: {
            from: refs.statuses.find((s) => s.id === issue.statusId)?.name ?? null,
            to: refs.statuses.find((s) => s.id === input.statusId)?.name ?? null,
            fromId: issue.statusId,
            toId: input.statusId,
          },
        })
      }
      if (input.assigneeId !== undefined && (input.assigneeId ?? null) !== issue.assigneeId) {
        acts.push({
          type: ACTIVITY.ASSIGNED,
          data: {
            from: issue.assigneeId ? (refs.memberName(issue.assigneeId) ?? null) : null,
            to: input.assigneeId ? (refs.memberName(input.assigneeId) ?? null) : null,
            fromId: issue.assigneeId,
            toId: input.assigneeId ?? null,
          },
        })
      }
      if (!acts.length) continue
      updated += 1
      await tx.issue.update({
        where: { id: issue.id },
        data: {
          ...(input.statusId !== undefined ? { statusId: input.statusId } : {}),
          ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId ?? null } : {}),
        },
      })
      await tx.activity.createMany({
        data: acts.map((a) => ({ issueId: issue.id, actorId: actor.id, type: a.type, data: a.data as Prisma.InputJsonValue })),
      })
    }
    if (updated) await tx.project.update({ where: { id: project.id }, data: { updatedAt: new Date() } })
  })
  if (input.statusId !== undefined) {
    const toStatusId = input.statusId
    await syncGithubStatus(
      actor,
      project.id,
      issues.map((i) => ({ issueId: i.id, githubIssueNumber: i.githubIssueNumber, githubRepoId: i.githubRepoId, githubIssueUrl: i.githubIssueUrl, fromStatusId: i.statusId, toStatusId })),
    )
  }
  return { updated }
}

/** Dữ liệu cho form log bug: template + thành viên + trạng thái. */
export async function getIssueFormData(actor: Actor, key: string) {
  const { project } = await requireMember(actor, key)
  const refs = await projectRefs(project.id)
  return {
    project: { key: project.key, name: project.name, archived: !!project.archivedAt },
    fields: refs.activeFields,
    statuses: refs.statuses,
    members: refs.members,
    github: await githubInfo(project.id),
  }
}
