'use client'

import { useRouter, usePathname } from 'next/navigation'
import { useFormatter, useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'
import { BellIcon, CheckCheckIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api } from '@/lib/client/api'
import { cn } from '@/lib/utils'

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
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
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
        <div className="max-h-[60vh] overflow-y-auto">
          {error && !data ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('error')}</p>
          ) : !data ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('loading')}</p>
          ) : data.items.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul className="grid">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void openItem(n)}
                    className={cn('flex w-full gap-2 border-b px-3 py-2.5 text-left text-sm last:border-0 hover:bg-accent', !n.read && 'bg-primary/5')}
                  >
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-primary')} aria-hidden />
                    <span className="grid min-w-0 gap-0.5">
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
