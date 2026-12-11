// GĐ4: 10.000 bug tiếng Việt có dấu trong dự án PERF để đo tìm kiếm (skill search-vi).
// Chạy: npm run seed:perf  (idempotent: xoá bug cũ của PERF rồi tạo lại)
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client'
import { normalizeVi } from '../src/lib/search/normalize'

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) })
const N = Number(process.env.PERF_COUNT ?? 10000)

const subjects = ['Nút Đăng ký', 'Ô tìm kiếm', 'Trang chủ', 'Menu tài khoản', 'Bảng điểm', 'Ảnh đại diện', 'Thanh điều hướng', 'Form đăng nhập', 'Danh sách bài học', 'Video bài giảng', 'Câu hỏi trắc nghiệm', 'Thông báo đẩy']
const problems = ['bị tràn chữ', 'không bấm được', 'hiển thị sai màu', 'tải rất chậm', 'mất dấu tiếng Việt', 'lệch bố cục', 'báo lỗi 500', 'không lưu được dữ liệu', 'chồng lên nhau', 'sai font chữ', 'nhấp nháy liên tục', 'không cuộn được']
const contexts = ['trên Chrome', 'trên Safari iOS', 'khi thu nhỏ cửa sổ', 'ở chế độ tối', 'khi mạng yếu', 'sau khi đăng xuất', 'với tài khoản giáo viên', 'trên màn hình 1366px']
const pick = <T,>(a: T[], i: number) => a[i % a.length]

async function main() {
  const email = 'demo@squash.local'
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: 'Demo', passwordHash: await bcrypt.hash('demo1234', 12), locale: 'vi' },
  })
  let project = await prisma.project.findUnique({ where: { key: 'PERF' } })
  if (!project) {
    project = await prisma.project.create({
      data: {
        key: 'PERF',
        name: 'Hiệu năng (10.000 bug)',
        members: { create: { userId: user.id, role: 'OWNER' } },
        statuses: {
          create: [
            { name: 'New', color: '#3b82f6', category: 'OPEN', order: 0, isDefault: true },
            { name: 'In Progress', color: '#eab308', category: 'IN_PROGRESS', order: 1 },
            { name: 'Done', color: '#22c55e', category: 'DONE', order: 2 },
          ],
        },
        fields: {
          create: [
            { key: 'module', label: 'Module', type: 'TEXT', order: 0 },
            { key: 'actual_result', label: 'Actual result', type: 'TEXTAREA', order: 1, showInList: false },
            {
              key: 'priority',
              label: 'Priority',
              type: 'SELECT',
              order: 2,
              options: [
                { value: 'Low', color: '#6b7280' },
                { value: 'High', color: '#f97316' },
              ],
            },
          ],
        },
      },
    })
  }
  const statuses = await prisma.status.findMany({ where: { projectId: project.id }, orderBy: { order: 'asc' } })
  await prisma.issue.deleteMany({ where: { projectId: project.id } })

  const t0 = Date.now()
  for (let start = 0; start < N; start += 1000) {
    const batch = Array.from({ length: Math.min(1000, N - start) }, (_, k) => {
      const i = start + k
      const number = i + 1
      const title = `${pick(subjects, i)} ${pick(problems, i * 7 + 3)} ${pick(contexts, i * 13 + 5)}`
      const values = {
        module: `Module ${(i % 40) + 1}`,
        actual_result: `Bước ${i % 9}: ${pick(problems, i * 3)} — người dùng phản ánh ${pick(contexts, i)}`,
        priority: i % 3 === 0 ? 'High' : 'Low',
      }
      const created = new Date(Date.now() - (N - i) * 60_000)
      return {
        projectId: project!.id,
        number,
        title,
        statusId: statuses[i % statuses.length].id,
        reporterId: user.id,
        values,
        searchText: normalizeVi([`PERF-${number}`, title, values.module, values.actual_result, values.priority].join(' ')),
        createdAt: created,
        updatedAt: created,
      }
    })
    await prisma.issue.createMany({ data: batch })
  }
  await prisma.project.update({ where: { id: project.id }, data: { issueCounter: N } })
  await prisma.$executeRawUnsafe('ANALYZE "Issue"')
  console.log(`seed:perf OK — ${N} bug trong PERF (${Date.now() - t0}ms)`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
