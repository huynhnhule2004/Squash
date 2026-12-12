import type { Metadata } from 'next'
import { PostDetail } from '@/components/knowledge/post-detail'
import { loadPost } from './load'

export async function generateMetadata({ params }: PageProps<'/p/[key]/knowledge/[id]'>): Promise<Metadata> {
  const { key, id } = await params
  const { post } = await loadPost(key, id)
  return { title: post.title }
}

export default async function PostPage({ params }: PageProps<'/p/[key]/knowledge/[id]'>) {
  const { key, id } = await params
  const { ctx, post } = await loadPost(key, id)
  return (
    <PostDetail
      projectKey={ctx.project.key}
      currentUserId={ctx.user.id}
      isOwner={ctx.isOwner}
      readOnly={ctx.readOnly}
      post={{
        ...post,
        pinnedAt: post.pinnedAt?.toISOString() ?? null,
        createdAt: post.createdAt.toISOString(),
        updatedAt: post.updatedAt.toISOString(),
        comments: post.comments.map((c) => ({
          ...c,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        })),
      }}
    />
  )
}
