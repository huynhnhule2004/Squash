import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PostForm } from '@/components/knowledge/post-form'
import { loadPost } from '../load'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('knowledge')
  return { title: t('editTitle') }
}

export default async function EditPostPage({ params }: PageProps<'/p/[key]/knowledge/[id]/edit'>) {
  const { key, id } = await params
  const { ctx, post } = await loadPost(key, id)
  if (!post.can.edit || ctx.readOnly) notFound()
  const t = await getTranslations('knowledge')
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <div>
        <p className="font-mono text-xs text-muted-foreground">{ctx.project.key}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{t('editTitle')}</h1>
      </div>
      <PostForm
        projectKey={ctx.project.key}
        initial={{
          id: post.id,
          type: post.type,
          title: post.title,
          body: post.body,
          images: post.images,
        }}
      />
    </div>
  )
}
