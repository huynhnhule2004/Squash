'use client'

// Registry UI: ô nhập theo FieldType (ARCHITECTURE — inputs[type]). Không switch(type) ở chỗ khác.
import { useTranslations } from 'next-intl'
import { CheckIcon, ChevronsUpDownIcon, XIcon } from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { FieldLike, FieldType, MemberLike } from '@/lib/fields/types'
import { cn } from '@/lib/utils'
import { MemberAvatar } from '@/components/common/member-avatar'
import { ImagesInput, type UploadedFile } from './images-input'

export type FieldInputProps = {
  field: FieldLike
  value: unknown
  onChange: (v: unknown) => void
  id: string
  invalid?: boolean
  disabled?: boolean
  members: MemberLike[]
  /** IMAGES: dự án để upload (D2) + thông tin file đã có */
  projectKey?: string
  files?: Record<string, UploadedFile>
  onFilesAdded?: (files: UploadedFile[]) => void
  /** D66: IMAGES — id các file trong hàng đợi tải nền do trường này bắt đầu */
  onUploadsStarted?: (queueIds: string[]) => void
  autoFocus?: boolean
}

const NONE = '__none'

function TextInput({ id, value, onChange, invalid, disabled, autoFocus }: FieldInputProps) {
  return (
    <Input
      id={id}
      value={typeof value === 'string' ? value : ''}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid}
      disabled={disabled}
      autoFocus={autoFocus}
    />
  )
}

function TextareaInput({ id, value, onChange, invalid, disabled, autoFocus }: FieldInputProps) {
  return (
    <Textarea
      id={id}
      rows={3}
      className="min-h-20"
      value={typeof value === 'string' ? value : ''}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid}
      disabled={disabled}
      autoFocus={autoFocus}
    />
  )
}

function NumberInput({ id, value, onChange, invalid, disabled }: FieldInputProps) {
  return (
    <Input
      id={id}
      type="number"
      inputMode="decimal"
      value={typeof value === 'number' && !Number.isNaN(value) ? value : ''}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      aria-invalid={invalid}
      disabled={disabled}
    />
  )
}

function UrlInput({ id, value, onChange, invalid, disabled }: FieldInputProps) {
  return (
    <Input
      id={id}
      type="url"
      inputMode="url"
      placeholder="https://"
      value={typeof value === 'string' ? value : ''}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid}
      disabled={disabled}
    />
  )
}

function DateInput({ id, value, onChange, invalid, disabled }: FieldInputProps) {
  return (
    <Input
      id={id}
      type="date"
      className="w-44"
      value={typeof value === 'string' ? value : ''}
      onChange={(e) => onChange(e.target.value || undefined)}
      aria-invalid={invalid}
      disabled={disabled}
    />
  )
}

function CheckboxInput({ id, value, onChange, disabled, field }: FieldInputProps) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm">
      <Checkbox id={id} checked={value === true} onCheckedChange={(c) => onChange(c === true)} disabled={disabled} />
      <span className="sr-only">{field.label}</span>
    </label>
  )
}

