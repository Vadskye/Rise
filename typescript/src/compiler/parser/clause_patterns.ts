/**
 * Thin barrel combining declarative active-ability pattern arrays into a single
 * load-time-validated `PatternRegistry` (Layer 3, pure).
 */

import { createPatternRegistry, type PatternRegistry } from '@src/compiler/pattern_dsl';
import { CORE_ATTACK_DEFENSE_PATTERNS } from '@src/compiler/parser/patterns/core_attack_defense';
import { MANEUVER_ATTACK_PATTERNS } from '@src/compiler/parser/patterns/maneuver_attacks';
import { MANEUVER_BRAWLING_FOLLOWUP_PATTERNS } from '@src/compiler/parser/patterns/maneuver_brawling_followups';
import { MANEUVER_MODIFIER_PATTERNS } from '@src/compiler/parser/patterns/maneuver_modifiers';
import type { ParsedClauseItem } from '@src/compiler/parser/patterns/shared';
import { SPELL_BUFF_PATTERNS } from '@src/compiler/parser/patterns/spell_buffs';

export {
  AREA_SHAPE_WORDS,
  AREA_SIZE_WORDS,
  BEAD_SIZE_WORDS,
  CLAUSE_ENUM_SETS,
  DEFENSE_WORDS,
  ELEMENT_WORDS,
  MULTIPLIER_WORDS,
  RANGE_BAND_WORDS,
  SIGN_WORDS,
  buildStrike,
  defenseList,
  effectCapture,
  intCapture,
  optStrCapture,
  parseDiceToken,
  pat,
  signedModifier,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  toRiseDefense,
  type ExertionConditionKind,
  type ParsedClauseArea,
  type ParsedClauseItem,
  type ParsedDamageFormula,
} from '@src/compiler/parser/patterns/shared';
export { CORE_ATTACK_DEFENSE_PATTERNS } from '@src/compiler/parser/patterns/core_attack_defense';
export { MANEUVER_ATTACK_PATTERNS } from '@src/compiler/parser/patterns/maneuver_attacks';
export { MANEUVER_BRAWLING_FOLLOWUP_PATTERNS } from '@src/compiler/parser/patterns/maneuver_brawling_followups';
export { MANEUVER_MODIFIER_PATTERNS } from '@src/compiler/parser/patterns/maneuver_modifiers';
export { SPELL_BUFF_PATTERNS } from '@src/compiler/parser/patterns/spell_buffs';

/** Single load-time-validated registry combining all active-ability clause patterns. */
export const activeAbilityRegistry: PatternRegistry<ParsedClauseItem> = createPatternRegistry([
  ...CORE_ATTACK_DEFENSE_PATTERNS,
  ...MANEUVER_ATTACK_PATTERNS,
  ...MANEUVER_BRAWLING_FOLLOWUP_PATTERNS,
  ...MANEUVER_MODIFIER_PATTERNS,
  ...SPELL_BUFF_PATTERNS,
]);
