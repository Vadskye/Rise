/**
 * Thin barrel combining declarative active-ability pattern arrays into a single
 * load-time-validated `PatternRegistry` (Layer 3, pure).
 */

import { createPatternRegistry, type PatternRegistry } from '@src/compiler/pattern_dsl';
import { ARCHETYPE_STANDARD_ACTION_PATTERNS } from '@src/compiler/parser/patterns/archetype_standard_actions';
import { CORE_ATTACK_DEFENSE_PATTERNS } from '@src/compiler/parser/patterns/core_attack_defense';
import { FEAT_STANDARD_ACTION_PATTERNS } from '@src/compiler/parser/patterns/feat_standard_actions';
import { MANEUVER_ATTACK_PATTERNS } from '@src/compiler/parser/patterns/maneuver_attacks';
import { MANEUVER_BRAWLING_FOLLOWUP_PATTERNS } from '@src/compiler/parser/patterns/maneuver_brawling_followups';
import { MANEUVER_DEBUFF_SHOUT_PATTERNS } from '@src/compiler/parser/patterns/maneuver_debuffs_shouts';
import { MANEUVER_MODIFIER_PATTERNS } from '@src/compiler/parser/patterns/maneuver_modifiers';
import { MANEUVER_MOVEMENT_GEOMETRY_PATTERNS } from '@src/compiler/parser/patterns/maneuver_movement_geometry';
import { MANEUVER_PARRY_EFFECT_PATTERNS } from '@src/compiler/parser/patterns/maneuver_parries_effects';
import { MANEUVER_SUPPORT_PATTERNS } from '@src/compiler/parser/patterns/maneuver_support';
import type { ParsedClauseItem } from '@src/compiler/parser/patterns/shared';
import { SPELL_ATTACK_DEBUFF_PATTERNS } from '@src/compiler/parser/patterns/spell_attacks_debuffs';
import { SPELL_ATTACK_VARIANT_PATTERNS } from '@src/compiler/parser/patterns/spell_attack_variants';
import { SPELL_BUFF_PATTERNS } from '@src/compiler/parser/patterns/spell_buffs';
import { SPELL_CHRONOMANCY_RESOURCE_PATTERNS } from '@src/compiler/parser/patterns/spell_chronomancy_resources';
import { SPELL_CREATION_MENTAL_PATTERNS } from '@src/compiler/parser/patterns/spell_creation_mental';
import { SPELL_DEBUFF_RIDER_PATTERNS } from '@src/compiler/parser/patterns/spell_debuff_riders';
import { SPELL_FORM_FLICKER_PATTERNS } from '@src/compiler/parser/patterns/spell_form_flicker';
import { SPELL_HAZARD_POISON_PATTERNS } from '@src/compiler/parser/patterns/spell_hazards_poisons';
import { SPELL_METADATA_BOON_PATTERNS } from '@src/compiler/parser/patterns/spell_metadata_boons';
import { SPELL_MOVEMENT_POLYMORPH_PATTERNS } from '@src/compiler/parser/patterns/spell_movement_polymorph';
import { SPELL_SUMMON_NICHE_PATTERNS } from '@src/compiler/parser/patterns/spell_summons_niche';
import { SPELL_SUPPORT_SUSTAIN_PATTERNS } from '@src/compiler/parser/patterns/spell_support_sustain';
import { SPELL_ZONE_BARRIER_PATTERNS } from '@src/compiler/parser/patterns/spell_zones_barriers';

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
  optionalAccMod,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  toRiseDefense,
  type ExertionConditionKind,
  type ParsedClauseArea,
  type ParsedClauseItem,
  type ParsedDamageFormula,
  type SpellUnmodeledDomainKind,
} from '@src/compiler/parser/patterns/shared';
export { ARCHETYPE_STANDARD_ACTION_PATTERNS } from '@src/compiler/parser/patterns/archetype_standard_actions';
export { CORE_ATTACK_DEFENSE_PATTERNS } from '@src/compiler/parser/patterns/core_attack_defense';
export { FEAT_STANDARD_ACTION_PATTERNS } from '@src/compiler/parser/patterns/feat_standard_actions';
export { MANEUVER_ATTACK_PATTERNS } from '@src/compiler/parser/patterns/maneuver_attacks';
export { MANEUVER_BRAWLING_FOLLOWUP_PATTERNS } from '@src/compiler/parser/patterns/maneuver_brawling_followups';
export { MANEUVER_DEBUFF_SHOUT_PATTERNS } from '@src/compiler/parser/patterns/maneuver_debuffs_shouts';
export { MANEUVER_MODIFIER_PATTERNS } from '@src/compiler/parser/patterns/maneuver_modifiers';
export { MANEUVER_MOVEMENT_GEOMETRY_PATTERNS } from '@src/compiler/parser/patterns/maneuver_movement_geometry';
export { MANEUVER_PARRY_EFFECT_PATTERNS } from '@src/compiler/parser/patterns/maneuver_parries_effects';
export { MANEUVER_SUPPORT_PATTERNS } from '@src/compiler/parser/patterns/maneuver_support';
export { SPELL_ATTACK_DEBUFF_PATTERNS } from '@src/compiler/parser/patterns/spell_attacks_debuffs';
export { SPELL_ATTACK_VARIANT_PATTERNS } from '@src/compiler/parser/patterns/spell_attack_variants';
export { SPELL_BUFF_PATTERNS } from '@src/compiler/parser/patterns/spell_buffs';
export { SPELL_CHRONOMANCY_RESOURCE_PATTERNS } from '@src/compiler/parser/patterns/spell_chronomancy_resources';
export { SPELL_CREATION_MENTAL_PATTERNS } from '@src/compiler/parser/patterns/spell_creation_mental';
export { SPELL_DEBUFF_RIDER_PATTERNS } from '@src/compiler/parser/patterns/spell_debuff_riders';
export { SPELL_FORM_FLICKER_PATTERNS } from '@src/compiler/parser/patterns/spell_form_flicker';
export { SPELL_HAZARD_POISON_PATTERNS } from '@src/compiler/parser/patterns/spell_hazards_poisons';
export { SPELL_METADATA_BOON_PATTERNS } from '@src/compiler/parser/patterns/spell_metadata_boons';
export { SPELL_MOVEMENT_POLYMORPH_PATTERNS } from '@src/compiler/parser/patterns/spell_movement_polymorph';
export { SPELL_SUMMON_NICHE_PATTERNS } from '@src/compiler/parser/patterns/spell_summons_niche';
export { SPELL_SUPPORT_SUSTAIN_PATTERNS } from '@src/compiler/parser/patterns/spell_support_sustain';
export { SPELL_ZONE_BARRIER_PATTERNS } from '@src/compiler/parser/patterns/spell_zones_barriers';

