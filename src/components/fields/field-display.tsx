'use client'

// Registry UI: hiển thị giá trị theo FieldType (displays[type]) — trang chi tiết + ô bảng.
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'
import { PlayIcon } from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { fieldDef } from '@/lib/fields/registry'
import type { FieldLike, FieldType, MemberLike } from '@/lib/fields/types'
import type { UploadedFile } from './images-input'

export type DisplayProps = {
  field: FieldLike
  value: unknown
  members: MemberLike[]
  files?: Record<string, UploadedFile>
  compact?: boolean
}

function Empty() {
  const t = useTranslations('issues')
  return (
    <span className="text-muted-foreground/60" aria-label={t('empty')}>
      —
    </span>
  )
}

function TextDisplay({ value, compact }: DisplayProps) {
  if (typeof value !== 'string' || !value) return compact ? null : <Empty />
  return <span className={compact ? 'line-clamp-1' : 'whitespace-pre-wrap break-words'}>{value}</span>
}

function UrlDisplay({ value, compact }: DisplayProps) {
  if (typeof value !== 'string' || !value) return compact ? null : <Empty />
  return (
    <a
      href={value}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="break-all text-primary underline-offset-4 hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      {compact ? value.replace(/^https?:\/\//, '').slice(0, 40) : value}
    </a>
  )
}

function SelectDisplay({ field, value, compact }: DisplayProps) {
  if (typeof value !== 'string' || !value) return compact ? null : <Empty />
  const o = field.options.find((x) => x.value === value)
  return <ColorBadge color={o?.color ?? '#6b7280'}>{value}</ColorBadge>
}

function MultiDisplay({ field, value, compact }: DisplayProps) {
  if (!Array.isArray(value) || value.length === 0) return compact ? null : <Empty />
  return (
    <span className="flex flex-wrap gap-1">
      {(value as string[]).map((v) => (
        <ColorBadge key={v} color={field.options.find((o) => o.value === v)?.color ?? '#6b7280'}>
          {v}
        </ColorBadge>
      ))}
    </span>
  )
}

function FormattedDisplay({ field, value, members, compact }: DisplayProps) {
  const locale = useLocale()
  const tCommon = useTranslations('common')
  const text = fieldDef(field.type).formatText(value, field, {
    locale,
    memberName: (id) => {
      const m = members.find((x) => x.id === id)
      // D42: người đã rời dự án vẫn hiện tên, kèm nhãn
      return m && (m.former ? tCommon('formerMember', { name: m.name }) : m.name)
    },
  })
  if (!text) return compact ? null : <Empty />
  return <span>{text}</span>
}

function ImagesDisplay({ value, files, compact }: DisplayProps) {
  const tClose = useTranslations('common')
  const [preview, setPreview] = useState<UploadedFile | null>(null)
  if (!Array.isArray(value) || value.length === 0) return compact ? null : <Empty />
  const list = (value as string[]).map((id) => files?.[id]).filter((f): f is UploadedFile => !!f)
  const size = compact ? 'size-7' : 'aspect-[16/10] w-full'
  return (
    <>
      <span className={compact ? 'flex flex-wrap gap-1.5' : 'grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2'}>
        {list.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setPreview(f)
            }}
            className={`${size} overflow-hidden rounded border bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}
            title={f.fileName}
          >
            {f.mimeType.startsWith('video/') ? (
              <span className="flex size-full items-center justify-center">
                <PlayIcon className="size-4 text-muted-foreground" />
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- ảnh người dùng
              <img src={f.url} alt={f.fileName} className="size-full object-cover" loading="lazy" />
            )}
          </button>
        ))}
      </span>
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-[min(90vw,1200px)] p-2 sm:max-w-[min(90vw,1200px)]" closeLabel={tClose('close')}>
          <DialogTitle className="sr-only">{preview?.fileName}</DialogTitle>
          {preview &&
            (preview.mimeType.startsWith('video/') ? (
              <video src={preview.url} controls className="max-h-[80vh] w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- ảnh gốc
              <img src={preview.url} alt={preview.fileName} className="max-h-[80vh] w-full object-contain" />
            ))}
        </DialogContent>
      </Dialog>
    </>
  )
}

export const displays: Record<FieldType, (p: DisplayProps) => React.ReactNode> = {
  TEXT: TextDisplay,
  TEXTAREA: TextDisplay,
  NUMBER: FormattedDisplay,
  SELECT: SelectDisplay,
  MULTISELECT: MultiDisplay,
  DATE: FormattedDisplay,
  USER: FormattedDisplay,
  URL: UrlDisplay,
  CHECKBOX: FormattedDisplay,
  IMAGES: ImagesDisplay,
}

export function FieldDisplay(props: DisplayProps) {
  const Comp = displays[props.field.type]
  return <Comp {...props} />
}
