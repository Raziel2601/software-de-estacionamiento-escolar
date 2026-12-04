'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createCampusInvitation, revokeCampusInvitation } from '@/app/actions/campus'
import { Button } from '@/components/ui/button'
import { Check, Copy, MailPlus, ShieldCheck, UserRound, X } from 'lucide-react'

type Props = {
  campusName: string
  members: { userId: string; name: string; email: string; role: string }[]
  invitations: { id: string; email: string; expiresAt: string }[]
}

const formatExpiry = (value: string) => new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(new Date(value))

export function CampusManagement({ campusName, members, invitations }: Props) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [invitePath, setInvitePath] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [pending, startTransition] = useTransition()

  function sendInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setInvitePath('')
    startTransition(async () => {
      const result = await createCampusInvitation({ email })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setInvitePath(result.invitePath)
      setEmail('')
      setMessage('Invitación creada. Comparte este enlace con la persona invitada; vence en 7 días.')
      router.refresh()
    })
  }

  function cancelInvitation(id: string) {
    setError('')
    setMessage('')
    startTransition(async () => {
      const result = await revokeCampusInvitation(id)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setMessage('Invitación cancelada.')
      router.refresh()
    })
  }

  async function copyInvite() {
    if (!invitePath) return
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${invitePath}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setError('No se pudo copiar automáticamente. Selecciona el enlace y cópialo.')
    }
  }

  return (
    <section className="campus-management" aria-label="Administración del personal">
      <article className="panel campus-intro">
        <span className="settings-art"><ShieldCheck /></span>
        <span className="section-kicker">ADMINISTRACIÓN DEL CAMPUS</span>
        <h2>Personal autorizado</h2>
        <p>Invita al equipo de {campusName} a consultar el mismo estacionamiento y registrar entradas y salidas.</p>
        <div className="settings-callout"><ShieldCheck /><span>Solo administración puede crear y cancelar invitaciones. Los enlaces son de un solo uso y vencen en 7 días.</span></div>
      </article>

      <div className="campus-workspace">
        <article className="panel staff-panel">
          <div className="panel-header"><div><span className="section-kicker">ACCESO COMPARTIDO</span><h2>Invitar personal</h2></div><span className="panel-icon"><MailPlus /></span></div>
          <p className="panel-description">Escribe el correo que usará la persona para crear su acceso al campus.</p>
          <form className="invite-form" onSubmit={sendInvitation}>
            <label className="form-field" htmlFor="staff-email"><span>Correo electrónico</span><input id="staff-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nombre@escuela.edu" maxLength={254} required /></label>
            <Button type="submit" disabled={pending} className="invite-submit"><MailPlus data-icon="inline-start" />{pending ? 'Creando enlace…' : 'Crear invitación'}</Button>
          </form>
          {invitePath && <div className="invite-link-box"><label htmlFor="invite-link">Enlace de invitación</label><div className="invite-link-row"><input id="invite-link" readOnly value={`${typeof window === 'undefined' ? '' : window.location.origin}${invitePath}`} onFocus={(event) => event.currentTarget.select()} /><Button type="button" variant="outline" onClick={copyInvite}><Copy data-icon="inline-start" />{copied ? 'Copiado' : 'Copiar'}</Button></div></div>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="form-success" role="status"><Check />{message}</p>}
        </article>

        <article className="panel staff-panel">
          <div className="panel-header"><div><span className="section-kicker">EQUIPO DEL CAMPUS</span><h2>Personas con acceso</h2></div><span className="live-count">{members.length} <span>miembros</span></span></div>
          <div className="staff-list">
            {members.map((member) => <div className="staff-row" key={member.userId}><span className="staff-avatar"><UserRound /></span><span className="staff-identity"><strong>{member.name}</strong><span>{member.email}</span></span><span className={`role-badge ${member.role === 'admin' ? 'role-admin' : ''}`}>{member.role === 'admin' ? 'Administración' : 'Personal'}</span></div>)}
          </div>
          <div className="pending-heading"><span>INVITACIONES PENDIENTES</span><span>{invitations.length}</span></div>
          {invitations.length ? <div className="staff-list">
            {invitations.map((invitation) => <div className="staff-row" key={invitation.id}><span className="staff-avatar"><MailPlus /></span><span className="staff-identity"><strong>{invitation.email}</strong><span>Vence el {formatExpiry(invitation.expiresAt)}</span></span><button className="revoke-button" type="button" disabled={pending} onClick={() => cancelInvitation(invitation.id)} aria-label={`Cancelar invitación para ${invitation.email}`}><X /><span>Cancelar</span></button></div>)}
          </div> : <p className="empty-table">No hay invitaciones pendientes.</p>}
        </article>
      </div>
    </section>
  )
}
