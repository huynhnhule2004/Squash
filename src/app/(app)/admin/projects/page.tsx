import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { AdminProjects } from '@/components/admin/admin-projects'
import { listProjects } from '@/lib/services/admin'
import { requireUser } from '@/lib/session'
import { adminProjectsQuery } from '@/lib/validators/admin'
import { searchParamsToObject } from '@/lib/validators/list'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin')
  return { title: t('projectsTab') }
}

export default async function AdminProjectsPage({ searchParams }: PageProps<'/admin/projects'>) {
  const user = await requireUser()
  const parsed = adminProjectsQuery.safeParse(searchParamsToObject(await searchParams))
  const q = parsed.success ? parsed.data : adminProjectsQuery.parse({})
  const data = await listProjects(user, q)
  return <AdminProjects query={q} data={{ ...data, items: data.items.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })) }} />
}
