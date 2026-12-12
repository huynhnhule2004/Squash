'use client'

// Wizard import 4 bước (SPEC §4.7): 1. file + sheet + dòng tiêu đề; 2. map cột; 3. map giá trị; 4. xem trước + import.
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2Icon, CircleXIcon, FileSpreadsheetIcon, Loader2Icon, CheckIcon } from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { Confirm } from '@/components/common/confirm'
import { ProgressBar } from '@/components/common/progress-bar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, errorMessage } from '@/lib/client/api'
import { notifyJobsChanged, useJob, type JobDto } from '@/lib/client/jobs'
import { NEW_FIELD, SKIP, isSys, sys } from '@/lib/excel/suggest'
import { FIELD_TYPES, type FieldType } from '@/lib/fields/types'
import { isIndeterminate, jobPercent } from '@/lib/jobs/progress'
import { cn } from '@/lib/utils'
import type { ImportMapping } from '@/lib/validators/import'

type Field = { key: string; label: string; type: FieldType; options: string[]; required?: boolean }
type Status = { id: string; name: string; color: string }
type ParsedSheet = { name: string; headerRow: number; headers: string[]; rowCount: number; imageCount: number; sample: string[][] }
type Parsed = { fileId: string; fileName: string; sheets: ParsedSheet[]; suggestedSheets?: string[] }
type Preview = {
  headers: string[]
  total: number
  valid: number
  errorCount: number
  warningCount: number
  preview: { sheet: string; row: number; title: string; status: string; values: Record<string, string>; images: number; errors: { column: string; key: string }[]; warnings: { column: string; key: string }[] }[]
  errors: { sheet: string; row: number; errors: { column: string; key: string }[] }[]
  valueMaps: { header: string; target: string; values: { raw: string; count: number; suggestion: string | null }[] }[]
  suggested: Record<string, string>
  keepColumns: { columns: Record<string, string>; newFields: Record<string, { label: string; type: FieldType }> }
  fields: { key: string; label: string; type: FieldType }[]
}

const emptyMapping = (): ImportMapping => ({ columns: {}, values: {}, newFields: {}, sheetField: null })