/** Single load-time-validated registry combining all active-ability clause patterns. */
export const activeAbilityRegistry: PatternRegistry<ParsedClauseItem> = createPatternRegistry([
  ...ARCHETYPE_STANDARD_ACTION_PATTERNS,
  ...CORE_ATTACK_DEFENSE_PATTERNS,
  ...FEAT_STANDARD_ACTION_PATTERNS,
  ...MANEUVER_ATTACK_PATTERNS,
  ...MANEUVER_BRAWLING_FOLLOWUP_PATTERNS,
  ...MANEUVER_DEBUFF_SHOUT_PATTERNS,
  ...MANEUVER_MODIFIER_PATTERNS,
  ...MANEUVER_MOVEMENT_GEOMETRY_PATTERNS,
  ...MANEUVER_PARRY_EFFECT_PATTERNS,
  ...MANEUVER_SUPPORT_PATTERNS,
  ...SPELL_ATTACK_DEBUFF_PATTERNS,
  ...SPELL_ATTACK_VARIANT_PATTERNS,
  ...SPELL_BUFF_PATTERNS,
  ...SPELL_CHRONOMANCY_RESOURCE_PATTERNS,
  ...SPELL_CREATION_MENTAL_PATTERNS,
  ...SPELL_DEBUFF_RIDER_PATTERNS,
  ...SPELL_FORM_FLICKER_PATTERNS,
  ...SPELL_HAZARD_POISON_PATTERNS,
  ...SPELL_METADATA_BOON_PATTERNS,
  ...SPELL_MOVEMENT_POLYMORPH_PATTERNS,
  ...SPELL_SUMMON_NICHE_PATTERNS,
  ...SPELL_SUPPORT_SUSTAIN_PATTERNS,
  ...SPELL_ZONE_BARRIER_PATTERNS,
]);
