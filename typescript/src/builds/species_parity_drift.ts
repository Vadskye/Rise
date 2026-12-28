import type { ClassArchetype } from '@src/classes/types';
import type { CreatureStatKey } from './build_parity';

/**
 * Verified `.tex`-wins parity discrepancy between legacy `*Modifiers()` and the
 * compiled rules path for a Stage `5g-3` uncommon species archetype at a given rank.
 */
export interface ExpectedSpeciesParityDrift {
  readonly archetype: Exclude<ClassArchetype, 'Blank'>;
  readonly rank: number; // 1..7
  readonly stat: CreatureStatKey | 'initiative';
  readonly expectedLegacy: number;
  readonly expectedCompiled: number;
  readonly reason: string;
}

function drift(
  archetype: Exclude<ClassArchetype, 'Blank'>,
  rank: number,
  stat: CreatureStatKey | 'initiative',
  expectedLegacy: number,
  expectedCompiled: number,
  reason: string,
): ExpectedSpeciesParityDrift {
  return { archetype, rank, stat, expectedLegacy, expectedCompiled, reason };
}

/**
 * Known legacy `*Modifiers()` crashes where the compiled path succeeds.
 * `Vampire` R5-R7 throws in `Creature.addCustomModifier` because `Unholy Resilience`
 * supplies 5 numeric effects (exceeding the legacy 3-effect cap).
 */
export const SPECIES_LEGACY_CRASH_ALLOWLIST: ReadonlyArray<{
  readonly archetype: Exclude<ClassArchetype, 'Blank'>;
  readonly rank: number;
  readonly errorSubstring: string;
}> = [5, 6, 7].map((rank) => ({
  archetype: 'Vampire' as const,
  rank,
  errorSubstring: 'maximum of three numeric effects per custom modifier (Unholy Resilience)',
}));

const DRACONIC_POWER =
  'Legacy adds floor(Str/2) to magical_power and floor(Wil/2) to mundane_power; compiled emits power_attr_override roll_rule.';
const DRACONIC_BULK =
  'Draconic Bulk .tex-wins: legacy applies wrong Str/Con/Armor/size deltas and omits weapon_dice_increment (+1 R3-5, +2 R6-7).';
const DRACONIC_MIND =
  'Legacy hardcodes Draconic Mind choice to Intelligence; compiled emits pending_choice.';
const DRACONIC_SIZE =
  'Legacy changes size category to Large at R6 (speed 40, +1 brawn, -1 reflex); compiled keeps size_large note.';
const NATURAL_WEAPON_WDI = 'Compiled applies +1 weapon_dice_increment from .tex; legacy omits it.';
const ESSENCE_INFUSION =
  'Legacy grants Essence Infusion+ accuracy/power bonuses directly; compiled keeps rank_upgrade note.';
const WATER_BOND =
  'Legacy unconditionally grants Water Bond mundane/magical power bonus; compiled keeps conditional note.';
const TREANT_DURABILITY =
  'Legacy Treant durability/HP scaling diverges from compiled .tex passives.';
const TREANT_SIZE =
  'Legacy Treant size increase changes speed/brawn/reflex (.tex says R4 Large does not increase speed).';
const TROLL_TOUGH_HIDE =
  'Legacy grants Tough Hide max HP bonus from durability (1x R2-5, 2x R6-7); compiled keeps non-static note.';
const TROLL_HULKING_SIZE =
  'Legacy changes Troll size category to Large at R5 (speed 40, +1 brawn, -1 reflex) and +1 str at R6+.';
const TROLL_MUNDANE_POWER =
  'Legacy Troll grants +1 mundane_power from R3+; compiled keeps non-static rule.';

