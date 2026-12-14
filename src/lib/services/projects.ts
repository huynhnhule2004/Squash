import 'server-only'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { requireMember, requireOwner, type Actor } from '@/lib/permissions'
import { storage } from '@/lib/storage'
import type { CreateProjectInput, DeleteProjectInput, UpdateProjectInput } from '@/lib/validators/projects'
import { applyTemplate, builtinTemplate, templateOfProject } from './templates'

/** Dự án user đang tham gia (chưa archive), cho sidebar. */
export async function listMyProjects(userId: string) {
  const rows = await prisma.project.findMany({
    where: { archivedAt: null, members: { some: { userId } } },
    select: { id: true, key: true, name: true, members: { where: { userId }, select: { role: true } } },
    orderBy: { name: 'asc' },
  })
  if (!rows.length) return []
  // D56: số bug đang mở cạnh "Danh sách bug" ở sidebar (một groupBy cho mọi dự án)
  const open = await prisma.issue.groupBy({
    by: ['projectId'],
    where: { projectId: { in: rows.map((r) => r.id) }, deletedAt: null, status: { category: { not: 'DONE' } } },
    _count: { _all: true },
  })
  const counts = new Map(open.map((c) => [c.projectId, c._count._all]))
  // sắp theo tên kiểu tiếng Việt, không phân biệt hoa thường ("ovstem" không bị đẩy xuống cuối như ORDER BY của Postgres)
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true })
  return rows
    .map(({ members, ...p }) => ({ ...p, role: members[0]?.role ?? ('MEMBER' as const), openCount: counts.get(p.id) ?? 0 }))
    .sort((x, y) => collator.compare(x.name, y.name))
}

/**
 * Trang chủ (SPEC §4.2): dự án mình tham gia + số bug đang mở (category ≠ DONE) + cập nhật gần nhất.
 * Dự án archive trả riêng (D10, mục "Đã lưu trữ").
 */
export async function listProjectsWithStats(actor: Actor) {
  const projects = await prisma.project.findMany({
    where: { members: { some: { userId: actor.id } } },
    select: {
      id: true,
      key: true,
      name: true,
      description: true,
      archivedAt: true,
      updatedAt: true,
      createdAt: true,
      members: { where: { userId: actor.id }, select: { role: true } },
    },
    orderBy: { name: 'asc' },
  })
  if (projects.length === 0) return []
  const ids = projects.map((p) => p.id)
  const [openCounts, mineCounts, lastIssue] = await Promise.all([
    prisma.issue.groupBy({
      by: ['projectId'],
      where: { projectId: { in: ids }, deletedAt: null, status: { category: { not: 'DONE' } } },
      _count: { _all: true },
    }),
    // D56: bug đang mở giao cho tôi (cột "Giao cho tôi" ở trang chủ)
    prisma.issue.groupBy({
      by: ['projectId'],
      where: { projectId: { in: ids }, deletedAt: null, assigneeId: actor.id, status: { category: { not: 'DONE' } } },
      _count: { _all: true },
    }),
    prisma.issue.groupBy({ by: ['projectId'], where: { projectId: { in: ids } }, _max: { updatedAt: true } }),
  ])
  const open = new Map(openCounts.map((c) => [c.projectId, c._count._all]))
  const mine = new Map(mineCounts.map((c) => [c.projectId, c._count._all]))
  const last = new Map(lastIssue.map((c) => [c.projectId, c._max.updatedAt]))
  return projects.map((p) => {
    const issueAt = last.get(p.id)
    const updatedAt = issueAt && issueAt > p.updatedAt ? issueAt : p.updatedAt
    return {
      id: p.id,
      key: p.key,
      name: p.name,
      description: p.description,
      archivedAt: p.archivedAt,
      role: p.members[0]?.role ?? 'MEMBER',
      openCount: open.get(p.id) ?? 0,
      mineCount: mine.get(p.id) ?? 0,
      updatedAt,
    }
  })
}

/** Tạo dự án (SPEC §4.2 + D13). Người tạo là OWNER. */
export async function createProject(actor: Actor, input: CreateProjectInput, locale: string) {
  let template = builtinTemplate(input.templateId ?? 'blank')
  if (input.fromProjectKey) {
    // D13: phải là thành viên (bất kỳ vai trò) của dự án nguồn; chỉ chép trường + trạng thái
    const { project: source } = await requireMember(actor, input.fromProjectKey)
    template = await templateOfProject(source.id)
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          name: input.name,
          key: input.key,
          description: input.description || null,
          members: { create: { userId: actor.id, role: 'OWNER' } },
        },
        select: { id: true, key: true, name: true },
      })
      await applyTemplate(tx, project.id, template, locale)
      return project
    })
  } catch (e) {
    if (typeof e === 'object' && e && 'code' in e && (e as { code: string }).code === 'P2002') {
      throw new AppError('KEY_TAKEN', 'errors.projectKeyTaken', undefined, { key: { key: 'errors.projectKeyTaken' } })
    }
    throw e
  }
}

