import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { uploadAttachment } from '@/lib/services/attachments'
import * as issues from '@/lib/services/issues'
import * as posts from '@/lib/services/posts'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

// D50 — Tri thức dự án. Dữ liệu mẫu tự tạo: Owner, 2 Member, người ngoài.
beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

async function setup() {
  const owner = await makeUser({ name: 'Owner' })
  const m1 = await makeUser({ name: 'Mai' })
  const m2 = await makeUser({ name: 'Nam' })
  const outsider = await makeUser({ name: 'Out' })
  const project = await makeProject(owner, { key: 'OVF' })
  await addMember(project, m1)
  await addMember(project, m2)
  return { owner, m1, m2, outsider, project }
}

const base = {
  type: 'DECISION' as const,
  title: 'Chốt thiết kế nút Đăng ký',
  body: 'Xem **OVF-1** nhé',
  images: [],
}

describe('posts (D50)', () => {
  it('Member đăng bài kèm ảnh; người khác thấy chưa đọc, mở → hết', async () => {
    const { m1, m2, owner, project } = await setup()
    const img = await uploadAttachment(m1, {
      projectKey: 'OVF',
      fileName: 'a.png',
      data: PNG,
    })
    const { id } = await posts.createPost(m1, 'OVF', {
      ...base,
      images: [img.id],
    })

    expect(await posts.unreadCount(m1, project.id)).toBe(0) // bài của mình
    expect(await posts.unreadCount(m2, project.id)).toBe(1)
    expect(await posts.unreadCount(owner, project.id)).toBe(1)
    const list = await posts.listPosts(m2, 'OVF')
    expect(list[0]).toMatchObject({
      id,
      unread: true,
      type: 'DECISION',
      commentCount: 0,
    })

    const detail = await posts.getPost(m2, 'OVF', id)
    expect(detail.images.map((i) => i.id)).toEqual([img.id])
    expect(detail.can).toEqual({ edit: false, delete: false, pin: false })
    expect(await posts.unreadCount(m2, project.id)).toBe(0)
    expect((await posts.listPosts(m2, 'OVF'))[0].unread).toBe(false)
  })

  it('sửa nội dung → chưa đọc lại cho người khác; ghim thì không', async () => {
    const { m1, m2, owner, project } = await setup()
    const { id } = await posts.createPost(m1, 'OVF', base)
    await posts.getPost(m2, 'OVF', id)
    await posts.pinPost(owner, 'OVF', id, true)
    expect(await posts.unreadCount(m2, project.id)).toBe(0)
    await new Promise((r) => setTimeout(r, 5))
    await posts.updatePost(m1, 'OVF', id, {
      ...base,
      title: 'Chốt thiết kế v2',
    })
    expect(await posts.unreadCount(m2, project.id)).toBe(1)
    expect(await posts.unreadCount(m1, project.id)).toBe(0)
  })

  it('quyền: Member khác 403 sửa / xoá / ghim; Owner sửa / xoá được; người ngoài 404', async () => {
    const { m1, m2, owner, outsider } = await setup()
    const { id } = await posts.createPost(m1, 'OVF', base)
    await expect(posts.updatePost(m2, 'OVF', id, base)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(posts.deletePost(m2, 'OVF', id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(posts.pinPost(m2, 'OVF', id, true)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(posts.pinPost(m1, 'OVF', id, true)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    }) // tác giả không phải Owner

    for (const call of [
      () => posts.listPosts(outsider, 'OVF'),
      () => posts.getPost(outsider, 'OVF', id),
      () => posts.createPost(outsider, 'OVF', base),
      () => posts.updatePost(outsider, 'OVF', id, base),
      () => posts.deletePost(outsider, 'OVF', id),
      () => posts.pinPost(outsider, 'OVF', id, true),
      () => posts.addPostComment(outsider, 'OVF', id, 'x'),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'NOT_FOUND' })
    }
    expect(await posts.searchPosts(outsider, 'thiet ke')).toEqual([])

    await posts.updatePost(owner, 'OVF', id, { ...base, title: 'Owner sửa' })
    expect((await posts.getPost(m2, 'OVF', id)).title).toBe('Owner sửa')
    await posts.deletePost(owner, 'OVF', id)
    await expect(posts.getPost(m1, 'OVF', id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(await posts.listPosts(m1, 'OVF')).toEqual([])
  })

  it('ghim đưa bài lên đầu; pinnedPosts tối đa 3', async () => {
    const { m1, owner } = await setup()
    const a = await posts.createPost(m1, 'OVF', { ...base, title: 'Bài A' })
    await posts.createPost(m1, 'OVF', { ...base, title: 'Bài B' })
    expect((await posts.listPosts(m1, 'OVF')).map((p) => p.title)).toEqual(['Bài B', 'Bài A'])
    await posts.pinPost(owner, 'OVF', a.id, true)
    const list = await posts.listPosts(m1, 'OVF')
    expect(list.map((p) => p.title)).toEqual(['Bài A', 'Bài B'])
    expect(list[0].pinnedAt).not.toBeNull()
    expect((await posts.pinnedPosts(m1, 'OVF')).map((p) => p.title)).toEqual(['Bài A'])
    for (const t of ['C', 'D', 'E']) {
      const p = await posts.createPost(m1, 'OVF', { ...base, title: t })
      await posts.pinPost(owner, 'OVF', p.id, true)
    }
    expect(await posts.pinnedPosts(m1, 'OVF')).toHaveLength(3)
    await posts.pinPost(owner, 'OVF', a.id, false)
    expect((await posts.listPosts(m1, 'OVF')).find((p) => p.id === a.id)?.pinnedAt).toBeNull()
  })

  it('lọc theo loại + tìm không dấu ("thiet ke" ra "thiết kế"); Ctrl+K có bài', async () => {
    const { m1, m2 } = await setup()
    await posts.createPost(m1, 'OVF', base)
    await posts.createPost(m1, 'OVF', {
      type: 'QA',
      title: 'Hỏi về API đăng nhập',
      body: 'Token hết hạn bao lâu?',
      images: [],
    })
    await posts.createPost(m1, 'OVF', {
      type: 'ANNOUNCEMENT',
      title: 'Release thứ Sáu',
      body: '',
      images: [],
    })
    expect((await posts.listPosts(m2, 'OVF', { type: 'QA' })).map((p) => p.title)).toEqual(['Hỏi về API đăng nhập'])
    const r = await posts.listPosts(m2, 'OVF', { q: 'thiet ke' })
    expect(r.map((p) => p.title)).toEqual(['Chốt thiết kế nút Đăng ký'])
    expect((await posts.listPosts(m2, 'OVF', { q: 'token het han' }))[0].excerpt).toContain('Token hết hạn')
    const hits = await posts.searchPosts(m2, 'thiet ke')
    expect(hits[0]).toMatchObject({
      key: 'OVF',
      title: 'Chốt thiết kế nút Đăng ký',
      type: 'DECISION',
    })
    expect(await posts.listPosts(m2, 'OVF', { q: '100%_' })).toEqual([])
  })

  it('bình luận: thêm / sửa chỉ tác giả / xoá tác giả hoặc Owner', async () => {
    const { m1, m2, owner } = await setup()
    const { id } = await posts.createPost(m1, 'OVF', base)
    const c = await posts.addPostComment(m2, 'OVF', id, 'Đồng ý')
    await expect(posts.editPostComment(m1, 'OVF', id, c.id, 'x')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(posts.editPostComment(owner, 'OVF', id, c.id, 'x')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect((await posts.editPostComment(m2, 'OVF', id, c.id, 'Đồng ý nhé')).body).toBe('Đồng ý nhé')
    await expect(posts.deletePostComment(m1, 'OVF', id, c.id)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect((await posts.listPosts(m1, 'OVF'))[0].commentCount).toBe(1)
    await posts.deletePostComment(owner, 'OVF', id, c.id)
    expect((await posts.getPost(m1, 'OVF', id)).comments).toEqual([])
    await expect(posts.editPostComment(m2, 'OVF', id, c.id, 'x')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('dự án lưu trữ → chỉ đọc (409)', async () => {
    const { m1, project } = await setup()
    const { id } = await posts.createPost(m1, 'OVF', base)
    await prisma.project.update({
      where: { id: project.id },
      data: { archivedAt: new Date() },
    })
    expect((await posts.getPost(m1, 'OVF', id)).archived).toBe(true)
    await expect(posts.createPost(m1, 'OVF', base)).rejects.toMatchObject({
      code: 'PROJECT_ARCHIVED',
    })
    await expect(posts.addPostComment(m1, 'OVF', id, 'x')).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' })
  })

  it('ảnh: không lấy được ảnh đã gắn bug / dự án khác; gỡ ảnh khi sửa thì xoá Attachment', async () => {
    const { owner, m1 } = await setup()
    const other = await makeProject(owner, { key: 'OTH' })
    const foreign = await uploadAttachment(owner, {
      projectKey: 'OTH',
      fileName: 'f.png',
      data: PNG,
    })
    const img = await uploadAttachment(m1, {
      projectKey: 'OVF',
      fileName: 'a.png',
      data: PNG,
    })
    const img2 = await uploadAttachment(m1, {
      projectKey: 'OVF',
      fileName: 'b.png',
      data: PNG,
    })
    // ảnh đã gắn vào bài không được dùng cho bug
    const { id } = await posts.createPost(m1, 'OVF', {
      ...base,
      images: [img.id, img2.id, foreign.id],
    })
    expect((await posts.getPost(m1, 'OVF', id)).images.map((i) => i.id)).toEqual([img.id, img2.id])
    expect((await prisma.attachment.findUniqueOrThrow({ where: { id: foreign.id } })).postId).toBeNull()
    expect(other.id).toBeTruthy()

    await posts.updatePost(m1, 'OVF', id, { ...base, images: [img2.id] })
    expect(await prisma.attachment.findUnique({ where: { id: img.id } })).toBeNull()
    expect((await posts.getPost(m1, 'OVF', id)).images.map((i) => i.id)).toEqual([img2.id])

    // bug không "cướp" được ảnh của bài
    const bug = await issues.createIssue(m1, 'OVF', {
      title: 'Bug thử ảnh',
      values: {},
    })
    expect(bug).toBeTruthy()
    const row = await prisma.attachment.findUniqueOrThrow({
      where: { id: img2.id },
    })
    expect(row).toMatchObject({ postId: id, issueId: null })
  })
})
