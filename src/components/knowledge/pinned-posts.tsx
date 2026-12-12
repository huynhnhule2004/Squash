import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { ChevronRightIcon, PinIcon } from 'lucide-react'
import type { PostTypeValue } from '@/lib/validators/posts'
import { PostTypeBadge } from './post-type-badge'

/** D50 — bài ghim ở đầu danh sách bug; D56: gọn 1 dòng (bài mới ghim nhất), các bài còn lại gom thành "+n bài ghim". */
export async function PinnedPosts({
  projectKey,
  posts,
}: {
  projectKey: string
  posts: { id: string; type: PostTypeValue; title: string }[]
}) {
  if (!posts.length) return null
  const t = await getTranslations('knowledge')
  const tList = await getTranslations('list')
  const [first, ...rest] = posts
  return (
    <section
      className="flex h-9 min-w-0 items-center gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 text-[13px]"
      aria-label={t('pinnedOnList')}
      data-testid="pinned-posts"
    >
      <PinIcon className="size-3.5 shrink-0 text-primary" aria-hidden />
      <span className="sr-only">{t('pinnedOnList')}</span>
      <PostTypeBadge type={first.type} />
      <Link href={`/p/${projectKey}/knowledge/${first.id}`} className="min-w-0 truncate font-medium hover:underline">
        {first.title}
      </Link>
      {rest.length > 0 && (
        <span className="sr-only">
          {rest.map((p) => (
            <Link key={p.id} href={`/p/${projectKey}/knowledge/${p.id}`}>
              {p.title}
            </Link>
          ))}
        </span>
      )}
      <Link
        href={`/p/${projectKey}/knowledge`}
        className="ml-auto flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground"
      >
        {rest.length > 0 ? tList('morePinned', { count: rest.length }) : t('viewAll')}
        <ChevronRightIcon className="size-3.5" />
      </Link>
    </section>
  )
}
