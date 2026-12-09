'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import { registerEntry, registerExit, updateCapacity } from '@/app/actions/parking'
import { CampusManagement } from '@/components/campus-management'
import { ParkingMap } from '@/components/parking-map'
import { Button } from '@/components/ui/button'
import {
  ArrowLeftRight, ArrowRight, ArrowUpRight, Bike, Check, CircleAlert, Clock3,
  DoorOpen, Gauge, LayoutDashboard, LogOut, Menu, ParkingCircle, ParkingSquare,
  Plus, ShieldCheck, SlidersHorizontal, CarFront,
} from 'lucide-react'

type OccupantType = 'student' | 'teacher' | 'staff' | 'visitor' | 'other'
type Snapshot = {
  capacities: { auto: number; moto: number }
  occupancy: { auto: number; moto: number }
  activeParking: { id: string; plate: string | null; vehicleType: 'auto' | 'moto'; spotNumber: number | null; assignedTo: string | null; occupantType: OccupantType; enteredAt: string }[]
  recent: { id: string; plate: string; vehicleType: string; enteredAt: string; exitedAt: string | null; assignedTo: string | null; occupantType: OccupantType; spotNumber: number | null }[]
}

type Props = {
  snapshot: Snapshot
  name: string
  email: string
  campusName: string
  role: 'admin' | 'staff' | 'director' | 'student'
  campusManagement: {
    members: { userId: string; name: string; email: string; role: string }[]
    invitations: { id: string; email: string; role: 'staff' | 'director' | 'student'; expiresAt: string }[]
  } | null
}
type Section = 'resumen' | 'movimientos' | 'ajustes' | 'personal'

const formatTime = (date: string) => new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' }).format(new Date(date))
const formatDate = (date: string) => new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short' }).format(new Date(date))

