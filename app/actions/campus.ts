'use server'

import { createHash, randomBytes } from 'node:crypto'
import { auth } from '@/lib/auth'
import { getCampusContext } from '@/lib/campus'
import { db } from '@/lib/db'
import { parkingCampusInvitations, parkingCampusMembers, parkingCampuses, user } from '@/lib/db/schema'
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export async function getCampusManagementSnapshot() {
  const context = await getCampusContext()
  if (context.role !== 'admin') throw new Error('No tienes permisos para administrar el campus.')

  const [members, invitations] = await Promise.all([
    db.select({ userId: user.id, name: user.name, email: user.email, role: parkingCampusMembers.role })
      .from(parkingCampusMembers)
      .innerJoin(user, eq(user.id, parkingCampusMembers.userId))
      .where(eq(parkingCampusMembers.campusId, context.campusId))
      .orderBy(asc(user.name)),
    db.select({ id: parkingCampusInvitations.id, email: parkingCampusInvitations.email, role: parkingCampusInvitations.role, expiresAt: parkingCampusInvitations.expiresAt })
      .from(parkingCampusInvitations)
      .where(and(
        eq(parkingCampusInvitations.campusId, context.campusId),
        isNull(parkingCampusInvitations.acceptedAt),
        isNull(parkingCampusInvitations.revokedAt),
        gt(parkingCampusInvitations.expiresAt, new Date()),
      ))
      .orderBy(asc(parkingCampusInvitations.createdAt)),
  ])

  return {
    members,
    invitations: invitations.map((invitation) => ({ ...invitation, expiresAt: invitation.expiresAt.toISOString() })),
  }
}

type CampusInviteRole = 'staff' | 'director' | 'student'

function isCampusInviteRole(value: unknown): value is CampusInviteRole {
  return value === 'staff' || value === 'director' || value === 'student'
}

async function createInvitation(context: Awaited<ReturnType<typeof getCampusContext>>, emailValue: unknown, roleValue: unknown) {
  if (typeof emailValue !== 'string') return { ok: false as const, error: 'Escribe un correo válido.' }
  const email = emailValue.trim().toLowerCase()
  if (roleValue !== undefined && !isCampusInviteRole(roleValue)) return { ok: false as const, error: 'Selecciona un tipo de acceso válido.' }
  const role = isCampusInviteRole(roleValue) ? roleValue : 'staff'
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false as const, error: 'Escribe un correo válido.' }
  }

  const [existingMember] = await db.select({ userId: user.id })
    .from(parkingCampusMembers)
    .innerJoin(user, eq(user.id, parkingCampusMembers.userId))
    .where(and(eq(parkingCampusMembers.campusId, context.campusId), sql`lower(${user.email}) = ${email}`))
    .limit(1)
  if (existingMember) return { ok: false as const, error: 'Esta persona ya pertenece al campus.' }

  const [pending] = await db.select({ id: parkingCampusInvitations.id })
    .from(parkingCampusInvitations)
    .where(and(
      eq(parkingCampusInvitations.campusId, context.campusId),
      eq(parkingCampusInvitations.email, email),
      isNull(parkingCampusInvitations.acceptedAt),
      isNull(parkingCampusInvitations.revokedAt),
      gt(parkingCampusInvitations.expiresAt, new Date()),
    ))
    .limit(1)
  if (pending) return { ok: false as const, error: 'Ya existe una invitación pendiente para ese correo.' }

  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  await db.insert(parkingCampusInvitations).values({
    id: crypto.randomUUID(), campusId: context.campusId, email, role,
    tokenHash: hashToken(token), createdBy: context.userId, expiresAt,
  })
  return { ok: true as const, email, role, invitePath: `/invite/${token}`, expiresAt: expiresAt.toISOString() }
}

export async function createCampusInvitation(input: { email: string; role?: CampusInviteRole }) {
  const context = await getCampusContext()
  if (context.role !== 'admin') return { ok: false as const, error: 'Solo administración puede invitar personas.' }
  const result = await createInvitation(context, input?.email, input?.role)
  if (result.ok) revalidatePath('/')
  return result
}

