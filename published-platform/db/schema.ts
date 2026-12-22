import {integer, sqliteTable, text,index} from 'drizzle-orm/sqlite-core'
// Optional stage synchronization. Only redacted display frames and one pending tap per session.
export const screens=sqliteTable('screens',{
  presenter:text().primaryKey(), phone:text().notNull().unique(), analyst:text().notNull().unique(),
  seq:integer().notNull(), phoneFrame:text().notNull(), bankFrame:text().notNull(),
  tap:text(), expires:integer().notNull(), phoneSeen:integer(), bankSeen:integer()
},t=>[index('display_expiry').on(t.expires)])

// A signed-in host owns one private simulation. Invitations bind to an authenticated
// participant on first use. Access logs contain no account or payment payload.
export const labRooms=sqliteTable('guard_rooms',{
 id:text().primaryKey(),owner:text().notNull().unique(),version:integer().notNull(),
 state:text().notNull(),expires:integer().notNull()
},t=>[index('rooms_expiry').on(t.expires)])
export const labSeats=sqliteTable('guard_seats',{
 key:text().primaryKey(),room:text().notNull(),role:text().notNull(),uid:text(),
 until:integer().notNull(),seen:integer().notNull()
},t=>[index('seats_room').on(t.room),index('seats_expiry').on(t.until)])
export const labAudit=sqliteTable('guard_audit',{
 id:integer().primaryKey({autoIncrement:true}),room:text().notNull(),role:text().notNull(),actor:text().notNull(),
 verb:text().notNull(),version:integer().notNull(),stamp:integer().notNull()
},t=>[index('reads_room').on(t.room,t.id),index('reads_stamp').on(t.stamp)])