export function ParkingDashboard({ snapshot, name, email, campusName, role, campusManagement }: Props) {
  const router = useRouter()
  const [section, setSection] = useState<Section>('resumen')
  const [vehicleType, setVehicleType] = useState<'auto' | 'moto'>('auto')
  const [plate, setPlate] = useState('')
  const [assignedTo, setAssignedTo] = useState('')
  const [occupantType, setOccupantType] = useState<Exclude<OccupantType, 'other'>>('student')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const available = useMemo(() => ({
    auto: Math.max(snapshot.capacities.auto - snapshot.occupancy.auto, 0),
    moto: Math.max(snapshot.capacities.moto - snapshot.occupancy.moto, 0),
  }), [snapshot])
  const totalCapacity = snapshot.capacities.auto + snapshot.capacities.moto
  const totalOccupied = snapshot.occupancy.auto + snapshot.occupancy.moto
  const totalAvailable = Math.max(totalCapacity - totalOccupied, 0)
  const isFull = totalAvailable === 0 && totalCapacity > 0
  const needsCapacitySetup = snapshot.capacities.auto === 0 || snapshot.capacities.moto === 0
  const activeVehicles = snapshot.activeParking
  const today = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

  function submitEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    startTransition(async () => {
      const result = await registerEntry({ plate, vehicleType, assignedTo, occupantType })
      if (!result.ok) {
        setError(result.error ?? 'No se pudo registrar el vehículo.')
        return
      }
      setNotice(`Entrada registrada: ${plate.trim().toUpperCase()} · Cajón ${result.spotNumber}`)
      setPlate('')
      setAssignedTo('')
      router.refresh()
    })
  }

  function exitVehicle(id: string) {
    setError('')
    setNotice('')
    startTransition(async () => {
      const result = await registerExit(id)
      if (!result.ok) {
        setError(result.error ?? 'No se pudo registrar la salida.')
        return
      }
      setNotice('Salida registrada correctamente.')
      router.refresh()
    })
  }

  async function handleSignOut() {
    await authClient.signOut()
    router.push('/sign-in')
    router.refresh()
  }

  const navItems: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'resumen', label: role === 'student' ? 'Disponibilidad' : 'Resumen', icon: LayoutDashboard },
    ...(role !== 'student' ? [{ id: 'movimientos' as const, label: 'Movimientos', icon: ArrowLeftRight }] : []),
    ...(role === 'admin' ? [{ id: 'ajustes' as const, label: 'Configurar cupos', icon: SlidersHorizontal }] : []),
    ...(role === 'admin' ? [{ id: 'personal' as const, label: 'Personal', icon: ShieldCheck }] : []),
  ]

  return (
    <div className="dashboard-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="#inicio" aria-label="CampusPark inicio"><span className="brand-mark"><ParkingSquare /></span><span>Campus<span className="brand-light">Park</span></span></a>
        <div className="school-label"><span className="school-indicator" /><span className="school-name">{campusName}</span></div>
        <nav className="side-nav" aria-label="Navegación principal">
          <span className="nav-caption">ESTACIONAMIENTO</span>
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={`nav-link ${section === id ? 'nav-link-active' : ''}`} onClick={() => { setSection(id); setMobileMenuOpen(false) }}>
              <Icon aria-hidden="true" /><span>{label}</span>{id === 'resumen' && <span className="nav-live" aria-label="En vivo" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-status"><span className="status-pulse" /><span>Control activo</span><span className="status-meta">EN VIVO</span></div>
          <div className="profile-row"><div className="profile-avatar">{name.slice(0, 1).toUpperCase()}</div><div className="profile-info"><strong>{name}</strong><span>{email}</span></div><button className="icon-button" aria-label="Cerrar sesión" onClick={handleSignOut}><LogOut /></button></div>
        </div>
      </aside>
      <main className="dashboard-main" id="inicio">
        <header className="topbar">
          <button className="mobile-menu-button" aria-label="Abrir menú" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}><Menu /></button>
          <div className="breadcrumb"><span>CampusPark</span><span className="breadcrumb-slash">/</span><strong>{navItems.find((item) => item.id === section)?.label}</strong></div>
          <div className="topbar-right"><span className="date-label">{today}</span><span className="topbar-divider" /><span className="topbar-live"><span className="status-pulse" />Datos en vivo</span></div>
        </header>
        <div className="page-content">
          <div className="page-heading">
            <div><p className="eyebrow">PANEL DE CONTROL <span>•</span> {today}</p><h1>{section === 'resumen' ? 'Estacionamiento' : section === 'movimientos' ? 'Registro de movimientos' : section === 'ajustes' ? 'Configurar capacidad' : 'Personal del campus'}</h1><p className="page-subtitle">{role === 'student' ? 'Consulta en tiempo real los espacios disponibles en tu campus.' : section === 'resumen' ? 'Consulta la ocupación y administra cada acceso.' : section === 'movimientos' ? 'Entradas y salidas registradas en la jornada.' : section === 'ajustes' ? 'Define el número de espacios disponibles por vehículo.' : 'Administra quién puede operar el estacionamiento compartido.'}</p></div>
            <div className="heading-actions"><div className="system-chip"><ShieldCheck /><span>{role === 'student' ? 'Solo consulta' : 'Acceso seguro'}</span></div>{role !== 'student' && <Button onClick={() => { setSection('resumen'); document.getElementById('entry-plate')?.focus() }} className="primary-action"><Plus data-icon="inline-start" /> Registrar entrada</Button>}</div>
          </div>

          {needsCapacitySetup && <div className="full-alert" role="status"><CircleAlert /><div><strong>Configura la capacidad real</strong><span>Define los espacios disponibles de autos y motocicletas para empezar.</span></div><button className="alert-tag alert-action" type="button" onClick={() => setSection('ajustes')}>CONFIGURAR AHORA</button></div>}
          {isFull && <div className="full-alert" role="status"><CircleAlert /><div><strong>Estacionamiento completo</strong><span>No hay espacios disponibles en este momento.</span></div><span className="alert-tag">CAPACIDAD MÁXIMA</span></div>}
          {!isFull && totalAvailable <= 5 && totalCapacity > 0 && <div className="full-alert near-full" role="status"><CircleAlert /><div><strong>Quedan pocos espacios</strong><span>Solo hay {totalAvailable} {totalAvailable === 1 ? 'lugar disponible' : 'lugares disponibles'} en total.</span></div><span className="alert-tag">AFORO ALTO</span></div>}

          {section === 'resumen' && <>
            <section className="overview-grid" aria-label="Resumen de ocupación">
              <article className="occupancy-card total-card">
                <div className="metric-top"><span className="metric-label">LUGARES DISPONIBLES</span><span className="metric-icon"><ParkingCircle /></span></div>
                <div className="total-number-row"><strong>{totalAvailable}</strong><span>de {totalCapacity} espacios</span></div>
                <div className="occupancy-track" aria-label={`${totalOccupied} de ${totalCapacity} espacios ocupados`}><span style={{ width: `${totalCapacity ? Math.min((totalOccupied / totalCapacity) * 100, 100) : 0}%` }} /></div>
                <div className="metric-foot"><span>{totalOccupied} ocupados</span><span>{totalCapacity ? Math.round((totalOccupied / totalCapacity) * 100) : 0}% de ocupación</span></div>
              </article>
              <VehicleMetric type="auto" occupied={snapshot.occupancy.auto} capacity={snapshot.capacities.auto} available={available.auto} />
              <VehicleMetric type="moto" occupied={snapshot.occupancy.moto} capacity={snapshot.capacities.moto} available={available.moto} />
            </section>

            <ParkingMap capacities={snapshot.capacities} activeParking={snapshot.activeParking} canViewOccupants={role !== 'student'} />

            {role === 'student' ? <div className="student-access-note" role="note"><ShieldCheck /><span>Tu acceso permite consultar la disponibilidad del campus. El registro y la bitácora de vehículos están reservados para el personal autorizado.</span></div> : <section className="content-grid">
              <article className="panel entry-panel" id="registro">
                <div className="panel-header"><div><span className="section-kicker">ACCESO</span><h2>Registrar entrada</h2></div><span className="panel-icon"><DoorOpen /></span></div>
                <p className="panel-description">Agrega el vehículo al estacionamiento para actualizar los espacios disponibles.</p>
                <form className="entry-form" onSubmit={submitEntry}>
                  <fieldset className="vehicle-picker"><legend>Tipo de vehículo</legend><div className="vehicle-options">
                    <button type="button" aria-pressed={vehicleType === 'auto'} className={`vehicle-option ${vehicleType === 'auto' ? 'vehicle-option-active' : ''}`} onClick={() => setVehicleType('auto')}><CarFront /><span>Automóvil</span></button>
                    <button type="button" aria-pressed={vehicleType === 'moto'} className={`vehicle-option ${vehicleType === 'moto' ? 'vehicle-option-active' : ''}`} onClick={() => setVehicleType('moto')}><Bike /><span>Motocicleta</span></button>
                  </div></fieldset>
                  <label className="plate-field" htmlFor="entry-plate"><span>Placa del vehículo</span><input id="entry-plate" value={plate} onChange={(event) => setPlate(event.target.value.toUpperCase())} placeholder="Ej. ABC-1234" maxLength={10} autoComplete="off" required /><small>La placa se guarda en mayúsculas.</small></label>
                  <label className="plate-field" htmlFor="entry-assigned-to"><span>Persona asignada</span><input id="entry-assigned-to" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} placeholder="Nombre completo" minLength={2} maxLength={100} autoComplete="name" required /></label>
                  <label className="plate-field" htmlFor="entry-occupant-type"><span>Tipo de persona</span><select id="entry-occupant-type" value={occupantType} onChange={(event) => setOccupantType(event.target.value as Exclude<OccupantType, 'other'>)} required><option value="student">Estudiante</option><option value="teacher">Docente</option><option value="staff">Personal administrativo</option><option value="visitor">Visitante</option></select></label>
                  {error && <p className="form-error" role="alert">{error}</p>}
                  {notice && <p className="form-success" role="status"><Check />{notice}</p>}
                  <Button type="submit" size="lg" disabled={pending || available[vehicleType] === 0} className="submit-entry">{pending ? 'Registrando…' : available[vehicleType] === 0 ? 'Sin espacios disponibles' : 'Confirmar entrada'}<ArrowRight data-icon="inline-end" /></Button>
                </form>
                <div className="entry-note"><ShieldCheck /><span>El sistema validará el cupo antes de confirmar.</span></div>
              </article>

              <article className="panel live-panel">
                <div className="panel-header"><div><span className="section-kicker">OCUPACIÓN ACTUAL</span><h2>Vehículos dentro</h2></div><span className="live-count">{activeVehicles.length} <span>activos</span></span></div>
                {activeVehicles.length === 0 ? <div className="empty-state"><ParkingSquare /><strong>Aún no hay vehículos</strong><span>Registra una entrada para comenzar.</span></div> : <div className="vehicle-list">
                  {activeVehicles.slice(0, 7).map((vehicle) => <div className="vehicle-row" key={vehicle.id}><div className="vehicle-type-icon">{vehicle.vehicleType === 'auto' ? <CarFront /> : <Bike />}</div><div className="vehicle-info"><strong>{vehicle.plate}</strong><span>{vehicle.vehicleType === 'auto' ? 'Automóvil' : 'Motocicleta'}</span></div><div className="vehicle-entered"><span>Entrada</span><strong>{formatTime(vehicle.enteredAt)}</strong></div><button className="exit-button" type="button" disabled={pending} onClick={() => exitVehicle(vehicle.id)} aria-label={`Registrar salida de ${vehicle.plate}`}><ArrowUpRight /><span>Salida</span></button></div>)}
                </div>}
                {activeVehicles.length > 7 && <button className="view-all" onClick={() => setSection('movimientos')}>Ver todos los movimientos<ArrowRight /></button>}
              </article>
            </section>}

            {role !== 'student' && <section className="activity-panel panel">
              <div className="panel-header"><div><span className="section-kicker">BITÁCORA</span><h2>Actividad reciente</h2></div><button className="text-action" onClick={() => setSection('movimientos')}>Ver registro completo<ArrowRight /></button></div>
              <ActivityTable vehicles={snapshot.recent.slice(0, 5)} />
            </section>}
          </>}

          {section === 'movimientos' && <section className="panel full-panel"><div className="panel-header"><div><span className="section-kicker">BITÁCORA DEL ESTACIONAMIENTO</span><h2>Últimos movimientos</h2></div><span className="live-count">{snapshot.recent.length} <span>registros</span></span></div><ActivityTable vehicles={snapshot.recent} /></section>}
          {section === 'ajustes' && <CapacitySettings capacities={snapshot.capacities} occupied={snapshot.occupancy} />}
          {section === 'personal' && role === 'admin' && campusManagement && <CampusManagement campusName={campusName} members={campusManagement.members} invitations={campusManagement.invitations} />}

          <footer className="page-footer"><span>CampusPark <span className="footer-dot">•</span> Control de estacionamiento</span><span>Los datos se guardan de forma segura</span></footer>
        </div>
      </main>
    </div>
  )
}

