import type { CSSProperties } from 'react'
import { badgeVars } from '@/lib/color-badge'
import { cn } from '@/lib/utils'

const PALETTE = ['#2563eb', '#059669', '#db2777', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#4f46e5', '#dc2626', '#65a30d']

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  const s = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]
  return s.toLocaleUpperCase('vi')
}

function colorOf(seed: string) {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

/** D56: avatar tròn chữ viết tắt, màu cố định theo id (dùng trong bảng bug, thẻ mobile). */
export function MemberAvatar({ id, name, image, className }: { id: string; name: string; image?: string | null; className?: string }) {
  if (image) {
    // eslint-disable-next-line @next/next/no-img-element -- ảnh avatar Google, kích thước nhỏ cố định
    return <img src={image} alt="" aria-hidden className={cn('size-5 shrink-0 rounded-full object-cover', className)} referrerPolicy="no-referrer" />
  }
  return (
    <span
      aria-hidden
      style={badgeVars(colorOf(id)) as CSSProperties}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-full border text-[9px] leading-none font-semibold',
        'border-[var(--b-bd)] bg-[var(--b-bg)] text-[var(--b-fg)] dark:border-[var(--b-bd-d)] dark:bg-[var(--b-bg-d)] dark:text-[var(--b-fg-d)]',
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}
