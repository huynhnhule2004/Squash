import 'server-only'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import type { MemberLike } from '@/lib/fields/types'
import { requireMember, requireOwner, type Actor } from '@/lib/permissions'
import type { InviteMemberInput } from '@/lib/validators/projects'

/** Danh sách thành viên + lời mời đang chờ + lời mời chờ duyệt (D31). Member xem được, Owner quản lý. */
export async function listMembers(actor: Actor, key: string) {
  const { project, role } = await requireMember(actor, key)
  const [members, invites] = await Promise.all([
    prisma.projectMember.findMany({
      where: { projectId: project.id },
      select: { role: true, joinedAt: true, user: { select: { id: true, name: true, email: true, image: true } } },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    }),
    prisma.projectInvite.findMany({
      where: { projectId: project.id },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
        claimedAt: true,
        claimedBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ])
  return {
    role,
    members: members.map((m) => ({ ...m.user, role: m.role, joinedAt: m.joinedAt })),
    pendingInvites: invites.filter((i) => !i.claimedBy),
    awaitingApproval: invites.filter((i) => !!i.claimedBy),
  }
}

/** Thành viên tối giản cho dropdown người được giao / trường USER. */
export async function listMemberOptions(projectId: string) {
  const rows = await prisma.projectMember.findMany({
    where: { projectId },
    select: { user: { select: { id: true, name: true, email: true, image: true } } },
    orderBy: { user: { name: 'asc' } },
  })
  return rows.map((r) => r.user)
}

/**
 * D42: người còn được chọn ở trường USER tuỳ biến của bug nhưng đã rời dự án. Giữ nguyên giá trị (không xoá),
 * chỉ để hiển thị "Tên (đã rời dự án)" — không đưa vào dropdown chọn người, không qua được validate USER.
 */
export async function listFormerMembers(projectId: string): Promise<MemberLike[]> {
  const rows = await prisma.$queryRaw<{ id: string; name: string; email: string; image: string | null }[]>`
    SELECT DISTINCT u.id, u.name, u.email, u.image
    FROM "Issue" i
    JOIN "TemplateField" f ON f."projectId" = i."projectId" AND f.type = 'USER'
    JOIN "User" u ON u.id = i."values" ->> f.key
    WHERE i."projectId" = ${projectId} AND i."deletedAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "ProjectMember" m WHERE m."projectId" = ${projectId} AND m."userId" = u.id)
    ORDER BY u.name`
  return rows.map((r) => ({ ...r, former: true }))
}

/** Thành viên hiện tại + người đã rời còn được nhắc ở trường USER (D42) — dùng để HIỂN THỊ / lọc, không để chọn. */
export async function listPeople(projectId: string): Promise<MemberLike[]> {
  const [members, former] = await Promise.all([listMemberOptions(projectId), listFormerMembers(projectId)])
  return [...members, ...former]
}

/**
 * Mời theo email (SPEC §4.2): có tài khoản → thêm ngay; chưa có → tạo invite "Đang chờ".
 */
export async function inviteMember(actor: Actor, key: string, input: InviteMemberInput) {
  const { project } = await requireOwner(actor, key, { write: true })
  const user = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true, emailVerified: true } })
  if (user && !user.emailVerified) {
    // D31: tài khoản mật khẩu chưa xác minh email → không vào thẳng, chờ Owner duyệt (cùng luồng "Chờ xác nhận").
    // Trả "invited" giống email chưa có tài khoản để không lộ email nào đã đăng ký.
    const existing = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: user.id } },
    })
    if (existing) throw new AppError('ALREADY_MEMBER', 'errors.alreadyMember', undefined, { email: { key: 'errors.alreadyMember' } })
    await prisma.projectInvite.upsert({
      where: { projectId_email: { projectId: project.id, email: input.email } },
      update: { role: input.role, claimedById: user.id, claimedAt: new Date() },
      create: { projectId: project.id, email: input.email, role: input.role, invitedById: actor.id, claimedById: user.id, claimedAt: new Date() },
    })
    return { status: 'invited' as const }
  }
  if (user) {
    const existing = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: user.id } },
    })
    if (existing) throw new AppError('ALREADY_MEMBER', 'errors.alreadyMember', undefined, { email: { key: 'errors.alreadyMember' } })
    await prisma.$transaction([
      prisma.projectMember.create({ data: { projectId: project.id, userId: user.id, role: input.role } }),
      prisma.projectInvite.deleteMany({ where: { projectId: project.id, email: input.email } }),
    ])
    return { status: 'added' as const }
  }
  await prisma.projectInvite.upsert({
    where: { projectId_email: { projectId: project.id, email: input.email } },
    update: { role: input.role },
    create: { projectId: project.id, email: input.email, role: input.role, invitedById: actor.id },
  })
  return { status: 'invited' as const }
}