function VehicleMetric({ type, occupied, capacity, available }: { type: 'auto' | 'moto'; occupied: number; capacity: number; available: number }) {
  const label = type === 'auto' ? 'AUTOMÓVILES' : 'MOTOCICLETAS'
  const Icon = type === 'auto' ? CarFront : Bike
  const percent = capacity ? Math.min(Math.round((occupied / capacity) * 100), 100) : 0
  return <article className="occupancy-card vehicle-metric"><div className="metric-top"><span className="metric-label">{label}</span><span className="metric-icon"><Icon /></span></div><div className="vehicle-metric-row"><strong>{available}</strong><span>libres</span></div><div className="metric-occupancy">{occupied} ocupados <span>/</span> {capacity} espacios</div><div className="occupancy-track"><span style={{ width: `${percent}%` }} /></div><div className="metric-foot"><span>{percent === 100 ? 'Cupo completo' : 'Disponibilidad'}</span><span>{percent}%</span></div></article>
}

function ActivityTable({ vehicles }: { vehicles: Props['snapshot']['recent'] }) {
  if (!vehicles.length) return <div className="empty-table">Todavía no hay movimientos registrados.</div>
  return <div className="table-wrap"><table><thead><tr><th>VEHÍCULO</th><th>PLACA</th><th>HORA DE ENTRADA</th><th>ESTADO</th><th>HORA DE SALIDA</th></tr></thead><tbody>{vehicles.map((vehicle) => <tr key={vehicle.id}><td><span className="table-vehicle-icon">{vehicle.vehicleType === 'auto' ? <CarFront /> : <Bike />}</span>{vehicle.vehicleType === 'auto' ? 'Automóvil' : 'Motocicleta'}</td><td><strong className="plate-code">{vehicle.plate}</strong></td><td><span className="time-cell"><Clock3 />{formatTime(vehicle.enteredAt)} <small>{formatDate(vehicle.enteredAt)}</small></span></td><td><span className={`state-pill ${vehicle.exitedAt ? 'state-out' : 'state-in'}`}><span />{vehicle.exitedAt ? 'Salió' : 'Dentro'}</span></td><td>{vehicle.exitedAt ? <span className="time-cell">{formatTime(vehicle.exitedAt)} <small>{formatDate(vehicle.exitedAt)}</small></span> : <span className="dash-cell">—</span>}</td></tr>)}</tbody></table></div>
}

