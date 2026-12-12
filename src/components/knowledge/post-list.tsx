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
        <div className="grid gap-0.5">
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
        <div className="flex items-center rounded-md border bg-muted/60 p-0.5" role="group" aria-label={t('type')}>
          {[undefined, ...POST_TYPES].map((ty) => (
            <button
              key={ty ?? 'all'}
              type="button"
              aria-pressed={type === ty}
              onClick={() => update({ type: ty ?? null })}
              className={cn(
                'h-7 rounded-[5px] px-2.5 text-[13px] whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
                type === ty && 'bg-background font-medium text-foreground shadow-sm dark:bg-input/60',
              )}
            >
              {ty ? t(`type${ty}`) : t('all')}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-64">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            className="h-8 pl-8 text-[13px]"
            type="search"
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
        <div className={cn('grid gap-5 transition-opacity', pending && 'opacity-60')} data-testid="post-list">
          {[
            { key: 'pinned', label: t('pinned'), rows: items.filter((p) => p.pinnedAt) },
            { key: 'other', label: t('otherPosts'), rows: items.filter((p) => !p.pinnedAt) },
          ]
            .filter((g) => g.rows.length)
            .map((g) => (
              <section key={g.key} className="grid gap-1.5" aria-label={g.label}>
                <h2 className="flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
                  {g.key === 'pinned' && <PinIcon className="size-3 text-primary" aria-hidden />}
                  {g.label}
                </h2>
                <ul className="overflow-hidden rounded-lg border bg-card">
                  {g.rows.map((p) => (
                    <li key={p.id} className="border-b last:border-b-0">
                      <Link
                        href={`/p/${projectKey}/knowledge/${p.id}`}
                        className="flex gap-3 px-4 py-3 outline-none hover:bg-muted focus-visible:bg-muted"
                      >
                        <span className={cn('mt-2 size-2 shrink-0 rounded-full', p.unread ? 'bg-primary' : 'bg-transparent')} aria-hidden />
                        <span className="grid min-w-0 flex-1 gap-1">
                          <span className="flex min-w-0 items-center gap-2">
                            <PostTypeBadge type={p.type} />
                            <span className={cn('min-w-0 truncate text-sm', p.unread ? 'font-semibold' : 'font-medium')}>{p.title}</span>
                            {p.unread && (
                              <span className="shrink-0 rounded bg-primary px-1.5 py-px text-[10px] font-bold text-primary-foreground">
                                {t('new')}
                              </span>
                            )}
                          </span>
                          {p.excerpt && <span className="truncate text-[13px] text-muted-foreground">{p.excerpt}</span>}
                          <span className="flex items-center gap-3 text-xs text-muted-foreground">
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
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}
    </div>
  )
}
