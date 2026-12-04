'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createCampusInvitation, createCampusInvitationsBatch, revokeCampusInvitation } from '@/app/actions/campus'
import { Button } from '@/components/ui/button'
import { Check, Copy, MailPlus, ShieldCheck, UserRound, X } from 'lucide-react'

type InviteRole = 'student' | 'director' | 'staff'
type InviteResult = { ok: boolean; email?: string; role?: InviteRole; error?: string; invitePath?: string }
type Props = {
  campusName: string
  members: { userId: string; name: string; email: string; role: string }[]
  invitations: { id: string; email: string; role: InviteRole; expiresAt: string }[]
}

const roleLabels: Record<InviteRole | 'admin', string> = { student: 'Alumno', director: 'Directivo', staff: 'Personal operativo', admin: 'Administración' }

function parseRosterCSV(content: string): { email: string; role: InviteRole }[] {
  const firstLine = content.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index]
    if (char === '"' && quoted && content[index + 1] === '"') { field += '"'; index += 1 }
    else if (char === '"') quoted = !quoted
    else if (char === delimiter && !quoted) { row.push(field.trim()); field = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && content[index + 1] === '\n') index += 1
      row.push(field.trim()); field = ''
      if (row.some(Boolean)) rows.push(row)
      row = []
    } else field += char
  }
  row.push(field.trim())
  if (row.some(Boolean)) rows.push(row)
  if (quoted) throw new Error('El archivo contiene comillas sin cerrar.')
  if (!rows.length) throw new Error('El archivo está vacío.')

  const normalize = (value: string) => value.replace(/^\uFEFF/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  const emailIndex = rows[0].findIndex((value) => ['email', 'correo', 'correo electronico'].includes(normalize(value)))
  const roleIndex = rows[0].findIndex((value) => ['role', 'rol', 'tipo'].includes(normalize(value)))
  if (emailIndex < 0 || roleIndex < 0) throw new Error('Incluye encabezados de columna «correo» y «rol».')
  const records = rows.slice(1).map((values, index) => {
    const email = values[emailIndex] ?? ''
    const roleValue = normalize(values[roleIndex] ?? '')
    const role: InviteRole | undefined = ['alumno', 'alumna', 'student'].includes(roleValue) ? 'student'
      : ['directivo', 'director', 'directora'].includes(roleValue) ? 'director'
      : ['personal', 'operativo', 'staff'].includes(roleValue) ? 'staff' : undefined
    if (!email || !role) throw new Error(`Revisa la fila ${index + 2}: requiere correo y un rol válido (alumno, directivo o personal).`)
    return { email, role }
  })
  if (!records.length) throw new Error('El archivo no contiene registros.')
  if (records.length > 100) throw new Error('El archivo admite un máximo de 100 registros.')
  return records
}

const formatExpiry = (value: string) => new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(new Date(value))

