import type { ClassArchetype } from '@src/classes/types';
import type { CreatureStatKey } from './build_parity';

/**
 * Verified `.tex`-wins parity discrepancy between legacy `*Modifiers()` and the
 * compiled rules path for a Stage `5g-1` martial archetype at a given rank.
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

const ASSASSIN_R5_DEF = 'Legacy omits rank-5+ passive +1 armor_defense/reflex from .tex.';
const BATTLE_SCARRED_CON =
  'Compiled applies Battle-Scarred Con >= 4 threshold bonus (+2 durability, +4 HP); legacy omits it.';
const BATTLE_SCARRED_PLUS =
  'Legacy applies Battle-Scarred+ (+8 durability, +20 injury_point) instead of compiled rank_upgrade delta.';
const BATTLERAGER_RAGE =
  'Legacy assumes Rage is permanently active (+2 accuracy_with_strikes, -2 armor_defense, -2 reflex).';
const BATTLERAGER_AMP_ANGER_PLUS =
  'Legacy applies Amplified Anger+ Willpower threshold bonus directly to mundane_power.';
const BATTLERAGER_TITANIC_SIZE =
  'Legacy Titanic Rage assumes Medium -> Large size increase (+1 brawn, -1 reflex, +10 speed).';
const BOUNDARY_WARDEN_KYE =
  'Legacy unconditionally grants Know Your Enemy (+1/+2 accuracy); .tex is conditional vs. favored enemies.';
const COMBAT_DISC_PLUS =
  'Legacy applies Enduring Discipline+ (+4 mental/maximum_stamina); compiled keeps base +2 (rank_upgrade delta).';
const EQUIP_WEAPON_PREC =
  'Legacy unconditionally grants Weapon Precision (+1 accuracy); .tex is a weapon-choice conditional bonus.';
const HUNTMASTER_QUARRY =
  'Legacy unconditionally grants Quarry (+1/+2 accuracy); .tex is conditional against the chosen quarry.';
const JOAT_DEX =
  'Legacy hardcodes Versatile Expertise = Dexterity (+1 dex, cascading to armor_defense/reflex).';
const JOAT_WELL_ROUNDED =
  'Legacy hardcodes Well Rounded = +1 brawn/fortitude/mental instead of computing lowest defenses.';
const JOAT_INT = 'Legacy hardcodes Versatile Expertise+ = Intelligence (+1 int).';
const OUTLAND_SAVAGE_BRAWN =
  'Compiled applies Savage Precision +1 Brawn from .tex; legacy omits it.';
const PERFECTED_UNHINDERED_R1 =
  'Unhindered Agility armor_defense/reflex differs at R1 (legacy applies +1; compiled omits conditional bonus).';
const PERFECTED_SPEED = 'Compiled applies rank-1+ +10 speed from .tex; legacy omits it.';
const PERFECTED_POWER =
  'Legacy assumes Perfected Power attribute requirement is met (+2 R2-4, +3 R5-7 mundane/magical power).';
const PERFECTED_BODY_STR =
  'Legacy hardcodes Perfect Body = Strength (+1 str, cascading to brawn/brawling_accuracy).';
const PERFECTED_BODY_PLUS =
  'Legacy hardcodes Perfect Body+ = +1 str/dex/con (cascading to HP/stamina/defenses/durability).';
const PERFECTED_DICE_INC =
  'Compiled applies rank-4+ +1 weapon_dice_increment from .tex; legacy omits it.';
const PERFECTED_UNHINDERED_R7 =
  'Legacy applies Unhindered Agility +2 armor_defense/reflex at R7; compiled keeps base +1 (rank_upgrade delta).';
const SCOUT_SWIFT_PLUS =
  'Legacy applies Swift Step+ (+20 speed) at R7; compiled keeps base +10 (rank_upgrade delta).';
const SENTINEL_FORT =
  'Legacy hardcodes Specialized Bulwark second defense choice to Fortitude (+1).';
const TACTICIAN_STANCE =
  'Legacy hardcodes Shifting Stance = Defense (+1 R4-6, +2 R7 armor_defense).';
const TACTICIAN_INIT =
  'Legacy applies Take the Lead+ (+2 initiative) at R6-7; compiled keeps base +1 (rank_upgrade delta).';
const TOTEMIST_BEAR = 'Legacy hardcodes Totem Animal (Bear) (+floor(Con/2) mundane_power).';
const TOTEMIST_INSTINCTS =
  'Legacy hardcodes Animal Instincts (Bear) (+1 R2-5, +2 R6-7 vital_rolls).';
const TOTEMIST_BEAR_R7 =
  'Legacy hardcodes Bear rank-7 +1 constitution (cascading to HP/stamina/fortitude/durability).';
const TRANSCEND_EXERTION =
  'Legacy grants Transcend Exertion +rank maximum_stamina; compiled treats it as conditional/non-static.';

export const MARTIAL_PARITY_DRIFT_ALLOWLIST: readonly ExpectedParityDrift[] = [
  // Assassin (6 entries)
  drift('Assassin', 5, 'armor_defense', 13, 14, ASSASSIN_R5_DEF),
  drift('Assassin', 5, 'reflex', 15, 16, ASSASSIN_R5_DEF),
  drift('Assassin', 6, 'armor_defense', 15, 16, ASSASSIN_R5_DEF),
  drift('Assassin', 6, 'reflex', 17, 18, ASSASSIN_R5_DEF),
  drift('Assassin', 7, 'armor_defense', 16, 17, ASSASSIN_R5_DEF),
  drift('Assassin', 7, 'reflex', 18, 19, ASSASSIN_R5_DEF),

  // BattleforgedResilience (14 entries)
  drift('BattleforgedResilience', 2, 'hit_points_max', 34, 38, BATTLE_SCARRED_CON),
  drift('BattleforgedResilience', 2, 'durability', 12, 14, BATTLE_SCARRED_CON),
  drift('BattleforgedResilience', 3, 'hit_points_max', 52, 58, BATTLE_SCARRED_CON),
  drift('BattleforgedResilience', 3, 'durability', 14, 16, BATTLE_SCARRED_CON),
  drift('BattleforgedResilience', 4, 'hit_points_max', 78, 86, BATTLE_SCARRED_CON),
  drift('BattleforgedResilience', 4, 'durability', 17, 19, BATTLE_SCARRED_CON),
  drift('BattleforgedResilience', 5, 'hit_points_max', 105, 115, BATTLE_SCARRED_CON),
  drift('BattleforgedResilience', 5, 'durability', 19, 21, BATTLE_SCARRED_CON),
  drift('BattleforgedResilience', 6, 'hit_points_max', 160, 148, BATTLE_SCARRED_PLUS),
  drift('BattleforgedResilience', 6, 'injury_point', 79, 63, BATTLE_SCARRED_PLUS),
  drift('BattleforgedResilience', 6, 'durability', 25, 23, BATTLE_SCARRED_PLUS),
  drift('BattleforgedResilience', 7, 'hit_points_max', 199, 185, BATTLE_SCARRED_PLUS),
  drift('BattleforgedResilience', 7, 'injury_point', 98, 82, BATTLE_SCARRED_PLUS),
  drift('BattleforgedResilience', 7, 'durability', 27, 25, BATTLE_SCARRED_PLUS),

  // Battlerager (25 entries)
  drift('Battlerager', 1, 'armor_defense', 2, 4, BATTLERAGER_RAGE),
  drift('Battlerager', 1, 'reflex', 4, 6, BATTLERAGER_RAGE),
  drift('Battlerager', 1, 'accuracy_with_strikes', 2, 0, BATTLERAGER_RAGE),
  drift('Battlerager', 2, 'armor_defense', 4, 6, BATTLERAGER_RAGE),
  drift('Battlerager', 2, 'reflex', 6, 8, BATTLERAGER_RAGE),
  drift('Battlerager', 2, 'accuracy_with_strikes', 2, 0, BATTLERAGER_RAGE),
  drift('Battlerager', 3, 'armor_defense', 5, 7, BATTLERAGER_RAGE),
  drift('Battlerager', 3, 'reflex', 7, 9, BATTLERAGER_RAGE),
  drift('Battlerager', 3, 'accuracy_with_strikes', 2, 0, BATTLERAGER_RAGE),
  drift('Battlerager', 4, 'armor_defense', 7, 9, BATTLERAGER_RAGE),
  drift('Battlerager', 4, 'reflex', 9, 11, BATTLERAGER_RAGE),
  drift('Battlerager', 4, 'accuracy_with_strikes', 2, 0, BATTLERAGER_RAGE),
  drift('Battlerager', 5, 'armor_defense', 8, 10, BATTLERAGER_RAGE),
  drift('Battlerager', 5, 'reflex', 10, 12, BATTLERAGER_RAGE),
  drift('Battlerager', 5, 'accuracy_with_strikes', 2, 0, BATTLERAGER_RAGE),
  drift('Battlerager', 6, 'armor_defense', 10, 12, BATTLERAGER_RAGE),
  drift('Battlerager', 6, 'reflex', 12, 14, BATTLERAGER_RAGE),
  drift('Battlerager', 6, 'accuracy_with_strikes', 2, 0, BATTLERAGER_RAGE),
  drift('Battlerager', 6, 'mundane_power', 16, 15, BATTLERAGER_AMP_ANGER_PLUS),
  drift('Battlerager', 7, 'armor_defense', 11, 13, BATTLERAGER_RAGE),
  drift('Battlerager', 7, 'brawn', 20, 19, BATTLERAGER_TITANIC_SIZE),
  drift('Battlerager', 7, 'reflex', 12, 15, `${BATTLERAGER_RAGE} ${BATTLERAGER_TITANIC_SIZE}`),
  drift('Battlerager', 7, 'accuracy_with_strikes', 2, 0, BATTLERAGER_RAGE),
  drift('Battlerager', 7, 'mundane_power', 17, 16, BATTLERAGER_AMP_ANGER_PLUS),
  drift('Battlerager', 7, 'speed', 40, 30, BATTLERAGER_TITANIC_SIZE),

  // BoundaryWarden (8 entries)
  drift('BoundaryWarden', 4, 'accuracy', 8, 7, BOUNDARY_WARDEN_KYE),
  drift('BoundaryWarden', 4, 'brawling_accuracy', 8, 7, BOUNDARY_WARDEN_KYE),
  drift('BoundaryWarden', 5, 'accuracy', 10, 9, BOUNDARY_WARDEN_KYE),
  drift('BoundaryWarden', 5, 'brawling_accuracy', 9, 8, BOUNDARY_WARDEN_KYE),
  drift('BoundaryWarden', 6, 'accuracy', 11, 10, BOUNDARY_WARDEN_KYE),
  drift('BoundaryWarden', 6, 'brawling_accuracy', 11, 10, BOUNDARY_WARDEN_KYE),
  drift('BoundaryWarden', 7, 'accuracy', 14, 12, BOUNDARY_WARDEN_KYE),
  drift('BoundaryWarden', 7, 'brawling_accuracy', 13, 11, BOUNDARY_WARDEN_KYE),

  // CombatDiscipline (6 entries)
  drift('CombatDiscipline', 5, 'maximum_stamina', 10, 8, COMBAT_DISC_PLUS),
  drift('CombatDiscipline', 5, 'mental', 15, 13, COMBAT_DISC_PLUS),
  drift('CombatDiscipline', 6, 'maximum_stamina', 10, 8, COMBAT_DISC_PLUS),
  drift('CombatDiscipline', 6, 'mental', 17, 15, COMBAT_DISC_PLUS),
  drift('CombatDiscipline', 7, 'maximum_stamina', 10, 8, COMBAT_DISC_PLUS),
  drift('CombatDiscipline', 7, 'mental', 18, 16, COMBAT_DISC_PLUS),

  // EquipmentTraining (4 entries)
  drift('EquipmentTraining', 6, 'accuracy', 11, 10, EQUIP_WEAPON_PREC),
  drift('EquipmentTraining', 6, 'brawling_accuracy', 12, 11, EQUIP_WEAPON_PREC),
  drift('EquipmentTraining', 7, 'accuracy', 12, 11, EQUIP_WEAPON_PREC),
  drift('EquipmentTraining', 7, 'brawling_accuracy', 13, 12, EQUIP_WEAPON_PREC),

  // Huntmaster (14 entries)
  drift('Huntmaster', 1, 'accuracy', 4, 3, HUNTMASTER_QUARRY),
  drift('Huntmaster', 1, 'brawling_accuracy', 3, 2, HUNTMASTER_QUARRY),
  drift('Huntmaster', 2, 'accuracy', 5, 4, HUNTMASTER_QUARRY),
  drift('Huntmaster', 2, 'brawling_accuracy', 5, 4, HUNTMASTER_QUARRY),
  drift('Huntmaster', 3, 'accuracy', 7, 6, HUNTMASTER_QUARRY),
  drift('Huntmaster', 3, 'brawling_accuracy', 6, 5, HUNTMASTER_QUARRY),
  drift('Huntmaster', 4, 'accuracy', 8, 7, HUNTMASTER_QUARRY),
  drift('Huntmaster', 4, 'brawling_accuracy', 8, 7, HUNTMASTER_QUARRY),
  drift('Huntmaster', 5, 'accuracy', 10, 9, HUNTMASTER_QUARRY),
  drift('Huntmaster', 5, 'brawling_accuracy', 9, 8, HUNTMASTER_QUARRY),
  drift('Huntmaster', 6, 'accuracy', 12, 10, HUNTMASTER_QUARRY),
  drift('Huntmaster', 6, 'brawling_accuracy', 12, 10, HUNTMASTER_QUARRY),
  drift('Huntmaster', 7, 'accuracy', 14, 12, HUNTMASTER_QUARRY),
  drift('Huntmaster', 7, 'brawling_accuracy', 13, 11, HUNTMASTER_QUARRY),

  // JackOfAllTrades (19 entries)
  drift('JackOfAllTrades', 4, 'dexterity', 5, 4, JOAT_DEX),
  drift('JackOfAllTrades', 4, 'armor_defense', 12, 11, JOAT_DEX),
  drift('JackOfAllTrades', 4, 'reflex', 14, 13, JOAT_DEX),
  drift('JackOfAllTrades', 5, 'dexterity', 5, 4, JOAT_DEX),
  drift('JackOfAllTrades', 5, 'armor_defense', 13, 12, JOAT_DEX),
  drift('JackOfAllTrades', 5, 'reflex', 15, 14, JOAT_DEX),
  drift('JackOfAllTrades', 6, 'dexterity', 5, 4, JOAT_DEX),
  drift('JackOfAllTrades', 6, 'armor_defense', 15, 14, JOAT_DEX),
  drift('JackOfAllTrades', 6, 'brawn', 14, 13, JOAT_WELL_ROUNDED),
  drift('JackOfAllTrades', 6, 'fortitude', 15, 14, JOAT_WELL_ROUNDED),
  drift('JackOfAllTrades', 6, 'reflex', 17, 16, JOAT_DEX),
  drift('JackOfAllTrades', 6, 'mental', 14, 13, JOAT_WELL_ROUNDED),
  drift('JackOfAllTrades', 7, 'dexterity', 5, 4, JOAT_DEX),
  drift('JackOfAllTrades', 7, 'intelligence', 3, 2, JOAT_INT),
  drift('JackOfAllTrades', 7, 'armor_defense', 16, 15, JOAT_DEX),
  drift('JackOfAllTrades', 7, 'brawn', 15, 14, JOAT_WELL_ROUNDED),
  drift('JackOfAllTrades', 7, 'fortitude', 16, 15, JOAT_WELL_ROUNDED),
  drift('JackOfAllTrades', 7, 'reflex', 18, 17, JOAT_DEX),
  drift('JackOfAllTrades', 7, 'mental', 15, 14, JOAT_WELL_ROUNDED),

  // OutlandSavage (7 entries)
  drift('OutlandSavage', 1, 'brawn', 9, 10, OUTLAND_SAVAGE_BRAWN),
  drift('OutlandSavage', 2, 'brawn', 11, 12, OUTLAND_SAVAGE_BRAWN),
  drift('OutlandSavage', 3, 'brawn', 12, 13, OUTLAND_SAVAGE_BRAWN),
  drift('OutlandSavage', 4, 'brawn', 14, 15, OUTLAND_SAVAGE_BRAWN),
  drift('OutlandSavage', 5, 'brawn', 15, 16, OUTLAND_SAVAGE_BRAWN),
  drift('OutlandSavage', 6, 'brawn', 17, 18, OUTLAND_SAVAGE_BRAWN),
  drift('OutlandSavage', 7, 'brawn', 18, 19, OUTLAND_SAVAGE_BRAWN),

  // PerfectedForm (54 entries)
  drift('PerfectedForm', 1, 'armor_defense', 7, 6, PERFECTED_UNHINDERED_R1),
  drift('PerfectedForm', 1, 'reflex', 9, 8, PERFECTED_UNHINDERED_R1),
  drift('PerfectedForm', 1, 'speed', 30, 40, PERFECTED_SPEED),
  drift('PerfectedForm', 2, 'mundane_power', 7, 5, PERFECTED_POWER),
  drift('PerfectedForm', 2, 'magical_power', 7, 5, PERFECTED_POWER),
  drift('PerfectedForm', 2, 'speed', 30, 40, PERFECTED_SPEED),
  drift('PerfectedForm', 3, 'strength', 3, 2, PERFECTED_BODY_STR),
  drift('PerfectedForm', 3, 'brawn', 10, 9, PERFECTED_BODY_STR),
  drift('PerfectedForm', 3, 'brawling_accuracy', 6, 5, PERFECTED_BODY_STR),
  drift('PerfectedForm', 3, 'mundane_power', 9, 6, `${PERFECTED_POWER} ${PERFECTED_BODY_STR}`),
  drift('PerfectedForm', 3, 'magical_power', 8, 6, PERFECTED_POWER),
  drift('PerfectedForm', 3, 'speed', 30, 40, PERFECTED_SPEED),
  drift('PerfectedForm', 4, 'strength', 3, 2, PERFECTED_BODY_STR),
  drift('PerfectedForm', 4, 'brawn', 12, 11, PERFECTED_BODY_STR),
  drift('PerfectedForm', 4, 'mundane_power', 11, 8, `${PERFECTED_POWER} ${PERFECTED_BODY_STR}`),
  drift('PerfectedForm', 4, 'magical_power', 10, 8, PERFECTED_POWER),
  drift('PerfectedForm', 4, 'speed', 30, 40, PERFECTED_SPEED),
  drift('PerfectedForm', 4, 'weapon_dice_increment', 0, 1, PERFECTED_DICE_INC),
  drift('PerfectedForm', 5, 'strength', 3, 2, PERFECTED_BODY_STR),
  drift('PerfectedForm', 5, 'brawn', 13, 12, PERFECTED_BODY_STR),
  drift('PerfectedForm', 5, 'brawling_accuracy', 9, 8, PERFECTED_BODY_STR),
  drift('PerfectedForm', 5, 'mundane_power', 13, 9, `${PERFECTED_POWER} ${PERFECTED_BODY_STR}`),
  drift('PerfectedForm', 5, 'magical_power', 12, 9, PERFECTED_POWER),
  drift('PerfectedForm', 5, 'speed', 30, 40, PERFECTED_SPEED),
  drift('PerfectedForm', 5, 'weapon_dice_increment', 0, 1, PERFECTED_DICE_INC),
  drift('PerfectedForm', 6, 'strength', 3, 2, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'dexterity', 5, 4, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'constitution', 3, 2, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'hit_points_max', 100, 94, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'maximum_stamina', 5, 4, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'armor_defense', 16, 15, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'brawn', 15, 14, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'fortitude', 15, 14, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'reflex', 18, 17, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 6, 'mundane_power', 15, 11, `${PERFECTED_POWER} ${PERFECTED_BODY_PLUS}`),
  drift('PerfectedForm', 6, 'magical_power', 14, 11, PERFECTED_POWER),
  drift('PerfectedForm', 6, 'speed', 30, 40, PERFECTED_SPEED),
  drift('PerfectedForm', 6, 'weapon_dice_increment', 0, 1, PERFECTED_DICE_INC),
  drift('PerfectedForm', 6, 'durability', 15, 14, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 7, 'strength', 3, 2, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 7, 'dexterity', 5, 4, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 7, 'constitution', 3, 2, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 7, 'hit_points_max', 129, 122, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 7, 'maximum_stamina', 5, 4, PERFECTED_BODY_PLUS),
  drift(
    'PerfectedForm',
    7,
    'armor_defense',
    18,
    16,
    `${PERFECTED_UNHINDERED_R7} ${PERFECTED_BODY_PLUS}`,
  ),
  drift('PerfectedForm', 7, 'brawn', 16, 15, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 7, 'fortitude', 16, 15, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 7, 'reflex', 20, 18, `${PERFECTED_UNHINDERED_R7} ${PERFECTED_BODY_PLUS}`),
  drift('PerfectedForm', 7, 'brawling_accuracy', 12, 11, PERFECTED_BODY_PLUS),
  drift('PerfectedForm', 7, 'mundane_power', 16, 12, `${PERFECTED_POWER} ${PERFECTED_BODY_PLUS}`),
  drift('PerfectedForm', 7, 'magical_power', 15, 12, PERFECTED_POWER),
  drift('PerfectedForm', 7, 'speed', 30, 40, PERFECTED_SPEED),
  drift('PerfectedForm', 7, 'weapon_dice_increment', 0, 1, PERFECTED_DICE_INC),
  drift('PerfectedForm', 7, 'durability', 17, 16, PERFECTED_BODY_PLUS),

  // Scout (1 entry)
  drift('Scout', 7, 'speed', 50, 40, SCOUT_SWIFT_PLUS),

  // Sentinel (3 entries)
  drift('Sentinel', 5, 'fortitude', 16, 15, SENTINEL_FORT),
  drift('Sentinel', 6, 'fortitude', 18, 17, SENTINEL_FORT),
  drift('Sentinel', 7, 'fortitude', 19, 18, SENTINEL_FORT),

  // Tactician (6 entries)
  drift('Tactician', 4, 'armor_defense', 11, 10, TACTICIAN_STANCE),
  drift('Tactician', 5, 'armor_defense', 12, 11, TACTICIAN_STANCE),
  drift('Tactician', 6, 'armor_defense', 14, 13, TACTICIAN_STANCE),
  drift('Tactician', 6, 'initiative', 2, 1, TACTICIAN_INIT),
  drift('Tactician', 7, 'armor_defense', 16, 14, TACTICIAN_STANCE),
  drift('Tactician', 7, 'initiative', 2, 1, TACTICIAN_INIT),

  // Totemist (18 entries)
  drift('Totemist', 1, 'mundane_power', 7, 5, TOTEMIST_BEAR),
  drift('Totemist', 2, 'mundane_power', 9, 7, TOTEMIST_BEAR),
  drift('Totemist', 2, 'vital_rolls', 2, 1, TOTEMIST_INSTINCTS),
  drift('Totemist', 3, 'mundane_power', 10, 8, TOTEMIST_BEAR),
  drift('Totemist', 3, 'vital_rolls', 2, 1, TOTEMIST_INSTINCTS),
  drift('Totemist', 4, 'mundane_power', 12, 10, TOTEMIST_BEAR),
  drift('Totemist', 4, 'vital_rolls', 2, 1, TOTEMIST_INSTINCTS),
  drift('Totemist', 5, 'mundane_power', 13, 11, TOTEMIST_BEAR),
  drift('Totemist', 5, 'vital_rolls', 2, 1, TOTEMIST_INSTINCTS),
  drift('Totemist', 6, 'mundane_power', 15, 13, TOTEMIST_BEAR),
  drift('Totemist', 6, 'vital_rolls', 3, 1, TOTEMIST_INSTINCTS),
  drift('Totemist', 7, 'constitution', 5, 4, TOTEMIST_BEAR_R7),
  drift('Totemist', 7, 'hit_points_max', 143, 136, TOTEMIST_BEAR_R7),
  drift('Totemist', 7, 'maximum_stamina', 8, 7, TOTEMIST_BEAR_R7),
  drift('Totemist', 7, 'fortitude', 19, 18, TOTEMIST_BEAR_R7),
  drift('Totemist', 7, 'mundane_power', 16, 14, TOTEMIST_BEAR),
  drift('Totemist', 7, 'vital_rolls', 3, 1, TOTEMIST_INSTINCTS),
  drift('Totemist', 7, 'durability', 19, 18, TOTEMIST_BEAR_R7),

  // TranscendentSage (4 entries)
  drift('TranscendentSage', 4, 'maximum_stamina', 8, 4, TRANSCEND_EXERTION),
  drift('TranscendentSage', 5, 'maximum_stamina', 9, 4, TRANSCEND_EXERTION),
  drift('TranscendentSage', 6, 'maximum_stamina', 10, 4, TRANSCEND_EXERTION),
  drift('TranscendentSage', 7, 'maximum_stamina', 11, 4, TRANSCEND_EXERTION),
];
