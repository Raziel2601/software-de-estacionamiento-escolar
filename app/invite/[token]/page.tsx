import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getCampusInvitation } from '@/app/actions/campus'
import { InvitationAcceptance } from '@/components/invitation-acceptance'
import { ParkingSquare } from 'lucide-react'

export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const [invitation, session] = await Promise.all([
    getCampusInvitation(token),
    auth.api.getSession({ headers: await headers() }),
  ])

  if (!invitation) {
    return <main className="invite-page"><section className="invite-card"><div className="auth-brand"><span className="brand-mark"><ParkingSquare /></span><span>Campus<span className="brand-light">Park</span></span></div><div className="invite-intro"><p className="eyebrow">INVITACIÓN NO DISPONIBLE</p><h1>Este enlace ya no está activo.</h1><p>Solicita una nueva invitación al administrador de tu campus.</p></div><a className="invite-back-link" href="/sign-in">Volver al inicio de sesión</a></section></main>
  }

  return <InvitationAcceptance token={token} email={invitation.email} campusName={invitation.campusName} role={invitation.role} currentEmail={session?.user.email} />
}
