import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { SignInForm } from '@/components/sign-in-form'
import { canCreateFirstCampus } from '@/lib/campus'

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const [session, params, canCreateCampus] = await Promise.all([
    auth.api.getSession({ headers: await headers() }),
    searchParams,
    canCreateFirstCampus(),
  ])
  if (session?.user && params.invite !== 'required') redirect('/')
  return <SignInForm canCreateCampus={canCreateCampus} invitationRequired={params.invite === 'required'} />
}