export async function isProjectKeyAvailable(key: string) {
  const p = await prisma.project.findUnique({ where: { key: key.toUpperCase() }, select: { id: true } })
  return !p
}

export async function getProject(actor: Actor, key: string) {
  const { project, role } = await requireMember(actor, key)
  const full = await prisma.project.findUniqueOrThrow({
    where: { id: project.id },
    select: { id: true, key: true, name: true, description: true, archivedAt: true, createdAt: true, issueCounter: true },
  })
  return { ...full, role }
}

/** Sửa tên / mô tả / archive (D10). Dự án đã archive chỉ cho bỏ lưu trữ. */
export async function updateProject(actor: Actor, key: string, input: UpdateProjectInput) {
  const { project } = await requireOwner(actor, key)
  const editing = input.name !== undefined || input.description !== undefined
  if (project.archivedAt && editing && input.archived !== false) throw AppError.archived()
  return prisma.project.update({
    where: { id: project.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description || null } : {}),
      ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}),
    },
    select: { id: true, key: true, name: true, description: true, archivedAt: true },
  })
}

export async function archiveProject(actor: Actor, key: string) {
  return updateProject(actor, key, { archived: true })
}

/**
 * D64 — xoá vĩnh viễn dự án: chỉ Owner, phải gõ lại đúng mã dự án; không được xoá khi đang có import / export chạy.
 * Xoá DB theo thứ tự (Issue trước — Issue.statusId là RESTRICT), rồi xoá file (ảnh, video, file import, export) khỏi storage.
 * File xoá sau khi DB đã commit: lỗi giữa chừng chỉ để lại file mồ côi, không để lại bug trỏ tới file đã mất.
 */
export async function deleteProject(actor: Actor, key: string, input: DeleteProjectInput) {
  const { project } = await requireOwner(actor, key)
  if (input.confirmKey.trim().toUpperCase() !== project.key) {
    throw new AppError('VALIDATION', 'projects.deleteKeyMismatch', undefined, { confirmKey: { key: 'projects.deleteKeyMismatch' } })
  }
  const running = await prisma.backgroundJob.count({ where: { projectId: project.id, status: { in: ['QUEUED', 'RUNNING'] } } })
  if (running) throw new AppError('CONFLICT', 'projects.deleteJobRunning')

  const [attachments, importFiles, jobs] = await Promise.all([
    prisma.attachment.findMany({ where: { projectId: project.id }, select: { storageKey: true } }),
    prisma.importFile.findMany({ where: { projectId: project.id }, select: { storageKey: true } }),
    prisma.backgroundJob.findMany({ where: { projectId: project.id, type: 'EXPORT' }, select: { result: true } }),
  ])
  const keys = [
    ...attachments.map((a) => a.storageKey),
    ...importFiles.map((f) => f.storageKey),
    ...jobs.map((j) => (j.result as { storageKey?: unknown } | null)?.storageKey).filter((k): k is string => typeof k === 'string'),
  ]

  await prisma.$transaction(async (tx) => {
    await tx.issue.deleteMany({ where: { projectId: project.id } })
    await tx.project.delete({ where: { id: project.id } })
  })
  let failed = 0
  for (const k of keys) await storage().delete(k).catch(() => failed++)
  if (failed) console.error(`[squash] xoá dự án ${project.key}: ${failed} file không xoá được khỏi storage`)
  return { key: project.key, files: keys.length }
}

/**
 * D56 — hai khối bên phải trang chủ: bug đang mở giao cho tôi (mọi dự án chưa lưu trữ) và bug mới nhất
 * trong các dự án của tôi. Chỉ đọc dự án mình là thành viên (lọc theo ProjectMember).
 */
export async function homeFeed(actor: Actor, limit = 6) {
  const where = { deletedAt: null, project: { archivedAt: null, members: { some: { userId: actor.id } } } }
  const select = {
    number: true,
    title: true,
    createdAt: true,
    project: { select: { key: true, name: true } },
    status: { select: { name: true, color: true } },
    reporter: { select: { id: true, name: true, image: true } },
  } as const
  const [assigned, assignedTotal, latest] = await Promise.all([
    prisma.issue.findMany({
      where: { ...where, assigneeId: actor.id, status: { category: { not: 'DONE' } } },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      select,
    }),
    prisma.issue.count({ where: { ...where, assigneeId: actor.id, status: { category: { not: 'DONE' } } } }),
    prisma.issue.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, select }),
  ])
  const shape = (i: (typeof latest)[number]) => ({
    code: `${i.project.key}-${i.number}`,
    href: `/p/${i.project.key}/${i.number}`,
    title: i.title,
    projectName: i.project.name,
    status: i.status,
    reporter: i.reporter,
    createdAt: i.createdAt,
  })
  return { assigned: assigned.map(shape), assignedTotal, latest: latest.map(shape) }
}
