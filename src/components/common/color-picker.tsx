'use client'

import { useTranslations } from 'next-intl'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PALETTE } from '@/lib/fields/types'
import { cn } from '@/lib/utils'

export function ColorPicker({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (c: string) => void
  disabled?: boolean
}) {
  const t = useTranslations('statuses')
  return (
    <Popover>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={t('color')}
          className="size-7 shrink-0 rounded-md border shadow-xs focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          style={{ backgroundColor: value }}
        />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2" align="start">
        <div className="grid grid-cols-5 gap-1.5">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => onChange(c)}
              className={cn('size-6 rounded-md border', value.toLowerCase() === c && 'ring-2 ring-ring ring-offset-1 ring-offset-background')}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        <input
          type="color"
          aria-label={t('color')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="mt-2 h-7 w-full cursor-pointer rounded border bg-transparent"
        />
      </PopoverContent>
    </Popover>
  )
}
