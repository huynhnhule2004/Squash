import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import * as issues from '@/lib/services/issues'
import { findSimilarIssues, similarQueryOf } from '@/lib/services/search'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

// D48 — cảnh báo bug trùng. Bộ tiêu đề log bug mẫu tự tạo, phủ các ca: gần giống, đảo thứ tự từ,
// không dấu, khác hẳn, bug đã đóng, bug đã xoá, dự án khác, người ngoài.
beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const TITLES = [
  'Tràn chữ ở nút Đăng ký trên màn hình Register', // 1
  'Không đăng nhập được bằng Google trên Safari', // 2
  'Ảnh đại diện bị méo khi tải lên', // 3
  'Lỗi định dạng ngày ở bộ lọc danh sách bug', // 4
  'Nút Lưu bị che bởi bàn phím trên điện thoại', // 5
]

async function setup() {
  const owner = await makeUser({ name: 'Owner' })
  const project = await makeProject(owner, { key: 'OVF', template: 'blank' })
  for (const title of TITLES) await issues.createIssue(owner, 'OVF', { title, values: {} })
  return { owner, project }
}

describe('similarQueryOf', () => {
  it('bỏ qua tiêu đề quá ngắn / 1 từ', () => {
    expect(similarQueryOf('')).toBeNull()
    expect(similarQueryOf('Lỗi')).toBeNull()
    expect(similarQueryOf('Tràncchữ')).toBeNull() // 1 từ
    expect(similarQueryOf('a b')).toBeNull() // < 6 ký tự
    expect(similarQueryOf('Tràn chữ')).toBe('tran chu')
  })
})

describe('findSimilarIssues (D48)', () => {
  it('tiêu đề gần giống (có dấu, không dấu, đảo thứ tự) → ra đúng bug, giống nhất trước', async () => {
    const { owner } = await setup()
    for (const q of ['Tràn chữ nút Đăng ký', 'tran chu nut dang ky', 'Nút đăng ký bị tràn chữ']) {
      const r = await findSimilarIssues(owner, 'OVF', q)
      expect(r[0]?.code, q).toBe('OVF-1')
      expect(r[0].status.name).toBeTruthy()
    }
    const g = await findSimilarIssues(owner, 'OVF', 'Đăng nhập Google lỗi trên Safari')
    expect(g[0]?.code).toBe('OVF-2')
  })

  it('tiêu đề khác hẳn → không gợi ý', async () => {
    const { owner } = await setup()
    expect(await findSimilarIssues(owner, 'OVF', 'Sai màu biểu đồ doanh thu tháng')).toEqual([])
    expect(await findSimilarIssues(owner, 'OVF', 'Lỗi')).toEqual([])
  })

  it('tính cả bug đã đóng (hiện trạng thái), bỏ bug đã xoá', async () => {
    const { owner, project } = await setup()
    const done = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, category: 'DONE' } })
    await issues.updateIssue(owner, 'OVF', 1, { statusId: done.id })
    const r = await findSimilarIssues(owner, 'OVF', 'Tràn chữ nút Đăng ký')
    expect(r[0]).toMatchObject({ code: 'OVF-1', status: { name: done.name, category: 'DONE' } })
    await issues.deleteIssue(owner, 'OVF', 1)
    expect((await findSimilarIssues(owner, 'OVF', 'Tràn chữ nút Đăng ký')).map((x) => x.code)).not.toContain('OVF-1')
  })

  it('chỉ trong cùng dự án; tối đa 5', async () => {
    const { owner } = await setup()
    await makeProject(owner, { key: 'QA', template: 'blank' })
    await issues.createIssue(owner, 'QA', { title: 'Tràn chữ ở nút Đăng ký', values: {} })
    const r = await findSimilarIssues(owner, 'OVF', 'Tràn chữ nút Đăng ký')
    expect(r.every((x) => x.code.startsWith('OVF-'))).toBe(true)
    for (let i = 0; i < 8; i++) await issues.createIssue(owner, 'OVF', { title: `Tràn chữ ở nút Đăng ký ${i}`, values: {} })
    expect(await findSimilarIssues(owner, 'OVF', 'Tràn chữ nút Đăng ký')).toHaveLength(5)
  })

  it('Member xem được; người ngoài → NOT_FOUND; ký tự đặc biệt không vỡ SQL', async () => {
    const { project } = await setup()
    const member = await makeUser()
    const stranger = await makeUser()
    await addMember(project, member)
    expect((await findSimilarIssues(member, 'OVF', 'Tràn chữ nút Đăng ký'))[0]?.code).toBe('OVF-1')
    await expect(findSimilarIssues(stranger, 'OVF', 'Tràn chữ nút Đăng ký')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(findSimilarIssues(member, 'OVF', `'; DROP TABLE "Issue"; -- %_\\`)).resolves.toEqual([])
    expect(await prisma.issue.count()).toBe(5)
  })
})