function SelectInput({ id, field, value, onChange, invalid, disabled }: FieldInputProps) {
  const t = useTranslations('common')
  const current = typeof value === 'string' ? field.options.find((o) => o.value === value) : undefined
  return (
    <Select
      value={current ? current.value : NONE}
      onValueChange={(v) => onChange(v === NONE ? undefined : v)}
      disabled={disabled}
    >
      <SelectTrigger id={id} className="w-full sm:w-64" aria-invalid={invalid}>
        <SelectValue>
          {current ? <ColorBadge color={current.color}>{current.value}</ColorBadge> : <span className="text-muted-foreground">{t('none')}</span>}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>
          <span className="text-muted-foreground">{t('none')}</span>
        </SelectItem>
        {field.options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            <ColorBadge color={o.color}>{o.value}</ColorBadge>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function MultiSelectInput({ id, field, value, onChange, invalid, disabled }: FieldInputProps) {
  const t = useTranslations('common')
  const selected = Array.isArray(value) ? (value as string[]) : []
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])
  return (
    <Popover>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          id={id}
          type="button"
          data-invalid={invalid || undefined}
          className="flex min-h-8 w-full flex-wrap items-center gap-1 rounded-lg border border-input bg-transparent px-2 py-1 text-left text-sm data-invalid:border-destructive disabled:opacity-50 sm:w-80 dark:bg-input/30"
        >
          {selected.length === 0 && <span className="text-muted-foreground">{t('none')}</span>}
          {selected.map((v) => {
            const o = field.options.find((x) => x.value === v)
            return (
              <ColorBadge key={v} color={o?.color ?? '#6b7280'}>
                {v}
              </ColorBadge>
            )
          })}
          <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder={t('search')} />
          <CommandList>
            <CommandEmpty>{t('none')}</CommandEmpty>
            <CommandGroup>
              {field.options.map((o) => (
                <CommandItem key={o.value} value={o.value} onSelect={() => toggle(o.value)}>
                  <CheckIcon className={cn('size-4', selected.includes(o.value) ? 'opacity-100' : 'opacity-0')} />
                  <ColorBadge color={o.color}>{o.value}</ColorBadge>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function UserInput({ id, value, onChange, invalid, disabled, members }: FieldInputProps) {
  return <MemberSelect id={id} value={typeof value === 'string' ? value : undefined} onChange={onChange} invalid={invalid} disabled={disabled} members={members} />
}

export function MemberSelect({
  id,
  value,
  onChange,
  invalid,
  disabled,
  members,
  className,
  placeholder,
  avatars = false,
  ariaLabel,
  defaultOpen,
  onOpenChange,
}: {
  id?: string
  value: string | undefined | null
  onChange: (v: string | undefined) => void
  invalid?: boolean
  disabled?: boolean
  members: MemberLike[]
  className?: string
  placeholder?: string
  /** D56: hiện avatar cạnh tên (bảng bug). */
  avatars?: boolean
  ariaLabel?: string
  /** D62: ô lười trong bảng — gắn Select khi bấm và mở ngay */
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const t = useTranslations('common')
  const current = members.find((m) => m.id === value)
  // D42: người đã rời dự án chỉ hiện ở giá trị đang chọn, không có trong danh sách để chọn lại
  const choices = members.filter((m) => !m.former)
  return (
    <Select
      value={value ?? NONE}
      onValueChange={(v) => onChange(v === NONE ? undefined : v)}
      disabled={disabled}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
    >
      <SelectTrigger id={id} className={cn('w-full sm:w-64', className)} aria-invalid={invalid} aria-label={ariaLabel}>
        <SelectValue>
          {current ? (
            <>
              {avatars && <MemberAvatar id={current.id} name={current.name} image={current.image} />}
              <span className="truncate">{current.former ? t('formerMember', { name: current.name }) : current.name}</span>
            </>
          ) : (
            <>
              {avatars && <span aria-hidden className="size-5 shrink-0 rounded-full border border-dashed border-muted-foreground/50" />}
              <span className="text-muted-foreground">{placeholder ?? t('none')}</span>
            </>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>
          <span className="text-muted-foreground">{placeholder ?? t('none')}</span>
        </SelectItem>
        {current?.former && (
          <SelectItem value={current.id} disabled>
            {t('formerMember', { name: current.name })}
          </SelectItem>
        )}
        {choices.map((m) => (
          <SelectItem key={m.id} value={m.id}>
            {avatars && <MemberAvatar id={m.id} name={m.name} image={m.image} />}
            {m.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ImagesFieldInput(props: FieldInputProps) {
  const ids = Array.isArray(props.value) ? (props.value as string[]) : []
  return (
    <ImagesInput
      id={props.id}
      projectKey={props.projectKey}
      fieldKey={props.field.key}
      value={ids}
      files={props.files ?? {}}
      disabled={props.disabled}
      invalid={props.invalid}
      onChange={(next) => props.onChange(next)}
      onFilesAdded={props.onFilesAdded}
      onUploadsStarted={props.onUploadsStarted}
    />
  )
}

export const inputs: Record<FieldType, (p: FieldInputProps) => React.ReactNode> = {
  TEXT: TextInput,
  TEXTAREA: TextareaInput,
  NUMBER: NumberInput,
  SELECT: SelectInput,
  MULTISELECT: MultiSelectInput,
  DATE: DateInput,
  USER: UserInput,
  URL: UrlInput,
  CHECKBOX: CheckboxInput,
  IMAGES: ImagesFieldInput,
}

export function FieldInput(props: FieldInputProps) {
  const Comp = inputs[props.field.type]
  return <Comp {...props} />
}

/** Nhãn + ô nhập + lỗi + text gợi ý cho một trường. */
export function FieldRow({
  field,
  error,
  children,
  htmlFor,
}: {
  field: Pick<FieldLike, 'label' | 'required' | 'helpText'>
  error?: string
  children: React.ReactNode
  htmlFor: string
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {field.label}
        {field.required && <span className="ml-0.5 text-destructive">*</span>}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : field.helpText ? (
        <p className="text-xs text-muted-foreground">{field.helpText}</p>
      ) : null}
    </div>
  )
}

export { XIcon }
