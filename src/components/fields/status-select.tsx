'use client'

import { ColorBadge } from '@/components/common/color-badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { StatusLike } from '@/lib/fields/types'
import { cn } from '@/lib/utils'

/** Chọn trạng thái (trường hệ thống) — hiển thị badge màu. */
export function StatusSelect({
  id,
  statuses,
  value,
  onChange,
  disabled,
  className,
  size,
  ariaLabel,
  placeholder,
}: {
  id?: string
  statuses: Pick<StatusLike, 'id' | 'name' | 'color'>[]
  value: string | undefined
  onChange: (id: string) => void
  disabled?: boolean
  className?: string
  size?: 'sm' | 'default'
  ariaLabel?: string
  placeholder?: string
}) {
  const current = statuses.find((s) => s.id === value)
  return (
    <Select value={current?.id ?? ''} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} size={size} className={cn('w-full', className)} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder}>
          {current ? <ColorBadge color={current.color}>{current.name}</ColorBadge> : placeholder ? <span className="text-muted-foreground">{placeholder}</span> : null}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {statuses.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            <ColorBadge color={s.color}>{s.name}</ColorBadge>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
