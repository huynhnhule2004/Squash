// Seed idempotent: user demo + 1 dự án mẫu OVF (template A) có vài bug tiếng Việt.
// Chặn ở production (tài khoản demo có mật khẩu công khai) — trừ khi SEED_ALLOW_PRODUCTION=1.
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client'
import { normalizeVi } from '../src/lib/search/normalize'
import webQa from '../src/lib/templates/web-qa.json'

if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== '1') {
  console.error('Không chạy seed demo ở production (đặt SEED_ALLOW_PRODUCTION=1 nếu thật sự muốn).')
  process.exit(1)
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) })

type T = string | { vi: string; en: string }
const vi = (t: T | undefined) => (t === undefined ? undefined : typeof t === 'string' ? t : t.vi)

async function main() {
  const email = 'demo@squash.local'
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: 'Demo', passwordHash: await bcrypt.hash('demo1234', 12), locale: 'vi' },
  })

  if (!(await prisma.project.findUnique({ where: { key: 'DEMO' } }))) {
    const project = await prisma.project.create({
      data: {
        key: 'DEMO',
        name: 'Dự án mẫu',
        description: 'Dự án demo tạo bởi seed (template Web QA)',
        members: { create: { userId: user.id, role: 'OWNER' } },
        fields: {
          create: webQa.fields.map((f, i) => ({
            key: f.key,
            label: vi(f.label as T)!,
            type: f.type as never,
            required: f.required ?? false,
            rememberValue: f.rememberValue ?? false,
            showInList: f.showInList ?? true,
            helpText: vi(f.helpText as T | undefined) ?? null,
            options: f.options ? f.options.map((o) => ({ value: vi(o.value as T)!, color: o.color })) : undefined,
            order: i,
          })),
        },
        statuses: {
          create: webQa.statuses.map((s, i) => ({ name: s.name, color: s.color, category: s.category as never, isDefault: !!s.isDefault, order: i })),
        },
      },
      include: { statuses: true },
    })
    const st = (name: string) => project.statuses.find((s) => s.name === name)!.id
    const bugs = [
      { title: 'Tràn chữ ở nút Đăng ký', status: 'New', values: { screen: 'Register', steps_to_reproduce: 'B1: mở /register\nB2: thu nhỏ cửa sổ', expected_result: 'Chữ nằm gọn trong nút', actual_result: 'Chữ tràn ra ngoài nút', priority: 'High', type: 'Bug' } },
      { title: 'Trang chủ tải chậm khi mạng yếu', status: 'In Progress', values: { screen: 'Trang chủ', steps_to_reproduce: 'Giả lập 3G, mở trang chủ', expected_result: 'Tải < 3 giây', actual_result: 'Tải 9 giây', priority: 'Medium', type: 'Improvement' } },
      { title: 'Đổi màu nút Đăng nhập', status: 'Fixed', values: { screen: 'Register', steps_to_reproduce: 'Xem nút', expected_result: 'Màu xanh thương hiệu', actual_result: 'Màu xám', priority: 'Low', type: 'CR (Change request)' } },
    ]
    for (const [i, b] of bugs.entries()) {
      const number = i + 1
      const issue = await prisma.issue.create({
        data: {
          projectId: project.id,
          number,
          title: b.title,
          statusId: st(b.status),
          reporterId: user.id,
          values: b.values,
          searchText: normalizeVi([`DEMO-${number}`, b.title, ...Object.values(b.values)].join(' ')),
        },
      })
      await prisma.activity.create({ data: { issueId: issue.id, actorId: user.id, type: 'CREATED', data: {} } })
    }
    await prisma.project.update({ where: { id: project.id }, data: { issueCounter: bugs.length } })
  }
  console.log(`Seed OK: ${user.email} / demo1234 · dự án DEMO`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
