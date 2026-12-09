'use client'

import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Bike, CarFront, MapPinned } from 'lucide-react'

type VehicleType = 'auto' | 'moto'
type OccupantType = 'student' | 'teacher' | 'staff' | 'visitor' | 'other'
type ActiveSpot = {
  id: string
  plate: string | null
  vehicleType: VehicleType
  spotNumber: number | null
  assignedTo: string | null
  occupantType: OccupantType
}

type Props = {
  capacities: { auto: number; moto: number }
  activeParking: ActiveSpot[]
  canViewOccupants: boolean
}

const PAGE_SIZE = 80
const occupantLabels: Record<OccupantType, string> = {
  student: 'Estudiante',
  teacher: 'Docente',
  staff: 'Personal administrativo',
  visitor: 'Visitante',
  other: 'Sin especificar',
}

export function ParkingMap({ capacities, activeParking, canViewOccupants }: Props) {
  const [vehicleType, setVehicleType] = useState<VehicleType>('auto')
  const [page, setPage] = useState(0)
  const capacity = capacities[vehicleType]
  const occupied = useMemo(() => {
    const spots = new Map<number, ActiveSpot>()
    for (const vehicle of activeParking) {
      if (vehicle.vehicleType === vehicleType && vehicle.spotNumber !== null) {
        spots.set(vehicle.spotNumber, vehicle)
      }
    }
    return spots
  }, [activeParking, vehicleType])
  const pageCount = Math.max(1, Math.ceil(capacity / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const firstSpot = currentPage * PAGE_SIZE + 1
  const lastSpot = Math.min((currentPage + 1) * PAGE_SIZE, capacity)
  const spots = Array.from({ length: Math.max(0, lastSpot - firstSpot + 1) }, (_, index) => firstSpot + index)
  const occupiedCount = activeParking.filter((vehicle) => vehicle.vehicleType === vehicleType).length
  const freeCount = Math.max(capacity - occupiedCount, 0)
  const Icon = vehicleType === 'auto' ? CarFront : Bike

  function selectVehicle(type: VehicleType) {
    setVehicleType(type)
    setPage(0)
  }

  return (
    <section className="parking-map-panel panel" aria-labelledby="parking-map-title">
      <div className="parking-map-heading">
        <div>
          <span className="section-kicker">DISTRIBUCIÓN DE CAJONES</span>
          <h2 id="parking-map-title">Croquis del estacionamiento</h2>
          <p>Espacios disponibles y vehículos asignados por ubicación.</p>
        </div>
        <span className="map-total"><MapPinned aria-hidden="true" />{freeCount} libres</span>
      </div>

      <div className="parking-map-toolbar">
        <div className="map-type-switch" role="group" aria-label="Tipo de estacionamiento">
          <button type="button" aria-pressed={vehicleType === 'auto'} className={vehicleType === 'auto' ? 'map-type-active' : ''} onClick={() => selectVehicle('auto')}><CarFront aria-hidden="true" />Autos <span>{capacities.auto}</span></button>
          <button type="button" aria-pressed={vehicleType === 'moto'} className={vehicleType === 'moto' ? 'map-type-active' : ''} onClick={() => selectVehicle('moto')}><Bike aria-hidden="true" />Motos <span>{capacities.moto}</span></button>
        </div>
        <div className="map-legend" aria-label="Leyenda">
          <span><i className="legend-free" />Disponible</span>
          <span><i className="legend-occupied" />Ocupado</span>
          <span><i className="legend-staff" />Docente / administración</span>
        </div>
      </div>

      {capacity === 0 ? (
        <div className="map-empty">Configura la capacidad de este tipo de vehículo para generar el croquis.</div>
      ) : (
        <>
          <div className="parking-lot" role="list" aria-label={`Cajones para ${vehicleType === 'auto' ? 'automóviles' : 'motocicletas'}, del ${firstSpot} al ${lastSpot}`}>
            {spots.map((number) => {
              const vehicle = occupied.get(number)
              const employee = vehicle?.occupantType === 'teacher' || vehicle?.occupantType === 'staff'
              const description = !vehicle
                ? `Cajón ${number}, disponible`
                : canViewOccupants
                  ? `Cajón ${number}, ocupado por ${vehicle.assignedTo || 'persona sin asignar'}, ${occupantLabels[vehicle.occupantType]}, placa ${vehicle.plate || 'no disponible'}`
                  : `Cajón ${number}, ocupado`
              return (
                <div
                  key={number}
                  role="listitem"
                  tabIndex={0}
                  title={description}
                  aria-label={description}
                  className={`parking-spot ${vehicle ? employee ? 'parking-spot-staff' : 'parking-spot-occupied' : 'parking-spot-free'}`}
                >
                  <Icon aria-hidden="true" />
                  <span>{String(number).padStart(2, '0')}</span>
                </div>
              )
            })}
          </div>
          <div className="map-footer">
            <span>{occupiedCount} ocupados · {freeCount} disponibles</span>
            {pageCount > 1 && <div className="map-pagination" aria-label="Páginas del croquis">
              <button type="button" aria-label="Página anterior" disabled={currentPage === 0} onClick={() => setPage(Math.max(currentPage - 1, 0))}><ArrowLeft aria-hidden="true" /></button>
              <span>{currentPage + 1} / {pageCount}</span>
              <button type="button" aria-label="Página siguiente" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(Math.min(currentPage + 1, pageCount - 1))}><ArrowRight aria-hidden="true" /></button>
            </div>}
          </div>
        </>
      )}
      {!canViewOccupants && <p className="map-privacy-note">Por privacidad, los detalles de ocupantes solo están disponibles para personal autorizado.</p>}
    </section>
  )
}
