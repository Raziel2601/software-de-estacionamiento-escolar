'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { ArrowRight, LockKeyhole, Mail, ParkingSquare, UserRound } from 'lucide-react'

export function SignInForm({ canCreateCampus, invitationRequired = false, initialAdminEmail, setupRequired = false, sessionPresent = false }: { canCreateCampus: boolean; invitationRequired?: boolean; initialAdminEmail?: string; setupRequired?: boolean; sessionPresent?: boolean }) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState(initialAdminEmail ?? '')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  async function signOutCurrentAccount() {
    await authClient.signOut()
    router.refresh()
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    setError('')
    startTransition(async () => {
      const result = mode === 'sign-up'
        ? await authClient.signUp.email({ name, email, password })
        : await authClient.signIn.email({ email, password })
      if (result.error) {
        setError('No se pudo iniciar sesión. Revisa tus datos o intenta con otro correo.')
        return
      }
      router.push('/')
      router.refresh()
    })
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="auth-heading">
        <div className="auth-brand"><span className="brand-mark"><ParkingSquare /></span><span>Campus<span className="brand-light">Park</span></span></div>
        <div className="auth-intro">
          <p className="eyebrow">CONTROL DE ACCESO ESCOLAR</p>
          <h1 id="auth-heading">{mode === 'sign-in' ? 'Bienvenido de nuevo.' : 'Crea tu acceso administrador.'}</h1>
          <p>{mode === 'sign-up' ? 'Configura el campus y comienza con cupos iniciales de 100 autos y 150 motos.' : 'Consulta la disponibilidad y administra el estacionamiento de tu escuela.'}</p>
        </div>
        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'sign-up' && <label className="form-field"><span>Nombre completo</span><div className="input-wrap"><UserRound /><input name="name" autoComplete="name" placeholder="Nombre de administración" required minLength={2} /></div></label>}
          <label className="form-field"><span>Correo electrónico</span><div className="input-wrap"><Mail /><input name="email" type="email" autoComplete="email" placeholder="nombre@escuela.edu" value={email} onChange={(event) => setEmail(event.target.value)} readOnly={mode === 'sign-up' && Boolean(initialAdminEmail)} required /></div></label>
          <label className="form-field"><span>Contraseña</span><div className="input-wrap"><LockKeyhole /><input name="password" type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} placeholder={mode === 'sign-in' ? 'Ingresa tu contraseña' : 'Mínimo 8 caracteres'} required minLength={mode === 'sign-up' ? 8 : undefined} onInvalid={(event) => { if (mode === 'sign-up') event.currentTarget.setCustomValidity('La contraseña debe tener al menos 8 caracteres.') }} onInput={(event) => event.currentTarget.setCustomValidity('')} /></div></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <Button type="submit" size="lg" disabled={pending} className="auth-submit">{pending ? 'Procesando…' : mode === 'sign-in' ? 'Iniciar sesión' : 'Crear cuenta'}<ArrowRight data-icon="inline-end" /></Button>
        </form>
        {canCreateCampus && <p className="auth-switch">{mode === 'sign-in' ? '¿Primera vez aquí?' : '¿Ya tienes una cuenta?'}{' '}<button type="button" onClick={() => { setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in'); setEmail(initialAdminEmail ?? ''); setError('') }}>{mode === 'sign-in' ? 'Crear cuenta de administración' : 'Iniciar sesión'}</button></p>}
        {setupRequired && <p className="auth-invitation-note" role="status">El primer campus solo puede configurarse con la cuenta administradora autorizada.</p>}
        {invitationRequired && <p className="auth-invitation-note" role="status">Esta cuenta aún no pertenece a un campus. Solicita un enlace de invitación a la administración.</p>}
        {(setupRequired || invitationRequired) && sessionPresent && <Button type="button" variant="outline" onClick={signOutCurrentAccount} className="auth-submit">Cerrar sesión para cambiar de cuenta</Button>}
        <p className="auth-footnote">Acceso exclusivo para personal autorizado de la escuela.</p>
      </section>
      <aside className="auth-aside" aria-label="Información del sistema">
        <img className="auth-campus-image" src="/parking-campus.png" alt="Estacionamiento ordenado en un campus escolar" />
        <div className="aside-copy"><p className="eyebrow">CADA ESPACIO CUENTA</p><h2>Un estacionamiento más ordenado empieza aquí.</h2><p>Consulta lugares disponibles y lleva el control de cada entrada y salida en tiempo real.</p></div>
        <div className="aside-bottom"><span>PLATAFORMA DE OPERACIONES</span><span>01 / 01</span></div>
      </aside>
    </main>
  )
}
