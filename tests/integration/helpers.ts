import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'
import type { Role } from '@/generated/prisma/client'
import { createProject } from '@/lib/services/projects'
import type { BuiltinTemplateId } from '@/lib/templates'

/** Xoá sạch dữ liệu mọi bảng (trừ lịch sử migration). Gọi ở beforeEach. */
export async function resetDb() {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  if (rows.length === 0) return
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`)
}

let seq = 0

export async function makeUser(
  opts: { email?: string; name?: string; password?: string | null; verified?: boolean } = {},
) {
  seq += 1
  const password = opts.password === undefined ? 'password123' : opts.password
  return prisma.user.create({
    data: {
      email: (opts.email ?? `user${seq}-${Date.now()}@test.local`).toLowerCase(),
      name: opts.name ?? `User ${seq}`,
      // cost thấp cho test nhanh; bcrypt.compare vẫn đọc đúng cost từ hash
      passwordHash: password === null ? null : await bcrypt.hash(password, 4),
      emailVerified: opts.verified ? new Date() : null,
    },
  })
}

/** Dự án qua service thật (có template). */
export async function makeProject(
  owner: { id: string },
  opts: { key?: string; name?: string; template?: BuiltinTemplateId; locale?: string } = {},
) {
  seq += 1
  const key = opts.key ?? `P${seq}`
  const p = await createProject(
    owner,
    { name: opts.name ?? `Project ${key}`, key, templateId: opts.template ?? 'blank' },
    opts.locale ?? 'vi',
  )
  return prisma.project.findUniqueOrThrow({ where: { id: p.id } })
}

export async function addMember(project: { id: string }, user: { id: string }, role: Role = 'MEMBER') {
  return prisma.projectMember.create({ data: { projectId: project.id, userId: user.id, role } })
}

export async function addInvite(project: { id: string }, email: string, role: Role = 'MEMBER') {
  return prisma.projectInvite.create({ data: { projectId: project.id, email: email.toLowerCase(), role } })
}
