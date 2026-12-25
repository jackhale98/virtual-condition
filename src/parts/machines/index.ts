import type { Drill } from './drill'
import type { GearPair } from './gear-pair'
import type { Kit } from './kit'

/*
 * What a part works in, when that is more than one other part. A machine has a sheet of its own, which
 * says what it needs, and it runs on the bench once the shop has made the part.
 */
export type Machine = GearPair | Drill | Kit
export const isKit = (machine: Machine): machine is Kit => 'pieces' in machine

export type { Drill } from './drill'
export * from './gear-pair'
export { aileronKit } from './aileron'
export { type ModuleFit, moduleKit } from './battery-module'
export { bucketKit } from './bucket'
export { dieselKit } from './diesel'
export { discBrakeKit } from './disc-brake'
export { elevatorKit } from './elevator'
export { engineKit } from './engine'
export { feedPumpKit } from './feed-pump'
export { laserPrinterKit } from './laser-printer'
export { reactorKit } from './reactor'
export { reactorVesselKit, type VesselFit, vesselScale } from './reactor-vessel'
export { turbochargerKit, type TurbochargerSpec } from './turbocharger'
export type { Kit }
