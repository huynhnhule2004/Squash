import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { StatusesManager } from '@/components/template/statuses-manager'
import { listStatuses } from '@/lib/services/statuses'
import { loadProjectContext } from '@/lib/services/project-context'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('statuses')
  return { title: t('title') }
}

export default async function StatusesPage({ params }: PageProps<'/p/[key]/settings/statuses'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  if (!ctx.isOwner) notFound()
  const statuses = await listStatuses(ctx.user, ctx.project.key)
  return <StatusesManager projectKey={ctx.project.key} readOnly={ctx.readOnly} statuses={statuses} />
}
