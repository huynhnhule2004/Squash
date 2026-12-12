'use client'

import { useTranslations } from 'next-intl'
import { ColorBadge } from '@/components/common/color-badge'
import type { PostTypeValue } from '@/lib/validators/posts'

export const POST_TYPE_COLOR: Record<PostTypeValue, string> = {
  ANNOUNCEMENT: '#3b82f6',
  DECISION: '#16a34a',
  QA: '#f59e0b',
}

export function PostTypeBadge({ type }: { type: PostTypeValue }) {
  const t = useTranslations('knowledge')
  return <ColorBadge color={POST_TYPE_COLOR[type]}>{t(`type${type}`)}</ColorBadge>
}
