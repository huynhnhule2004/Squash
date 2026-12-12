import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import {
  assignOwner,
  disableUser,
  enableUser,
  joinProject,
  listAudit,
  listProjects,
  listUsers,
  resetPassword,
  tempPassword,
} from '@/lib/services/admin'
import { acceptPendingInvites } from '@/lib/services/invites'
import { authorizeWithPassword, changeOwnPassword, isEmailDisabled } from '@/lib/services/users'
import { addInvite, addMember, makeProject, makeUser, resetDb } from './helpers'

// D60 — super admin: quản lý tài khoản + quyền Owner; không phải super admin → 404.

const ENV = process.env.SUPERADMIN_EMAILS
beforeEach(async () => {
  await resetDb()
  process.env.SUPERADMIN_EMAILS = ' Admin@Squash.local , admin2@squash.local '
})
afterEach(() => {
  process.env.SUPERADMIN_EMAILS = ENV
})
afterAll(() => prisma.$disconnect())

const admin = () => makeUser({ email: 'admin@squash.local', name: 'Quản trị' })

describe('phân quyền super admin', () => {
  it('nhiều super admin từ env (không phân biệt hoa thường); người khác → 404 ở mọi thao tác', async () => {
    const a1 = await admin()
    const a2 = await makeUser({ email: 'admin2@squash.local' })
    const u = await makeUser()
    const p = await makeProject(u, { key: 'OVF' })
    expect((await listUsers(a1, { status: 'all', page: 1 })).total).toBe(3)
    expect((await listUsers(a2, { status: 'all', page: 1 })).total).toBe(3)
    for (const call of [
      () => listUsers(u, { status: 'all', page: 1 }),
      () => listProjects(u, { page: 1 }),
      () => listAudit(u),
      () => disableUser(u, a1.id),
      () => resetPassword(u, a1.id),
      () => assignOwner(u, p.key, u.email),
      () => joinProject(u, p.key),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'NOT_FOUND' })
    }
  })

  it('env trống → không ai là super admin', async () => {
    process.env.SUPERADMIN_EMAILS = ''
    const a = await admin()
    await expect(listUsers(a, { status: 'all', page: 1 })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('khoá / mở khoá tài khoản', () => {
  it('khoá → đăng xuất (sessionVersion tăng), không đăng nhập mật khẩu / Google, không tự vào dự án; mở khoá → đăng nhập lại được', async () => {
    const a = await admin()
    const u = await makeUser({ email: 'nv@cty.vn', password: 'matkhau123', verified: true })
    const owner = await makeUser()
    const p = await makeProject(owner, { key: 'OVF' })
    await addInvite(p, 'nv@cty.vn')
    const before = u.sessionVersion

    await disableUser(a, u.id)
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } })
    expect(row.disabledAt).not.toBeNull()
    expect(row.sessionVersion).toBe(before + 1)
    expect(await authorizeWithPassword({ email: 'nv@cty.vn', password: 'matkhau123' })).toBeNull()
    expect(await isEmailDisabled('NV@cty.vn')).toBe(true)
    expect((await acceptPendingInvites(u.id, u.email)).joined).toBe(0)

    await enableUser(a, u.id)
    expect(await authorizeWithPassword({ email: 'nv@cty.vn', password: 'matkhau123' })).not.toBeNull()
    expect((await listUsers(a, { status: 'disabled', page: 1 })).total).toBe(0)
    const log = await listAudit(a)
    expect(log.items.map((i) => i.action)).toEqual(['USER_ENABLED', 'USER_DISABLED'])
    expect(log.items[0].target?.email).toBe('nv@cty.vn')
  })

  it('không tự khoá mình, không khoá super admin khác', async () => {
    const a = await admin()
    const a2 = await makeUser({ email: 'admin2@squash.local' })
    await expect(disableUser(a, a.id)).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(disableUser(a, a2.id)).rejects.toMatchObject({ code: 'CONFLICT' })
  })
})

describe('đặt lại mật khẩu', () => {
  it('mật khẩu tạm đăng nhập được, buộc đổi; đổi xong cờ tắt, mật khẩu tạm hết dùng', async () => {
    const a = await admin()
    const u = await makeUser({ email: 'quen@cty.vn', password: 'cu-12345678' })
    const { password } = await resetPassword(a, u.id)
    expect(password).toMatch(/^[A-Za-z2-9]{12}$/)
    expect(await authorizeWithPassword({ email: 'quen@cty.vn', password: 'cu-12345678' })).toBeNull()
    expect(await authorizeWithPassword({ email: 'quen@cty.vn', password })).not.toBeNull()
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).mustChangePassword).toBe(true)

    await expect(changeOwnPassword(u.id, { current: 'sai', next: 'moi-12345678' })).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(changeOwnPassword(u.id, { current: password, next: password })).rejects.toMatchObject({ code: 'VALIDATION' })
    await changeOwnPassword(u.id, { current: password, next: 'moi-12345678' })
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } })
    expect(row.mustChangePassword).toBe(false)
    expect(await authorizeWithPassword({ email: 'quen@cty.vn', password })).toBeNull()
    expect(await authorizeWithPassword({ email: 'quen@cty.vn', password: 'moi-12345678' })).not.toBeNull()
  })

  it('mật khẩu tạm ngẫu nhiên, không có ký tự dễ nhầm', () => {
    const set = new Set(Array.from({ length: 50 }, () => tempPassword()))
    expect(set.size).toBe(50)
    for (const p of set) expect(p).not.toMatch(/[01OlI]/)
  })
})

