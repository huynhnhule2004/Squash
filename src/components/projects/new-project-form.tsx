'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import { suggestProjectKey } from '@/lib/fields/key'
import { cn } from '@/lib/utils'
import { z } from '@/lib/validators/zod-i18n'
import { useErrorText } from '@/components/common/use-error-text'

const FROM_PROJECT = '__project'

const schema = z.object({
  name: z.string().trim().min(1).max(100),
  key: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z0-9]{1,5}$/, { message: 'errors.projectKeyFormat' }),
  description: z.string().max(2000).optional(),
  start: z.string().min(1),
  fromProjectKey: z.string().optional(),
})
type Values = z.infer<typeof schema>

export function NewProjectForm({
  templates,
  projects,
}: {
  templates: { id: string; name: string; description: string; fieldCount: number; statusCount: number }[]
  projects: { key: string; name: string }[]
}) {
  const t = useTranslations('projects')
  const tAll = useTranslations()
  const errText = useErrorText()
  const router = useRouter()
  const next = useSearchParams().get('next')
  const [keyTouched, setKeyTouched] = useState(false)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', key: '', description: '', start: 'web-qa', fromProjectKey: undefined },
  })
  const { errors, isSubmitting } = form.formState
  const [start, key, fromProjectKey] = useWatch({ control: form.control, name: ['start', 'key', 'fromProjectKey'] })

  const onSubmit = form.handleSubmit(async (v) => {
    if (v.start === FROM_PROJECT && !v.fromProjectKey) {
      form.setError('fromProjectKey', { message: 'errors.required' })
      return
    }
    try {
      const p = await api<{ key: string; name: string }>('/api/projects', {
        body: {
          name: v.name,
          key: v.key.toUpperCase(),
          description: v.description || null,
          ...(v.start === FROM_PROJECT ? { fromProjectKey: v.fromProjectKey } : { templateId: v.start }),
        },
      })
      toast.success(t('created', { name: p.name }))
      router.push(next === 'import' ? `/p/${p.key}/import` : `/p/${p.key}`)
      router.refresh()
    } catch (e) {
      if (e instanceof ApiError && e.fields?.key) form.setError('key', { message: e.fields.key })
      else toast.error(errorMessage(e, tAll))
    }
  })

  return (
    <form onSubmit={onSubmit} className="grid gap-6" noValidate>
      <div className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-[1fr_10rem] sm:p-5">
        <div className="grid gap-1.5">
          <Label htmlFor="name">{t('name')}</Label>
          <Input
            id="name"
            autoFocus
            placeholder={t('namePlaceholder')}
            aria-invalid={!!errors.name}
            {...form.register('name', {
              onChange: (e) => {
                if (!keyTouched) form.setValue('key', suggestProjectKey(e.target.value), { shouldValidate: false })
              },
            })}
          />
          {errors.name && <p className="text-sm text-destructive">{errText(errors.name)}</p>}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="key">{t('key')}</Label>
          <Input
            id="key"
            className="font-mono uppercase"
            maxLength={6}
            aria-invalid={!!errors.key}
            {...form.register('key', {
              onChange: (e) => {
                setKeyTouched(true)
                form.setValue('key', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              },
            })}
          />
          {errors.key && <p className="text-sm text-destructive">{errText(errors.key)}</p>}
        </div>
        <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">{t('keyHint', { key: key || 'OVF' })}</p>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="description">
            {t('description')} <span className="font-normal text-muted-foreground">({tAll('common.optional')})</span>
          </Label>
          <Textarea id="description" rows={2} {...form.register('description')} />
        </div>
      </div>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">{t('startFrom')}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {templates.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              selected={start === tpl.id}
              onSelect={() => form.setValue('start', tpl.id)}
              title={tpl.name}
              description={tpl.description}
              meta={`${t('fieldCount', { count: tpl.fieldCount })} · ${t('statusCount', { count: tpl.statusCount })}`}
            />
          ))}
          {projects.length > 0 && (
            <TemplateCard
              selected={start === FROM_PROJECT}
              onSelect={() => form.setValue('start', FROM_PROJECT)}
              title={t('fromProject')}
              description={t('fromProjectHint')}
            >
              {start === FROM_PROJECT && (
                <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                  <Select value={fromProjectKey ?? ''} onValueChange={(v) => form.setValue('fromProjectKey', v, { shouldValidate: true })}>
                    <SelectTrigger className="w-full" aria-invalid={!!errors.fromProjectKey} aria-label={t('chooseProject')}>
                      <SelectValue placeholder={t('chooseProject')}>
                        {projects.find((p) => p.key === fromProjectKey)?.name}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((p) => (
                        <SelectItem key={p.key} value={p.key}>
                          {p.name} <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.fromProjectKey && <p className="mt-1 text-sm text-destructive">{errText(errors.fromProjectKey)}</p>}
                </div>
              )}
            </TemplateCard>
          )}
        </div>
      </fieldset>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          {tAll('common.cancel')}
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {t('createButton')}
        </Button>
      </div>
    </form>
  )
}

function TemplateCard({
  selected,
  onSelect,
  title,
  description,
  meta,
  children,
}: {
  selected: boolean
  onSelect: () => void
  title: string
  description: string
  meta?: string
  children?: React.ReactNode
}) {
  return (
    <div
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        'relative cursor-pointer rounded-lg border bg-card p-3 pr-9 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        selected && 'border-primary bg-primary/6 ring-1 ring-primary hover:bg-primary/8 dark:bg-primary/10',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute top-3 right-3 flex size-4 items-center justify-center rounded-full border',
          selected ? 'border-primary bg-primary' : 'border-input',
        )}
      >
        {selected && <span className="size-1.5 rounded-full bg-primary-foreground" />}
      </span>
      <div className="font-medium">{title}</div>
      <div className="text-sm text-muted-foreground">{description}</div>
      {meta && <div className="mt-1 text-xs text-muted-foreground">{meta}</div>}
      {children}
    </div>
  )
}
