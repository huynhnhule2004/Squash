import type { Metadata } from 'next'
import { getFormatter, getTranslations } from 'next-intl/server'
import { listAudit } from '@/lib/services/admin'
import { requireUser } from '@/lib/session'
import { AdminPager } from '@/components/admin/admin-pager'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin')
  return { title: t('auditTab') }
}

export default async function AdminAuditPage({ searchParams }: PageProps<'/admin/audit'>) {
  const user = await requireUser()
  const sp = await searchParams
  const page = Math.max(1, Math.min(10_000, Number(typeof sp.page === 'string' ? sp.page : 1) || 1))
  const data = await listAudit(user, page)
  const t = await getTranslations('admin')
  const format = await getFormatter()
  if (!data.items.length) {
    return <p className="rounded-lg border bg-card px-4 py-10 text-center text-sm text-muted-foreground">{t('auditEmpty')}</p>
  }
  return (
    <div className="grid gap-3">
      <ul className="divide-y overflow-hidden rounded-lg border bg-card text-sm">
        {data.items.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-4 py-2.5">
            <span className="font-medium">{a.actor.name}</span>
            <span className="text-muted-foreground">
              {t(`audit_${a.action}`, { target: a.target ? `${a.target.name} (${a.target.email})` : '—', project: a.projectKey ?? '—' })}
            </span>
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">{format.dateTime(a.createdAt, 'dateTime')}</span>
          </li>
        ))}
      </ul>
      <AdminPager total={data.total} page={data.page} pageSize={data.pageSize} />
    </div>
  )
}
