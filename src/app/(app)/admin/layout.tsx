import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { AdminTabs } from '@/components/admin/admin-tabs'
import { isSuperadmin } from '@/lib/admin'
import { requireUser } from '@/lib/session'

// D60: khu quản trị — chỉ super admin (SUPERADMIN_EMAILS); người khác 404, không lộ có trang này.
export default async function AdminLayout({ children }: LayoutProps<'/admin'>) {
  const user = await requireUser()
  if (!isSuperadmin(user)) notFound()
  const t = await getTranslations('admin')
  return (
    <div className="mx-auto grid w-full max-w-[1200px] gap-4">
      <div className="grid gap-0.5">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>
      <AdminTabs />
      {children}
    </div>
  )
}
