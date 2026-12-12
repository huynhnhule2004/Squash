import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { deleteUnattachedUpload, readAttachment, uploadAttachment } from '@/lib/services/attachments'
import * as issues from '@/lib/services/issues'
import { storage } from '@/lib/storage'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

// D49 — thay ảnh gốc bằng bản chú thích: file gốc phải bị xoá thật (che mờ mới có ý nghĩa).
beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const PNG2 = Buffer.concat([PNG, Buffer.from([0])]) // khác nội dung, vẫn là PNG hợp lệ theo magic bytes

const validA = (evidence: string[]) => ({
  screen: 'Register',
  steps_to_reproduce: 'B1',
  expected_result: 'OK',
  actual_result: 'Lỗi',
  priority: 'Low',
  type: 'Bug',
  evidence,
})

async function setup() {
  const owner = await makeUser({ name: 'Owner' })
  const project = await makeProject(owner, { key: 'OVF', template: 'web-qa' })
  return { owner, project }
}
const exists = async (id: string) => !!(await prisma.attachment.findUnique({ where: { id } }))
const fileOf = async (id: string) => (await prisma.attachment.findUniqueOrThrow({ where: { id } })).storageKey

describe('deleteUnattachedUpload (form log bug)', () => {
  it('người tải lên xoá được ảnh chưa gắn bug: mất cả bản ghi lẫn file', async () => {
    const { owner } = await setup()
    const up = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'a.png', data: PNG })
    const key = await fileOf(up.id)
    await deleteUnattachedUpload(owner, up.id)
    expect(await exists(up.id)).toBe(false)
    expect(await storage().get(key)).toBeNull()
  })

  it('ảnh đã gắn bug / của người khác → không xoá; người ngoài → 404; id lạ → im lặng', async () => {
    const { owner, project } = await setup()
    const member = await makeUser()
    const stranger = await makeUser()
    await addMember(project, member)
    const attached = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'a.png', data: PNG })
    await issues.createIssue(owner, 'OVF', { title: 'Bug', values: validA([attached.id]) })
    await deleteUnattachedUpload(owner, attached.id)
    expect(await exists(attached.id)).toBe(true)

    const mine = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'b.png', data: PNG })
    await deleteUnattachedUpload(member, mine.id)
    expect(await exists(mine.id)).toBe(true)
    await expect(deleteUnattachedUpload(stranger, mine.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(deleteUnattachedUpload(owner, 'khong-ton-tai')).resolves.toBeUndefined()
  })
})

describe('updateIssue dọn ảnh bị thay / gỡ (trang chi tiết)', () => {
  it('thay ảnh bằng bản chú thích → ảnh gốc mất khỏi DB + storage, ảnh mới gắn bug, giữ thứ tự', async () => {
    const { owner } = await setup()
    const a = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'a.png', data: PNG })
    const b = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'b.png', data: PNG })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'Bug', values: validA([a.id, b.id]) })
    const keyA = await fileOf(a.id)

    const annotated = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'a-annotated.png', data: PNG2 })
    await issues.updateIssue(owner, 'OVF', bug.number, { values: { evidence: [annotated.id, b.id] } })

    expect(await exists(a.id)).toBe(false)
    expect(await storage().get(keyA)).toBeNull()
    const d = await issues.getIssue(owner, 'OVF', bug.number)
    expect(d.issue.values.evidence).toEqual([annotated.id, b.id])
    expect(d.attachments.map((x) => x.id).sort()).toEqual([annotated.id, b.id].sort())
    expect((await readAttachment(owner, annotated.id)).data.equals(PNG2)).toBe(true)
  })

  it('gỡ ảnh bằng nút X → file bị xoá; sửa trường khác không đụng ảnh', async () => {
    const { owner } = await setup()
    const a = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'a.png', data: PNG })
    const b = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'b.png', data: PNG })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'Bug', values: validA([a.id, b.id]) })
    await issues.updateIssue(owner, 'OVF', bug.number, { values: { priority: 'High' } })
    expect(await exists(a.id)).toBe(true)
    await issues.updateIssue(owner, 'OVF', bug.number, { values: { evidence: [b.id] } })
    expect(await exists(a.id)).toBe(false)
    expect(await exists(b.id)).toBe(true)
  })

  it('ảnh của bug khác không bị đụng tới', async () => {
    const { owner } = await setup()
    const a = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'a.png', data: PNG })
    const c = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'c.png', data: PNG })
    const b2 = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'evidence', fileName: 'b2.png', data: PNG })
    const bug1 = await issues.createIssue(owner, 'OVF', { title: 'Bug 1', values: validA([a.id]) })
    await issues.createIssue(owner, 'OVF', { title: 'Bug 2', values: validA([c.id]) })
    await issues.updateIssue(owner, 'OVF', bug1.number, { values: { evidence: [b2.id] } })
    expect(await exists(c.id)).toBe(true)
  })
})
