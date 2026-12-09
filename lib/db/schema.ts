import { boolean, integer, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  role: text('role').notNull().default('user'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expiresAt').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId').notNull().references(() => user.id, { onDelete: 'cascade' }),
})

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: text('userId').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('accessToken'),
  refreshToken: text('refreshToken'),
  idToken: text('idToken'),
  accessTokenExpiresAt: timestamp('accessTokenExpiresAt'),
  refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expiresAt').notNull(),
  createdAt: timestamp('createdAt').defaultNow(),
  updatedAt: timestamp('updatedAt').defaultNow(),
})

export const parkingCampuses = pgTable('parking_campuses', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdBy: text('createdBy').notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
})

export const parkingCampusMembers = pgTable('parking_campus_members', {
  campusId: text('campusId').notNull(),
  userId: text('userId').notNull(),
  role: text('role', { enum: ['admin', 'staff', 'director', 'student'] }).notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.campusId, table.userId] }),
  uniqueIndex('parking_campus_members_user_id_key').on(table.userId),
])

export const parkingCampusInvitations = pgTable('parking_campus_invitations', {
  id: text('id').primaryKey(),
  campusId: text('campusId').notNull(),
  email: text('email').notNull(),
  role: text('role', { enum: ['staff', 'director', 'student'] }).notNull().default('staff'),
  tokenHash: text('tokenHash').notNull().unique(),
  createdBy: text('createdBy').notNull(),
  expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('acceptedAt', { withTimezone: true }),
  revokedAt: timestamp('revokedAt', { withTimezone: true }),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
})

export const parkingConfig = pgTable('parking_config', {
  userId: text('userId').primaryKey(),
  campusId: text('campusId').notNull().unique(),
  carCapacity: integer('carCapacity').notNull().default(100),
  motoCapacity: integer('motoCapacity').notNull().default(150),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
})

export const parkingVehicles = pgTable('parking_vehicles', {
  id: text('id').primaryKey(),
  userId: text('userId').notNull(),
  campusId: text('campusId').notNull(),
  plate: text('plate').notNull(),
  vehicleType: text('vehicleType', { enum: ['auto', 'moto'] }).notNull(),
  spotNumber: integer('spotNumber'),
  assignedTo: text('assignedTo'),
  occupantType: text('occupantType', { enum: ['student', 'teacher', 'staff', 'visitor', 'other'] as const }).notNull().default('other'),
  enteredAt: timestamp('enteredAt', { withTimezone: true }).notNull().defaultNow(),
  exitedAt: timestamp('exitedAt', { withTimezone: true }),
})
