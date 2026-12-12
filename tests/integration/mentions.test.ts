import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import * as comments from '@/lib/services/comments'
import * as issues from '@/lib/services/issues'
import * as notifications from '@/lib/services/notifications'
import * as posts from '@/lib/services/posts'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

// D52 — tag @Tên / @all trong bài tri thức + bình luận → thông báo trong app.
beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

async function setup() {
  const owner = await makeUser({ name: 'Chủ Dự Án' })
  const nhu = await makeUser({ name: 'Huỳnh Như' })
  const nam = await makeUser({ name: 'Nam' })
  const outsider = await makeUser({ name: 'Người Ngoài' })
  const project = await makeProject(owner, { key: 'OVF' })
  await addMember(project, nhu)
  await addMember(project, nam)
  return { owner, nhu, nam, outsider, project }
}
const base = { type: 'QA' as const, title: 'Hỏi về API đăng nhập', images: [] }
const unread = async (u: { id: string }) => (await notifications.listNotifications(u)).unread

describe('tag tên (D52)', () => {
  it('đăng câu hỏi tag @Huỳnh Như → chỉ Như nhận; mở bài → đã đọc', async () => {
    const { owner, nhu, nam } = await setup()
    const { id } = await posts.createPost(owner, 'OVF', { ...base, body: '@Huỳnh Như token hết hạn bao lâu?' })
    expect(await unread(nhu)).toBe(1)
    expect(await unread(nam)).toBe(0)
    expect(await unread(owner)).toBe(0) // không báo chính mình
    const list = await notifications.listNotifications(nhu)
    expect(list.items[0]).toMatchObject({
      read: false,
      inComment: false,
      actor: { name: 'Chủ Dự Án' },
      project: { key: 'OVF' },
      target: 'post',
      title: 'Hỏi về API đăng nhập',
      href: `/p/OVF/knowledge/${id}`,
    })
    await posts.getPost(nhu, 'OVF', id)
    expect(await unread(nhu)).toBe(0)
  })

  it('@all → mọi thành viên trừ người viết; không dấu "@nam" vẫn nhận; người ngoài không được báo', async () => {
    const { owner, nhu, nam, outsider } = await setup()
    await posts.createPost(nam, 'OVF', { ...base, type: 'DECISION', title: 'Chốt thiết kế', body: '@all đọc giúp nhé' })
    expect(await unread(owner)).toBe(1)
    expect(await unread(nhu)).toBe(1)
    expect(await unread(nam)).toBe(0)
    expect(await unread(outsider)).toBe(0)
    await posts.createPost(owner, 'OVF', { ...base, body: 'hỏi @nam với @Người Ngoài' })
    expect(await unread(nam)).toBe(1)
    expect(await unread(outsider)).toBe(0)
  })

  it('sửa bài chỉ báo người MỚI được tag; tag trong tiêu đề cũng tính', async () => {
    const { owner, nhu, nam } = await setup()
    const { id } = await posts.createPost(owner, 'OVF', { ...base, body: '@Nam xem giúp' })
    await posts.updatePost(owner, 'OVF', id, { ...base, body: '@Nam xem giúp, thêm @Huỳnh Như' })
    expect(await unread(nam)).toBe(1) // không báo lại
    expect(await unread(nhu)).toBe(1)
    await posts.updatePost(owner, 'OVF', id, { ...base, title: 'Hỏi @Nam lần nữa', body: '' })
    expect(await unread(nam)).toBe(1)
  })

  it('bình luận: tag báo kèm link tới bình luận; sửa bình luận chỉ báo người mới', async () => {
    const { owner, nhu, nam } = await setup()
    const { id } = await posts.createPost(owner, 'OVF', { ...base, body: 'Ai biết không?' })
    const c = await posts.addPostComment(nam, 'OVF', id, '@Chủ Dự Án hỏi @Huỳnh Như đi')
    const n = (await notifications.listNotifications(owner)).items[0]
    expect(n).toMatchObject({ inComment: true, href: `/p/OVF/knowledge/${id}#c-${c.id}` })
    expect(await unread(nhu)).toBe(1)
    await posts.editPostComment(nam, 'OVF', id, c.id, '@Chủ Dự Án hỏi @Huỳnh Như đi, cc @all')
    expect(await unread(owner)).toBe(1)
    expect(await unread(nhu)).toBe(1)
    expect(await unread(nam)).toBe(0)
  })

  it('đánh dấu đã đọc: từng cái (của người khác → 404), tất cả; rời dự án / bài bị xoá → không còn thấy', async () => {
    const { owner, nhu, nam, project } = await setup()
    const a = await posts.createPost(owner, 'OVF', { ...base, body: '@Huỳnh Như 1' })
    await posts.createPost(owner, 'OVF', { ...base, body: '@Huỳnh Như 2' })
    const items = (await notifications.listNotifications(nhu)).items
    expect(items).toHaveLength(2)
    await expect(notifications.markNotificationRead(nam, items[0].id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await notifications.markNotificationRead(nhu, items[0].id)
    expect(await unread(nhu)).toBe(1)
    expect(await notifications.markAllNotificationsRead(nhu)).toEqual({ updated: 1 })
    expect(await unread(nhu)).toBe(0)

    await posts.createPost(owner, 'OVF', { ...base, body: '@Huỳnh Như 3' })
    await posts.deletePost(owner, 'OVF', a.id)
    expect((await notifications.listNotifications(nhu)).items).toHaveLength(2)
    await prisma.projectMember.deleteMany({ where: { projectId: project.id, userId: nhu.id } })
    expect(await notifications.listNotifications(nhu)).toEqual({ unread: 0, items: [] })
  })

  it('mentionableMembers: thành viên dự án; người ngoài 404', async () => {
    const { owner, outsider } = await setup()
    expect((await posts.mentionableMembers(owner, 'OVF')).map((m) => m.name)).toEqual(['Chủ Dự Án', 'Huỳnh Như', 'Nam'])
    await expect(posts.mentionableMembers(outsider, 'OVF')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('D53: bình luận bug tag @Tên / @all → thông báo trỏ tới bug + bình luận; mở bug → đã đọc; sửa chỉ báo người mới', async () => {
    const { owner, nhu, nam, outsider } = await setup()
    await issues.createIssue(owner, 'OVF', { title: 'Nút Đăng ký tràn chữ', values: {} })
    const c = await comments.addComment(nam, 'OVF', 1, '@Huỳnh Như fix giúp, cc @nguoi ngoai')
    expect(await unread(nhu)).toBe(1)
    expect(await unread(owner)).toBe(0)
    expect(await unread(outsider)).toBe(0)
    expect((await notifications.listNotifications(nhu)).items[0]).toMatchObject({
      target: 'issue',
      inComment: true,
      title: 'OVF-1 Nút Đăng ký tràn chữ',
      actor: { name: 'Nam' },
      href: `/p/OVF/1#c-${c.id}`,
    })
    await issues.getIssue(nhu, 'OVF', 1)
    expect(await unread(nhu)).toBe(0)

    await comments.editComment(nam, 'OVF', 1, c.id, '@Huỳnh Như fix giúp, cc @all')
    expect(await unread(nhu)).toBe(0) // đã được tag trước đó
    expect(await unread(owner)).toBe(1)
    expect(await unread(nam)).toBe(0)

    // bug bị xoá → thông báo của bug không còn hiện
    await issues.deleteIssue(owner, 'OVF', 1)
    expect((await notifications.listNotifications(owner)).items).toEqual([])
  })
})
