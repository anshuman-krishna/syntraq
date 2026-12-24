import { asc, desc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { maintenanceRecords, vehicles } from '../db/schema'
import { newId } from '../utils/crypto'
import { fail } from '../utils/fail'
import { addDays } from '../../shared/time'
import { owned, type Actor } from './actor'
import { audit } from './audit'
import { emit } from './events'
import { broadcast } from './live'

type Vehicle = typeof vehicles.$inferSelect
type VehicleInput = Omit<Vehicle, 'id' | 'companyId' | 'createdAt'>
type RecordInput = Omit<typeof maintenanceRecords.$inferSelect, 'id' | 'companyId' | 'createdBy' | 'createdAt'>

const INSPECTION_VALID_DAYS = 365

const findVehicle = (companyId: string, id: string) => db.select().from(vehicles).where(owned(vehicles, companyId, id)).get()

export function listFleet(companyId: string) {
  const fleet = db.select().from(vehicles).where(eq(vehicles.companyId, companyId)).orderBy(asc(vehicles.name)).all()
    .map(({ companyId: _companyId, createdAt: _createdAt, ...vehicle }) => vehicle)
  const records = db.select().from(maintenanceRecords).where(eq(maintenanceRecords.companyId, companyId))
    .orderBy(desc(maintenanceRecords.date)).limit(500).all()
    .map(({ companyId: _companyId, createdBy: _createdBy, createdAt: _createdAt, ...record }) => record)
  return { vehicles: fleet, records }
}

function change(actor: Actor, vehicle: Vehicle, values: Partial<VehicleInput>) {
  db.update(vehicles).set(values).where(eq(vehicles.id, vehicle.id)).run()
  if (values.status && values.status !== vehicle.status) {
    emit(actor.companyId, 'vehicle.status_changed', { id: vehicle.id, name: vehicle.name, from: vehicle.status, to: values.status })
  }
}

export function saveVehicle(actor: Actor, input: VehicleInput, id?: string) {
  const existing = id ? findVehicle(actor.companyId, id) ?? fail(404, 'that vehicle doesn\'t exist') : null
  const savedId = existing?.id ?? newId()
  if (existing) change(actor, existing, input)
  else db.insert(vehicles).values({ ...input, id: savedId, companyId: actor.companyId }).run()
  audit(actor, existing ? 'fleet.updated' : 'fleet.added', 'vehicle', savedId, { name: input.name })
  broadcast(actor.companyId, { type: 'changed', topic: 'fleet', by: actor.id })
  return { id: savedId }
}

export function saveMaintenance(actor: Actor, input: RecordInput, id?: string) {
  const vehicle = findVehicle(actor.companyId, input.vehicleId) ?? fail(404, 'that vehicle doesn\'t exist')
  const existing = id
    ? db.select().from(maintenanceRecords).where(owned(maintenanceRecords, actor.companyId, id)).get() ?? fail(404, 'that record is gone')
    : null
  const savedId = existing?.id ?? newId()
  if (existing) db.update(maintenanceRecords).set(input).where(eq(maintenanceRecords.id, existing.id)).run()
  else db.insert(maintenanceRecords).values({ ...input, id: savedId, companyId: actor.companyId, createdBy: actor.id }).run()

  // the vehicle follows its paperwork: in the shop while work is under way, back out after
  const updates: Partial<VehicleInput> = {}
  if (input.status === 'in-progress') updates.status = 'maintenance'
  if (input.status === 'completed' && existing?.status !== 'completed') {
    if (vehicle.status === 'maintenance') updates.status = 'available'
    if (input.type === 'inspection') updates.inspectionDue = addDays(input.date, INSPECTION_VALID_DAYS)
    if (input.odometer && input.odometer > vehicle.mileage) updates.mileage = input.odometer
  }
  if (Object.keys(updates).length > 0) change(actor, vehicle, updates)

  audit(actor, existing ? 'maintenance.updated' : 'maintenance.added', 'maintenance', savedId, { vehicle: vehicle.name, type: input.type, status: input.status })
  broadcast(actor.companyId, { type: 'changed', topic: 'fleet', by: actor.id })
  return { id: savedId }
}
