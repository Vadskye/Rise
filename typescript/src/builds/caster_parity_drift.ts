import type { ClassArchetype } from '@src/classes/types';
import type { CreatureStatKey } from './build_parity';

/**
 * Verified `.tex`-wins parity discrepancy between legacy `*Modifiers()` and the
 * compiled rules path for a Stage `5g-2a` caster/hybrid archetype at a given rank.
 */
export interface ExpectedParityDrift {
  readonly archetype: Exclude<ClassArchetype, 'Blank'>;
  readonly rank: number; // 1..7
  readonly stat: CreatureStatKey | 'initiative';
  readonly expectedLegacy: number;
  readonly expectedCompiled: number;
  readonly reason: string; // Concise .tex-wins explanation
}

function drift(
  archetype: Exclude<ClassArchetype, 'Blank'>,
  rank: number,
  stat: CreatureStatKey | 'initiative',
  expectedLegacy: number,
  expectedCompiled: number,
  reason: string,
): ExpectedParityDrift {
  return { archetype, rank, stat, expectedLegacy, expectedCompiled, reason };
}

/**
 * Known legacy `*Modifiers()` crashes where the compiled path succeeds.
 * `Healer` R2-R7 throws in `Creature.addCustomModifier` because `Healer's Grace`
 * supplies 4 numeric effects (exceeding the legacy 3-effect cap).
 */
export const CASTER_LEGACY_CRASH_ALLOWLIST: ReadonlyArray<{
  readonly archetype: Exclude<ClassArchetype, 'Blank'>;
  readonly rank: number;
  readonly errorSubstring: string;
}> = [2, 3, 4, 5, 6, 7].map((rank) => ({
  archetype: 'Healer' as const,
  rank,
  errorSubstring: "maximum of three numeric effects per custom modifier (Healer's Grace)",
}));

const ATTUNEMENT_OMITTED =
  'Compiled grants +1 attunement_points from .tex; legacy *Modifiers() omits it.';
const ELEMENTAL_BALANCE_EARTH =
  'Legacy hardcodes Elemental Balance (Earth) (+1 fortitude R2+, +1 brawn R7).';
const ELEMENTAL_POWER_PLUS =
  'Legacy applies Elemental Power+ (+2 magical/mundane power) at R6-7; compiled keeps base +1 (rank_upgrade delta).';
const OAKHEART_OMITTED =
  'Compiled applies Oakheart .tex passives (+1 armor_defense/+1 durability R2+, +1 constitution R4+); legacy oakheartModifiers is empty.';
const SHIFTER_STR =
  'Legacy hardcodes Shift Body (Strength) (+1 str, cascading to brawn/brawling_accuracy/mundane_power).';
const PARAGON_POWER_PLUS =
  'Legacy applies Paragon Power+ (+2 magical/mundane power) at R6-7; compiled keeps base +1 (rank_upgrade delta).';
const DIVINE_EXP_WILL_R3 =
  'Legacy off-by-one: Spell-Trained Mind is rank 4 in .tex but granted at rank 3 in paladin.ts.';
const DIVINE_EXP_MAG_POWER =
  'Compiled applies +1 magical_power from .tex at R4-7; legacy omits it.';
const STALWART_RESILIENCE_PLUS =
  'Legacy applies Stalwart Resilience+ (+4 durability, +2 vital_rolls) at R5-7; compiled keeps base (+2 durability, +1 vital_rolls) (rank_upgrade delta).';
const ARCANE_DYNAMO_CON =
  'Legacy assumes Arcane Dynamo Con >= 4 bonus at level >= 3 (+2 magical_power); baseline Con is 2.';
const DRACONIC_HIDE_ARMOR =
  'Compiled applies Draconic Hide +1 armor_defense from .tex; legacy omits it.';
const DRACONIC_HIDE_DUR =
  'Legacy applies Draconic Hide (+3 R2-5, +5 R6-7 durability) vs. compiled base +1 (rank_upgrade/approximation).';
