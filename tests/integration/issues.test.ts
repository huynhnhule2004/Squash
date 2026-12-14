import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { prisma } from '@/lib/db'
import * as comments from '@/lib/services/comments'
import { listIssues } from '@/lib/services/issue-list'
import * as issues from '@/lib/services/issues'
import { globalSearch, makeSnippet } from '@/lib/services/search'
import { saveAttachmentRaw, uploadAttachment } from '@/lib/services/attachments'
import { listIssuesQuery } from '@/lib/validators/list'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

/** Giá trị hợp lệ cho template A (web-qa). */
const validA = (extra: Record<string, unknown> = {}) => ({
  screen: 'Register',
  steps_to_reproduce: 'B1: mở trang',
  expected_result: 'Hiển thị đúng',
  actual_result: 'Tràn chữ ở nút Đăng ký',
  priority: 'Low',
  type: 'Bug',
  ...extra,
})

async function setup() {
  const owner = await makeUser({ name: 'Owner' })
  const project = await makeProject(owner, { key: 'OVF', template: 'web-qa' })
  return { owner, project }
}

describe('issues.createIssue', () => {
  it('mã bug OVF-1, OVF-2, OVF-3; trạng thái mặc định; Activity CREATED; searchText bỏ dấu', async () => {
    const { owner } = await setup()
    const a = await issues.createIssue(owner, 'OVF', { title: 'Tràn chữ nút Đăng ký', values: validA() })
    const b = await issues.createIssue(owner, 'OVF', { title: 'Bug 2', values: validA() })
    const c = await issues.createIssue(owner, 'OVF', { title: 'Bug 3', values: validA() })
    expect([a.code, b.code, c.code]).toEqual(['OVF-1', 'OVF-2', 'OVF-3'])
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: a.id }, include: { status: true, activities: true } })
    expect(row.status.name).toBe('New')
    expect(row.activities.map((x) => x.type)).toEqual(['CREATED'])
    expect(row.searchText).toContain('ovf-1 tran chu nut dang ky')
    expect(row.searchText).toContain('tran chu o nut dang ky')
  })

  it('20 bug song song → số 1..20 không trùng, không thủng', async () => {
    const { owner } = await setup()
    const r = await Promise.all(
      Array.from({ length: 20 }, (_, i) => issues.createIssue(owner, 'OVF', { title: `B${i}`, values: validA() })),
    )
    expect(r.map((x) => x.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
  })

  it('thiếu trường bắt buộc → lỗi ở server (ZodError, key errors.required)', async () => {
    const { owner } = await setup()
    const err = await issues.createIssue(owner, 'OVF', { title: 'x', values: { screen: 'Register' } }).catch((e) => e)
    expect(err).toBeInstanceOf(ZodError)
    const paths = (err as ZodError).issues.map((i) => i.path[0])
    expect(paths).toEqual(expect.arrayContaining(['steps_to_reproduce', 'expected_result', 'actual_result', 'priority', 'type']))
    expect((err as ZodError).issues.every((i) => i.message === 'errors.required')).toBe(true)
  })

  it('người ngoài dự án → NOT_FOUND; option sai → ZodError', async () => {
    const { owner } = await setup()
    const stranger = await makeUser()
    await expect(issues.createIssue(stranger, 'OVF', { title: 'x', values: validA() })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(issues.createIssue(owner, 'OVF', { title: 'x', values: validA({ priority: 'Huge' }) })).rejects.toBeInstanceOf(ZodError)
  })

  it('ảnh: gắn vào bug; ảnh của dự án khác bị từ chối', async () => {
    const { owner } = await setup()
    const other = await makeProject(owner, { key: 'OTH' })
    const up = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'a.png', data: PNG })
    const foreign = await saveAttachmentRaw({ projectId: other.id, uploadedBy: owner.id, fieldKey: null, fileName: 'b.png', mime: 'image/png', data: PNG })
    const created = await issues.createIssue(owner, 'OVF', { title: 'img', values: validA({ evidence: [up.id] }) })
    expect((await prisma.attachment.findUniqueOrThrow({ where: { id: up.id } })).issueId).toBe(created.id)
    await expect(issues.createIssue(owner, 'OVF', { title: 'x', values: validA({ evidence: [foreign.id] }) })).rejects.toBeInstanceOf(ZodError)
  })

  it('upload: chặn file không phải ảnh (magic bytes), non-member → NOT_FOUND', async () => {
    const { owner } = await setup()
    const stranger = await makeUser()
    await expect(uploadAttachment(owner, { projectKey: 'OVF', fileName: 'x.png', data: Buffer.from('<?php echo 1;') })).rejects.toMatchObject({ code: 'UNSUPPORTED_MEDIA' })
    await expect(uploadAttachment(stranger, { projectKey: 'OVF', fileName: 'x.png', data: PNG })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('issues.attachToIssue (D66 — tải file nền)', () => {
  it('bug lưu trước, file xong sau → gắn vào trường ảnh, ghi lịch sử, gọi lại không gắn trùng', async () => {
    const { owner } = await setup()
    const bug = await issues.createIssue(owner, 'OVF', { title: 'video nền', values: validA() })
    const up = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'v.png', data: PNG })
    const r = await issues.attachToIssue(owner, 'OVF', bug.number, { attachmentId: up.id, fieldKey: 'evidence' })
    expect(r).toEqual({ count: 1, changed: true })
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id }, include: { activities: true } })
    expect((row.values as Record<string, unknown>).evidence).toEqual([up.id])
    expect((await prisma.attachment.findUniqueOrThrow({ where: { id: up.id } })).issueId).toBe(bug.id)
    expect(row.activities.some((a) => a.type === 'FIELD_CHANGED' && (a.data as { toCount?: number }).toCount === 1)).toBe(true)
    expect(await issues.attachToIssue(owner, 'OVF', bug.number, { attachmentId: up.id, fieldKey: 'evidence' })).toEqual({ count: 1, changed: false })
  })

  it('nhiều file xong cùng lúc → không file nào bị ghi đè', async () => {
    const { owner } = await setup()
    const bug = await issues.createIssue(owner, 'OVF', { title: 'nhiều file', values: validA() })
    const ups = await Promise.all([0, 1, 2, 3].map((i) => uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: `f${i}.png`, data: PNG })))
    await Promise.all(ups.map((u) => issues.attachToIssue(owner, 'OVF', bug.number, { attachmentId: u.id, fieldKey: 'evidence' })))
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id } })
    expect(new Set((row.values as Record<string, string[]>).evidence)).toEqual(new Set(ups.map((u) => u.id)))
  })

  it('chặn: file của người khác / đã gắn bug khác / dự án khác → NOT_FOUND; trường không phải ảnh → VALIDATION; người ngoài → NOT_FOUND', async () => {
    const { owner, project } = await setup()
    const member = await makeUser()
    await addMember(project, member)
    const stranger = await makeUser()
    const other = await makeProject(owner, { key: 'OTH' })
    const a = await issues.createIssue(owner, 'OVF', { title: 'A', values: validA() })
    const b = await issues.createIssue(owner, 'OVF', { title: 'B', values: validA() })
    const mine = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'm.png', data: PNG })
    await expect(issues.attachToIssue(member, 'OVF', a.number, { attachmentId: mine.id, fieldKey: 'evidence' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await issues.attachToIssue(owner, 'OVF', a.number, { attachmentId: mine.id, fieldKey: 'evidence' })
    await expect(issues.attachToIssue(owner, 'OVF', b.number, { attachmentId: mine.id, fieldKey: 'evidence' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const foreign = await saveAttachmentRaw({ projectId: other.id, uploadedBy: owner.id, fieldKey: null, fileName: 'x.png', mime: 'image/png', data: PNG })
    await expect(issues.attachToIssue(owner, 'OVF', b.number, { attachmentId: foreign.id, fieldKey: 'evidence' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const up2 = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'n.png', data: PNG })
    await expect(issues.attachToIssue(owner, 'OVF', b.number, { attachmentId: up2.id, fieldKey: 'screen' })).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(issues.attachToIssue(stranger, 'OVF', b.number, { attachmentId: up2.id, fieldKey: 'evidence' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('issues.updateIssue', () => {
  it('đổi Priority → Activity FIELD_CHANGED "Low → High"; searchText cập nhật', async () => {
    const { owner } = await setup()
    const a = await issues.createIssue(owner, 'OVF', { title: 'x', values: validA() })
    const r = await issues.updateIssue(owner, 'OVF', a.number, { values: { priority: 'High' }, title: 'Lỗi đăng nhập' })
    expect(r.changed).toBe(2)
    const acts = await prisma.activity.findMany({ where: { issueId: a.id, type: 'FIELD_CHANGED' } })
    expect(acts.map((x) => x.data)).toEqual([{ field: 'priority', label: 'Priority', type: 'SELECT', from: 'Low', to: 'High' }])
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: a.id } })
    expect(row.searchText).toContain('loi dang nhap')
    expect(row.values).toMatchObject({ priority: 'High', screen: 'Register' })
  })

  it('đổi trạng thái + giao người → STATUS_CHANGED + ASSIGNED; không đổi gì → 0', async () => {
    const { owner, project } = await setup()
    const dev = await makeUser({ name: 'Dev A' })
    await addMember(project, dev)
    const a = await issues.createIssue(owner, 'OVF', { title: 'x', values: validA() })
    const fixed = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, name: 'Fixed' } })
    await issues.updateIssue(owner, 'OVF', a.number, { statusId: fixed.id, assigneeId: dev.id })
    const acts = await prisma.activity.findMany({ where: { issueId: a.id }, orderBy: { createdAt: 'asc' } })
    expect(acts.map((x) => [x.type, x.data])).toEqual([
      ['CREATED', {}],
      ['STATUS_CHANGED', expect.objectContaining({ from: 'New', to: 'Fixed' })],
      ['ASSIGNED', expect.objectContaining({ from: null, to: 'Dev A' })],
    ])
    expect((await issues.updateIssue(owner, 'OVF', a.number, { statusId: fixed.id })).changed).toBe(0)
  })

  it('patch xoá trường không bắt buộc; xoá trường bắt buộc → lỗi; giao cho người ngoài → lỗi', async () => {
    const { owner } = await setup()
    const outsider = await makeUser()
    const a = await issues.createIssue(owner, 'OVF', { title: 'x', values: validA({ test_environment: 'Chrome' }) })
    await issues.updateIssue(owner, 'OVF', a.number, { values: { test_environment: '' } })
    expect((await prisma.issue.findUniqueOrThrow({ where: { id: a.id } })).values).not.toHaveProperty('test_environment')
    await expect(issues.updateIssue(owner, 'OVF', a.number, { values: { priority: '' } })).rejects.toBeInstanceOf(ZodError)
    await expect(issues.updateIssue(owner, 'OVF', a.number, { assigneeId: outsider.id })).rejects.toMatchObject({ code: 'VALIDATION' })
  })
})

describe('xoá mềm + comment', () => {
  it('xoá bug: Owner hoặc người tạo; member khác → FORBIDDEN; bug đã xoá → 404', async () => {
    const { owner, project } = await setup()
    const m1 = await makeUser()
    const m2 = await makeUser()
    await addMember(project, m1)
    await addMember(project, m2)
    const a = await issues.createIssue(m1, 'OVF', { title: 'x', values: validA() })
    await expect(issues.deleteIssue(m2, 'OVF', a.number)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await issues.deleteIssue(m1, 'OVF', a.number)
    await expect(issues.getIssue(owner, 'OVF', a.number)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const b = await issues.createIssue(m1, 'OVF', { title: 'y', values: validA() })
    await issues.deleteIssue(owner, 'OVF', b.number)
  })

  it('comment: thêm (Activity COMMENTED), sửa (chỉ tác giả), xoá mềm (Owner hoặc tác giả)', async () => {
    const { owner, project } = await setup()
    const m = await makeUser()
    await addMember(project, m)
    const a = await issues.createIssue(owner, 'OVF', { title: 'x', values: validA() })
    const c = await comments.addComment(m, 'OVF', a.number, 'Đã xem')
    await expect(comments.editComment(owner, 'OVF', a.number, c.id, 'hack')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await comments.editComment(m, 'OVF', a.number, c.id, 'Đã xem, đang sửa')
    const d = await issues.getIssue(owner, 'OVF', a.number)
    expect(d.comments.map((x) => x.body)).toEqual(['Đã xem, đang sửa'])
    expect(d.activities.map((x) => x.type)).toEqual(['CREATED', 'COMMENTED'])
    await comments.deleteComment(owner, 'OVF', a.number, c.id)
    expect((await issues.getIssue(owner, 'OVF', a.number)).comments).toEqual([])
  })
})

describe('danh sách + tìm kiếm', () => {
  async function seedList() {
    const { owner, project } = await setup()
    await issues.createIssue(owner, 'OVF', { title: 'Tràn chữ ở nút Đăng ký', values: validA({ priority: 'High' }) })
    await issues.createIssue(owner, 'OVF', { title: 'Sai màu nền', values: validA({ priority: 'Low', actual_result: 'Nền xanh' }) })
    await issues.createIssue(owner, 'OVF', { title: 'Lỗi OVF-2 lặp lại', values: validA({ priority: 'Critical', actual_result: 'Không tải' }) })
    return { owner, project }
  }

  it('gõ "tran chu" ra bug có "tràn chữ"; "OVF-2" ra đúng bug (đứng đầu toàn cục)', async () => {
    const { owner } = await seedList()
    const r = await listIssues(owner, 'OVF', listIssuesQuery.parse({ q: 'tran chu' }))
    expect(r.items.map((i) => i.title)).toContain('Tràn chữ ở nút Đăng ký')
    const r2 = await listIssues(owner, 'OVF', listIssuesQuery.parse({ q: 'OVF-2' }))
    expect(r2.items.map((i) => i.code)).toContain('OVF-2')
    const g = await globalSearch(owner, 'OVF-2')
    expect(g[0].code).toBe('OVF-2')
    const g2 = await globalSearch(owner, 'TRÀN CHỮ')
    expect(g2.map((x) => x.code)).toEqual(['OVF-1'])
    expect(g2[0].snippet).toContain('Tràn chữ')
  })

  it('lọc theo f[priority], open, assignee=me; sắp xếp theo Priority theo thứ tự option', async () => {
    const { owner } = await seedList()
    const hi = await listIssues(owner, 'OVF', listIssuesQuery.parse({ f: { priority: ['High', 'Critical'] } }))
    expect(hi.items.map((i) => i.number).sort()).toEqual([1, 3])
    expect((await listIssues(owner, 'OVF', listIssuesQuery.parse({ open: '1' }))).total).toBe(3)
    expect((await listIssues(owner, 'OVF', listIssuesQuery.parse({ assignee: 'me' }))).total).toBe(0)
    const sorted = await listIssues(owner, 'OVF', listIssuesQuery.parse({ sort: 'f.priority', order: 'asc' }))
    expect(sorted.items.map((i) => i.values.priority)).toEqual(['Low', 'High', 'Critical'])
    // key không thuộc template bị bỏ qua (D4 whitelist) — không lỗi SQL
    expect((await listIssues(owner, 'OVF', listIssuesQuery.parse({ f: { "x'; drop": ['1'] }, sort: "f.x'--" }))).total).toBe(3)
  })

  it('tìm toàn cục chỉ trong dự án mình tham gia', async () => {
    await seedList()
    const stranger = await makeUser()
    expect(await globalSearch(stranger, 'tran chu')).toEqual([])
    expect(await globalSearch(stranger, 'OVF-1')).toEqual([])
  })

  it('đổi trạng thái hàng loạt', async () => {
    const { owner, project } = await seedList()
    const closed = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, name: 'Closed' } })
    const r = await issues.bulkUpdate(owner, 'OVF', { numbers: [1, 2], statusId: closed.id })
    expect(r.updated).toBe(2)
    expect((await listIssues(owner, 'OVF', listIssuesQuery.parse({ open: '1' }))).total).toBe(1)
  })

  it('D6: "OVF-2" đứng ĐẦU dù có OVF-20..25 khớp chữ (sắp mặc định giảm dần)', async () => {
    const { owner } = await setup()
    for (let i = 0; i < 25; i++) await issues.createIssue(owner, 'OVF', { title: `Bug ${i + 1}`, values: validA() })
    const r = await listIssues(owner, 'OVF', listIssuesQuery.parse({ q: 'OVF-2' }))
    expect(r.items[0].code).toBe('OVF-2')
    expect(r.total).toBeGreaterThan(1) // OVF-20..25 vẫn khớp chữ, nhưng đứng sau
    const asc = await listIssues(owner, 'OVF', listIssuesQuery.parse({ q: 'ovf-2', sort: 'title', order: 'asc' }))
    expect(asc.items[0].code).toBe('OVF-2')
  })

  it('sort cột USER theo tên thành viên và MULTISELECT theo option đứng đầu', async () => {
    const { owner, project } = await setup()
    const an = await makeUser({ name: 'An' })
    const binh = await makeUser({ name: 'Bình' })
    await addMember(project, an)
    await addMember(project, binh)
    const fieldsSvc = await import('@/lib/services/fields')
    const base = { required: false, showInList: true, rememberValue: false }
    await fieldsSvc.createField(owner, 'OVF', { ...base, label: 'Dev', type: 'USER' })
    await fieldsSvc.createField(owner, 'OVF', {
      ...base,
      label: 'Nền tảng',
      type: 'MULTISELECT',
      options: [
        { value: 'Web', color: '#000000' },
        { value: 'iOS', color: '#000000' },
        { value: 'Android', color: '#000000' },
      ],
    })
    await issues.createIssue(owner, 'OVF', { title: 'x1', values: validA({ dev: binh.id, nen_tang: ['Android'] }) })
    await issues.createIssue(owner, 'OVF', { title: 'x2', values: validA({ dev: an.id, nen_tang: ['iOS', 'Android'] }) })
    await issues.createIssue(owner, 'OVF', { title: 'x3', values: validA({ nen_tang: ['Web'] }) })
    const byDev = await listIssues(owner, 'OVF', listIssuesQuery.parse({ sort: 'f.dev', order: 'asc' }))
    expect(byDev.items.map((i) => i.title)).toEqual(['x2', 'x1', 'x3']) // An, Bình, (trống) cuối
    const byPlatform = await listIssues(owner, 'OVF', listIssuesQuery.parse({ sort: 'f.nen_tang', order: 'asc' }))
    expect(byPlatform.items.map((i) => i.title)).toEqual(['x3', 'x2', 'x1']) // Web < iOS < Android
  })

  it('makeSnippet trích trên văn bản gốc quanh chỗ khớp', () => {
    const text = 'Đầu ' + 'x'.repeat(200) + ' Tràn chữ ở nút Đăng ký ' + 'y'.repeat(200)
    const s = makeSnippet(text, 'tran chu')
    expect(s).toContain('Tràn chữ')
    expect(s.startsWith('…')).toBe(true)
    expect(s.length).toBeLessThanOrEqual(162)
  })
})