export async function cancelInvite(actor: Actor, key: string, inviteId: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  const r = await prisma.projectInvite.deleteMany({ where: { id: inviteId, projectId: project.id } })
  if (r.count === 0) throw AppError.notFound()
}

/** D31: Owner duyệt user mật khẩu đã đăng ký đúng email được mời. */
export async function approveInvite(actor: Actor, key: string, inviteId: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  return prisma.$transaction(async (tx) => {
    const invite = await tx.projectInvite.findFirst({ where: { id: inviteId, projectId: project.id } })
    if (!invite?.claimedById) throw AppError.notFound()
    await tx.projectMember.upsert({
      where: { projectId_userId: { projectId: project.id, userId: invite.claimedById } },
      update: {},
      create: { projectId: project.id, userId: invite.claimedById, role: invite.role },
    })
    await tx.projectInvite.delete({ where: { id: invite.id } })
    return { userId: invite.claimedById }
  })
}

/** D31: từ chối — xoá lời mời (người kia không vào được dự án). */
export async function rejectInvite(actor: Actor, key: string, inviteId: string) {
  return cancelInvite(actor, key, inviteId)
}

/** Đổi vai trò; dự án luôn còn ít nhất 1 owner (SPEC §4.2). */
export async function updateMemberRole(actor: Actor, key: string, userId: string, role: 'OWNER' | 'MEMBER') {
  const { project } = await requireOwner(actor, key, { write: true })
  return prisma.$transaction(async (tx) => {
    const m = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId } } })
    if (!m) throw AppError.notFound()
    if (m.role === 'OWNER' && role !== 'OWNER') {
      const owners = await tx.projectMember.count({ where: { projectId: project.id, role: 'OWNER' } })
      if (owners <= 1) throw new AppError('LAST_OWNER', 'errors.lastOwner')
    }
    return tx.projectMember.update({
      where: { projectId_userId: { projectId: project.id, userId } },
      data: { role },
      select: { userId: true, role: true },
    })
  })
}

/**
 * Xoá thành viên. Không xoá owner cuối cùng. D11: bug đang giao cho người đó → assigneeId = null,
 * ghi Activity ASSIGNED (actor = owner thực hiện).
 */
export async function removeMember(actor: Actor, key: string, userId: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  await prisma.$transaction(async (tx) => {
    const m = await tx.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId } },
      select: { role: true, user: { select: { name: true } } },
    })
    if (!m) throw AppError.notFound()
    if (m.role === 'OWNER') {
      const owners = await tx.projectMember.count({ where: { projectId: project.id, role: 'OWNER' } })
      if (owners <= 1) throw new AppError('LAST_OWNER', 'errors.lastOwner')
    }
    const assigned = await tx.issue.findMany({
      where: { projectId: project.id, assigneeId: userId },
      select: { id: true },
    })
    if (assigned.length) {
      await tx.issue.updateMany({ where: { id: { in: assigned.map((i) => i.id) } }, data: { assigneeId: null } })
      await tx.activity.createMany({
        data: assigned.map((i) => ({
          issueId: i.id,
          actorId: actor.id,
          type: 'ASSIGNED',
          data: { from: m.user.name, to: null, fromId: userId, toId: null },
        })),
      })
    }
    await tx.projectMember.delete({ where: { projectId_userId: { projectId: project.id, userId } } })
  })
}