const INNATE_ARC_STR =
  'Legacy hardcodes Arcane Infusion (Strength) (+1 str, cascading to brawn/brawling_accuracy/mundane_power).';
const MAGE_ARMOR_DUR =
  'Mage Armor .tex-wins: legacy grants +2 durability; compiled grants +1 durability (body armor gated on no table armor; buckler gated on no physical shield).';
const COVENANT_STAMINA =
  'Legacy hardcodes Covenant of Power (Stamina) (+2 R2-4, +4 R5-7 maximum_stamina).';
const PACT_SURVIVAL =
  'Legacy unconditionally grants Survival Pact (+1 durability); compiled treats it as conditional/non-static.';
const SOULFORGED_RESILIENCE_PLUS =
  'Legacy applies Soulbound Resilience+ (+5 durability) at R6-7; compiled keeps base +3 (rank_upgrade delta).';
const SCHOOL_SPEC_ILLUSION =
  'Legacy hardcodes School Specialization (Illusion) (+1 R1-6, +2 R7 accuracy/brawling_accuracy).';

export const CASTER_PARITY_DRIFT_ALLOWLIST: readonly ExpectedParityDrift[] = [
  // DivineSpellMastery (2 entries)
  drift('DivineSpellMastery', 6, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('DivineSpellMastery', 7, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),

  // Elementalist (11 entries)
  drift('Elementalist', 2, 'fortitude', 9, 8, ELEMENTAL_BALANCE_EARTH),
  drift('Elementalist', 3, 'fortitude', 10, 9, ELEMENTAL_BALANCE_EARTH),
  drift('Elementalist', 4, 'fortitude', 12, 11, ELEMENTAL_BALANCE_EARTH),
  drift('Elementalist', 5, 'fortitude', 13, 12, ELEMENTAL_BALANCE_EARTH),
  drift('Elementalist', 6, 'fortitude', 15, 14, ELEMENTAL_BALANCE_EARTH),
  drift('Elementalist', 6, 'mundane_power', 12, 11, ELEMENTAL_POWER_PLUS),
  drift('Elementalist', 6, 'magical_power', 15, 14, ELEMENTAL_POWER_PLUS),
  drift('Elementalist', 7, 'brawn', 15, 14, ELEMENTAL_BALANCE_EARTH),
  drift('Elementalist', 7, 'fortitude', 16, 15, ELEMENTAL_BALANCE_EARTH),
  drift('Elementalist', 7, 'mundane_power', 13, 12, ELEMENTAL_POWER_PLUS),
  drift('Elementalist', 7, 'magical_power', 16, 15, ELEMENTAL_POWER_PLUS),

  // NatureSpellMastery (2 entries)
  drift('NatureSpellMastery', 6, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('NatureSpellMastery', 7, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),

  // Oakheart (30 entries)
  drift('Oakheart', 2, 'hit_points_max', 22, 24, OAKHEART_OMITTED),
  drift('Oakheart', 2, 'armor_defense', 6, 7, OAKHEART_OMITTED),
  drift('Oakheart', 2, 'durability', 6, 7, OAKHEART_OMITTED),
  drift('Oakheart', 3, 'hit_points_max', 34, 37, OAKHEART_OMITTED),
  drift('Oakheart', 3, 'armor_defense', 7, 8, OAKHEART_OMITTED),
  drift('Oakheart', 3, 'durability', 8, 9, OAKHEART_OMITTED),
  drift('Oakheart', 4, 'constitution', 2, 3, OAKHEART_OMITTED),
  drift('Oakheart', 4, 'hit_points_max', 50, 58, OAKHEART_OMITTED),
  drift('Oakheart', 4, 'maximum_stamina', 4, 5, OAKHEART_OMITTED),
  drift('Oakheart', 4, 'armor_defense', 9, 10, OAKHEART_OMITTED),
  drift('Oakheart', 4, 'fortitude', 11, 12, OAKHEART_OMITTED),
  drift('Oakheart', 4, 'durability', 10, 12, OAKHEART_OMITTED),
  drift('Oakheart', 5, 'constitution', 2, 3, OAKHEART_OMITTED),
  drift('Oakheart', 5, 'hit_points_max', 70, 80, OAKHEART_OMITTED),
  drift('Oakheart', 5, 'maximum_stamina', 4, 5, OAKHEART_OMITTED),
  drift('Oakheart', 5, 'armor_defense', 10, 11, OAKHEART_OMITTED),
  drift('Oakheart', 5, 'fortitude', 12, 13, OAKHEART_OMITTED),
  drift('Oakheart', 5, 'durability', 12, 14, OAKHEART_OMITTED),
  drift('Oakheart', 6, 'constitution', 2, 3, OAKHEART_OMITTED),
  drift('Oakheart', 6, 'hit_points_max', 94, 106, OAKHEART_OMITTED),
  drift('Oakheart', 6, 'maximum_stamina', 4, 5, OAKHEART_OMITTED),
  drift('Oakheart', 6, 'armor_defense', 12, 13, OAKHEART_OMITTED),
  drift('Oakheart', 6, 'fortitude', 14, 15, OAKHEART_OMITTED),
  drift('Oakheart', 6, 'durability', 14, 16, OAKHEART_OMITTED),
  drift('Oakheart', 7, 'constitution', 2, 3, OAKHEART_OMITTED),
  drift('Oakheart', 7, 'hit_points_max', 122, 136, OAKHEART_OMITTED),
  drift('Oakheart', 7, 'maximum_stamina', 4, 5, OAKHEART_OMITTED),
  drift('Oakheart', 7, 'armor_defense', 13, 14, OAKHEART_OMITTED),
  drift('Oakheart', 7, 'fortitude', 15, 16, OAKHEART_OMITTED),
  drift('Oakheart', 7, 'durability', 16, 18, OAKHEART_OMITTED),

  // Shifter (21 entries)
  drift('Shifter', 2, 'strength', 2, 1, SHIFTER_STR),
  drift('Shifter', 2, 'brawn', 8, 7, SHIFTER_STR),
  drift('Shifter', 2, 'brawling_accuracy', 4, 3, SHIFTER_STR),
  drift('Shifter', 2, 'mundane_power', 5, 4, SHIFTER_STR),
  drift('Shifter', 3, 'strength', 2, 1, SHIFTER_STR),
  drift('Shifter', 3, 'brawn', 9, 8, SHIFTER_STR),
  drift('Shifter', 3, 'mundane_power', 6, 5, SHIFTER_STR),
  drift('Shifter', 4, 'strength', 2, 1, SHIFTER_STR),
  drift('Shifter', 4, 'brawn', 11, 10, SHIFTER_STR),
  drift('Shifter', 4, 'brawling_accuracy', 7, 6, SHIFTER_STR),
  drift('Shifter', 4, 'mundane_power', 8, 7, SHIFTER_STR),
  drift('Shifter', 5, 'strength', 2, 1, SHIFTER_STR),
  drift('Shifter', 5, 'brawn', 12, 11, SHIFTER_STR),
  drift('Shifter', 5, 'mundane_power', 9, 8, SHIFTER_STR),
  drift('Shifter', 6, 'strength', 2, 1, SHIFTER_STR),
  drift('Shifter', 6, 'brawn', 14, 13, SHIFTER_STR),
  drift('Shifter', 6, 'brawling_accuracy', 10, 9, SHIFTER_STR),
  drift('Shifter', 6, 'mundane_power', 11, 10, SHIFTER_STR),
  drift('Shifter', 7, 'strength', 2, 1, SHIFTER_STR),
  drift('Shifter', 7, 'brawn', 15, 14, SHIFTER_STR),
  drift('Shifter', 7, 'mundane_power', 12, 11, SHIFTER_STR),

  // DevotedParagon (4 entries)
  drift('DevotedParagon', 6, 'mundane_power', 15, 14, PARAGON_POWER_PLUS),
  drift('DevotedParagon', 6, 'magical_power', 14, 13, PARAGON_POWER_PLUS),
  drift('DevotedParagon', 7, 'mundane_power', 16, 15, PARAGON_POWER_PLUS),
  drift('DevotedParagon', 7, 'magical_power', 15, 14, PARAGON_POWER_PLUS),

  // DivineSpellExpertise (9 entries)
  drift('DivineSpellExpertise', 3, 'willpower', 4, 3, DIVINE_EXP_WILL_R3),
  drift('DivineSpellExpertise', 3, 'mental', 11, 10, DIVINE_EXP_WILL_R3),
  drift('DivineSpellExpertise', 4, 'magical_power', 10, 11, DIVINE_EXP_MAG_POWER),
  drift('DivineSpellExpertise', 5, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('DivineSpellExpertise', 5, 'magical_power', 11, 12, DIVINE_EXP_MAG_POWER),
  drift('DivineSpellExpertise', 6, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('DivineSpellExpertise', 6, 'magical_power', 13, 14, DIVINE_EXP_MAG_POWER),
  drift('DivineSpellExpertise', 7, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('DivineSpellExpertise', 7, 'magical_power', 14, 15, DIVINE_EXP_MAG_POWER),

  // StalwartGuardian (9 entries)
  drift('StalwartGuardian', 5, 'hit_points_max', 100, 90, STALWART_RESILIENCE_PLUS),
  drift('StalwartGuardian', 5, 'vital_rolls', 2, 1, STALWART_RESILIENCE_PLUS),
  drift('StalwartGuardian', 5, 'durability', 18, 16, STALWART_RESILIENCE_PLUS),
  drift('StalwartGuardian', 6, 'hit_points_max', 136, 124, STALWART_RESILIENCE_PLUS),
  drift('StalwartGuardian', 6, 'vital_rolls', 2, 1, STALWART_RESILIENCE_PLUS),
  drift('StalwartGuardian', 6, 'durability', 21, 19, STALWART_RESILIENCE_PLUS),
  drift('StalwartGuardian', 7, 'hit_points_max', 171, 157, STALWART_RESILIENCE_PLUS),
  drift('StalwartGuardian', 7, 'vital_rolls', 2, 1, STALWART_RESILIENCE_PLUS),
  drift('StalwartGuardian', 7, 'durability', 23, 21, STALWART_RESILIENCE_PLUS),

  // ArcaneSpellIntuition (9 entries)
  drift('ArcaneSpellIntuition', 1, 'magical_power', 7, 6, ARCANE_DYNAMO_CON),
  drift('ArcaneSpellIntuition', 2, 'magical_power', 9, 8, ARCANE_DYNAMO_CON),
  drift('ArcaneSpellIntuition', 3, 'magical_power', 10, 9, ARCANE_DYNAMO_CON),
  drift('ArcaneSpellIntuition', 4, 'magical_power', 13, 12, ARCANE_DYNAMO_CON),
  drift('ArcaneSpellIntuition', 5, 'magical_power', 14, 13, ARCANE_DYNAMO_CON),
  drift('ArcaneSpellIntuition', 6, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('ArcaneSpellIntuition', 6, 'magical_power', 16, 15, ARCANE_DYNAMO_CON),
  drift('ArcaneSpellIntuition', 7, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('ArcaneSpellIntuition', 7, 'magical_power', 17, 16, ARCANE_DYNAMO_CON),

  // DraconicMagic (18 entries)
  drift('DraconicMagic', 2, 'hit_points_max', 28, 24, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 2, 'armor_defense', 5, 6, DRACONIC_HIDE_ARMOR),
  drift('DraconicMagic', 2, 'durability', 9, 7, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 3, 'hit_points_max', 43, 37, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 3, 'armor_defense', 6, 7, DRACONIC_HIDE_ARMOR),
  drift('DraconicMagic', 3, 'durability', 11, 9, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 4, 'hit_points_max', 66, 58, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 4, 'armor_defense', 8, 9, DRACONIC_HIDE_ARMOR),
  drift('DraconicMagic', 4, 'durability', 14, 12, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 5, 'hit_points_max', 90, 80, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 5, 'armor_defense', 9, 10, DRACONIC_HIDE_ARMOR),
  drift('DraconicMagic', 5, 'durability', 16, 14, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 6, 'hit_points_max', 130, 106, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 6, 'armor_defense', 11, 12, DRACONIC_HIDE_ARMOR),
  drift('DraconicMagic', 6, 'durability', 20, 16, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 7, 'hit_points_max', 164, 136, DRACONIC_HIDE_DUR),
  drift('DraconicMagic', 7, 'armor_defense', 12, 13, DRACONIC_HIDE_ARMOR),
  drift('DraconicMagic', 7, 'durability', 22, 18, DRACONIC_HIDE_DUR),

  // InnateArcanist (11 entries)
  drift('InnateArcanist', 5, 'strength', 1, 0, INNATE_ARC_STR),
  drift('InnateArcanist', 5, 'brawn', 11, 10, INNATE_ARC_STR),
  drift('InnateArcanist', 5, 'brawling_accuracy', 8, 7, INNATE_ARC_STR),
  drift('InnateArcanist', 5, 'mundane_power', 8, 7, INNATE_ARC_STR),
  drift('InnateArcanist', 6, 'strength', 1, 0, INNATE_ARC_STR),
  drift('InnateArcanist', 6, 'brawn', 13, 12, INNATE_ARC_STR),
  drift('InnateArcanist', 6, 'mundane_power', 10, 9, INNATE_ARC_STR),
  drift('InnateArcanist', 7, 'strength', 1, 0, INNATE_ARC_STR),
  drift('InnateArcanist', 7, 'brawn', 15, 14, INNATE_ARC_STR),
  drift('InnateArcanist', 7, 'brawling_accuracy', 11, 10, INNATE_ARC_STR),
  drift('InnateArcanist', 7, 'mundane_power', 11, 10, INNATE_ARC_STR),

  // SorcererArcaneMagic (14 entries)
  drift('SorcererArcaneMagic', 1, 'hit_points_max', 16, 15, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 1, 'durability', 6, 5, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 2, 'hit_points_max', 26, 24, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 2, 'durability', 8, 7, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 3, 'hit_points_max', 40, 37, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 3, 'durability', 10, 9, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 4, 'hit_points_max', 58, 54, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 4, 'durability', 12, 11, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 5, 'hit_points_max', 80, 75, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 5, 'durability', 14, 13, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 6, 'hit_points_max', 106, 100, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 6, 'durability', 16, 15, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 7, 'hit_points_max', 136, 129, MAGE_ARMOR_DUR),
  drift('SorcererArcaneMagic', 7, 'durability', 18, 17, MAGE_ARMOR_DUR),

  // CovenantKeeper (6 entries)
  drift('CovenantKeeper', 2, 'maximum_stamina', 6, 4, COVENANT_STAMINA),
  drift('CovenantKeeper', 3, 'maximum_stamina', 6, 4, COVENANT_STAMINA),
  drift('CovenantKeeper', 4, 'maximum_stamina', 6, 4, COVENANT_STAMINA),
  drift('CovenantKeeper', 5, 'maximum_stamina', 8, 4, COVENANT_STAMINA),
  drift('CovenantKeeper', 6, 'maximum_stamina', 8, 4, COVENANT_STAMINA),
  drift('CovenantKeeper', 7, 'maximum_stamina', 8, 4, COVENANT_STAMINA),

  // PactMagic (14 entries)
  drift('PactMagic', 1, 'hit_points_max', 15, 14, PACT_SURVIVAL),
  drift('PactMagic', 1, 'durability', 5, 4, PACT_SURVIVAL),
  drift('PactMagic', 2, 'hit_points_max', 24, 22, PACT_SURVIVAL),
  drift('PactMagic', 2, 'durability', 7, 6, PACT_SURVIVAL),
  drift('PactMagic', 3, 'hit_points_max', 37, 34, PACT_SURVIVAL),
  drift('PactMagic', 3, 'durability', 9, 8, PACT_SURVIVAL),
  drift('PactMagic', 4, 'hit_points_max', 54, 50, PACT_SURVIVAL),
  drift('PactMagic', 4, 'durability', 11, 10, PACT_SURVIVAL),
  drift('PactMagic', 5, 'hit_points_max', 75, 70, PACT_SURVIVAL),
  drift('PactMagic', 5, 'durability', 13, 12, PACT_SURVIVAL),
  drift('PactMagic', 6, 'hit_points_max', 100, 94, PACT_SURVIVAL),
  drift('PactMagic', 6, 'durability', 15, 14, PACT_SURVIVAL),
  drift('PactMagic', 7, 'hit_points_max', 129, 122, PACT_SURVIVAL),
  drift('PactMagic', 7, 'durability', 17, 16, PACT_SURVIVAL),

  // PactSpellMastery (2 entries)
  drift('PactSpellMastery', 6, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('PactSpellMastery', 7, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),

  // Soulforged (4 entries)
  drift('Soulforged', 6, 'hit_points_max', 124, 112, SOULFORGED_RESILIENCE_PLUS),
  drift('Soulforged', 6, 'durability', 19, 17, SOULFORGED_RESILIENCE_PLUS),
  drift('Soulforged', 7, 'hit_points_max', 157, 143, SOULFORGED_RESILIENCE_PLUS),
  drift('Soulforged', 7, 'durability', 21, 19, SOULFORGED_RESILIENCE_PLUS),

  // ArcaneSpellMastery (2 entries)
  drift('ArcaneSpellMastery', 6, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),
  drift('ArcaneSpellMastery', 7, 'attunement_points', 5, 6, ATTUNEMENT_OMITTED),

  // SchoolSpecialist (14 entries)
  drift('SchoolSpecialist', 1, 'accuracy', 3, 2, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 1, 'brawling_accuracy', 2, 1, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 2, 'accuracy', 5, 4, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 2, 'brawling_accuracy', 4, 3, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 3, 'accuracy', 6, 5, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 3, 'brawling_accuracy', 5, 4, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 4, 'accuracy', 8, 7, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 4, 'brawling_accuracy', 7, 6, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 5, 'accuracy', 9, 8, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 5, 'brawling_accuracy', 8, 7, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 6, 'accuracy', 11, 10, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 6, 'brawling_accuracy', 10, 9, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 7, 'accuracy', 13, 11, SCHOOL_SPEC_ILLUSION),
  drift('SchoolSpecialist', 7, 'brawling_accuracy', 12, 10, SCHOOL_SPEC_ILLUSION),

  // WizardArcaneMagic (14 entries)
  drift('WizardArcaneMagic', 1, 'hit_points_max', 15, 14, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 1, 'durability', 5, 4, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 2, 'hit_points_max', 24, 22, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 2, 'durability', 7, 6, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 3, 'hit_points_max', 37, 34, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 3, 'durability', 9, 8, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 4, 'hit_points_max', 54, 50, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 4, 'durability', 11, 10, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 5, 'hit_points_max', 75, 70, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 5, 'durability', 13, 12, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 6, 'hit_points_max', 100, 94, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 6, 'durability', 15, 14, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 7, 'hit_points_max', 129, 122, MAGE_ARMOR_DUR),
  drift('WizardArcaneMagic', 7, 'durability', 17, 16, MAGE_ARMOR_DUR),
];
