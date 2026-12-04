'use server'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { parkingConfig, parkingVehicles } from '@/lib/db/schema'
import { and, count, desc, eq, isNull } from 'drizzle-orm'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('No autorizado')
  return session.user.id
}

function normalizePlate(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, '')
}

export async function registerEntry(input: { plate: string; vehicleType: 'auto' | 'moto' }) {
  const userId = await getUserId()
  if (!input || typeof input.plate !== 'string' || (input.vehicleType !== 'auto' && input.vehicleType !== 'moto')) {
    return { ok: false, error: 'Completa los datos del vehículo correctamente.' }
  }
  const plate = normalizePlate(input.plate)
  if (!/^[A-Z0-9-]{5,10}$/.test(plate)) {
    return { ok: false, error: 'Escribe una placa válida (5 a 10 caracteres).' }
  }
  if (input.vehicleType !== 'auto' && input.vehicleType !== 'moto') {
    return { ok: false, error: 'Selecciona un tipo de vehículo válido.' }
  }

  try {
    await db.transaction(async (tx) => {
      await tx.insert(parkingConfig).values({ userId }).onConflictDoNothing()
      const [settings] = await tx
        .select()
        .from(parkingConfig)
        .where(eq(parkingConfig.userId, userId))
        .for('update')
      const capacity = input.vehicleType === 'auto' ? settings.carCapacity : settings.motoCapacity
      const [occupied] = await tx
        .select({ total: count() })
        .from(parkingVehicles)
        .where(and(
          eq(parkingVehicles.userId, userId),
          eq(parkingVehicles.vehicleType, input.vehicleType),
          isNull(parkingVehicles.exitedAt),
        ))
      if (occupied.total >= capacity) throw new Error('CAPACITY_REACHED')

      const [duplicate] = await tx
        .select({ id: parkingVehicles.id })
        .from(parkingVehicles)
        .where(and(
          eq(parkingVehicles.userId, userId),
          eq(parkingVehicles.plate, plate),
          isNull(parkingVehicles.exitedAt),
        ))
        .limit(1)
      if (duplicate) throw new Error('VEHICLE_ALREADY_INSIDE')

      await tx.insert(parkingVehicles).values({
        id: crypto.randomUUID(),
        userId,
        plate,
        vehicleType: input.vehicleType,
      })
    })
    revalidatePath('/')
    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'CAPACITY_REACHED') {
      return { ok: false, error: 'El cupo de este tipo de vehículo ya está completo.' }
    }
    if (message === 'VEHICLE_ALREADY_INSIDE') {
      return { ok: false, error: 'Esta placa ya tiene un ingreso activo.' }
    }
    return { ok: false, error: 'No se pudo registrar la entrada. Inténtalo de nuevo.' }
  }
}

export async function registerExit(vehicleId: string) {
  const userId = await getUserId()
  if (typeof vehicleId !== 'string' || vehicleId.length > 36) {
    return { ok: false, error: 'El vehículo indicado no es válido.' }
  }
  const [vehicle] = await db
    .update(parkingVehicles)
    .set({ exitedAt: new Date() })
    .where(and(
      eq(parkingVehicles.id, vehicleId),
      eq(parkingVehicles.userId, userId),
      isNull(parkingVehicles.exitedAt),
    ))
    .returning({ id: parkingVehicles.id })
  if (!vehicle) return { ok: false, error: 'El vehículo ya salió o no está disponible.' }
  revalidatePath('/')
  return { ok: true }
}

export async function updateCapacity(input: { vehicleType: 'auto' | 'moto'; capacity: number }) {
  const userId = await getUserId()
  if (!input || (input.vehicleType !== 'auto' && input.vehicleType !== 'moto')) {
    return { ok: false, error: 'Selecciona un tipo de vehículo válido.' }
  }
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 5000) {
    return { ok: false, error: 'El cupo debe ser un número entre 1 y 5000.' }
  }

  const result = await db.transaction(async (tx) => {
    await tx.insert(parkingConfig).values({ userId }).onConflictDoNothing()
    await tx.select().from(parkingConfig).where(eq(parkingConfig.userId, userId)).for('update')
    const [occupied] = await tx
      .select({ total: count() })
      .from(parkingVehicles)
      .where(and(
        eq(parkingVehicles.userId, userId),
        eq(parkingVehicles.vehicleType, input.vehicleType),
        isNull(parkingVehicles.exitedAt),
      ))
    if (input.capacity < occupied.total) {
      return { ok: false, error: `Ya hay ${occupied.total} vehículos ocupando espacios.` }
    }
    await tx
      .update(parkingConfig)
      .set(input.vehicleType === 'auto'
        ? { carCapacity: input.capacity, updatedAt: new Date() }
        : { motoCapacity: input.capacity, updatedAt: new Date() })
      .where(eq(parkingConfig.userId, userId))
    return { ok: true as const }
  })
  if (result.ok) revalidatePath('/')
  return result
}

export async function getParkingSnapshot(userId: string) {
  await db.insert(parkingConfig).values({ userId }).onConflictDoNothing()
  const [settingsRows, recent] = await Promise.all([
    db.select().from(parkingConfig).where(eq(parkingConfig.userId, userId)).limit(1),
    db.select().from(parkingVehicles)
      .where(eq(parkingVehicles.userId, userId))
      .orderBy(desc(parkingVehicles.enteredAt))
      .limit(12),
  ])
  const settings = settingsRows[0]
  if (!settings) throw new Error('No se pudo cargar la configuración del estacionamiento.')
  const [cars, motos] = await Promise.all([
    db.select({ total: count() }).from(parkingVehicles).where(and(
      eq(parkingVehicles.userId, userId),
      eq(parkingVehicles.vehicleType, 'auto'),
      isNull(parkingVehicles.exitedAt),
    )),
    db.select({ total: count() }).from(parkingVehicles).where(and(
      eq(parkingVehicles.userId, userId),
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
