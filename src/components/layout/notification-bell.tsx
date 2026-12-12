'use client'

import { useRouter, usePathname } from 'next/navigation'
import { useFormatter, useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'
import { BellIcon, CheckCheckIcon, AtSignIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api } from '@/lib/client/api'
import { cn } from '@/lib/utils'
import { MemberAvatar } from '@/components/common/member-avatar'

type Item = {
  id: string
  createdAt: string
  read: boolean
  inComment: boolean
  target: 'post' | 'issue'
  title: string
  actor: { name: string | null }
  project: { key: string; name: string }
  href: string
}

const POLL_MS = 60_000

/** D52 — chuông thông báo (được tag @Tên / @all). Tải khi đổi trang, mỗi 60s và khi mở. */
export function NotificationBell() {
  const t = useTranslations('notifications')
  const format = useFormatter()
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<{ unread: number; items: Item[] } | null>(null)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState<'all' | 'unread'>('all')

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setData(await api<{ unread: number; items: Item[] }>('/api/notifications', { signal }))
      setError(false)
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError(true)
    }
  }, [])

  useEffect(() => {
    const ctrl = new AbortController()
    // tải sau một nhịp (không setState đồng bộ trong effect)
    const first = setTimeout(() => void load(ctrl.signal), 0)
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), POLL_MS)
    return () => {
      ctrl.abort()
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [load, pathname])

  const unread = data?.unread ?? 0
  const shown = (data?.items ?? []).filter((n) => tab === 'all' || !n.read)

  async function openItem(n: Item) {
    setOpen(false)
    if (!n.read) await api(`/api/notifications/${n.id}`, { method: 'PATCH' }).catch(() => undefined)
    router.push(n.href)
    void load()
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) void load()
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? t('openUnread', { count: unread }) : t('open')}>
          <BellIcon />
          {unread > 0 && (
            <span
              className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums ring-2 ring-background"
              data-testid="notification-count"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(360px,calc(100vw-1rem))] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-medium">{t('title')}</span>
          {unread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await api('/api/notifications/read-all', { method: 'POST' }).catch(() => undefined)
                void load()
              }}
            >
              <CheckCheckIcon /> {t('markAll')}
            </Button>
          )}
        </div>
        <div role="tablist" aria-label={t('title')} className="flex gap-1 border-b px-2 py-1.5">
          {(['all', 'unread'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn(
                'h-7 rounded-md px-2.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
                tab === k && 'bg-muted font-medium text-foreground',
              )}
            >
              {k === 'all' ? t('tabAll') : t('tabUnread', { count: unread })}
            </button>
          ))}
        </div>
        <div className="max-h-[60vh] overflow-y-auto overscroll-contain">
          {error && !data ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('error')}</p>
          ) : !data ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('loading')}</p>
          ) : shown.length === 0 ? (
            <div className="grid justify-items-center gap-2 px-6 py-8 text-center text-sm text-muted-foreground">
              <span className="flex size-10 items-center justify-center rounded-full bg-muted">
                <AtSignIcon className="size-5" aria-hidden />
              </span>
              {tab === 'unread' && data.items.length ? t('emptyUnread') : t('empty')}
            </div>
          ) : (
            <ul className="grid">
              {shown.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void openItem(n)}
                    className={cn(
                      'flex w-full gap-2.5 border-b px-3 py-2.5 text-left text-[13px] last:border-0 hover:bg-muted',
                      !n.read && 'bg-primary/6 dark:bg-primary/10',
                    )}
                  >
                    <MemberAvatar id={n.actor.name ?? n.id} name={n.actor.name ?? '?'} className="mt-0.5 size-7 text-[11px]" />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="break-words">
                        {t(n.target === 'issue' ? (n.inComment ? 'mentionIssueComment' : 'mentionIssue') : n.inComment ? 'mentionComment' : 'mentionPost', {
                          name: n.actor.name ?? '—',
                          title: n.title,
                        })}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {n.project.name} · {format.relativeTime(new Date(n.createdAt))}
                      </span>
                    </span>
                    <span className={cn('mt-2 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-primary')} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
