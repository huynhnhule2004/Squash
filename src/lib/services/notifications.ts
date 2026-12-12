import 'server-only'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { mentionedUserIds } from '@/lib/mentions'
import type { Actor } from '@/lib/permissions'

/** D52 — thông báo trong app khi được tag (@Tên / @all) ở bài tri thức hoặc bình luận dưới bài. */

type Tx = Prisma.TransactionClient

async function membersOf(tx: Tx, projectId: string) {
  const rows = await tx.projectMember.findMany({ where: { projectId }, select: { user: { select: { id: true, name: true } } } })
  return rows.map((r) => r.user)
}

/**
 * Tạo thông báo MENTION cho người được tag trong `text` (không gồm chính mình).
 * `previousText`: khi sửa — chỉ báo người MỚI được thêm tag.
 */
export async function notifyMentions(
  tx: Tx,
  input: { projectId: string; actorId: string; postId: string; commentId?: string | null; text: string; previousText?: string },
) {
  const members = await membersOf(tx, input.projectId)
  const now = new Set(mentionedUserIds(input.text, members))
  const before = new Set(input.previousText ? mentionedUserIds(input.previousText, members) : [])
  const targets = [...now].filter((id) => id !== input.actorId && !before.has(id))
  if (!targets.length) return 0
  await tx.notification.createMany({
    data: targets.map((userId) => ({
      userId,
      projectId: input.projectId,
      actorId: input.actorId,
      type: 'MENTION' as const,
      postId: input.postId,
      commentId: input.commentId ?? null,
    })),
  })
  return targets.length
}

/** Chỉ dự án mình còn là thành viên, bài chưa xoá. */
function visibleWhere(actor: Actor): Prisma.NotificationWhereInput {
  return { userId: actor.id, post: { deletedAt: null }, project: { members: { some: { userId: actor.id } } } }
}

export async function listNotifications(actor: Actor, limit = 30) {
  const rows = await prisma.notification.findMany({
    where: visibleWhere(actor),
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      type: true,
      createdAt: true,
      readAt: true,
      commentId: true,
      actor: { select: { id: true, name: true, image: true } },
      project: { select: { key: true, name: true } },
      post: { select: { id: true, title: true } },
    },
  })
  const unread = await prisma.notification.count({ where: { ...visibleWhere(actor), readAt: null } })
  return {
    unread,
    items: rows.map((n) => ({
      id: n.id,
      type: n.type,
      createdAt: n.createdAt.toISOString(),
      read: !!n.readAt,
      inComment: !!n.commentId,
      actor: n.actor,
      project: n.project,
      post: n.post,
      href: `/p/${n.project.key}/knowledge/${n.post.id}${n.commentId ? `#c-${n.commentId}` : ''}`,
    })),
  }
}

export async function markNotificationRead(actor: Actor, id: string) {
  const n = await prisma.notification.findFirst({ where: { id, userId: actor.id }, select: { id: true } })
  if (!n) throw AppError.notFound()
  await prisma.notification.update({ where: { id: n.id }, data: { readAt: new Date() } })
}

export async function markAllNotificationsRead(actor: Actor) {
  const r = await prisma.notification.updateMany({ where: { userId: actor.id, readAt: null }, data: { readAt: new Date() } })
  return { updated: r.count }
}

/** Mở bài → mọi thông báo của bài đó (cho mình) coi như đã đọc. */
export async function markPostNotificationsRead(actorId: string, postId: string) {
  await prisma.notification.updateMany({ where: { userId: actorId, postId, readAt: null }, data: { readAt: new Date() } })
}
