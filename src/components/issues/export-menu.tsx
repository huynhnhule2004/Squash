'use client'

import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { DownloadIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { FieldLike } from '@/lib/fields/types'

/** Export đúng các bug đang lọc (SPEC §4.7): giữ nguyên query trên URL, thêm format + splitBy. */
export function ExportMenu({ projectKey, fields }: { projectKey: string; fields: FieldLike[] }) {
  const t = useTranslations('list')
  const sp = useSearchParams()
  const [splitBy, setSplitBy] = useState('')
  const selectFields = fields.filter((f) => f.type === 'SELECT')

  const href = (format: 'xlsx' | 'csv') => {
    const q = new URLSearchParams(sp.toString())
    q.delete('page')
    q.delete('issue')
    q.set('format', format)
    if (splitBy && format === 'xlsx') q.set('splitBy', splitBy)
    return `/api/projects/${projectKey}/export?${q.toString()}`
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <DownloadIcon /> {t('export')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem asChild>
          <a href={href('xlsx')} download>
            {t('exportXlsx')}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href('csv')} download>
            {t('exportCsv')}
          </a>
        </DropdownMenuItem>
        {selectFields.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('exportSplitBy')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={splitBy} onValueChange={setSplitBy}>
              <DropdownMenuRadioItem value="" onSelect={(e) => e.preventDefault()}>
                {t('exportNoSplit')}
              </DropdownMenuRadioItem>
              {selectFields.map((f) => (
                <DropdownMenuRadioItem key={f.key} value={f.key} onSelect={(e) => e.preventDefault()}>
                  {f.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