export function CampusManagement({ campusName, members, invitations }: Props) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<InviteRole>('staff')
  const [invitePath, setInvitePath] = useState('')
  const [batchResults, setBatchResults] = useState<InviteResult[]>([])
  const [batchMessage, setBatchMessage] = useState('')
  const [batchError, setBatchError] = useState('')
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
      const result = await createCampusInvitation({ email, role })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setInvitePath(result.invitePath)
      setEmail('')
      setMessage(`Invitación para ${roleLabels[role].toLowerCase()} creada. Comparte el enlace; vence en 7 días.`)
      router.refresh()
    })
  }

  async function importRoster(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setBatchError('')
    setBatchMessage('')
    setBatchResults([])
    if (file.size > 1024 * 1024) {
      setBatchError('El CSV no debe superar 1 MB.')
      event.target.value = ''
      return
    }
    let entries: { email: string; role: InviteRole }[]
    try {
      entries = parseRosterCSV(await file.text())
    } catch (cause) {
      setBatchError(cause instanceof Error ? cause.message : 'No se pudo leer el archivo.')
      event.target.value = ''
      return
    }
    startTransition(async () => {
      const result = await createCampusInvitationsBatch(entries)
      if (!result.ok) {
        setBatchError(result.error)
        return
      }
      setBatchResults(result.results)
      const created = result.results.filter((item) => item.ok).length
      setBatchMessage(`${created} de ${result.results.length} invitaciones creadas. Los enlaces vencen en 7 días.`)
      router.refresh()
    })
    event.target.value = ''
  }

  function downloadBatchCSV() {
    const safeCell = (value: string) => {
      const protectedValue = /^[=+@\-\t\r]/.test(value) ? `'${value}` : value
      return `"${protectedValue.replaceAll('"', '""')}"`
    }
    const rows = [
      ['correo', 'rol', 'estado', 'enlace', 'detalle'],
      ...batchResults.map((item) => [
        item.email ?? '',
        item.role ? roleLabels[item.role] : '',
        item.ok ? 'creada' : 'error',
        item.invitePath ? `${window.location.origin}${item.invitePath}` : '',
        item.error ?? '',
      ]),
    ]
    const csv = rows.map((row) => row.map(safeCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'invitaciones-campus.csv'
    anchor.click()
    URL.revokeObjectURL(url)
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
            <label className="form-field" htmlFor="staff-role"><span>Acceso</span><select id="staff-role" value={role} onChange={(event) => setRole(event.target.value as InviteRole)}><option value="staff">Personal operativo</option><option value="director">Directivo</option><option value="student">Alumno — consulta disponibilidad</option></select></label>
            <Button type="submit" disabled={pending} className="invite-submit"><MailPlus data-icon="inline-start" />{pending ? 'Creando enlace…' : 'Crear invitación'}</Button>
          </form>
          {invitePath && <div className="invite-link-box"><label htmlFor="invite-link">Enlace de invitación</label><div className="invite-link-row"><input id="invite-link" readOnly value={`${typeof window === 'undefined' ? '' : window.location.origin}${invitePath}`} onFocus={(event) => event.currentTarget.select()} /><Button type="button" variant="outline" onClick={copyInvite}><Copy data-icon="inline-start" />{copied ? 'Copiado' : 'Copiar'}</Button></div></div>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="form-success" role="status"><Check />{message}</p>}
        </article>

        <article className="panel csv-panel">
          <div className="panel-header"><div><span className="section-kicker">IMPORTACIÓN MASIVA</span><h2>Invitar desde CSV</h2></div><span className="panel-icon"><MailPlus /></span></div>
          <p className="panel-description">Sube una lista de hasta 100 personas. El CSV debe incluir las columnas <strong>correo</strong> y <strong>rol</strong> (alumno, directivo o personal).</p>
          <label className="csv-upload" htmlFor="campus-roster"><span>Seleccionar archivo CSV</span><input id="campus-roster" type="file" accept=".csv,text/csv" onChange={importRoster} disabled={pending} aria-describedby="csv-help" /></label>
          <span id="csv-help" className="csv-help">Se aceptan archivos de hasta 1 MB. Cada invitación crea un enlace de un solo uso válido durante 7 días.</span>
          {batchError && <p className="form-error" role="alert">{batchError}</p>}
          {batchMessage && <p className="form-success" role="status"><Check />{batchMessage}</p>}
          {batchResults.length > 0 && <div className="batch-results"><div className="batch-results-header"><strong>Resultados</strong><Button type="button" variant="outline" onClick={downloadBatchCSV}>Descargar CSV con enlaces</Button></div><ul>{batchResults.map((item, index) => <li key={`${item.email}-${index}`}><span><strong>{item.email}</strong><small>{item.role ? roleLabels[item.role] : ''}</small></span>{item.ok && item.invitePath ? <a href={`${typeof window === 'undefined' ? '' : window.location.origin}${item.invitePath}`}>Abrir invitación</a> : <span className="batch-error">{item.error ?? 'No creada'}</span>}</li>)}</ul></div>}
        </article>

        <article className="panel staff-panel">
          <div className="panel-header"><div><span className="section-kicker">EQUIPO DEL CAMPUS</span><h2>Personas con acceso</h2></div><span className="live-count">{members.length} <span>miembros</span></span></div>
          <div className="staff-list">
            {members.map((member) => <div className="staff-row" key={member.userId}><span className="staff-avatar"><UserRound /></span><span className="staff-identity"><strong>{member.name}</strong><span>{member.email}</span></span><span className={`role-badge ${member.role === 'admin' ? 'role-admin' : ''}`}>{roleLabels[member.role as keyof typeof roleLabels] ?? member.role}</span></div>)}
          </div>
          <div className="pending-heading"><span>INVITACIONES PENDIENTES</span><span>{invitations.length}</span></div>
          {invitations.length ? <div className="staff-list">
            {invitations.map((invitation) => <div className="staff-row" key={invitation.id}><span className="staff-avatar"><MailPlus /></span><span className="staff-identity"><strong>{invitation.email}</strong><span>{roleLabels[invitation.role]} · vence el {formatExpiry(invitation.expiresAt)}</span></span><button className="revoke-button" type="button" disabled={pending} onClick={() => cancelInvitation(invitation.id)} aria-label={`Cancelar invitación para ${invitation.email}`}><X /><span>Cancelar</span></button></div>)}
          </div> : <p className="empty-table">No hay invitaciones pendientes.</p>}
        </article>
      </div>
    </section>
  )
}
