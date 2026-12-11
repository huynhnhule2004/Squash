'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'

export function SettingsTabs({ projectKey, isOwner }: { projectKey: string; isOwner: boolean }) {
  const t = useTranslations('nav')
  const pathname = usePathname()
  const base = `/p/${projectKey}/settings`
  const tabs = [
    ...(isOwner
      ? [
          { href: `${base}/general`, label: t('general') },
          { href: `${base}/template`, label: t('template') },
          { href: `${base}/statuses`, label: t('statuses') },
          { href: `${base}/github`, label: t('github') },
        ]
      : []),
    { href: `${base}/members`, label: t('members') },
  ]
  return (
    // overflow-y-hidden: tab dùng -mb-px để đè lên border-b → scrollHeight > clientHeight 1px; chỉ có overflow-x-auto
    // thì trình duyệt tự bật overflow-y:auto và hiện thanh cuộn dọc nhỏ ở cuối thanh tab (Windows)
    <nav className="flex gap-1 overflow-x-auto overflow-y-hidden border-b" aria-label={t('projectSettings')}>
      {tabs.map((tab) => {
        const active = pathname === tab.href
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 border-transparent px-3 py-2 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground',
              active && 'border-primary font-medium text-foreground',
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}