export function ImportWizard({
  projectKey,
  fields,
  statuses,
  presets,
}: {
  projectKey: string
  fields: Field[]
  statuses: Status[]
  presets: { id: string; name: string; mapping: unknown }[]
}) {
  const t = useTranslations('import')
  const tAll = useTranslations()
  const tTypes = useTranslations('fieldTypes')
  const router = useRouter()
  const base = `/api/projects/${projectKey}/import`
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [selectedSheets, setSelectedSheets] = useState<string[]>([])
  const [headerRow, setHeaderRow] = useState(0)
  const [headerRows, setHeaderRows] = useState<Record<string, number>>({})
  const [mapping, setMapping] = useState<ImportMapping>(emptyMapping)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [onError, setOnError] = useState<'skip' | 'blank'>('skip')
  // D46: 'keep' = giữ nguyên cột của file (mỗi cột → trường cùng tên) — mặc định; 'match' = ghép vào trường có sẵn
  const [mode, setMode] = useState<'keep' | 'match'>('keep')
  const [presetName, setPresetName] = useState('')
  const [done, setDone] = useState<{ batchId: string; created: number; skipped: number } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  // D57: import chạy nền — id của job đang theo dõi
  const [jobId, setJobId] = useState<string | null>(null)
  const { job } = useJob(jobId, {
    // Xong → màn "xong"; lỗi / huỷ → ImportProgress hiện thông báo + "Thử lại"
    onFinish: (j) => {
      if (j.status !== 'DONE' || !j.importResult) return
      setDone(j.importResult)
      setJobId(null)
      router.refresh()
    },
  })

  // Quay lại trang khi đợt import trước còn chạy → hiện lại tiến độ
  useEffect(() => {
    const ctrl = new AbortController()
    api<{ job: JobDto | null }>(`${base}/active`, { signal: ctrl.signal })
      .then((r) => r.job && setJobId((cur) => cur ?? r.job!.id))
      .catch(() => undefined)
    return () => ctrl.abort()
  }, [base])


  const sel = () => ({
    keepColumns: mode === 'keep',
    fileId: parsed!.fileId,
    sheets: selectedSheets,
    headerRow,
    ...(selectedSheets.length > 1 ? { headerRows: Object.fromEntries(Object.entries(headerRows).filter(([k]) => selectedSheets.includes(k))) } : {}),
    mapping,
  })

  async function upload(file: File) {
    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const r = await api<Parsed>(`${base}/parse`, { formData: fd })
      setParsed(r)
      // D44: server chọn sẵn sheet giống danh sách bug (bỏ sheet tổng quan / thống kê)
      const pick = r.suggestedSheets?.length ? r.suggestedSheets : r.sheets.filter((s) => s.rowCount > 0).map((s) => s.name)
      setSelectedSheets(pick)
      setHeaderRow(r.sheets.find((s) => s.name === pick[0])?.headerRow ?? r.sheets[0]?.headerRow ?? 0)
      setHeaderRows({})
      setMapping(emptyMapping())
      setPreview(null)
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    } finally {
      setBusy(false)
    }
  }

  async function runPreview(m: ImportMapping = mapping) {
    setBusy(true)
    try {
      const r = await api<Preview>(`${base}/preview`, { body: { ...sel(), mapping: m } })
      setPreview(r)
      return r
    } catch (e) {
      toast.error(errorMessage(e, tAll))
      return null
    } finally {
      setBusy(false)
    }
  }

  function applyMode(next: 'keep' | 'match', r: Preview) {
    setMode(next)
    if (next === 'keep') {
      // Giữ nguyên cột của file: trường mới cùng tên cột; cột hệ thống (Tiêu đề / Trạng thái / Người được giao) vẫn map
      setMapping((m) => ({ ...m, columns: r.keepColumns.columns, newFields: r.keepColumns.newFields, sheetField: null }))
    } else {
      setMapping((m) => ({ ...m, columns: r.suggested, newFields: {} }))
    }
  }

  async function toStep2() {
    const r = await runPreview(emptyMapping())
    if (!r) return
    if (mode === 'keep') {
      applyMode('keep', r)
      setStep(2)
      return
    }
    // Gợi ý map cột (chỉ điền cột chưa map)
    const columns = { ...r.suggested, ...Object.fromEntries(Object.entries(mapping.columns).filter(([h]) => r.headers.includes(h))) }
    // Gợi ý ghi tên sheet vào trường SELECT khi: nhiều sheet, trường chưa được cột nào map tới, và tên sheet là option có sẵn (QA #9)
    const mappedTargets = new Set(Object.values(columns))
    const screen = fields.find(
      (f) =>
        f.type === 'SELECT' &&
        selectedSheets.length > 1 &&
        !mappedTargets.has(f.key) &&
        selectedSheets.every((s) => f.options.includes(s)),
    )
    setMapping((m) => ({ ...m, columns, sheetField: m.sheetField ?? screen?.key ?? null }))
    setStep(2)
  }

  async function toStep3() {
    const r = await runPreview()
    if (!r) return
    // điền gợi ý map giá trị cho giá trị chưa gán
    const values = { ...mapping.values }
    for (const vm of r.valueMaps) {
      values[vm.target] = { ...(values[vm.target] ?? {}) }
      for (const v of vm.values) {
        if (values[vm.target][v.raw]) continue
        if (v.suggestion) values[vm.target][v.raw] = v.suggestion
        // D46: giữ nguyên dữ liệu của file — giá trị chưa có thì tạo lựa chọn / trạng thái mới, không để dòng lỗi
        else if (mode === 'keep') values[vm.target][v.raw] = NEW_FIELD
      }
    }
    setMapping((m) => ({ ...m, values }))
    setStep(3)
  }

  async function toStep4() {
    const r = await runPreview()
    if (r) setStep(4)
  }

  async function commit() {
    setBusy(true)
    try {
      const r = await api<{ jobId: string }>(`${base}/commit`, {
        body: { ...sel(), onError, ...(presetName.trim() ? { presetName: presetName.trim() } : {}) },
      })
      setJobId(r.jobId)
      notifyJobsChanged()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    } finally {
      setBusy(false)
    }
  }

  function applyPreset(id: string) {
    const p = presets.find((x) => x.id === id)
    if (!p) return
    const m = p.mapping as Partial<ImportMapping>
    setMapping({ ...emptyMapping(), ...m, columns: { ...mapping.columns, ...(m.columns ?? {}) } })
    toast.success(t('presetLoaded', { name: p.name }))
  }

  const targetLabel = (target: string) => {
    if (target === SKIP) return t('skip')
    if (target === NEW_FIELD) return t('newField')
    if (isSys(target)) return tAll(`issues.${target.slice(6)}`)
    return fields.find((f) => f.key === target)?.label ?? target
  }

  if (jobId) {
    return <ImportProgress job={job} fallbackFile={parsed?.fileName ?? ''} onReset={() => setJobId(null)} />
  }

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border bg-card px-6 py-12 text-center">
        <CheckCircle2Icon className="size-10 text-green-600" />
        <p className="text-lg font-medium">{t('done', { created: done.created, skipped: done.skipped })}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href={`/p/${projectKey}?batch=${done.batchId}`}>{t('viewBatch')}</Link>
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setDone(null)
              setParsed(null)
              setStep(1)
            }}
          >
            {t('importAnother')}
          </Button>
        </div>
      </div>
    )
  }

  const steps = [t('step1'), t('step2'), t('step3'), t('step4')]
  const firstSheet = parsed?.sheets.find((s) => s.name === selectedSheets[0])
  const headers = preview?.headers ?? firstSheet?.headers ?? []

  return (
    <div className="grid gap-4">
      {/* D56: stepper — số tròn + đường nối; đã xong ✓ xanh, đang làm nền cam */}
      <ol className="flex items-center gap-2 overflow-x-auto text-[13px]" aria-label={t('title')}>
        {steps.map((s, i) => {
          const n = i + 1
          const done = step > n
          const current = step === n
          return (
            <li key={s} aria-current={current ? 'step' : undefined} className="flex shrink-0 items-center gap-2">
              {i > 0 && <span aria-hidden className={cn('h-px w-6 sm:w-10', done || current ? 'bg-primary/60' : 'bg-border')} />}
              <span
                className={cn(
                  'flex size-6 items-center justify-center rounded-full border text-xs font-medium tabular-nums',
                  current && 'border-primary bg-primary text-primary-foreground',
                  done && 'border-success bg-success/15 text-success',
                  !current && !done && 'text-muted-foreground',
                )}
              >
                {done ? <CheckIcon className="size-3.5" aria-hidden /> : n}
              </span>
              <span className={cn('whitespace-nowrap', current ? 'font-medium text-foreground' : 'text-muted-foreground')}>{s}</span>
            </li>
          )
        })}
      </ol>

      {step === 1 && (
        <section className="grid gap-4 rounded-lg border bg-card p-4">
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const f = e.dataTransfer.files[0]
              if (f) void upload(f)
            }}
            className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {busy ? <Loader2Icon className="size-8 animate-spin" /> : <FileSpreadsheetIcon className="size-8" />}
            {busy ? t('uploading') : parsed ? parsed.fileName : t('dropFile')}
            <input
              ref={fileRef}
              type="file"
              hidden
              aria-label={t('chooseFile')}
              accept=".xlsx,.csv,.docx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void upload(f)
                e.target.value = ''
              }}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t('wordHint')}</p>

          {parsed && (
            <>
              <fieldset className="grid gap-2">
                <legend className="mb-1 text-sm font-medium">{t('sheets')}</legend>
                {parsed.sheets.map((s) => (
                  <label key={s.name} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={selectedSheets.includes(s.name)}
                      onCheckedChange={(c) => setSelectedSheets((all) => (c ? [...all, s.name] : all.filter((x) => x !== s.name)))}
                    />
                    <span className="font-medium">{s.name}</span>
                    <span className="text-muted-foreground">
                      · {t('rows', { count: s.rowCount })}
                      {s.imageCount > 0 && ` · ${t('images', { count: s.imageCount })}`}
                    </span>
                    {/* Nhiều sheet: chọn dòng tiêu đề riêng từng sheet (mặc định = server tự đoán) */}
                    {selectedSheets.length > 1 && selectedSheets.includes(s.name) && (
                      <Select
                        value={String(headerRows[s.name] ?? s.headerRow)}
                        onValueChange={(v) => setHeaderRows((h) => ({ ...h, [s.name]: Number(v) }))}
                      >
                        <SelectTrigger size="sm" className="ml-auto w-40" aria-label={`${t('headerRow')}: ${s.name}`}>
                          <SelectValue>{t('headerRowHint', { row: (headerRows[s.name] ?? s.headerRow) + 1 })}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {s.sample.map((r, i) => (
                            <SelectItem key={i} value={String(i)}>
                              {t('headerRowHint', { row: i + 1 })} — {r.filter(Boolean).slice(0, 3).join(' · ').slice(0, 40)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </label>
                ))}
              </fieldset>
              {selectedSheets.length === 1 && firstSheet && (
                <div className="grid gap-2">
                  <Label htmlFor="header-row">{t('headerRow')}</Label>
                  <Select value={String(headerRow)} onValueChange={(v) => setHeaderRow(Number(v))}>
                    <SelectTrigger id="header-row" className="w-48">
                      <SelectValue>{t('headerRowHint', { row: headerRow + 1 })}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {firstSheet.sample.map((_, i) => (
                        <SelectItem key={i} value={String(i)}>
                          {t('headerRowHint', { row: i + 1 })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="overflow-x-auto rounded border">
                    <table className="text-xs">
                      <tbody>
                        {firstSheet.sample.map((r, i) => (
                          <tr key={i} className={cn(i === headerRow && 'bg-primary/10 font-semibold')}>
                            <td className="border-r px-1.5 text-muted-foreground">{i + 1}</td>
                            {r.slice(0, 12).map((c, j) => (
                              <td key={j} className="max-w-40 truncate border-r px-1.5 py-1">
                                {c}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <div className="flex justify-end">
                <Button onClick={toStep2} disabled={busy || selectedSheets.length === 0}>
                  {t('next')}
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      {step === 2 && preview && (
        <section className="grid gap-4 rounded-lg border bg-card p-4">
          <div className="grid gap-2">
            <Label>{t('modeLabel')}</Label>
            <RadioGroup value={mode} onValueChange={(v) => applyMode(v as 'keep' | 'match', preview)} className="grid gap-2 sm:grid-cols-2">
              <label className={cn('flex cursor-pointer gap-2 rounded-md border p-3 text-sm', mode === 'keep' && 'border-primary bg-primary/5')}>
                <RadioGroupItem value="keep" className="mt-0.5" />
                <span>
                  <span className="font-medium">{t('modeKeep')}</span>
                  <span className="block text-xs text-muted-foreground">{t('modeKeepHint')}</span>
                </span>
              </label>
              <label className={cn('flex cursor-pointer gap-2 rounded-md border p-3 text-sm', mode === 'match' && 'border-primary bg-primary/5')}>
                <RadioGroupItem value="match" className="mt-0.5" />
                <span>
                  <span className="font-medium">{t('modeMatch')}</span>
                  <span className="block text-xs text-muted-foreground">{t('modeMatchHint')}</span>
                </span>
              </label>
            </RadioGroup>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            {presets.length > 0 && (
              <div className="grid gap-1">
                <Label>{t('loadPreset')}</Label>
                <Select onValueChange={applyPreset}>
                  <SelectTrigger className="w-56" aria-label={t('loadPreset')}>
                    <SelectValue placeholder={t('preset')} />
                  </SelectTrigger>
                  <SelectContent>
                    {presets.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-1">
              <Label>{t('sheetField')}</Label>
              <Select value={mapping.sheetField ?? '__none'} onValueChange={(v) => setMapping((m) => ({ ...m, sheetField: v === '__none' ? null : v }))}>
                <SelectTrigger className="w-56" aria-label={t('sheetField')}>
                  <SelectValue>{mapping.sheetField ? targetLabel(mapping.sheetField) : t('none')}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">{t('none')}</SelectItem>
                  {fields
                    .filter((f) => f.type === 'SELECT' || f.type === 'TEXT')
                    .map((f) => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">{t('column')}</th>
                  <th className="py-2 pr-3">{t('target')}</th>
                  <th className="py-2">{t('sample')}</th>
                </tr>
              </thead>
              <tbody>
                {headers.map((h, idx) => {
                  const target = mapping.columns[h] ?? SKIP
                  // Ví dụ lấy từ sheet có cột này (nhiều sheet khác định dạng — D44), theo dòng tiêu đề của sheet đó
                  const src = parsed?.sheets.find((s) => selectedSheets.includes(s.name) && s.headers.includes(h))
                  const srcHeaderRow = src ? (selectedSheets.length > 1 ? (headerRows[src.name] ?? src.headerRow) : headerRow) : headerRow
                  const col = src ? src.headers.indexOf(h) : idx
                  const sample = (src ?? firstSheet)?.sample.slice(srcHeaderRow + 1).map((r) => r[col]).filter(Boolean).slice(0, 2).join(' · ')
                  return (
                    <tr key={h} className="border-t align-top">
                      <td className="py-2 pr-3 font-medium">{h}</td>
                      <td className="py-2 pr-3">
                        <Select value={target} onValueChange={(v) => setMapping((m) => ({ ...m, columns: { ...m.columns, [h]: v } }))}>
                          <SelectTrigger className="w-56" aria-label={`${t('target')}: ${h}`}>
                            <SelectValue>{targetLabel(target)}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={SKIP}>{t('skip')}</SelectItem>
                            <SelectItem value={NEW_FIELD}>{t('newField')}</SelectItem>
                            {(['title', 'status', 'assignee'] as const).map((s) => (
                              <SelectItem key={s} value={sys(s)}>
                                {tAll(`issues.${s}`)} <span className="text-xs text-muted-foreground">({t('system')})</span>
                              </SelectItem>
                            ))}
                            {fields.map((f) => (
                              <SelectItem key={f.key} value={f.key}>
                                {f.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {target === NEW_FIELD && (
                          <Select
                            value={mapping.newFields[h]?.type ?? 'TEXT'}
                            onValueChange={(v) => setMapping((m) => ({ ...m, newFields: { ...m.newFields, [h]: { label: h, type: v as FieldType } } }))}
                          >
                            <SelectTrigger size="sm" className="mt-1 w-56" aria-label={t('newFieldType')}>
                              <SelectValue>{tTypes((mapping.newFields[h]?.type ?? 'TEXT').toLowerCase())}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {FIELD_TYPES.filter((ft) => ft !== 'IMAGES' && ft !== 'USER').map((ft) => (
                                <SelectItem key={ft} value={ft}>
                                  {tTypes(ft.toLowerCase())}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </td>
                      <td className="max-w-80 truncate py-2 text-muted-foreground">{sample}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {(() => {
            // D45: cột có dữ liệu nhưng đang "Bỏ qua" → báo số cột sẽ mất + nút tạo trường mới cho tất cả
            const skipped = headers.filter((h) => {
              if ((mapping.columns[h] ?? SKIP) !== SKIP) return false
              const src = parsed?.sheets.find((s) => selectedSheets.includes(s.name) && s.headers.includes(h))
              if (!src) return false
              const hr = selectedSheets.length > 1 ? (headerRows[src.name] ?? src.headerRow) : headerRow
              const col = src.headers.indexOf(h)
              const hasData = src.sample.slice(hr + 1).some((r) => (r[col] ?? '').trim() !== '')
              // cột ID / STT (bỏ qua có chủ đích — D7) và cột không có dữ liệu trong mẫu thì không đếm
              return hasData && !/^(no|stt|id|#\d+|m[aã]( bug| tc)?|bug id)$/i.test(h.trim())
            })
            if (!skipped.length) return null
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                <p>
                  {t('skippedColumns', { count: skipped.length })} <span className="text-muted-foreground">{skipped.join(', ')}</span>
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setMapping((m) => ({
                      ...m,
                      columns: { ...m.columns, ...Object.fromEntries(skipped.map((h) => [h, NEW_FIELD])) },
                      newFields: { ...m.newFields, ...Object.fromEntries(skipped.map((h) => [h, m.newFields[h] ?? { label: h, type: 'TEXT' as const }])) },
                    }))
                  }
                >
                  {t('createFieldsForSkipped')}
                </Button>
              </div>
            )
          })()}
          {(() => {
            // D43: trường bắt buộc chưa có cột nào map tới → báo sớm (không thì mọi dòng lỗi ở bước 4, "Import 0 bug")
            const mapped = new Set([...Object.values(mapping.columns), mapping.sheetField])
            // D46: trường template không có cột trong file → nhập vào để trống (không chặn); chỉ nhắc ở chế độ ghép
            const missing = mode === 'keep' ? [] : fields.filter((f) => f.required && !mapped.has(f.key))
            const noTitle = !mapped.has(sys('title'))
            if (!missing.length && !noTitle) return null
            return (
              <div role="alert" className="grid gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                {noTitle && <p>{t('titleUnmapped')}</p>}
                {missing.length > 0 && (
                  <div>
                    <p className="font-medium">{t('requiredUnmapped', { fields: missing.map((f) => f.label).join(', ') })}</p>
                    <p className="mt-0.5 text-xs">{t('requiredUnmappedHint')}</p>
                  </div>
                )}
              </div>
            )
          })()}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(1)}>
              {t('back')}
            </Button>
            <Button onClick={toStep3} disabled={busy}>
              {t('next')}
            </Button>
          </div>
        </section>
      )}

      {step === 3 && preview && (
        <section className="grid gap-4 rounded-lg border bg-card p-4">
          <p className="text-sm text-muted-foreground">{t('valuesHint')}</p>
          {preview.valueMaps.length === 0 && <p className="text-sm">{t('noValueMaps')}</p>}
          {preview.valueMaps.map((vm) => {
            const isStatus = vm.target === '__sys:status'
            const field = fields.find((f) => f.key === vm.target)
            const options = isStatus ? statuses.map((s) => ({ value: s.id, label: <ColorBadge color={s.color}>{s.name}</ColorBadge> })) : (field?.options ?? []).map((o) => ({ value: o, label: <span>{o}</span> }))
            return (
              <div key={vm.header} className="grid gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-medium">
                    {vm.header} → {targetLabel(vm.target)}
                  </h3>
                  {/* D44: cột nhiều giá trị (Màn hình, Giai đoạn…) — tạo mới hàng loạt thay vì chọn từng dòng */}
                  {vm.values.some((v) => !mapping.values[vm.target]?.[v.raw]) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setMapping((m) => {
                          const cur = { ...(m.values[vm.target] ?? {}) }
                          for (const v of vm.values) cur[v.raw] ??= NEW_FIELD
                          return { ...m, values: { ...m.values, [vm.target]: cur } }
                        })
                      }
                    >
                      {isStatus ? t('createAllStatuses') : t('createAllOptions')}
                    </Button>
                  )}
                </div>
                <ul className="grid gap-1.5">
                  {vm.values.map((v) => {
                    const cur = mapping.values[vm.target]?.[v.raw]
                    return (
                      <li key={v.raw} className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="min-w-48 truncate">
                          {v.raw} <span className="text-xs text-muted-foreground">({t('count', { count: v.count })})</span>
                        </span>
                        <span className="text-muted-foreground">→</span>
                        <Select
                          value={cur ?? '__unmapped'}
                          onValueChange={(nv) =>
                            setMapping((m) => ({
                              ...m,
                              values: { ...m.values, [vm.target]: { ...(m.values[vm.target] ?? {}), [v.raw]: nv } },
                            }))
                          }
                        >
                          <SelectTrigger size="sm" className={cn('w-56', !cur && 'border-amber-500')} aria-label={`${vm.header}: ${v.raw}`}>
                            <SelectValue>
                              {!cur ? (
                                <span className="text-muted-foreground">{t('unmapped')}</span>
                              ) : cur === NEW_FIELD ? (
                                isStatus ? t('createStatus') : t('createOption')
                              ) : (
                                options.find((o) => o.value === cur)?.label
                              )}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {options.map((o) => (
                              <SelectItem key={o.value} value={o.value}>
                                {o.label}
                              </SelectItem>
                            ))}
                            <SelectItem value={NEW_FIELD}>{isStatus ? t('createStatus') : t('createOption')}</SelectItem>
                          </SelectContent>
                        </Select>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(2)}>
              {t('back')}
            </Button>
            <Button onClick={toStep4} disabled={busy}>
              {t('next')}
            </Button>
          </div>
        </section>
      )}

      {step === 4 && preview && (
        <section className="grid gap-4 rounded-lg border bg-card p-4">
          <p className="text-sm font-medium">
            {t('total', { total: preview.total, valid: preview.valid, errors: preview.errorCount })}
            {preview.warningCount > 0 && <span className="ml-2 text-amber-700 dark:text-amber-400">· {t('warnings', { count: preview.warningCount })}</span>}
          </p>
          <div className="overflow-x-auto rounded border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5">#</th>
                  <th className="px-2 py-1.5">{tAll('issues.title')}</th>
                  <th className="px-2 py-1.5">{tAll('issues.status')}</th>
                  {preview.fields.slice(0, 6).map((f) => (
                    <th key={f.key} className="px-2 py-1.5">
                      {f.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.preview.map((r) => (
                  <tr key={`${r.sheet}-${r.row}`} className={cn('border-t align-top', r.errors.length && 'bg-destructive/5')}>
                    <td className="px-2 py-1 whitespace-nowrap text-muted-foreground">{t('rowRef', { sheet: r.sheet, row: r.row })}</td>
                    <td className="max-w-64 px-2 py-1">
                      {r.title}
                      {r.errors.length > 0 && (
                        <div className="text-destructive">{r.errors.map((e) => `${e.column === '__title' ? tAll('issues.title') : e.column}: ${tAll.has(e.key) ? tAll(e.key) : e.key}`).join(' · ')}</div>
                      )}
                      {r.warnings.length > 0 && (
                        <div className="text-amber-700 dark:text-amber-400">{r.warnings.map((w) => `${w.column}: ${tAll.has(w.key) ? tAll(w.key) : w.key}`).join(' · ')}</div>
                      )}
                    </td>
                    <td className="px-2 py-1">{r.status}</td>
                    {preview.fields.slice(0, 6).map((f) => (
                      <td key={f.key} className="max-w-40 truncate px-2 py-1">
                        {r.values[f.label]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.errors.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">
                {t('rowErrors')} <Badge variant="destructive">{preview.errorCount}</Badge>
              </summary>
              <ul className="mt-2 grid gap-1 text-xs">
                {preview.errors.map((e) => (
                  <li key={`${e.sheet}-${e.row}`}>
                    {t('rowRef', { sheet: e.sheet, row: e.row })}: {e.errors.map((x) => `${x.column === '__title' ? tAll('issues.title') : x.column} — ${tAll.has(x.key) ? tAll(x.key) : x.key}`).join('; ')}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {preview.valid === 0 && preview.total > 0 && onError === 'skip' && (
            <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">
              {t('allRowsInvalid')}
            </p>
          )}
          <div className="grid gap-2">
            <Label>{t('onError')}</Label>
            <RadioGroup value={onError} onValueChange={(v) => setOnError(v as 'skip' | 'blank')} className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="skip" /> {t('onErrorSkip')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="blank" /> {t('onErrorBlank')}
              </label>
            </RadioGroup>
          </div>
          <div className="grid max-w-md gap-1">
            <Label htmlFor="preset-name">{t('presetName')}</Label>
            <Input id="preset-name" value={presetName} onChange={(e) => setPresetName(e.target.value)} />
          </div>
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(3)}>
              {t('back')}
            </Button>
            <Button onClick={commit} disabled={busy || (onError === 'skip' ? preview.valid : preview.total) === 0}>
              {busy ? t('importing') : t('importButton', { count: onError === 'skip' ? preview.valid : preview.total })}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}

/** D57 — tiến độ import chạy nền: %, số bug đã ghi / tổng, pha hiện tại, huỷ; lỗi / huỷ thì cho quay lại bước 4. */
function ImportProgress({ job, fallbackFile, onReset }: { job: JobDto | null; fallbackFile: string; onReset: () => void }) {
  const t = useTranslations('import')
  const tJobs = useTranslations('jobs')
  const tAll = useTranslations()
  const [canceling, setCanceling] = useState(false)
  const file = job?.label || fallbackFile

  if (job && (job.status === 'FAILED' || job.status === 'CANCELED')) {
    const failed = job.status === 'FAILED'
    const msg = failed && job.error ? (tAll.has(job.error.key) ? tAll(job.error.key, job.error.params) : job.error.key) : ''
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border bg-card px-6 py-12 text-center" role="alert">
        <CircleXIcon className={cn('size-10', failed ? 'text-destructive' : 'text-muted-foreground')} />
        <p className="text-lg font-medium">{failed ? t('failedTitle') : t('canceledMsg')}</p>
        {failed && (
          <p className="max-w-lg text-sm text-muted-foreground">
            {msg}
            {msg ? ' ' : ''}
            {t('failedHint')}
          </p>
        )}
        <Button onClick={onReset}>{t('tryAgain')}</Button>
      </div>
    )
  }

  const pct = job ? jobPercent(job) : 0
  const indeterminate = !job || isIndeterminate(job)
  const phase = !job || job.status === 'QUEUED' ? tJobs('queued') : tAll.has(`jobs.phase_${job.phase}`) ? tJobs(`phase_${job.phase}`) : ''
  const counting = job?.phase === 'writing' && job.total > 0
  const cancelRequested = canceling || job?.cancelRequested

  async function cancel() {
    if (!job) return
    setCanceling(true)
    try {
      await api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { action: 'cancel' } })
      notifyJobsChanged()
    } catch (e) {
      setCanceling(false)
      toast.error(errorMessage(e, tAll))
    }
  }

  return (
    <div className="grid gap-4 rounded-lg border bg-card px-6 py-8" data-testid="import-progress">
      <div className="flex items-start gap-3">
        <Loader2Icon className="mt-0.5 size-5 shrink-0 animate-spin text-primary" />
        <div className="grid min-w-0 gap-1">
          <p className="font-medium break-words">{t('progressTitle', { file })}</p>
          <p className="text-sm text-muted-foreground">{t('progressHint')}</p>
        </div>
      </div>
      <div className="grid gap-1.5">
        <ProgressBar value={pct} indeterminate={indeterminate} label={phase} className="h-3" />
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground" aria-live="polite">
            {cancelRequested ? tJobs('canceling') : phase}
            {counting && !cancelRequested ? ` ${tJobs('counter', { done: job!.progress, total: job!.total })}` : ''}
          </span>
          {!indeterminate && <span className="font-medium tabular-nums">{t('progressPercent', { percent: pct })}</span>}
        </div>
      </div>
      <div className="flex justify-end">
        <Confirm
          trigger={
            <Button variant="outline" disabled={!job || cancelRequested}>
              {t('cancelImport')}
            </Button>
          }
          title={t('cancelImport')}
          description={t('cancelConfirm')}
          confirmLabel={t('cancelImport')}
          onConfirm={cancel}
        />
      </div>
    </div>
  )
}
