import 'server-only'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { parkingCampusMembers, parkingCampuses } from '@/lib/db/schema'
import { INITIAL_ADMIN_EMAIL } from '@/lib/campus-config'
import { count, eq, sql } from 'drizzle-orm'
import { headers } from 'next/headers'

export type CampusRole = 'admin' | 'staff' | 'director' | 'student'

export async function getCampusContext() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('No autorizado')

  const [existing] = await db
    .select({ campusId: parkingCampusMembers.campusId, role: parkingCampusMembers.role })
    .from(parkingCampusMembers)
    .where(eq(parkingCampusMembers.userId, session.user.id))
    .limit(1)

  if (existing) {
    const [campus] = await db
      .select({ id: parkingCampuses.id, name: parkingCampuses.name })
      .from(parkingCampuses)
      .where(eq(parkingCampuses.id, existing.campusId))
      .limit(1)
    if (!campus) throw new Error('No se encontró el campus de esta cuenta.')
    return { userId: session.user.id, email: session.user.email, campusId: campus.id, campusName: campus.name, role: existing.role as CampusRole }
  }

  const campus = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(732041528)`)
    const [existingCampus] = await tx.select({ id: parkingCampuses.id }).from(parkingCampuses).limit(1)
    if (existingCampus) throw new Error('CAMPUS_MEMBERSHIP_REQUIRED')
    if (session.user.email.toLowerCase() !== INITIAL_ADMIN_EMAIL || !session.user.emailVerified) throw new Error('CAMPUS_ADMIN_BOOTSTRAP_REQUIRED')

    const id = `campus_${crypto.randomUUID()}`
    const name = session.user.name.trim() || 'Campus escolar'
    await tx.insert(parkingCampuses).values({ id, name, createdBy: session.user.id })
    await tx.insert(parkingCampusMembers).values({ campusId: id, userId: session.user.id, role: 'admin' })
    return { id, name }
  })

  return { userId: session.user.id, email: session.user.email, campusId: campus.id, campusName: campus.name, role: 'admin' as const }
}

export async function canCreateFirstCampus() {
  const [result] = await db.select({ total: count() }).from(parkingCampuses)
  return result.total === 0
}
