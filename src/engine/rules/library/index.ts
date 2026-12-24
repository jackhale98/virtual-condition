import { axisNeedsRoundZone } from './axis-needs-round-zone'
import type { Rule } from '../types'
import { countMatches } from './count-matches'
import { datumExists } from './datum-exists'
import { datumListedOnce } from './datum-listed-once'
import { datumNotItself } from './datum-not-itself'
import { flatPrimaryHasNoSize } from './flat-primary-has-no-size'
import { formNoDatums } from './form-no-datums'
import { judgedYet } from './judged-yet'
import { modifierNeedsSize } from './modifier-needs-size'
import { noDiameterSymbol } from './no-diameter-symbol'
import { noMaterialCondition } from './no-material-condition'
import { orientationNeedsDatum } from './orientation-needs-datum'
import { positionNeedsAPlace } from './position-needs-a-place'
import { positionNeedsRoundZone } from './position-needs-round-zone'
import { positionOnSize } from './position-on-size'
import { projectedNeedsHeight } from './projected-needs-height'
import { removedIn2018 } from './removed-in-2018'
import { runoutDatumAsMade } from './runout-datum-as-made'
import { runoutNeedsAxis } from './runout-needs-axis'
import { sizeLimitsInOrder } from './size-limits-in-order'
import { uncontrolled } from './uncontrolled'
import { unequalOnlyOnProfile } from './unequal-only-on-profile'
import { unequalWithinTotal } from './unequal-within-total'
import { usableValues } from './usable-values'
import { zeroNeedsModifier } from './zero-needs-modifier'

/** In the order a player should hear about them. */
export const rules: readonly Rule[] = [
  usableValues,
  sizeLimitsInOrder,
  projectedNeedsHeight,
  unequalWithinTotal,
  removedIn2018,
  formNoDatums,
  orientationNeedsDatum,
  runoutNeedsAxis,
  positionOnSize,
  modifierNeedsSize,
  noMaterialCondition,
  noDiameterSymbol,
  unequalOnlyOnProfile,
  zeroNeedsModifier,
  datumExists,
  datumListedOnce,
  datumNotItself,
  flatPrimaryHasNoSize,
  runoutDatumAsMade,
  countMatches,
  positionNeedsRoundZone,
  axisNeedsRoundZone,
  positionNeedsAPlace,
  uncontrolled,
  judgedYet,
]
