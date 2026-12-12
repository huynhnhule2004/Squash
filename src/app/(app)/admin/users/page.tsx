import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { AdminUsers } from '@/components/admin/admin-users'
import { listUsers } from '@/lib/services/admin'
import { requireUser } from '@/lib/session'
import { adminUsersQuery } from '@/lib/validators/admin'
import { searchParamsToObject } from '@/lib/validators/list'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin')
  return { title: t('usersTab') }
}

export default async function AdminUsersPage({ searchParams }: PageProps<'/admin/users'>) {
  const user = await requireUser()
  const parsed = adminUsersQuery.safeParse(searchParamsToObject(await searchParams))
  const q = parsed.success ? parsed.data : adminUsersQuery.parse({})
  const data = await listUsers(user, q)
  return (
    <AdminUsers
      query={q}
      data={{
        ...data,
        now: new Date().toISOString(),
        items: data.items.map((u) => ({ ...u, createdAt: u.createdAt.toISOString(), lastLoginAt: u.lastLoginAt?.toISOString() ?? null })),
      }}
    />
  )
}
