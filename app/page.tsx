import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getCampusManagementSnapshot } from '@/app/actions/campus'
import { getParkingSnapshot } from '@/app/actions/parking'
import { ParkingDashboard } from '@/components/parking-dashboard'
import { getCampusContext } from '@/lib/campus'

export default async function HomePage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  let campus
  try {
    campus = await getCampusContext()
  } catch (error) {
    if (error instanceof Error && error.message === 'CAMPUS_MEMBERSHIP_REQUIRED') redirect('/sign-in?invite=required')
    if (error instanceof Error && error.message === 'CAMPUS_ADMIN_BOOTSTRAP_REQUIRED') redirect('/sign-in?setup=admin')
    throw error
  }
  const [snapshot, campusManagement] = await Promise.all([
    getParkingSnapshot(),
    campus.role === 'admin' ? getCampusManagementSnapshot() : Promise.resolve(null),
  ])
  return <ParkingDashboard snapshot={snapshot} name={session.user.name} email={session.user.email} campusName={campus.campusName} role={campus.role} campusManagement={campusManagement} />
}
