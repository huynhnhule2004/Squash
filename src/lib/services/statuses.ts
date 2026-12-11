import 'server-only'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { requireMember, requireOwner, type Actor } from '@/lib/permissions'
import type { StatusInput, UpdateStatusInput } from '@/lib/validators/projects'

export async function listStatuses(actor: Actor, key: string) {
  const { project } = await requireMember(actor, key)
  return statusesOf(project.id)
}

export async function statusesOf(projectId: string) {
  return prisma.status.findMany({
    where: { projectId },
    select: { id: true, name: true, color: true, category: true, order: true, isDefault: true },
    orderBy: { order: 'asc' },
  })
}

async function assertNameFree(projectId: string, name: string, exceptId?: string) {
  const dup = await prisma.status.findFirst({
    where: { projectId, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  })
  if (dup) throw new AppError('CONFLICT', 'errors.statusNameTaken', undefined, { name: { key: 'errors.statusNameTaken' } })
}

export async function createStatus(actor: Actor, key: string, input: StatusInput) {
  const { project } = await requireOwner(actor, key, { write: true })
  await assertNameFree(project.id, input.name)
  return prisma.$transaction(async (tx) => {
    const max = await tx.status.aggregate({ where: { projectId: project.id }, _max: { order: true } })
    // D14: đặt mặc định mới thì bỏ cái cũ trong cùng transaction
    if (input.isDefault) await tx.status.updateMany({ where: { projectId: project.id }, data: { isDefault: false } })
    return tx.status.create({
      data: {
        projectId: project.id,
        name: input.name,
        color: input.color,
        category: input.category,
        isDefault: !!input.isDefault,
        order: (max._max.order ?? -1) + 1,
      },
    })
  })
}

export async function updateStatus(actor: Actor, key: string, id: string, input: UpdateStatusInput) {
  const { project } = await requireOwner(actor, key, { write: true })
  const current = await prisma.status.findFirst({ where: { id, projectId: project.id } })
  if (!current) throw AppError.notFound()
  if (input.name && input.name !== current.name) await assertNameFree(project.id, input.name, id)
  // D14: luôn đúng 1 mặc định — không bỏ được cờ mặc định trực tiếp (phải chọn cái khác làm mặc định)
  if (input.isDefault === false && current.isDefault) throw new AppError('STATUS_DEFAULT', 'errors.statusMustHaveDefault')
  return prisma.$transaction(async (tx) => {
    if (input.isDefault && !current.isDefault) {
      await tx.status.updateMany({ where: { projectId: project.id }, data: { isDefault: false } })
    }
    return tx.status.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.isDefault ? { isDefault: true } : {}),
      },
    })
  })
}

/** Xoá trạng thái: lỗi 409 nếu còn bug (kể cả bug đã xoá mềm — FK Restrict) hoặc là mặc định (D14). */
export async function deleteStatus(actor: Actor, key: string, id: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  const current = await prisma.status.findFirst({ where: { id, projectId: project.id } })
  if (!current) throw AppError.notFound()
  if (current.isDefault) throw new AppError('STATUS_DEFAULT', 'errors.statusIsDefault')
  const count = await prisma.issue.count({ where: { statusId: id } })
  if (count > 0) throw new AppError('STATUS_IN_USE', 'errors.statusInUse', { count }, undefined, { count })
  await prisma.status.delete({ where: { id } })
}

export async function reorderStatuses(actor: Actor, key: string, ids: string[]) {
  const { project } = await requireOwner(actor, key, { write: true })
  const all = await prisma.status.findMany({ where: { projectId: project.id }, select: { id: true } })
  const valid = new Set(all.map((s) => s.id))
  if (ids.length !== valid.size || ids.some((i) => !valid.has(i)) || new Set(ids).size !== ids.length) {
    throw new AppError('VALIDATION', 'errors.reorderMismatch')
  }
  await prisma.$transaction(ids.map((id, order) => prisma.status.update({ where: { id }, data: { order } })))
}
