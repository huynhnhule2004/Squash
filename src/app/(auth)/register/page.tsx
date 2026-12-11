import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { RegisterForm } from '@/components/auth/auth-forms'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { googleEnabled } from '@/lib/auth'
import { passwordAuthEnabled } from '@/lib/services/users'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth')
  return { title: t('registerTitle') }
}

export default async function RegisterPage() {
  if (!passwordAuthEnabled()) notFound() // D23
  const t = await getTranslations('auth')
  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-xl">{t('registerTitle')}</CardTitle>
        <CardDescription>{t('registerSubtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <RegisterForm googleEnabled={googleEnabled()} />
      </CardContent>
    </Card>
  )
}