export const SPECIES_PARITY_DRIFT_ALLOWLIST: readonly ExpectedSpeciesParityDrift[] = [
  // Dragon (56 entries)
  drift('Dragon', 2, 'mundane_power', 6, 5, DRACONIC_POWER),
  drift('Dragon', 2, 'magical_power', 6, 5, DRACONIC_POWER),
  drift('Dragon', 3, 'strength', 4, 3, DRACONIC_BULK),
  drift('Dragon', 3, 'constitution', 2, 3, DRACONIC_BULK),
  drift('Dragon', 3, 'hit_points_max', 34, 37, DRACONIC_BULK),
  drift('Dragon', 3, 'maximum_stamina', 5, 6, DRACONIC_BULK),
  drift('Dragon', 3, 'armor_defense', 7, 6, DRACONIC_BULK),
  drift('Dragon', 3, 'brawn', 11, 10, DRACONIC_BULK),
  drift('Dragon', 3, 'fortitude', 9, 10, DRACONIC_BULK),
  drift('Dragon', 3, 'mundane_power', 9, 7, DRACONIC_BULK),
  drift('Dragon', 3, 'magical_power', 7, 6, DRACONIC_POWER),
  drift('Dragon', 3, 'weapon_dice_increment', 0, 1, DRACONIC_BULK),
  drift('Dragon', 3, 'durability', 8, 9, DRACONIC_BULK),
  drift('Dragon', 4, 'strength', 4, 3, DRACONIC_BULK),
  drift('Dragon', 4, 'constitution', 2, 3, DRACONIC_BULK),
  drift('Dragon', 4, 'hit_points_max', 50, 54, DRACONIC_BULK),
  drift('Dragon', 4, 'maximum_stamina', 5, 6, DRACONIC_BULK),
  drift('Dragon', 4, 'armor_defense', 9, 8, DRACONIC_BULK),
  drift('Dragon', 4, 'brawn', 13, 12, DRACONIC_BULK),
  drift('Dragon', 4, 'fortitude', 11, 12, DRACONIC_BULK),
  drift('Dragon', 4, 'brawling_accuracy', 8, 7, DRACONIC_BULK),
  drift('Dragon', 4, 'mundane_power', 11, 9, DRACONIC_BULK),
  drift('Dragon', 4, 'magical_power', 9, 8, DRACONIC_POWER),
  drift('Dragon', 4, 'weapon_dice_increment', 0, 1, DRACONIC_BULK),
  drift('Dragon', 4, 'durability', 10, 11, DRACONIC_BULK),
  drift('Dragon', 5, 'strength', 4, 3, DRACONIC_BULK),
  drift('Dragon', 5, 'constitution', 2, 3, DRACONIC_BULK),
  drift('Dragon', 5, 'intelligence', 3, 2, DRACONIC_MIND),
  drift('Dragon', 5, 'hit_points_max', 70, 75, DRACONIC_BULK),
  drift('Dragon', 5, 'maximum_stamina', 5, 6, DRACONIC_BULK),
  drift('Dragon', 5, 'armor_defense', 10, 9, DRACONIC_BULK),
  drift('Dragon', 5, 'brawn', 14, 13, DRACONIC_BULK),
  drift('Dragon', 5, 'fortitude', 12, 13, DRACONIC_BULK),
  drift('Dragon', 5, 'mundane_power', 12, 10, DRACONIC_BULK),
  drift('Dragon', 5, 'magical_power', 10, 9, DRACONIC_POWER),
  drift('Dragon', 5, 'weapon_dice_increment', 0, 1, DRACONIC_BULK),
  drift('Dragon', 5, 'durability', 12, 13, DRACONIC_BULK),
  drift('Dragon', 6, 'strength', 5, 4, DRACONIC_BULK),
  drift('Dragon', 6, 'intelligence', 4, 2, DRACONIC_MIND),
  drift('Dragon', 6, 'armor_defense', 10, 11, DRACONIC_BULK),
  drift('Dragon', 6, 'brawn', 18, 16, DRACONIC_SIZE),
  drift('Dragon', 6, 'reflex', 11, 12, DRACONIC_SIZE),
  drift('Dragon', 6, 'mundane_power', 15, 13, DRACONIC_BULK),
  drift('Dragon', 6, 'magical_power', 12, 11, DRACONIC_POWER),
  drift('Dragon', 6, 'speed', 40, 30, DRACONIC_SIZE),
  drift('Dragon', 6, 'weapon_dice_increment', 0, 2, DRACONIC_BULK),
  drift('Dragon', 7, 'strength', 5, 4, DRACONIC_BULK),
  drift('Dragon', 7, 'intelligence', 4, 2, DRACONIC_MIND),
  drift('Dragon', 7, 'armor_defense', 11, 12, DRACONIC_BULK),
  drift('Dragon', 7, 'brawn', 19, 17, DRACONIC_SIZE),
  drift('Dragon', 7, 'reflex', 12, 13, DRACONIC_SIZE),
  drift('Dragon', 7, 'brawling_accuracy', 13, 12, DRACONIC_BULK),
  drift('Dragon', 7, 'mundane_power', 16, 14, DRACONIC_BULK),
  drift('Dragon', 7, 'magical_power', 13, 12, DRACONIC_POWER),
  drift('Dragon', 7, 'speed', 40, 30, DRACONIC_SIZE),
  drift('Dragon', 7, 'weapon_dice_increment', 0, 2, DRACONIC_BULK),

  // Harpy (5 entries)
  drift('Harpy', 3, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Harpy', 4, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Harpy', 5, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Harpy', 6, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Harpy', 7, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),

  // Incarnation (10 entries)
  drift('Incarnation', 5, 'accuracy', 9, 8, ESSENCE_INFUSION),
  drift('Incarnation', 5, 'brawling_accuracy', 9, 8, ESSENCE_INFUSION),
  drift('Incarnation', 6, 'accuracy', 11, 10, ESSENCE_INFUSION),
  drift('Incarnation', 6, 'brawling_accuracy', 11, 10, ESSENCE_INFUSION),
  drift('Incarnation', 6, 'mundane_power', 12, 11, ESSENCE_INFUSION),
  drift('Incarnation', 6, 'magical_power', 12, 11, ESSENCE_INFUSION),
  drift('Incarnation', 7, 'accuracy', 12, 11, ESSENCE_INFUSION),
  drift('Incarnation', 7, 'brawling_accuracy', 12, 11, ESSENCE_INFUSION),
  drift('Incarnation', 7, 'mundane_power', 13, 12, ESSENCE_INFUSION),
  drift('Incarnation', 7, 'magical_power', 13, 12, ESSENCE_INFUSION),

  // Naiad (14 entries)
  drift('Naiad', 1, 'mundane_power', 4, 3, WATER_BOND),
  drift('Naiad', 1, 'magical_power', 4, 3, WATER_BOND),
  drift('Naiad', 2, 'mundane_power', 6, 5, WATER_BOND),
  drift('Naiad', 2, 'magical_power', 6, 5, WATER_BOND),
  drift('Naiad', 3, 'mundane_power', 7, 6, WATER_BOND),
  drift('Naiad', 3, 'magical_power', 7, 6, WATER_BOND),
  drift('Naiad', 4, 'mundane_power', 9, 8, WATER_BOND),
  drift('Naiad', 4, 'magical_power', 9, 8, WATER_BOND),
  drift('Naiad', 5, 'mundane_power', 10, 9, WATER_BOND),
  drift('Naiad', 5, 'magical_power', 10, 9, WATER_BOND),
  drift('Naiad', 6, 'mundane_power', 12, 11, WATER_BOND),
  drift('Naiad', 6, 'magical_power', 12, 11, WATER_BOND),
  drift('Naiad', 7, 'mundane_power', 15, 12, WATER_BOND),
  drift('Naiad', 7, 'magical_power', 15, 12, WATER_BOND),

  // Oozeborn (4 entries)
  drift('Oozeborn', 4, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Oozeborn', 5, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Oozeborn', 6, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Oozeborn', 7, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),

  // Treant (26 entries)
  drift('Treant', 2, 'hit_points_max', 22, 26, TREANT_DURABILITY),
  drift('Treant', 2, 'brawn', 9, 8, TREANT_SIZE),
  drift('Treant', 2, 'durability', 6, 8, TREANT_DURABILITY),
  drift('Treant', 3, 'hit_points_max', 34, 40, TREANT_DURABILITY),
  drift('Treant', 3, 'brawn', 10, 9, TREANT_SIZE),
  drift('Treant', 3, 'durability', 8, 10, TREANT_DURABILITY),
  drift('Treant', 4, 'hit_points_max', 50, 58, TREANT_DURABILITY),
  drift('Treant', 4, 'brawn', 14, 12, TREANT_SIZE),
  drift('Treant', 4, 'reflex', 9, 10, TREANT_SIZE),
  drift('Treant', 4, 'speed', 40, 30, TREANT_SIZE),
  drift('Treant', 4, 'durability', 10, 12, TREANT_DURABILITY),
  drift('Treant', 5, 'hit_points_max', 70, 80, TREANT_DURABILITY),
  drift('Treant', 5, 'brawn', 15, 13, TREANT_SIZE),
  drift('Treant', 5, 'reflex', 10, 11, TREANT_SIZE),
  drift('Treant', 5, 'speed', 40, 30, TREANT_SIZE),
  drift('Treant', 5, 'durability', 12, 14, TREANT_DURABILITY),
  drift('Treant', 6, 'hit_points_max', 124, 106, TREANT_DURABILITY),
  drift('Treant', 6, 'brawn', 17, 15, TREANT_SIZE),
  drift('Treant', 6, 'reflex', 12, 13, TREANT_SIZE),
  drift('Treant', 6, 'speed', 40, 30, TREANT_SIZE),
  drift('Treant', 6, 'durability', 19, 16, TREANT_DURABILITY),
  drift('Treant', 7, 'hit_points_max', 157, 136, TREANT_DURABILITY),
  drift('Treant', 7, 'brawn', 20, 17, TREANT_SIZE),
  drift('Treant', 7, 'reflex', 11, 13, TREANT_SIZE),
  drift('Treant', 7, 'speed', 50, 30, TREANT_SIZE),
  drift('Treant', 7, 'durability', 21, 18, TREANT_DURABILITY),

  // Troll (28 entries)
  drift('Troll', 2, 'hit_points_max', 28, 22, TROLL_TOUGH_HIDE),
  drift('Troll', 3, 'hit_points_max', 42, 34, TROLL_TOUGH_HIDE),
  drift('Troll', 3, 'mundane_power', 7, 6, TROLL_MUNDANE_POWER),
  drift('Troll', 3, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Troll', 4, 'hit_points_max', 60, 50, TROLL_TOUGH_HIDE),
  drift('Troll', 4, 'mundane_power', 9, 8, TROLL_MUNDANE_POWER),
  drift('Troll', 4, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Troll', 5, 'hit_points_max', 82, 70, TROLL_TOUGH_HIDE),
  drift('Troll', 5, 'brawn', 13, 12, TROLL_HULKING_SIZE),
  drift('Troll', 5, 'reflex', 11, 12, TROLL_HULKING_SIZE),
  drift('Troll', 5, 'mundane_power', 10, 9, TROLL_MUNDANE_POWER),
  drift('Troll', 5, 'speed', 40, 30, TROLL_HULKING_SIZE),
  drift('Troll', 5, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Troll', 6, 'strength', 3, 2, TROLL_HULKING_SIZE),
  drift('Troll', 6, 'hit_points_max', 122, 94, TROLL_TOUGH_HIDE),
  drift('Troll', 6, 'brawn', 16, 14, TROLL_HULKING_SIZE),
  drift('Troll', 6, 'reflex', 13, 14, TROLL_HULKING_SIZE),
  drift('Troll', 6, 'mundane_power', 13, 11, TROLL_MUNDANE_POWER),
  drift('Troll', 6, 'speed', 40, 30, TROLL_HULKING_SIZE),
  drift('Troll', 6, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
  drift('Troll', 7, 'strength', 3, 2, TROLL_HULKING_SIZE),
  drift('Troll', 7, 'hit_points_max', 154, 122, TROLL_TOUGH_HIDE),
  drift('Troll', 7, 'brawn', 17, 15, TROLL_HULKING_SIZE),
  drift('Troll', 7, 'reflex', 14, 15, TROLL_HULKING_SIZE),
  drift('Troll', 7, 'brawling_accuracy', 12, 11, TROLL_HULKING_SIZE),
  drift('Troll', 7, 'mundane_power', 14, 12, TROLL_MUNDANE_POWER),
  drift('Troll', 7, 'speed', 40, 30, TROLL_HULKING_SIZE),
  drift('Troll', 7, 'weapon_dice_increment', 0, 1, NATURAL_WEAPON_WDI),
];
