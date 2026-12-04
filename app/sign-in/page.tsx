import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { SignInForm } from '@/components/sign-in-form'
import { canCreateFirstCampus } from '@/lib/campus'
import { INITIAL_ADMIN_EMAIL } from '@/lib/campus-config'

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ invite?: string; setup?: string }> }) {
  const [session, params, canCreateCampus] = await Promise.all([
    auth.api.getSession({ headers: await headers() }),
    searchParams,
    canCreateFirstCampus(),
  ])
  if (session?.user && params.invite !== 'required' && params.setup !== 'admin') redirect('/')
  return <SignInForm canCreateCampus={canCreateCampus} invitationRequired={params.invite === 'required'} initialAdminEmail={canCreateCampus ? INITIAL_ADMIN_EMAIL : undefined} setupRequired={params.setup === 'admin'} sessionPresent={Boolean(session?.user)} />
}
