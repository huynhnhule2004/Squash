import 'server-only'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import type { LoginInput, RegisterInput } from '@/lib/validators/auth'
import { acceptPendingInvites } from './invites'

const BCRYPT_ROUNDS = 12

export type SessionUser = { id: string; email: string; name: string; sessionVersion: number }

export function passwordAuthEnabled() {
  return process.env.AUTH_PASSWORD_ENABLED !== 'false'
}

/** Đăng ký bằng mật khẩu (SPEC §4.1). Input đã qua registerSchema (email lowercase — D15). */
export async function registerWithPassword(input: RegisterInput): Promise<SessionUser> {
  if (!passwordAuthEnabled()) throw AppError.notFound()
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS)
  try {
    const user = await prisma.user.create({
      data: { name: input.name, email: input.email, passwordHash },
      select: { id: true, email: true, name: true, sessionVersion: true },
    })
    // D31: email chưa xác minh → lời mời chuyển sang "chờ Owner duyệt", không tự join
    await acceptPendingInvites(user.id, user.email)
    return user
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('EMAIL_TAKEN', 'errors.emailTaken')
    throw e
  }
}

/**
 * Kiểm tra email + mật khẩu cho provider Credentials.
 * Sai email, sai mật khẩu, hay user chỉ có Google đều trả null (không lộ email tồn tại).
 */
export async function authorizeWithPassword(input: LoginInput): Promise<SessionUser | null> {
  if (!passwordAuthEnabled()) return null
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, email: true, name: true, passwordHash: true, sessionVersion: true },
  })
  // Luôn chạy bcrypt (kể cả khi không có user) để thời gian phản hồi không lộ email tồn tại.
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? (await dummyHash()))
  if (!ok || !user?.passwordHash) return null
  return { id: user.id, email: user.email, name: user.name, sessionVersion: user.sessionVersion }
}

/**
 * Gọi khi một tài khoản Google được gắn vào User (event linkAccount — chạy trước event signIn).
 * - Đánh dấu email đã xác minh (Google đã xác minh — callback signIn chỉ nhận email_verified).
 * - D32: User trước đó là tài khoản mật khẩu CHƯA xác minh → xoá mật khẩu + tăng sessionVersion
 *   (người đăng ký trước bằng email của người khác mất quyền truy cập, mọi JWT cũ hết hiệu lực).
 */
export async function onGoogleLinked(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { emailVerified: true, passwordHash: true } })
  if (!u || u.emailVerified) return
  await prisma.user.update({
    where: { id: userId },
    data: {
      emailVerified: new Date(),
      ...(u.passwordHash ? { passwordHash: null, sessionVersion: { increment: 1 } } : {}),
    },
  })
}

export async function getUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true, image: true, locale: true, sessionVersion: true },
  })
}

export async function getSessionVersion(id: string): Promise<number | null> {
  const u = await prisma.user.findUnique({ where: { id }, select: { sessionVersion: true } })
  return u?.sessionVersion ?? null
}

export async function getStoredLocale(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { locale: true } })
  return u?.locale ?? null
}

export async function saveLocale(userId: string, locale: string): Promise<void> {
  await prisma.user.updateMany({ where: { id: userId }, data: { locale } })
}

let dummy: Promise<string> | undefined
function dummyHash() {
  dummy ??= bcrypt.hash('squash-timing-equalizer', BCRYPT_ROUNDS)
  return dummy
}

function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'code' in e && (e as { code: unknown }).code === 'P2002'
}
