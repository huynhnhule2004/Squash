import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { requireMember, type Actor } from '@/lib/permissions'
import { normalizeVi } from '@/lib/search/normalize'
import { storage } from '@/lib/storage'
import { fileUrl } from './attachments'
import { markPostNotificationsRead, notifyMentions } from './notifications'
import { escapeLike, makeSnippet } from './search'
import type { PostInput, PostTypeValue } from '@/lib/validators/posts'

/** D50 — Tri thức dự án: bảng tin có phân loại, ghim, bình luận, chưa đọc. */

const authorSel = { select: { id: true, name: true, image: true } } as const

export type PostSummary = {
  id: string
  type: PostTypeValue
  title: string
  excerpt: string
  author: { id: string; name: string | null; image: string | null }
  pinnedAt: string | null
  createdAt: string
  updatedAt: string
  commentCount: number
  unread: boolean
}

function searchTextOf(title: string, body: string) {
  return normalizeVi(`${title} ${body}`)
}

/** Bỏ ký hiệu markdown để làm đoạn tóm tắt. */
export function plainText(body: string) {
  return body
    .replace(/[*_`#>]/g, '')
    .replace(/^\s*(?:-|\d+\.)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Điều kiện "chưa đọc" (SQL) cho actor. */
function unreadSql(actorId: string) {
  return Prisma.sql`(p."authorId" <> ${actorId} AND NOT EXISTS (
    SELECT 1 FROM "PostRead" r WHERE r."postId" = p.id AND r."userId" = ${actorId} AND r."readAt" >= p."updatedAt"))`
}

async function postOf(projectId: string, id: string) {
  const p = await prisma.post.findFirst({
    where: { id, projectId, deletedAt: null },
  })
  if (!p) throw AppError.notFound()
  return p
}

/** Danh sách bài: ghim trước (mới ghim trước), rồi mới nhất. Lọc loại + tìm có dấu / không dấu. */
export async function listPosts(actor: Actor, key: string, opts: { type?: PostTypeValue; q?: string } = {}) {
  const { project } = await requireMember(actor, key)
  const conds: Prisma.Sql[] = [Prisma.sql`p."projectId" = ${project.id}`, Prisma.sql`p."deletedAt" IS NULL`]
  if (opts.type) conds.push(Prisma.sql`p.type = ${opts.type}::"PostType"`)
  const words = normalizeVi(opts.q ?? '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 8)
  for (const w of words) conds.push(Prisma.sql`p."searchText" ILIKE ${'%' + escapeLike(w) + '%'}`)
  type Row = {
    id: string
    type: PostTypeValue
    title: string
    body: string
    pinnedAt: Date | null
    createdAt: Date
    updatedAt: Date
    authorId: string
    authorName: string | null
    authorImage: string | null
    commentCount: number
    unread: boolean
  }
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT p.id, p.type::text AS type, p.title, p.body, p."pinnedAt", p."createdAt", p."updatedAt",
           u.id AS "authorId", u.name AS "authorName", u.image AS "authorImage",
           (SELECT count(*)::int FROM "PostComment" c WHERE c."postId" = p.id AND c."deletedAt" IS NULL) AS "commentCount",
           ${unreadSql(actor.id)} AS unread
    FROM "Post" p JOIN "User" u ON u.id = p."authorId"
    WHERE ${Prisma.join(conds, ' AND ')}
    ORDER BY p."pinnedAt" DESC NULLS LAST, p."createdAt" DESC
    LIMIT 200`
  const q = opts.q?.trim()
  return rows.map<PostSummary>((r) => {
    const text = plainText(r.body)
    return {
      id: r.id,
      type: r.type,
      title: r.title,
      excerpt: q ? makeSnippet(text, q) : text.slice(0, 200),
      author: { id: r.authorId, name: r.authorName, image: r.authorImage },
      pinnedAt: r.pinnedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      commentCount: r.commentCount,
      unread: r.unread,
    }
  })
}

/** GET /posts/unread — badge sidebar. */
export async function unreadCountByKey(actor: Actor, key: string) {
  const { project } = await requireMember(actor, key)
  return unreadCount(actor, project.id)
}

/** Số bài chưa đọc của actor trong dự án. */
export async function unreadCount(actor: Actor, projectId: string) {
  const rows = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM "Post" p
    WHERE p."projectId" = ${projectId} AND p."deletedAt" IS NULL AND ${unreadSql(actor.id)}`
  return rows[0]?.n ?? 0
}

/** Bài ghim (tối đa 3) cho đầu trang danh sách bug. */
export async function pinnedPosts(actor: Actor, key: string, limit = 3) {
  const { project } = await requireMember(actor, key)
  const rows = await prisma.post.findMany({
    where: { projectId: project.id, deletedAt: null, pinnedAt: { not: null } },
    orderBy: { pinnedAt: 'desc' },
    take: limit,
    select: { id: true, type: true, title: true },
  })
  return rows
}

/** Chi tiết bài + đánh dấu đã đọc. */
export async function getPost(actor: Actor, key: string, id: string) {
  const { project, role } = await requireMember(actor, key)
  const p = await prisma.post.findFirst({
    where: { id, projectId: project.id, deletedAt: null },
    include: {
      author: authorSel,
      attachments: {
        select: { id: true, fileName: true, mimeType: true },
        orderBy: { createdAt: 'asc' },
      },
      comments: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          body: true,
          createdAt: true,
          updatedAt: true,
          author: authorSel,
        },
      },
    },
  })
  if (!p) throw AppError.notFound()
  await prisma.postRead.upsert({
    where: { userId_postId: { userId: actor.id, postId: p.id } },
    create: { userId: actor.id, postId: p.id },
    update: { readAt: new Date() },
  })
  await markPostNotificationsRead(actor.id, p.id)
  const isAuthor = p.authorId === actor.id
  return {
    id: p.id,
    type: p.type as PostTypeValue,
    title: p.title,
    body: p.body,
    author: p.author,
    pinnedAt: p.pinnedAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    images: p.attachments.map((a) => ({
      id: a.id,
      url: fileUrl(a.id),
      fileName: a.fileName,
      mimeType: a.mimeType,
    })),
    comments: p.comments,
    can: {
      edit: isAuthor || role === 'OWNER',
      delete: isAuthor || role === 'OWNER',
      pin: role === 'OWNER',
    },
    archived: !!project.archivedAt,
  }
}

/** Ảnh hợp lệ: cùng dự án, (chưa gắn gì | gắn chính bài này). */
async function linkImages(tx: Prisma.TransactionClient, projectId: string, postId: string, ids: string[]) {
  const uniq = [...new Set(ids)]
  if (uniq.length) {
    await tx.attachment.updateMany({
      where: {
        id: { in: uniq },
        projectId,
        issueId: null,
        OR: [{ postId: null }, { postId }],
      },
      data: { postId, fieldKey: null },
    })
  }
  return tx.attachment.findMany({
    where: { postId, id: { notIn: uniq } },
    select: { id: true, storageKey: true },
  })
}

async function dropStale(tx: Prisma.TransactionClient, stale: { id: string }[]) {
  if (stale.length)
    await tx.attachment.deleteMany({
      where: { id: { in: stale.map((s) => s.id) } },
    })
}

export async function createPost(actor: Actor, key: string, input: PostInput) {
  const { project } = await requireMember(actor, key, { write: true })
  return prisma.$transaction(async (tx) => {
    const now = new Date()
    const p = await tx.post.create({
      data: {
        projectId: project.id,
        type: input.type,
        title: input.title,
        body: input.body,
        authorId: actor.id,
        searchText: searchTextOf(input.title, input.body),
        createdAt: now,
        updatedAt: now,
      },
      select: { id: true },
    })
    await linkImages(tx, project.id, p.id, input.images)
    await tx.postRead.create({
      data: { userId: actor.id, postId: p.id, readAt: now },
    })
    await notifyMentions(tx, { projectId: project.id, actorId: actor.id, postId: p.id, text: `${input.title}\n${input.body}` })
    return p
  })
}

/** Sửa bài — tác giả hoặc Owner. Sửa nội dung → người khác thấy "chưa đọc" lại. */
export async function updatePost(actor: Actor, key: string, id: string, input: PostInput) {
  const { project, role } = await requireMember(actor, key, { write: true })
  const p = await postOf(project.id, id)
  if (p.authorId !== actor.id && role !== 'OWNER') throw AppError.forbidden()
  const stale = await prisma.$transaction(async (tx) => {
    const now = new Date()
    await tx.post.update({
      where: { id: p.id },
      data: {
        type: input.type,
        title: input.title,
        body: input.body,
        searchText: searchTextOf(input.title, input.body),
        updatedAt: now,
      },
    })
    const old = await linkImages(tx, project.id, p.id, input.images)
    await dropStale(tx, old)
    await notifyMentions(tx, {
      projectId: project.id,
      actorId: actor.id,
      postId: p.id,
      text: `${input.title}\n${input.body}`,
      previousText: `${p.title}\n${p.body}`,
    })
    await tx.postRead.upsert({
      where: { userId_postId: { userId: actor.id, postId: p.id } },
      create: { userId: actor.id, postId: p.id, readAt: now },
      update: { readAt: now },
    })
    return old
  })
  for (const s of stale) await storage().delete(s.storageKey)
  return { id: p.id }
}

/** Xoá mềm — tác giả hoặc Owner. */
export async function deletePost(actor: Actor, key: string, id: string) {
  const { project, role } = await requireMember(actor, key, { write: true })
  const p = await postOf(project.id, id)
  if (p.authorId !== actor.id && role !== 'OWNER') throw AppError.forbidden()
  await prisma.post.update({
    where: { id: p.id },
    data: { deletedAt: new Date() },
  })
}

/** Ghim / bỏ ghim — chỉ Owner. Không đổi updatedAt (không báo chưa đọc lại). */
export async function pinPost(actor: Actor, key: string, id: string, pinned: boolean) {
  const { project, role } = await requireMember(actor, key, { write: true })
  const p = await postOf(project.id, id)
  if (role !== 'OWNER') throw AppError.forbidden()
  await prisma.post.update({
    where: { id: p.id },
    data: { pinnedAt: pinned ? new Date() : null },
  })
  return { pinned }
}

export async function addPostComment(actor: Actor, key: string, id: string, body: string) {
  const { project } = await requireMember(actor, key, { write: true })
  const p = await postOf(project.id, id)
  return prisma.$transaction(async (tx) => {
    const c = await tx.postComment.create({
      data: { postId: p.id, authorId: actor.id, body },
      select: { id: true, body: true, createdAt: true, updatedAt: true, author: authorSel },
    })
    await notifyMentions(tx, { projectId: project.id, actorId: actor.id, postId: p.id, commentId: c.id, text: body })
    return c
  })
}

async function commentOf(postId: string, commentId: string) {
  const c = await prisma.postComment.findFirst({
    where: { id: commentId, postId, deletedAt: null },
  })
  if (!c) throw AppError.notFound()
  return c
}

/** Sửa bình luận — chỉ tác giả. */
export async function editPostComment(actor: Actor, key: string, id: string, commentId: string, body: string) {
  const { project } = await requireMember(actor, key, { write: true })
  const p = await postOf(project.id, id)
  const c = await commentOf(p.id, commentId)
  if (c.authorId !== actor.id) throw AppError.forbidden()
  return prisma.$transaction(async (tx) => {
    const r = await tx.postComment.update({ where: { id: c.id }, data: { body }, select: { id: true, body: true, updatedAt: true } })
    await notifyMentions(tx, { projectId: project.id, actorId: actor.id, postId: p.id, commentId: c.id, text: body, previousText: c.body })
    return r
  })
}

/** Xoá mềm bình luận — tác giả hoặc Owner. */
export async function deletePostComment(actor: Actor, key: string, id: string, commentId: string) {
  const { project, role } = await requireMember(actor, key, { write: true })
  const p = await postOf(project.id, id)
  const c = await commentOf(p.id, commentId)
  if (c.authorId !== actor.id && role !== 'OWNER') throw AppError.forbidden()
  await prisma.postComment.update({
    where: { id: c.id },
    data: { deletedAt: new Date() },
  })
}

export type PostSearchHit = {
  id: string
  key: string
  projectName: string
  type: PostTypeValue
  title: string
  snippet: string
}

/** Ctrl+K — bài tri thức trong mọi dự án mình tham gia (chưa archive). */
export async function searchPosts(actor: Actor, q: string, limit = 10): Promise<PostSearchHit[]> {
  const words = normalizeVi(q).split(' ').filter(Boolean).slice(0, 8)
  if (!words.length) return []
  const cond = Prisma.join(
    words.map((w) => Prisma.sql`p."searchText" ILIKE ${'%' + escapeLike(w) + '%'}`),
    ' AND ',
  )
  type Row = {
    id: string
    key: string
    projectName: string
    type: PostTypeValue
    title: string
    body: string
  }
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT p.id, pr.key, pr.name AS "projectName", p.type::text AS type, p.title, p.body
    FROM "Post" p
    JOIN "Project" pr ON pr.id = p."projectId"
    JOIN "ProjectMember" m ON m."projectId" = pr.id AND m."userId" = ${actor.id}
    WHERE p."deletedAt" IS NULL AND pr."archivedAt" IS NULL AND ${cond}
    ORDER BY similarity(p."searchText", ${normalizeVi(q)}) DESC, p."createdAt" DESC
    LIMIT ${limit}`
  return rows.map((r) => ({
    id: r.id,
    key: r.key,
    projectName: r.projectName,
    type: r.type,
    title: r.title,
    snippet: makeSnippet(`${r.title} · ${plainText(r.body)}`, q),
  }))
}

/** Thành viên để gợi ý khi gõ "@" (D52). */
export async function mentionableMembers(actor: Actor, key: string) {
  const { project } = await requireMember(actor, key)
  const rows = await prisma.projectMember.findMany({
    where: { projectId: project.id },
    select: { user: { select: { id: true, name: true, email: true, image: true } } },
    orderBy: { user: { name: 'asc' } },
  })
  return rows.map((r) => r.user)
}
