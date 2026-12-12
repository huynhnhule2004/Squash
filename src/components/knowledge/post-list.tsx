'use client'

import Link from 'next/link'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { MessageSquareIcon, NewspaperIcon, PinIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useListUrl } from '@/components/issues/use-list-url'
import { POST_TYPES, type PostTypeValue } from '@/lib/validators/posts'
import { cn } from '@/lib/utils'
import { PostTypeBadge } from './post-type-badge'

export type PostListItem = {
  id: string
  type: PostTypeValue
  title: string
  excerpt: string
  author: { id: string; name: string | null }
  pinnedAt: string | null
  createdAt: string
  commentCount: number
  unread: boolean
}

/** D50 — danh sách bài tri thức: lọc loại + tìm (trên URL), ghim trước, badge MỚI. */
export function PostList({
  projectKey,
  items,
  type,
  q,
  readOnly,
}: {
  projectKey: string
  items: PostListItem[]
  type?: PostTypeValue
  q?: string
  readOnly: boolean
}) {
  const t = useTranslations('knowledge')
  const format = useFormatter()
  const { update, pending } = useListUrl()
  const [text, setText] = useState(q ?? '')

  useEffect(() => {
    if ((q ?? '') === text) return
    const h = setTimeout(() => update({ q: text.trim() || null }), 300)
    return () => clearTimeout(h)
  }, [text, q, update])

  const filtered = !!type || !!q
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-muted-foreground">{projectKey}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
        {!readOnly && (
          <Button asChild>
            <Link href={`/p/${projectKey}/knowledge/new`}>
              <PlusIcon /> {t('newPost')}
            </Link>
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('type')}>
          {[undefined, ...POST_TYPES].map((ty) => (
            <Button
              key={ty ?? 'all'}
              size="sm"
              variant={type === ty ? 'secondary' : 'ghost'}
              aria-pressed={type === ty}
              onClick={() => update({ type: ty ?? null })}
            >
              {ty ? t(`type${ty}`) : t('all')}
            </Button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-64">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            className="pl-8"
          />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-lg border border-dashed p-10 text-center">
          <NewspaperIcon className="size-8 text-muted-foreground" />
          <p className="font-medium">{filtered ? t('noResults') : t('empty')}</p>
          {!filtered && <p className="text-sm text-muted-foreground">{t('emptyHint')}</p>}
        </div>
      ) : (
        <ul className={cn('grid gap-2 transition-opacity', pending && 'opacity-60')} data-testid="post-list">
          {items.map((p) => (
            <li key={p.id}>
              <Link
                href={`/p/${projectKey}/knowledge/${p.id}`}
                className={cn(
                  'grid gap-1.5 rounded-lg border bg-card p-4 transition-colors hover:bg-accent/50',
                  p.pinnedAt && 'border-primary/40',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <PostTypeBadge type={p.type} />
                  {p.pinnedAt && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                      <PinIcon className="size-3" /> {t('pinned')}
                    </span>
                  )}
                  {p.unread && (
                    <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{t('new')}</span>
                  )}
                </div>
                <h2 className={cn('text-base break-words', p.unread ? 'font-semibold' : 'font-medium')}>{p.title}</h2>
                {p.excerpt && <p className="line-clamp-2 text-sm break-words text-muted-foreground">{p.excerpt}</p>}
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    {t('byline', {
                      name: p.author.name ?? '—',
                      time: format.relativeTime(new Date(p.createdAt)),
                    })}
                  </span>
                  {p.commentCount > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <MessageSquareIcon className="size-3" /> {t('commentCount', { count: p.commentCount })}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
