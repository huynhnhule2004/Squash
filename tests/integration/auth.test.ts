import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { acceptPendingInvites } from '@/lib/services/invites'
import { authorizeWithPassword, onGoogleLinked, registerWithPassword } from '@/lib/services/users'
import { registerSchema } from '@/lib/validators/auth'
import { addInvite, makeProject, makeUser, resetDb } from './helpers'

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe('registerWithPassword', () => {
  it('lưu email lowercase + trim (D15) và băm mật khẩu', async () => {
    const input = registerSchema.parse({ name: 'An', email: '  An.Nguyen@Example.COM ', password: 'matkhau123' })
    const user = await registerWithPassword(input)
    expect(user.email).toBe('an.nguyen@example.com')
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(row.passwordHash).toMatch(/^\$2[aby]\$12\$/)
    expect(row.passwordHash).not.toContain('matkhau123')
  })

  it('email trùng (khác hoa thường) → EMAIL_TAKEN', async () => {
    await makeUser({ email: 'dup@example.com' })
    const input = registerSchema.parse({ name: 'B', email: 'DUP@example.com', password: 'matkhau123' })
    await expect(registerWithPassword(input)).rejects.toMatchObject({ code: 'EMAIL_TAKEN' })
  })

  it('D31: đăng ký đúng email được mời → KHÔNG tự join, lời mời chờ Owner duyệt', async () => {
    const owner = await makeUser()
    const project = await makeProject(owner, { key: 'OVF' })
    await addInvite(project, 'invited@example.com', 'MEMBER')
    const user = await registerWithPassword(
      registerSchema.parse({ name: 'C', email: 'Invited@Example.com', password: 'matkhau123' }),
    )
    const m = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: user.id } },
    })
    expect(m).toBeNull()
    const inv = await prisma.projectInvite.findFirstOrThrow({ where: { projectId: project.id } })
    expect(inv.claimedById).toBe(user.id)
  })
})

describe('authorizeWithPassword', () => {
  it('đúng mật khẩu → trả user', async () => {
    const u = await makeUser({ email: 'ok@example.com', password: 'password123' })
    const r = await authorizeWithPassword({ email: 'ok@example.com', password: 'password123' })
    expect(r).toEqual({ id: u.id, email: 'ok@example.com', name: u.name, sessionVersion: 0 })
  })

  it('sai mật khẩu → null', async () => {
    await makeUser({ email: 'ok@example.com', password: 'password123' })
    expect(await authorizeWithPassword({ email: 'ok@example.com', password: 'wrong-pass' })).toBeNull()
  })

  it('email không tồn tại → null (không lộ thông tin)', async () => {
    expect(await authorizeWithPassword({ email: 'nobody@example.com', password: 'password123' })).toBeNull()
  })

  it('user chỉ có Google (passwordHash null) → null', async () => {
    await makeUser({ email: 'google@example.com', password: null })
    expect(await authorizeWithPassword({ email: 'google@example.com', password: 'anything1' })).toBeNull()
  })

  it('AUTH_PASSWORD_ENABLED=false → luôn null (D23)', async () => {
    await makeUser({ email: 'ok@example.com', password: 'password123' })
    process.env.AUTH_PASSWORD_ENABLED = 'false'
    try {
      expect(await authorizeWithPassword({ email: 'ok@example.com', password: 'password123' })).toBeNull()
    } finally {
      delete process.env.AUTH_PASSWORD_ENABLED
    }
  })
})

describe('acceptPendingInvites', () => {
  it('email đã xác minh (Google): invite thành membership, chạy lại không lỗi', async () => {
    const owner = await makeUser()
    const p1 = await makeProject(owner, { key: 'AAA' })
    const p2 = await makeProject(owner, { key: 'BBB' })
    const u = await makeUser({ email: 'm@example.com', verified: true })
    await addInvite(p1, 'm@example.com', 'MEMBER')
    await addInvite(p2, 'm@example.com', 'OWNER')

    expect(await acceptPendingInvites(u.id, 'M@Example.com')).toEqual({ joined: 2, claimed: 0 })
    expect(await acceptPendingInvites(u.id, 'm@example.com')).toEqual({ joined: 0, claimed: 0 })

    const roles = await prisma.projectMember.findMany({
      where: { userId: u.id },
      select: { role: true, project: { select: { key: true } } },
      orderBy: { project: { key: 'asc' } },
    })
    expect(roles).toEqual([
      { role: 'MEMBER', project: { key: 'AAA' } },
      { role: 'OWNER', project: { key: 'BBB' } },
    ])
  })

  it('đã là thành viên rồi vẫn không lỗi, giữ vai trò cũ', async () => {
    const owner = await makeUser({ email: 'o@example.com', verified: true })
    const p = await makeProject(owner, { key: 'CCC' })
    await addInvite(p, 'o@example.com', 'MEMBER')
    expect((await acceptPendingInvites(owner.id, 'o@example.com')).joined).toBe(1)
    const m = await prisma.projectMember.findUniqueOrThrow({
      where: { projectId_userId: { projectId: p.id, userId: owner.id } },
    })
    expect(m.role).toBe('OWNER')
  })

  it('email chưa xác minh: chỉ claim, idempotent', async () => {
    const owner = await makeUser()
    const p = await makeProject(owner, { key: 'DDD' })
    const u = await makeUser({ email: 'pw@example.com' })
    await addInvite(p, 'pw@example.com')
    expect(await acceptPendingInvites(u.id, 'pw@example.com')).toEqual({ joined: 0, claimed: 1 })
    expect(await acceptPendingInvites(u.id, 'pw@example.com')).toEqual({ joined: 0, claimed: 0 })
    expect(await prisma.projectMember.count({ where: { userId: u.id } })).toBe(0)
  })

  it('userId không khớp email → không làm gì (chống gọi sai)', async () => {
    const owner = await makeUser()
    const p = await makeProject(owner, { key: 'EEE' })
    const attacker = await makeUser({ email: 'a@example.com', verified: true })
    await addInvite(p, 'victim@example.com')
    expect(await acceptPendingInvites(attacker.id, 'victim@example.com')).toEqual({ joined: 0, claimed: 0 })
  })
})

describe('D32 onGoogleLinked', () => {
  it('tài khoản mật khẩu chưa xác minh bị gộp Google → mất mật khẩu, sessionVersion tăng', async () => {
    const u = await makeUser({ email: 'victim@gmail.com', password: 'attacker-pass' })
    await onGoogleLinked(u.id)
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } })
    expect(row.passwordHash).toBeNull()
    expect(row.emailVerified).not.toBeNull()
    expect(row.sessionVersion).toBe(1)
    expect(await authorizeWithPassword({ email: 'victim@gmail.com', password: 'attacker-pass' })).toBeNull()
  })

  it('user đã xác minh → không đổi gì', async () => {
    const u = await makeUser({ email: 'g@gmail.com', verified: true })
    await onGoogleLinked(u.id)
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } })
    expect(row.passwordHash).not.toBeNull()
    expect(row.sessionVersion).toBe(0)
  })
})
