import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PostForm } from '@/components/knowledge/post-form'
import { loadProjectContext } from '@/lib/services/project-context'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('knowledge')
  return { title: t('newTitle') }
}

export default async function NewPostPage({ params }: PageProps<'/p/[key]/knowledge/new'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  if (ctx.readOnly) notFound()
  const t = await getTranslations('knowledge')
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <div>
        <p className="font-mono text-xs text-muted-foreground">{ctx.project.key}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{t('newTitle')}</h1>
      </div>
      <PostForm projectKey={ctx.project.key} />
    </div>
  )
}
