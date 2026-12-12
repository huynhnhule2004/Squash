'use client'

import { useTranslations } from 'next-intl'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function AdminPager({ total, page, pageSize }: { total: number; page: number; pageSize: number }) {
  const t = useTranslations('admin')
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  const go = (p: number) => {
    const q = new URLSearchParams(sp.toString())
    if (p === 1) q.delete('page')
    else q.set('page', String(p))
    router.push(`${pathname}?${q.toString()}`)
  }
  return (
    <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
      <span>{t('pageOf', { page, pages })}</span>
      <Button variant="ghost" size="icon" className="size-8" disabled={page <= 1} onClick={() => go(page - 1)} aria-label={t('prev')}>
        <ChevronLeftIcon />
      </Button>
      <Button variant="ghost" size="icon" className="size-8" disabled={page >= pages} onClick={() => go(page + 1)} aria-label={t('next')}>
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
