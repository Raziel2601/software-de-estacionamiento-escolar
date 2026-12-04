import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getParkingSnapshot } from '@/app/actions/parking'
import { ParkingDashboard } from '@/components/parking-dashboard'

export default async function HomePage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const snapshot = await getParkingSnapshot(session.user.id)
  return <ParkingDashboard snapshot={snapshot} name={session.user.name} email={session.user.email} />
}
