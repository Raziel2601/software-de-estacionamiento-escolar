'use server'

import { getCampusContext } from '@/lib/campus'
import { db } from '@/lib/db'
import { parkingConfig, parkingVehicles } from '@/lib/db/schema'
import { and, count, desc, eq, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'

function normalizePlate(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, '')
}

async function ensureCampusConfig(userId: string, campusId: string) {
  const [existing] = await db.select({ userId: parkingConfig.userId })
    .from(parkingConfig)
    .where(eq(parkingConfig.campusId, campusId))
    .limit(1)
  if (existing) return
  await db.insert(parkingConfig).values({ userId, campusId, carCapacity: 100, motoCapacity: 150 }).onConflictDoNothing()
}

export async function registerEntry(input: { plate: string; vehicleType: 'auto' | 'moto' }) {
  const context = await getCampusContext()
  if (context.role === 'student') return { ok: false, error: 'Tu cuenta solo tiene permiso para consultar disponibilidad.' }
  if (!input || typeof input.plate !== 'string' || (input.vehicleType !== 'auto' && input.vehicleType !== 'moto')) {
    return { ok: false, error: 'Completa los datos del vehículo correctamente.' }
  }
  const plate = normalizePlate(input.plate)
  if (!/^[A-Z0-9-]{5,10}$/.test(plate)) {
    return { ok: false, error: 'Escribe una placa válida (5 a 10 caracteres).' }
  }

  try {
    await db.transaction(async (tx) => {
      await tx.insert(parkingConfig).values({ userId: context.userId, campusId: context.campusId, carCapacity: 100, motoCapacity: 150 }).onConflictDoNothing()
      const [settings] = await tx.select().from(parkingConfig)
        .where(eq(parkingConfig.campusId, context.campusId))
        .for('update')
      if (!settings) throw new Error('CONFIGURATION_MISSING')
      const capacity = input.vehicleType === 'auto' ? settings.carCapacity : settings.motoCapacity
      const [occupied] = await tx.select({ total: count() }).from(parkingVehicles).where(and(
        eq(parkingVehicles.campusId, context.campusId),
        eq(parkingVehicles.vehicleType, input.vehicleType),
        isNull(parkingVehicles.exitedAt),
      ))
      if (occupied.total >= capacity) throw new Error('CAPACITY_REACHED')

      const [duplicate] = await tx.select({ id: parkingVehicles.id }).from(parkingVehicles).where(and(
        eq(parkingVehicles.campusId, context.campusId),
        eq(parkingVehicles.plate, plate),
        isNull(parkingVehicles.exitedAt),
      )).limit(1)
      if (duplicate) throw new Error('VEHICLE_ALREADY_INSIDE')

      await tx.insert(parkingVehicles).values({
        id: crypto.randomUUID(),
        userId: context.userId,
        campusId: context.campusId,
        plate,
        vehicleType: input.vehicleType,
      })
    })
    revalidatePath('/')
    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'CAPACITY_REACHED') return { ok: false, error: 'El cupo de este tipo de vehículo ya está completo.' }
    if (message === 'VEHICLE_ALREADY_INSIDE') return { ok: false, error: 'Esta placa ya tiene un ingreso activo en el campus.' }
    return { ok: false, error: 'No se pudo registrar la entrada. Inténtalo de nuevo.' }
  }
}

export async function registerExit(vehicleId: string) {
  const context = await getCampusContext()
  if (context.role === 'student') return { ok: false, error: 'Tu cuenta solo tiene permiso para consultar disponibilidad.' }
  if (typeof vehicleId !== 'string' || vehicleId.length > 36) {
    return { ok: false, error: 'El vehículo indicado no es válido.' }
  }
  const [vehicle] = await db.update(parkingVehicles)
    .set({ exitedAt: new Date() })
    .where(and(
      eq(parkingVehicles.id, vehicleId),
      eq(parkingVehicles.campusId, context.campusId),
      isNull(parkingVehicles.exitedAt),
    ))
    .returning({ id: parkingVehicles.id })
  if (!vehicle) return { ok: false, error: 'El vehículo ya salió o no está disponible.' }
  revalidatePath('/')
  return { ok: true }
}

export async function updateCapacity(input: { vehicleType: 'auto' | 'moto'; capacity: number }) {
  const context = await getCampusContext()
  if (context.role !== 'admin') return { ok: false, error: 'Solo administración puede cambiar los cupos.' }
  if (!input || (input.vehicleType !== 'auto' && input.vehicleType !== 'moto')) {
    return { ok: false, error: 'Selecciona un tipo de vehículo válido.' }
  }
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 5000) {
    return { ok: false, error: 'El cupo debe ser un número entre 1 y 5000.' }
  }

  const result = await db.transaction(async (tx) => {
    await tx.insert(parkingConfig).values({ userId: context.userId, campusId: context.campusId, carCapacity: 100, motoCapacity: 150 }).onConflictDoNothing()
    const [settings] = await tx.select().from(parkingConfig)
      .where(eq(parkingConfig.campusId, context.campusId))
      .for('update')
    if (!settings) return { ok: false as const, error: 'No se encontró la configuración del campus.' }
    const [occupied] = await tx.select({ total: count() }).from(parkingVehicles).where(and(
      eq(parkingVehicles.campusId, context.campusId),
      eq(parkingVehicles.vehicleType, input.vehicleType),
      isNull(parkingVehicles.exitedAt),
    ))
    if (input.capacity < occupied.total) {
      return { ok: false as const, error: `Ya hay ${occupied.total} vehículos ocupando espacios.` }
    }
    await tx.update(parkingConfig)
      .set(input.vehicleType === 'auto'
        ? { carCapacity: input.capacity, updatedAt: new Date() }
        : { motoCapacity: input.capacity, updatedAt: new Date() })
      .where(eq(parkingConfig.campusId, context.campusId))
    return { ok: true as const }
  })
  if (result.ok) revalidatePath('/')
  return result
}

export async function getParkingSnapshot() {
  const context = await getCampusContext()
  await ensureCampusConfig(context.userId, context.campusId)
  const recentQuery = context.role === 'student'
    ? Promise.resolve([])
    : db.select().from(parkingVehicles)
      .where(eq(parkingVehicles.campusId, context.campusId))
      .orderBy(desc(parkingVehicles.enteredAt))
      .limit(50)
  const [settingsRows, recent] = await Promise.all([
    db.select().from(parkingConfig).where(eq(parkingConfig.campusId, context.campusId)).limit(1),
    recentQuery,
  ])
  const settings = settingsRows[0]
  if (!settings) throw new Error('No se pudo cargar la configuración del estacionamiento.')
  const [cars, motos] = await Promise.all([
    db.select({ total: count() }).from(parkingVehicles).where(and(
      eq(parkingVehicles.campusId, context.campusId),
      eq(parkingVehicles.vehicleType, 'auto'),
      isNull(parkingVehicles.exitedAt),
    )),
    db.select({ total: count() }).from(parkingVehicles).where(and(
      eq(parkingVehicles.campusId, context.campusId),
      eq(parkingVehicles.vehicleType, 'moto'),
      isNull(parkingVehicles.exitedAt),
    )),
  ])
  return {
    capacities: { auto: settings.carCapacity, moto: settings.motoCapacity },
    occupancy: { auto: cars[0].total, moto: motos[0].total },
    recent: recent.map((vehicle) => ({
      id: vehicle.id,
      plate: vehicle.plate,
      vehicleType: vehicle.vehicleType,
      enteredAt: vehicle.enteredAt.toISOString(),
      exitedAt: vehicle.exitedAt?.toISOString() ?? null,
    })),
  }
}
