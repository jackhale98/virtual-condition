import type { Rule } from '../types'
import { datumExists } from './datum-exists'
import { datumListedOnce } from './datum-listed-once'
import { flatPrimaryHasNoSize } from './flat-primary-has-no-size'
import { formNoDatums } from './form-no-datums'
import { judgedYet } from './judged-yet'
import { modifierNeedsSize } from './modifier-needs-size'
import { orientationNeedsDatum } from './orientation-needs-datum'
import { patternLocated } from './pattern-located'
import { positionNeedsDatum } from './position-needs-datum'
import { positionNeedsRoundZone } from './position-needs-round-zone'
import { positionOnSize } from './position-on-size'
import { removedIn2018 } from './removed-in-2018'
import { sizeLimitsInOrder } from './size-limits-in-order'
import { usableValues } from './usable-values'
import { zeroNeedsModifier } from './zero-needs-modifier'

/** In the order a player should hear about them. */
export const rules: readonly Rule[] = [
  usableValues,
  sizeLimitsInOrder,
  removedIn2018,
  formNoDatums,
  orientationNeedsDatum,
  positionOnSize,
  modifierNeedsSize,
  zeroNeedsModifier,
  datumExists,
  datumListedOnce,
  flatPrimaryHasNoSize,
  positionNeedsDatum,
  positionNeedsRoundZone,
  patternLocated,
  judgedYet,
]
