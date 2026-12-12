import 'server-only'
import { randomInt } from 'node:crypto'
import { Prisma } from '@/generated/prisma/client'
import { isSuperadmin, requireSuperadmin, superadminEmails } from '@/lib/admin'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { normalizeVi } from '@/lib/search/normalize'
import type { AdminProjectsQuery, AdminUsersQuery } from '@/lib/validators/admin'
import { hashPassword } from './users'

// D60 — super admin: quản lý TÀI KHOẢN và quyền Owner, không đọc nội dung dự án.
// Muốn hỗ trợ một dự án → "Tham gia dự án" (thành viên MEMBER, ghi nhật ký) rồi xem như thành viên bình thường.

type Admin = { id: string; email: string }
const PAGE = 50

async function audit(
  tx: Prisma.TransactionClient,
  actorId: string,
  action: 'USER_DISABLED' | 'USER_ENABLED' | 'PASSWORD_RESET' | 'OWNER_ASSIGNED' | 'ADMIN_JOINED',
  extra: { targetUserId?: string; projectId?: string; data?: Record<string, unknown> } = {},
) {
  await tx.adminAudit.create({
    data: {
      actorId,
      action,
      targetUserId: extra.targetUserId,
      projectId: extra.projectId,
      data: extra.data ? (extra.data as Prisma.InputJsonValue) : undefined,
    },
  })
}

// ─── Người dùng ──────────────────────────────────────────────────────────────

export async function listUsers(actor: Admin, q: AdminUsersQuery) {
  requireSuperadmin(actor)
  const where: Prisma.UserWhereInput = {}
  if (q.status === 'active') where.disabledAt = null
  if (q.status === 'disabled') where.disabledAt = { not: null }
  if (q.q) {
    // tìm theo email hoặc tên (tên có dấu / không dấu: lọc thêm ở JS cho trang hiện tại là đủ với số user nhỏ)
    where.OR = [{ email: { contains: q.q.toLowerCase() } }, { name: { contains: q.q, mode: 'insensitive' } }]
  }
  let [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * PAGE,
      take: PAGE,
      select: {
        id: true,
        email: true,
        name: true,
        image: true,
        createdAt: true,
        lastLoginAt: true,
        disabledAt: true,
        mustChangePassword: true,
        passwordHash: true,
        accounts: { select: { provider: true } },
        _count: { select: { memberships: true } },
      },
    }),
  ])
  // Tên không dấu: "nhu" tìm ra "Như" — nếu truy vấn DB không ra gì thì quét toàn bộ (vài nghìn user vẫn nhanh)
  if (q.q && total === 0) {
    const n = normalizeVi(q.q)
    const all = await prisma.user.findMany({
      where: q.status === 'all' ? {} : q.status === 'active' ? { disabledAt: null } : { disabledAt: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true },
    })
    const ids = all.filter((u) => normalizeVi(u.name).includes(n)).map((u) => u.id)
    total = ids.length
    rows = ids.length
      ? await prisma.user.findMany({
          where: { id: { in: ids.slice((q.page - 1) * PAGE, q.page * PAGE) } },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            email: true,
            name: true,
            image: true,
            createdAt: true,
            lastLoginAt: true,
            disabledAt: true,
            mustChangePassword: true,
            passwordHash: true,
            accounts: { select: { provider: true } },
            _count: { select: { memberships: true } },
          },
        })
      : []
  }
  const admins = superadminEmails()
  return {
    total,
    page: q.page,
    pageSize: PAGE,
    items: rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      image: u.image,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      disabled: !!u.disabledAt,
      mustChangePassword: u.mustChangePassword,
      hasPassword: !!u.passwordHash,
      providers: [...new Set(u.accounts.map((a) => a.provider))],
      projectCount: u._count.memberships,
      isSuperadmin: admins.has(u.email),
      isSelf: u.id === actor.id,
    })),
  }
}

async function targetUser(id: string) {
  const u = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, disabledAt: true, passwordHash: true } })
  if (!u) throw AppError.notFound()
  return u
}

/** Khoá: đăng xuất ngay (tăng sessionVersion), không đăng nhập / không tự vào dự án được nữa. */
export async function disableUser(actor: Admin, userId: string) {
  requireSuperadmin(actor)
  const u = await targetUser(userId)
  if (u.id === actor.id) throw new AppError('CONFLICT', 'errors.adminSelf')
  // Khoá super admin khác không có tác dụng lâu dài nếu email còn trong env → chặn để tránh hiểu nhầm
  if (isSuperadmin(u)) throw new AppError('CONFLICT', 'errors.adminTargetIsAdmin')
  if (u.disabledAt) return
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: u.id }, data: { disabledAt: new Date(), sessionVersion: { increment: 1 } } })
    await audit(tx, actor.id, 'USER_DISABLED', { targetUserId: u.id })
  })
}

export async function enableUser(actor: Admin, userId: string) {
  requireSuperadmin(actor)
  const u = await targetUser(userId)
  if (!u.disabledAt) return
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: u.id }, data: { disabledAt: null } })
    await audit(tx, actor.id, 'USER_ENABLED', { targetUserId: u.id })
  })
}

/** Mật khẩu tạm 12 ký tự dễ đọc (bỏ ký tự dễ nhầm 0/O, 1/l/I). */
export function tempPassword(len = 12) {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < len; i++) s += chars[randomInt(chars.length)]
  return s
}

/**
 * Đặt lại mật khẩu: tạo mật khẩu tạm (trả về MỘT lần để admin gửi cho người dùng), đăng xuất mọi phiên,
 * buộc đổi mật khẩu ở lần đăng nhập sau. Tài khoản chỉ có Google cũng đặt được (thêm cách đăng nhập mật khẩu).
 */
