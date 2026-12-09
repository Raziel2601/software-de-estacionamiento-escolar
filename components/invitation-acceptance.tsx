'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { acceptCampusInvitation } from '@/app/actions/campus'
import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { ArrowRight, LockKeyhole, Mail, ParkingSquare, UserRound } from 'lucide-react'

type InviteRole = 'staff' | 'director' | 'student'
type Props = { token: string; email: string; campusName: string; role: InviteRole; currentEmail?: string }

const roleLabels: Record<InviteRole, string> = { staff: 'personal operativo', director: 'directivo', student: 'alumno' }

export function InvitationAcceptance({ token, email, campusName, role, currentEmail }: Props) {
  const router = useRouter()
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>(currentEmail ? 'sign-in' : 'sign-up')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  async function finishAcceptance() {
    const result = await acceptCampusInvitation(token)
    if (!result.ok) {
      setError(result.error)
      return
    }
    router.replace('/')
    router.refresh()
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const password = String(form.get('password') ?? '')
    setError('')
    startTransition(async () => {
      const result = mode === 'sign-up'
        ? await authClient.signUp.email({ name, email, password })
        : await authClient.signIn.email({ email, password })
      if (result.error) {
        setError('No se pudo validar la cuenta. Revisa la contraseña e inténtalo de nuevo.')
        return
      }
      await finishAcceptance()
    })
  }

  async function acceptAsCurrentUser() {
    setError('')
    startTransition(finishAcceptance)
  }

  async function switchAccount() {
    setError('')
    await authClient.signOut()
    router.refresh()
  }

  return (
    <main className="invite-page">
      <section className="invite-card" aria-labelledby="invite-heading">
        <div className="auth-brand"><span className="brand-mark"><ParkingSquare /></span><span>Campus<span className="brand-light">Park</span></span></div>
        <div className="invite-intro"><span className="panel-icon"><Mail /></span><p className="eyebrow">INVITACIÓN AL CAMPUS</p><h1 id="invite-heading">Únete a {campusName}</h1><p>El administrador te invita a compartir el control del estacionamiento.</p></div>
        <div className="invite-email"><span>ACCESO ASIGNADO</span><strong>{roleLabels[role]}</strong><span>CORREO INVITADO</span><strong>{email}</strong></div>
        {currentEmail && currentEmail.toLowerCase() === email.toLowerCase() ? <div className="invite-auth-state"><p>Has iniciado sesión como <strong>{currentEmail}</strong>.</p><Button onClick={acceptAsCurrentUser} disabled={pending} className="auth-submit">{pending ? 'Uniendo al campus…' : 'Aceptar invitación'}<ArrowRight data-icon="inline-end" /></Button>{error && <p className="form-error" role="alert">{error}</p>}</div> : currentEmail ? <div className="invite-auth-state"><p>La sesión actual es de <strong>{currentEmail}</strong>. Usa la cuenta invitada para continuar.</p><Button variant="outline" onClick={switchAccount}>Cambiar de cuenta</Button></div> : <>
          <div className="invite-mode"><button type="button" className={mode === 'sign-up' ? 'invite-mode-active' : ''} onClick={() => { setMode('sign-up'); setError('') }}>Crear cuenta</button><button type="button" className={mode === 'sign-in' ? 'invite-mode-active' : ''} onClick={() => { setMode('sign-in'); setError('') }}>Ya tengo cuenta</button></div>
          <form className="auth-form" onSubmit={submit}>
            {mode === 'sign-up' && <label className="form-field"><span>Nombre completo</span><div className="input-wrap"><UserRound /><input name="name" autoComplete="name" placeholder="Nombre del personal" required minLength={2} /></div></label>}
            <label className="form-field"><span>Correo electrónico</span><div className="input-wrap"><Mail /><input value={email} readOnly aria-readonly="true" /></div></label>
            <label className="form-field"><span>Contraseña</span><div className="input-wrap"><LockKeyhole /><input name="password" type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} placeholder={mode === 'sign-in' ? 'Ingresa tu contraseña' : 'Mínimo 8 caracteres'} required minLength={mode === 'sign-up' ? 8 : undefined} onInvalid={(event) => { if (mode === 'sign-up') event.currentTarget.setCustomValidity('La contraseña debe tener al menos 8 caracteres.') }} onInput={(event) => event.currentTarget.setCustomValidity('')} /></div></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <Button type="submit" disabled={pending} className="auth-submit">{pending ? 'Validando…' : mode === 'sign-up' ? 'Crear cuenta y unirme' : 'Iniciar sesión y unirme'}<ArrowRight data-icon="inline-end" /></Button>
          </form>
        </>}
        <p className="invite-expiry">El enlace es de un solo uso y vence en 7 días.</p>
      </section>
    </main>
  )
}
