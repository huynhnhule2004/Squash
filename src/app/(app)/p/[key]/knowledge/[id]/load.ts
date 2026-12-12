import 'server-only'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { isAppError } from '@/lib/errors'
import { getPost } from '@/lib/services/posts'
import { loadProjectContext } from '@/lib/services/project-context'

/** Bài + ngữ cảnh dự án; bài không tồn tại / đã xoá → 404. Cache theo request. */
export const loadPost = cache(async (key: string, id: string) => {
  const ctx = await loadProjectContext(key)
  try {
    const post = await getPost(ctx.user, ctx.project.key, id)
    return { ctx, post }
  } catch (e) {
    if (isAppError(e) && e.code === 'NOT_FOUND') notFound()
    throw e
  }
})
