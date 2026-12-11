import 'server-only'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { isAppError } from '@/lib/errors'
import { requireMember } from '@/lib/permissions'
import { requireUser } from '@/lib/session'

/**
 * Dùng trong Server Component dưới /p/[key]: user hiện tại + quyền với dự án.
 * Không phải thành viên → notFound() (404 — SPEC §4.2). Cache theo request.
 */
export const loadProjectContext = cache(async (key: string) => {
  const user = await requireUser()
  try {
    const access = await requireMember(user, key)
    return { user, ...access, isOwner: access.role === 'OWNER', readOnly: !!access.project.archivedAt }
  } catch (e) {
    if (isAppError(e) && e.code === 'NOT_FOUND') notFound()
    throw e
  }
})
