'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { PlusIcon, Trash2Icon } from 'lucide-react'
import { ColorPicker } from '@/components/common/color-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import { labelToKey } from '@/lib/fields/key'
import { fieldDef } from '@/lib/fields/registry'
import { FIELD_TYPES, PALETTE, type FieldOption, type FieldType } from '@/lib/fields/types'
import type { BuilderField } from './template-builder'

/** khớp zod `label.max(100)` ở validators/projects */
const LABEL_MAX = 100

type OptionRow = FieldOption & { rid: string; original?: string }

let ridSeq = 0
const rid = () => `o${++ridSeq}`

export function FieldEditor({
  projectKey,
  field,
  onClose,
  onSaved,
  onDraftChange,
}: {
  projectKey: string
  field: BuilderField | null
  onClose: () => void
  onSaved: () => void
  onDraftChange: (f: BuilderField | null) => void
}) {
  const t = useTranslations('template')
  const tTypes = useTranslations('fieldTypes')
  const tAll = useTranslations()
  const isNew = !field
  const [label, setLabel] = useState(field?.label ?? '')
  const [type, setType] = useState<FieldType>(field?.type ?? 'TEXT')
  const [required, setRequired] = useState(field?.required ?? false)
  const [helpText, setHelpText] = useState(field?.helpText ?? '')
  const [showInList, setShowInList] = useState(field?.showInList ?? true)
  const [rememberValue, setRememberValue] = useState(field?.rememberValue ?? false)
  const [options, setOptions] = useState<OptionRow[]>(
    () => field?.options.map((o) => ({ ...o, rid: rid(), original: o.value })) ?? [],
  )
  const [busy, setBusy] = useState(false)
  const [labelError, setLabelError] = useState<string>()
  const [optionsError, setOptionsError] = useState<string>()
  const [typeLocked, setTypeLocked] = useState(false)
  const [mergeUsage, setMergeUsage] = useState<Record<string, number> | null>(null)
  const [merges, setMerges] = useState<Record<string, string>>({})

  const hasOptions = fieldDef(type).hasOptions
  const cleanOptions = useMemo(
    () => options.map((o) => ({ ...o, value: o.value.trim() })).filter((o) => o.value),
    [options],
  )

  // Bản nháp cho phần xem trước (cập nhật ngay khi sửa)
  useEffect(() => {
    onDraftChange({
      id: field?.id ?? '__new',
      key: field?.key ?? labelToKey(label || 'field'),
      label: label || t('newField'),
      type,
      required: type === 'CHECKBOX' ? false : required,
      helpText: helpText || null,
      showInList,
      rememberValue,
      // bỏ option trùng khi xem trước (React key theo value); lúc lưu sẽ báo lỗi
      options: hasOptions
        ? cleanOptions
            .filter((o, i, all) => all.findIndex((x) => x.value.toLowerCase() === o.value.toLowerCase()) === i)
            .map(({ value, color }) => ({ value, color }))
        : [],
      archivedAt: null,
    })
  }, [label, type, required, helpText, showInList, rememberValue, cleanOptions, hasOptions, field, onDraftChange, t])

  function addOption() {
    setOptions((o) => [...o, { rid: rid(), value: '', color: PALETTE[o.length % PALETTE.length] }])
  }

  async function save(withMerges?: Record<string, string>) {
    setLabelError(undefined)
    setOptionsError(undefined)
    if (!label.trim()) {
      setLabelError(tAll('errors.required'))
      return
    }
    if (label.trim().length > LABEL_MAX) {
      setLabelError(tAll('errors.maxLength', { max: LABEL_MAX }))
      return
    }
    if (hasOptions && cleanOptions.length === 0) {
      setOptionsError(tAll('errors.optionsRequired'))
      return
    }
    // server gộp option trùng (không phân biệt hoa thường) — báo trước thay vì lặng lẽ bỏ
    const seen = new Set<string>()
    if (hasOptions && cleanOptions.some((o) => seen.size === seen.add(o.value.toLowerCase()).size)) {
      setOptionsError(tAll('errors.optionsDuplicate'))
      return
    }
    const opts = cleanOptions.map(({ value, color }) => ({ value, color }))
    // option đổi tên (giữ dòng, sửa giá trị) → renameOptions để cập nhật bug
    const renameOptions: Record<string, string> = {}
    for (const o of cleanOptions) if (o.original && o.original !== o.value) renameOptions[o.original] = o.value
    setBusy(true)
    try {
      if (isNew) {
        await api(`/api/projects/${projectKey}/fields`, {
          body: { label, type, required, helpText: helpText || null, showInList, rememberValue, ...(hasOptions ? { options: opts } : {}) },
        })
        toast.success(t('fieldCreated'))
      } else {
        await api(`/api/projects/${projectKey}/fields/${field.id}`, {
          method: 'PATCH',
          body: {
            label,
            ...(type !== field.type ? { type } : {}),
            required,
            helpText: helpText || null,
            showInList,
            rememberValue,
            ...(hasOptions ? { options: opts } : {}),
            ...(Object.keys(renameOptions).length ? { renameOptions } : {}),
            ...(withMerges ? { mergeOptions: withMerges } : {}),
          },
        })
        toast.success(t('fieldSaved'))
      }
      onSaved()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'OPTION_IN_USE') {
        const usage = (e.details?.usage ?? {}) as Record<string, number>
        setMergeUsage(usage)
        setMerges(Object.fromEntries(Object.keys(usage).map((v) => [v, opts[0]?.value ?? ''])))
      } else if (e instanceof ApiError && e.code === 'FIELD_HAS_DATA') {
        setTypeLocked(true)
        setType(field!.type)
        toast.error(e.message)
      } else if (e instanceof ApiError && e.fields?.options) {
        setOptionsError(e.fields.options)
      } else if (e instanceof ApiError && e.fields?.label) {
        setLabelError(e.fields.label)
      } else {
        toast.error(errorMessage(e, tAll))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md" closeLabel={tAll('common.close')}>
        <SheetHeader>
          <SheetTitle>{isNew ? t('addField') : t('editField')}</SheetTitle>
          <SheetDescription className="sr-only">{t('subtitle')}</SheetDescription>
        </SheetHeader>
        <form
          className="grid gap-4 px-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
          noValidate
        >
          <div className="grid gap-1.5">
            <Label htmlFor="f-label">{t('label')}</Label>
            <Input id="f-label" autoFocus value={label} maxLength={LABEL_MAX} aria-invalid={!!labelError} onChange={(e) => setLabel(e.target.value)} />
            {labelError && <p className="text-sm text-destructive">{labelError}</p>}
          </div>
          <div className="grid gap-1.5">
            <Label>{t('keyLabel')}</Label>
            <code className="rounded bg-muted px-2 py-1 text-xs break-all">{field?.key ?? labelToKey(label || 'field')}</code>
            <p className="text-xs text-muted-foreground">{t('keyHint')}</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="f-type">{t('type')}</Label>
            <Select value={type} onValueChange={(v) => setType(v as FieldType)} disabled={typeLocked}>
              <SelectTrigger id="f-type" className="w-full">
                <SelectValue>{tTypes(type.toLowerCase())}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {FIELD_TYPES.map((ft) => (
                  <SelectItem key={ft} value={ft}>
                    {tTypes(ft.toLowerCase())}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {typeLocked && <p className="text-xs text-muted-foreground">{t('typeLocked')}</p>}
          </div>

          {hasOptions && (
            <div className="grid gap-2">
              <Label>{t('options')}</Label>
              <ul className="grid gap-2">
                {options.map((o, i) => (
                  <li key={o.rid} className="flex items-center gap-2">
                    <ColorPicker value={o.color} onChange={(c) => setOptions((all) => all.map((x) => (x.rid === o.rid ? { ...x, color: c } : x)))} />
                    <Input
                      value={o.value}
                      placeholder={t('optionPlaceholder')}
                      aria-label={`${t('options')} ${i + 1}`}
                      onChange={(e) => setOptions((all) => all.map((x) => (x.rid === o.rid ? { ...x, value: e.target.value } : x)))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addOption()
                        }
                      }}
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={tAll('common.delete')}
                      onClick={() => setOptions((all) => all.filter((x) => x.rid !== o.rid))}
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
              </ul>
              <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={addOption}>
                <PlusIcon /> {t('addOption')}
              </Button>
              {optionsError && <p className="text-sm text-destructive">{optionsError}</p>}
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="f-help">
              {t('helpText')} <span className="font-normal text-muted-foreground">({tAll('common.optional')})</span>
            </Label>
            <Input id="f-help" value={helpText} onChange={(e) => setHelpText(e.target.value)} />
          </div>

          <div className="grid gap-3 rounded-lg border p-3">
            {type !== 'CHECKBOX' && <Toggle id="f-required" label={t('required')} checked={required} onChange={setRequired} />}
            <Toggle id="f-list" label={t('showInList')} checked={showInList} onChange={setShowInList} />
            <Toggle id="f-remember" label={t('rememberValue')} checked={rememberValue} onChange={setRememberValue} />
          </div>

          {mergeUsage && (
            <div className="grid gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3" role="alert">
              <div className="font-medium">{t('mergeTitle')}</div>
              <p className="text-sm text-muted-foreground">{t('mergeDescription')}</p>
              {Object.entries(mergeUsage).map(([v, n]) => (
                <div key={v} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-32">{t('mergeUsage', { value: v, count: n })}</span>
                  <span className="text-muted-foreground">→</span>
                  <Select value={merges[v]} onValueChange={(nv) => setMerges((m) => ({ ...m, [v]: nv }))}>
                    <SelectTrigger size="sm" className="w-40" aria-label={t('mergeInto')}>
                      <SelectValue>{merges[v]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {cleanOptions.map((o) => (
                        <SelectItem key={o.rid} value={o.value}>
                          {o.value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
              <Button type="button" size="sm" className="justify-self-start" disabled={busy} onClick={() => void save(merges)}>
                {t('mergeAndSave')}
              </Button>
            </div>
          )}

          <SheetFooter className="flex-row justify-end px-0">
            <Button type="button" variant="ghost" onClick={onClose}>
              {tAll('common.cancel')}
            </Button>
            <Button type="submit" disabled={busy}>
              {tAll('common.save')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}

function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}
