import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { PinIcon } from 'lucide-react'
import type { PostTypeValue } from '@/lib/validators/posts'
import { PostTypeBadge } from './post-type-badge'

/** D50 — bài ghim (tối đa 3) ở đầu trang danh sách bug. */
export async function PinnedPosts({
  projectKey,
  posts,
}: {
  projectKey: string
  posts: { id: string; type: PostTypeValue; title: string }[]
}) {
  if (!posts.length) return null
  const t = await getTranslations('knowledge')
  return (
    <section
      className="mx-auto grid w-full max-w-[1600px] gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2"
      aria-label={t('pinnedOnList')}
      data-testid="pinned-posts"
    >
      <div className="flex items-center gap-2 text-xs font-medium text-primary">
        <PinIcon className="size-3.5" /> {t('pinnedOnList')}
        <Link href={`/p/${projectKey}/knowledge`} className="ml-auto text-muted-foreground hover:text-foreground">
          {t('viewAll')}
        </Link>
      </div>
      <ul className="grid gap-1">
        {posts.map((p) => (
          <li key={p.id} className="flex min-w-0 items-center gap-2 text-sm">
            <PostTypeBadge type={p.type} />
            <Link href={`/p/${projectKey}/knowledge/${p.id}`} className="truncate hover:underline">
              {p.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