export async function createCampusInvitationsBatch(entries: { email: string; role: CampusInviteRole }[]) {
  const context = await getCampusContext()
  if (context.role !== 'admin') return { ok: false as const, error: 'Solo administración puede importar personas.' }
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 100) {
    return { ok: false as const, error: 'El archivo debe incluir entre 1 y 100 registros.' }
  }

  const seen = new Set<string>()
  const results = []
  for (const entry of entries) {
    const email = typeof entry?.email === 'string' ? entry.email.trim().toLowerCase() : ''
    const role = isCampusInviteRole(entry?.role) ? entry.role : undefined
    if (!role) {
      results.push({ ok: false as const, email, error: 'Selecciona un rol válido para cada invitación.' })
      continue
    }
    if (seen.has(email)) {
      results.push({ ok: false as const, email, role, error: 'El correo está duplicado en el archivo.' })
      continue
    }
    seen.add(email)
    const result = await createInvitation(context, email, role)
    results.push(result.ok ? result : { ...result, email, role })
  }
  if (results.some((result) => result.ok)) revalidatePath('/')
  return { ok: true as const, results }
}

export async function revokeCampusInvitation(invitationId: string) {
  const context = await getCampusContext()
  if (context.role !== 'admin') return { ok: false as const, error: 'Solo administración puede cancelar invitaciones.' }
  if (typeof invitationId !== 'string' || invitationId.length > 64) return { ok: false as const, error: 'La invitación indicada no es válida.' }

  const [revoked] = await db.update(parkingCampusInvitations)
    .set({ revokedAt: new Date() })
    .where(and(
      eq(parkingCampusInvitations.id, invitationId),
      eq(parkingCampusInvitations.campusId, context.campusId),
      isNull(parkingCampusInvitations.acceptedAt),
      isNull(parkingCampusInvitations.revokedAt),
    ))
    .returning({ id: parkingCampusInvitations.id })
  if (!revoked) return { ok: false as const, error: 'La invitación ya no está activa.' }
  revalidatePath('/')
  return { ok: true as const }
}

export async function getCampusInvitation(token: string) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 128) return null
  const [invitation] = await db.select({
    id: parkingCampusInvitations.id,
    campusId: parkingCampusInvitations.campusId,
    email: parkingCampusInvitations.email,
    expiresAt: parkingCampusInvitations.expiresAt,
    role: parkingCampusInvitations.role,
    campusName: parkingCampuses.name,
  })
    .from(parkingCampusInvitations)
    .innerJoin(parkingCampuses, eq(parkingCampuses.id, parkingCampusInvitations.campusId))
    .where(and(
      eq(parkingCampusInvitations.tokenHash, hashToken(token)),
      isNull(parkingCampusInvitations.acceptedAt),
      isNull(parkingCampusInvitations.revokedAt),
      gt(parkingCampusInvitations.expiresAt, new Date()),
    ))
    .limit(1)
  return invitation ? { email: invitation.email, campusName: invitation.campusName, role: invitation.role, expiresAt: invitation.expiresAt.toISOString() } : null
}

export async function acceptCampusInvitation(token: string) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return { ok: false as const, error: 'Inicia sesión con el correo invitado para continuar.' }
  if (typeof token !== 'string' || token.length < 32 || token.length > 128) return { ok: false as const, error: 'El enlace de invitación no es válido.' }

  const result = await db.transaction(async (tx) => {
    const [invitation] = await tx.select()
      .from(parkingCampusInvitations)
      .where(eq(parkingCampusInvitations.tokenHash, hashToken(token)))
      .for('update')
      .limit(1)

    if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) {
      return { ok: false as const, error: 'La invitación venció o ya no está activa.' }
    }
    if (invitation.email.toLowerCase() !== session.user.email.toLowerCase()) {
      return { ok: false as const, error: 'Inicia sesión con el correo al que se envió la invitación.' }
    }

    const [membership] = await tx.select({ campusId: parkingCampusMembers.campusId })
      .from(parkingCampusMembers)
      .where(eq(parkingCampusMembers.userId, session.user.id))
      .limit(1)
    if (membership && membership.campusId !== invitation.campusId) {
      return { ok: false as const, error: 'Esta cuenta ya pertenece a otro campus.' }
    }

    if (!membership) {
      await tx.insert(parkingCampusMembers).values({ campusId: invitation.campusId, userId: session.user.id, role: invitation.role })
    }
    await tx.update(parkingCampusInvitations)
      .set({ acceptedAt: new Date() })
      .where(eq(parkingCampusInvitations.id, invitation.id))
    return { ok: true as const }
  })

  if (result.ok) revalidatePath('/')
  return result
}