describe('dự án', () => {
  it('lọc dự án không còn Owner hoạt động; chỉ định Owner (nâng thành viên / thêm mới); email lạ / bị khoá → lỗi', async () => {
    const a = await admin()
    const oldOwner = await makeUser({ name: 'Owner cũ' })
    const member = await makeUser({ email: 'mem@cty.vn' })
    const outsider = await makeUser({ email: 'out@cty.vn' })
    const p = await makeProject(oldOwner, { key: 'OVF' })
    await makeProject(outsider, { key: 'OK' })
    await addMember(p, member)
    await disableUser(a, oldOwner.id)

    const orphan = await listProjects(a, { noOwner: '1', page: 1 })
    expect(orphan.items.map((x) => x.key)).toEqual(['OVF'])
    expect(orphan.items[0].noActiveOwner).toBe(true)

    await assignOwner(a, 'ovf', 'MEM@cty.vn')
    expect((await prisma.projectMember.findUniqueOrThrow({ where: { projectId_userId: { projectId: p.id, userId: member.id } } })).role).toBe('OWNER')
    expect((await listProjects(a, { noOwner: '1', page: 1 })).total).toBe(0)

    await expect(assignOwner(a, 'OVF', 'khongco@cty.vn')).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(assignOwner(a, 'OVF', oldOwner.email)).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(assignOwner(a, 'NOPE', member.email)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('danh sách dự án không chứa nội dung bug; tham gia dự án = MEMBER + nhật ký, gọi lại không trùng', async () => {
    const a = await admin()
    const o = await makeUser()
    const p = await makeProject(o, { key: 'OVF' })
    const list = await listProjects(a, { page: 1 })
    expect(Object.keys(list.items[0]).sort()).toEqual(['archived', 'createdAt', 'id', 'isMember', 'issueCount', 'key', 'memberCount', 'name', 'noActiveOwner', 'owners'].sort())
    await joinProject(a, 'OVF')
    await joinProject(a, 'OVF')
    expect((await prisma.projectMember.findUniqueOrThrow({ where: { projectId_userId: { projectId: p.id, userId: a.id } } })).role).toBe('MEMBER')
    expect((await listAudit(a)).items.filter((i) => i.action === 'ADMIN_JOINED')).toHaveLength(1)
    expect((await listProjects(a, { page: 1 })).items[0].isMember).toBe(true)
  })
})

describe('tìm người dùng', () => {
  it('tìm theo email và tên không dấu', async () => {
    const a = await admin()
    await makeUser({ name: 'Huỳnh Như', email: 'nhu@cty.vn' })
    await makeUser({ name: 'Trần An', email: 'an@cty.vn' })
    expect((await listUsers(a, { q: 'AN@cty', status: 'all', page: 1 })).items.map((u) => u.email)).toEqual(['an@cty.vn'])
    expect((await listUsers(a, { q: 'huynh nhu', status: 'all', page: 1 })).items.map((u) => u.email)).toEqual(['nhu@cty.vn'])
    const me = (await listUsers(a, { q: 'admin@', status: 'all', page: 1 })).items[0]
    expect(me).toMatchObject({ isSelf: true, isSuperadmin: true })
  })
})
