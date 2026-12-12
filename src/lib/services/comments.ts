import 'server-only'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { requireMember, type Actor } from '@/lib/permissions'
import { notifyMentions } from './notifications'

async function issueOf(projectId: string, number: number) {
  const issue = await prisma.issue.findUnique({
    where: { projectId_number: { projectId, number } },
    select: { id: true, deletedAt: true },
  })
  if (!issue || issue.deletedAt) throw AppError.notFound()
  return issue
}

/** POST /issues/:number/comments { body } — ghi Activity COMMENTED. */
export async function addComment(actor: Actor, key: string, number: number, body: string) {
  const { project } = await requireMember(actor, key, { write: true })
  const issue = await issueOf(project.id, number)
  return prisma.$transaction(async (tx) => {
    const c = await tx.comment.create({
      data: { issueId: issue.id, authorId: actor.id, body },
      select: { id: true, body: true, createdAt: true, updatedAt: true, author: { select: { id: true, name: true, image: true } } },
    })
    await tx.activity.create({ data: { issueId: issue.id, actorId: actor.id, type: 'COMMENTED', data: { commentId: c.id } } })
    // D53: tag @Tên / @all trong bình luận bug → thông báo
    await notifyMentions(tx, { projectId: project.id, actorId: actor.id, issueId: issue.id, issueCommentId: c.id, text: body })
    return c
  })
}

/** Sửa comment — chỉ tác giả. */
export async function editComment(actor: Actor, key: string, number: number, commentId: string, body: string) {
  const { project } = await requireMember(actor, key, { write: true })
  const issue = await issueOf(project.id, number)
  const c = await prisma.comment.findFirst({ where: { id: commentId, issueId: issue.id, deletedAt: null } })
  if (!c) throw AppError.notFound()
  if (c.authorId !== actor.id) throw AppError.forbidden()
  return prisma.$transaction(async (tx) => {
    const r = await tx.comment.update({ where: { id: c.id }, data: { body }, select: { id: true, body: true, updatedAt: true } })
    await notifyMentions(tx, {
      projectId: project.id,
      actorId: actor.id,
      issueId: issue.id,
      issueCommentId: c.id,
      text: body,
      previousText: c.body,
    })
    return r
  })
}

/** Xoá mềm comment — Owner hoặc người tạo (PROGRESS GĐ3). */
export async function deleteComment(actor: Actor, key: string, number: number, commentId: string) {
  const { project, role } = await requireMember(actor, key, { write: true })
  const issue = await issueOf(project.id, number)
  const c = await prisma.comment.findFirst({ where: { id: commentId, issueId: issue.id, deletedAt: null } })
  if (!c) throw AppError.notFound()
  if (role !== 'OWNER' && c.authorId !== actor.id) throw AppError.forbidden()
  await prisma.comment.update({ where: { id: c.id }, data: { deletedAt: new Date() } })
}
