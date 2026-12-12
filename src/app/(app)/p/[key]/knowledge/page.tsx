import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { PostList } from '@/components/knowledge/post-list'
import { listPosts } from '@/lib/services/posts'
import { loadProjectContext } from '@/lib/services/project-context'
import { postListQuery } from '@/lib/validators/posts'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('knowledge')
  return { title: t('title') }
}

/** D50 — Tri thức dự án. */
export default async function KnowledgePage({ params, searchParams }: PageProps<'/p/[key]/knowledge'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  const sp = await searchParams
  const parsed = postListQuery.safeParse({
    type: sp.type || undefined,
    q: typeof sp.q === 'string' ? sp.q : undefined,
  })
  const query = parsed.success ? parsed.data : {}
  const items = await listPosts(ctx.user, ctx.project.key, query)
  return (
    <PostList
      key={`${query.type ?? ''}`}
      projectKey={ctx.project.key}
      items={items}
      type={query.type}
      q={query.q}
      readOnly={ctx.readOnly}
    />
  )
}
