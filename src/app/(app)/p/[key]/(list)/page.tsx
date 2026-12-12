import type { Metadata } from 'next'
import { IssueList } from '@/components/issues/issue-list'
import { PinnedPosts } from '@/components/knowledge/pinned-posts'
import { listIssues } from '@/lib/services/issue-list'
import { pinnedPosts } from '@/lib/services/posts'
import { loadProjectContext } from '@/lib/services/project-context'
import { listIssuesQuery, searchParamsToObject } from '@/lib/validators/list'

export async function generateMetadata({ params }: PageProps<'/p/[key]'>): Promise<Metadata> {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  return { title: ctx.project.name }
}

// Danh sách bug (SPEC §4.5, §5): bộ lọc trên URL → server tải trang đầu theo searchParams
// (copy URL sang tab khác ra cùng kết quả).
export default async function ProjectPage({ params, searchParams }: PageProps<'/p/[key]'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  const raw = searchParamsToObject(await searchParams)
  const parsed = listIssuesQuery.safeParse(raw)
  const query = parsed.success ? parsed.data : {}
  const [data, pinned] = await Promise.all([listIssues(ctx.user, ctx.project.key, query), pinnedPosts(ctx.user, ctx.project.key)])
  return (
    <>
      <PinnedPosts projectKey={ctx.project.key} posts={pinned} />
      <IssueList
        projectKey={ctx.project.key}
        projectName={ctx.project.name}
        isOwner={ctx.isOwner}
        readOnly={ctx.readOnly}
        currentUserId={ctx.user.id}
        query={query}
        data={{
          ...data,
          fields: data.fields.map((f) => ({ ...f, archivedAt: f.archivedAt ? new Date(f.archivedAt).toISOString() : null })),
          items: data.items.map((i) => ({ ...i, createdAt: i.createdAt.toISOString(), updatedAt: i.updatedAt.toISOString() })),
        }}
      />
    </>
  )
}
