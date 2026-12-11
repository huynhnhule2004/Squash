'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'

export default function AuthError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations()
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-lg font-semibold">{t('errors.pageTitle')}</h1>
      <p className="text-sm text-muted-foreground">{t('errors.internal')}</p>
      <Button onClick={reset}>{t('common.retry')}</Button>
    </div>
  )
}