export async function resetPassword(actor: Admin, userId: string) {
  requireSuperadmin(actor)
  const u = await targetUser(userId)
  if (u.id === actor.id) throw new AppError('CONFLICT', 'errors.adminSelf')
  const password = tempPassword()
  const passwordHash = await hashPassword(password)
  await prisma.$transaction(async (tx) => {
    // emailVerified: giữ nguyên — đặt mật khẩu không xác minh email
    await tx.user.update({ where: { id: u.id }, data: { passwordHash, mustChangePassword: true, sessionVersion: { increment: 1 } } })
    await audit(tx, actor.id, 'PASSWORD_RESET', { targetUserId: u.id })
  })
  return { password }
}

// ─── Dự án ───────────────────────────────────────────────────────────────────

/** Danh sách dự án + Owner + số thành viên / bug. Không trả nội dung bug. */
export async function listProjects(actor: Admin, q: AdminProjectsQuery) {
  requireSuperadmin(actor)
  const where: Prisma.ProjectWhereInput = {}
  if (q.q) where.OR = [{ key: { contains: q.q.toUpperCase() } }, { name: { contains: q.q, mode: 'insensitive' } }]
  if (q.noOwner) where.members = { none: { role: 'OWNER', user: { disabledAt: null } } }
  const [total, rows] = await Promise.all([
    prisma.project.count({ where }),
    prisma.project.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * PAGE,
      take: PAGE,
      select: {
        id: true,
        key: true,
        name: true,
        archivedAt: true,
        createdAt: true,
        members: { where: { role: 'OWNER' }, select: { user: { select: { id: true, name: true, email: true, disabledAt: true } } } },
        _count: { select: { members: true, issues: { where: { deletedAt: null } } } },
      },
    }),
  ])
  const memberOf = new Set(
    (await prisma.projectMember.findMany({ where: { userId: actor.id, projectId: { in: rows.map((r) => r.id) } }, select: { projectId: true } })).map(
      (m) => m.projectId,
    ),
  )
  return {
    total,
    page: q.page,
    pageSize: PAGE,
    items: rows.map((p) => {
      const owners = p.members.map((m) => ({ id: m.user.id, name: m.user.name, email: m.user.email, disabled: !!m.user.disabledAt }))
      return {
        id: p.id,
        key: p.key,
        name: p.name,
        archived: !!p.archivedAt,
        createdAt: p.createdAt,
        owners,
        /** Không còn Owner nào đang hoạt động (Owner nghỉ việc / bị khoá) */
        noActiveOwner: !owners.some((o) => !o.disabled),
        memberCount: p._count.members,
        issueCount: p._count.issues,
        isMember: memberOf.has(p.id),
      }
    }),
  }
}

async function targetProject(key: string) {
  const p = await prisma.project.findUnique({ where: { key: key.toUpperCase() }, select: { id: true, key: true } })
  if (!p) throw AppError.notFound()
  return p
}

/** Chỉ định Owner (người đã có tài khoản, đang hoạt động). Đã là thành viên → nâng lên OWNER. */
export async function assignOwner(actor: Admin, projectKey: string, email: string) {
  requireSuperadmin(actor)
  const p = await targetProject(projectKey)
  const u = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true, disabledAt: true } })
  if (!u) throw AppError.validation({ email: { key: 'errors.adminUserNotFound' } })
  if (u.disabledAt) throw AppError.validation({ email: { key: 'errors.adminUserDisabled' } })
  await prisma.$transaction(async (tx) => {
    await tx.projectMember.upsert({
      where: { projectId_userId: { projectId: p.id, userId: u.id } },
      create: { projectId: p.id, userId: u.id, role: 'OWNER' },
      update: { role: 'OWNER' },
    })
    await audit(tx, actor.id, 'OWNER_ASSIGNED', { targetUserId: u.id, projectId: p.id, data: { projectKey: p.key } })
  })
}

/** Super admin tự vào dự án (MEMBER) để hỗ trợ — ghi nhật ký. Owner dự án thấy admin trong danh sách thành viên. */
export async function joinProject(actor: Admin, projectKey: string) {
  requireSuperadmin(actor)
  const p = await targetProject(projectKey)
  const existing = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: p.id, userId: actor.id } } })
  if (existing) return { key: p.key }
  await prisma.$transaction(async (tx) => {
    await tx.projectMember.create({ data: { projectId: p.id, userId: actor.id, role: 'MEMBER' } })
    await audit(tx, actor.id, 'ADMIN_JOINED', { projectId: p.id, data: { projectKey: p.key } })
  })
  return { key: p.key }
}

// ─── Nhật ký ─────────────────────────────────────────────────────────────────

export async function listAudit(actor: Admin, page = 1) {
  requireSuperadmin(actor)
  const [total, rows] = await Promise.all([
    prisma.adminAudit.count(),
    prisma.adminAudit.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: {
        id: true,
        action: true,
        createdAt: true,
        data: true,
        projectId: true,
        actor: { select: { name: true, email: true } },
        targetUser: { select: { name: true, email: true } },
      },
    }),
  ])
  return {
    total,
    page,
    pageSize: PAGE,
    items: rows.map((r) => {
      const d = (r.data ?? {}) as Record<string, unknown>
      return {
        id: r.id,
        action: r.action,
        createdAt: r.createdAt,
        actor: r.actor,
        target: r.targetUser,
        projectKey: typeof d.projectKey === 'string' ? d.projectKey : null,
      }
    }),
  }
}