function CapacitySettings({ capacities, occupied }: { capacities: Snapshot['capacities']; occupied: Snapshot['occupancy'] }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  function save(event: React.FormEvent<HTMLFormElement>, vehicleType: 'auto' | 'moto') {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const capacity = Number(form.get('capacity'))
    setError('')
    setMessage('')
    startTransition(async () => {
      const result = await updateCapacity({ vehicleType, capacity })
      if (!result.ok) { setError(result.error ?? 'No se pudo actualizar el cupo.'); return }
      setMessage('Capacidad actualizada.')
      router.refresh()
    })
  }

  return <section className="settings-grid">
    <article className="panel settings-intro"><span className="settings-art"><Gauge /></span><span className="section-kicker">AJUSTES DEL CAMPUS</span><h2>Define los lugares físicos disponibles.</h2><p>El cupo máximo sirve para calcular automáticamente cuántos espacios quedan y evitar registrar vehículos cuando ya no hay lugar.</p><div className="settings-callout"><CircleAlert /><span>No podrás reducir el cupo por debajo de la cantidad de vehículos que ya están dentro.</span></div></article>
    <div className="settings-forms">
      <CapacityForm title="Automóviles" type="auto" capacity={capacities.auto} occupied={occupied.auto} icon={<CarFront />} pending={pending} onSubmit={save} />
      <CapacityForm title="Motocicletas" type="moto" capacity={capacities.moto} occupied={occupied.moto} icon={<Bike />} pending={pending} onSubmit={save} />
      {error && <p className="form-error settings-feedback" role="alert">{error}</p>}{message && <p className="form-success settings-feedback" role="status"><Check />{message}</p>}
    </div>
  </section>
}

function CapacityForm({ title, type, capacity, occupied, icon, pending, onSubmit }: { title: string; type: 'auto' | 'moto'; capacity: number; occupied: number; icon: React.ReactNode; pending: boolean; onSubmit: (event: React.FormEvent<HTMLFormElement>, type: 'auto' | 'moto') => void }) {
  return (
    <form className="panel capacity-form" onSubmit={(event) => onSubmit(event, type)}><div className="capacity-head"><span className="metric-icon">{icon}</span><div><h3>{title}</h3><p>{occupied} espacios ocupados actualmente</p></div><span className="capacity-current">{Math.max(capacity - occupied, 0)} <small>libres</small></span></div><label className="form-field"><span>Capacidad total</span><div className="capacity-input"><input type="number" name="capacity" min={Math.max(occupied, 1)} max="5000" defaultValue={capacity} required /><span>espacios</span></div></label><Button type="submit" variant="outline" disabled={pending} className="save-capacity">{pending ? 'Guardando…' : 'Guardar capacidad'}<ArrowRight data-icon="inline-end" /></Button></form>
  )
}
