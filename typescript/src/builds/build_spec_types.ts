import type {
  RiseAlignment,
  RiseAttribute,
  RiseBaseClass,
  RiseCreatureOrigin,
  RiseCreatureType,
  RiseSize,
} from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import type { CombatantSnapshot, SimHints } from '@src/combat/combat_types';
import type { BodyArmor, Shield } from '@src/equipment/armor';
import type { BuildComponentSelection } from './components/types';

/**
 * Evaluation mode for combat-active toggles such as Barbarian/Battlerager Rage.
 * `'baseline'` (default) keeps static character parity tests untouched;
 * `'in_combat'` is passed explicitly by combat simulators.
 */
export type BuildCombatState = 'baseline' | 'in_combat';

export interface BuildAttributes {
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  perception: number;
  willpower: number;
}

export interface BuildArchetypeChoice {
  archetype: ClassArchetype; // Known canonical enum value
  rank: number; // Integer 0..7
}

export interface BuildFeatChoice {
  name: string; // Matches FeatRecord.name in FEATS_DATA
  subChoice?: string; // Optional sphere / domain / weapon group note
}

export interface BuildAttunementChoice {
  name: string;
  deep: boolean; // true = 2 points, false = 1 point
  active: boolean;
}

export interface WeaponMaterialEntry {
  weaponIndex: number; // 0-based index into equipment.weapons
  material: string;
  dragonType?: string; // Optional sub-choice for Dragonfang / Ancient Dragonfang
}

export type CreaturePassiveMod =
  | { kind: 'attribute'; attribute: RiseAttribute; value: number; sourceKey: string }
  | {
      kind: 'derived_stat';
      stat:
        | 'hit_points_max'
        | 'injury_point'
        | 'maximum_stamina'
        | 'attunement_points'
        | 'armor_defense'
        | 'brawn'
        | 'fortitude'
        | 'reflex'
        | 'mental'
        | 'accuracy'
        | 'brawling_accuracy'
        | 'accuracy_with_strikes'
        | 'mundane_power'
        | 'magical_power'
        | 'speed'
        | 'vital_rolls'
        | 'weapon_dice_increment'
        | 'durability'
        | 'initiative';
      value: number;
      sourceKey: string;
    }
  | { kind: 'tag_defense'; mode: 'immune' | 'resistant' | 'vulnerable'; tag: string };

export type SnapshotPassiveMod =
  | { kind: 'crit_accuracy'; weaponIndex?: number; bonus: number; sourceKey: string }
  | { kind: 'weapon_dice_increment'; weaponIndex?: number; bonus: number; sourceKey: string }
  | { kind: 'strike_accuracy'; weaponIndex?: number; bonus: number; sourceKey: string }
  | { kind: 'weapon_tag'; weaponIndex?: number; addTag?: string; removeTag?: string }
  | {
      kind: 'weapon_override';
      weaponIndex: number;
      accuracy?: number;
      damageDice?: { count: number; size: number };
      sourceKey: string;
    }
  | { kind: 'strike_higher_power'; sourceKey: string };

export interface BuildEquipment {
  bodyArmor?: BodyArmor;
  shield?: Shield;
  weapons: string[]; // Canonical singular or legacy plural names in MONSTER_WEAPONS
  weaponMults?: string[]; // Weapons granted default Weapon Mult N attack (e.g. ['fists'])
  magicItems?: string[]; // Informational / Phase 5+ text items
  specialMaterials?: WeaponMaterialEntry[];
  attunements?: BuildAttunementChoice[];
}

export interface BuildAugmentEntry {
  augment: string; // e.g. 'Mighty Maneuver', 'Distant Spell'
  targetAbility: string; // Canonical name in abilities.maneuvers / abilities.spells
  archetype?: ClassArchetype; // Optional disambiguator when multiple archetypes grant the augment
  excessRank?: number; // Non-negative int; derived as (archetypeRank - abilityRank) when omitted
}

export interface BuildAbilities {
  maneuvers: string[];
  spells: string[]; // Includes cantrips
  augments?: BuildAugmentEntry[];
}

export interface RawBuildAbilities extends BuildAbilities {
  unmappedRaw?: string[]; // Draft free-text ability rows exported from Roll20
}

export interface RawArchetypeEntry {
  field: string; // e.g. 'archetype_name_0'
  rawValue: string;
  rank: number;
}

export interface RawModifierRow {
  section: 'permanent' | 'attuned' | 'temporary' | 'legacy';
  isActive: boolean;
  isDeep?: boolean;
  name: string;
  effect?: string;
  stats: Array<{ statistic: string; value: number }>; // Non-'none' statistic0..2 pairs
  immune?: string;
  resistant?: string;
  vulnerable?: string;
  attackHeader?: string;
}

export interface RawCalculationEntry {
  value?: number;
  explanation?: string;
}

export type AbilityRowSection =
  | 'strikeattacks'
  | 'otherdamagingattacks'
  | 'nondamagingattacks'
  | 'abilities'
  | 'passiveabilities';

export interface RawStrikeWeaponResult {
  slot: number;
  name?: string;
  totalAccuracy?: string;
  totalDamage?: string;
}

export interface RawAbilityRow {
  section: AbilityRowSection;
  name: string;
  effect?: string;
  tags?: string;
  isMagical?: boolean;
  isTargeted?: boolean;
  attackAccuracy?: number;
  attackDefense?: string;
  attackExtraDamage?: string;
  attackDamageDice?: string;
  dicePool?: string;
  weaponDamageMultiplier?: string;
  damageMultiplier?: string;
  calculatedAccuracy?: string;
  calculatedDicePool?: string;
  weaponResults?: RawStrikeWeaponResult[];
}

export interface SheetSnapshot {
  derivedStats: Partial<{
    hit_points_max: number;
    injury_point: number;
    maximum_stamina: number;
    attunement_points: number;
    armor_defense: number;
    brawn: number;
    fortitude: number;
    reflex: number;
    mental: number;
    accuracy: number;
    brawling_accuracy: number;
    accuracy_with_strikes: number;
    mundane_power: number;
    magical_power: number;
    speed: number;
    vital_rolls: number;
    weapon_dice_increment: number;
    durability: number;
  }>;
  calculations?: Record<string, RawCalculationEntry>;
  abilityRows?: RawAbilityRow[];
  attackDie?: string;
  checkDie?: string;
  modifiers: RawModifierRow[]; // Strictly for parity diffing; NEVER summed onto compiled stats
}

export interface CharacterBuildSpec {
  schemaVersion: 1;
  name: string;
  source?: 'roll20' | 'stock' | 'authored';
  identity: {
    baseClass: RiseBaseClass;
    species?: string;
    speciesAttributeChoices?: Partial<BuildAttributes>;
    level: number; // Integer 1..21
    size: RiseSize;
    alignment?: RiseAlignment;
    origin?: RiseCreatureOrigin;
    creatureTypes?: RiseCreatureType[];
    elite?: boolean;
  };
  baseAttributes: BuildAttributes;
  attributeScaling: Partial<Record<RiseAttribute, number>>; // Explicit level-scaling picks
  archetypes: BuildArchetypeChoice[];
  feats: BuildFeatChoice[];
  equipment: BuildEquipment;
  abilities: BuildAbilities;
  simHints?: SimHints;
  /** Optional Roll20 computed snapshot for parity diffing only. */
  sheetSnapshot?: SheetSnapshot;
}

export interface NormalizedBuildDraft extends Omit<CharacterBuildSpec, 'abilities'> {
  abilities: RawBuildAbilities;
  /** Unmapped Roll20 draft strings that could not be resolved to canonical IDs. */
  unmappedEntries?: Array<{ field: string; rawValue: string }>;
}

export interface RawBuildDraft extends NormalizedBuildDraft {
  /** Roll20 draft archetype slots resolved by `normalizeBuildSpec()` before validation. */
  rawArchetypes?: RawArchetypeEntry[];
  /** Optional composable build component selection resolved by `normalizeBuildSpec()`. */
  components?: Omit<BuildComponentSelection, 'baseClass' | 'level' | 'name'>;
}

export interface ParseBuildResult {
  spec: CharacterBuildSpec | null;
  diagnostics: BuildDiagnostic[];
}

export type BuildDiagnosticSeverity = 'error' | 'warning';

export interface BuildDiagnostic {
  severity: BuildDiagnosticSeverity;
  code:
    | 'SCHEMA_ERROR'
    | 'UNKNOWN_CLASS'
    | 'UNKNOWN_SPECIES'
    | 'UNKNOWN_ARCHETYPE'
    | 'ILLEGAL_ARCHETYPE_RANK'
    | 'UNKNOWN_FEAT'
    | 'UNCOMPILED_FEAT'
    | 'FEAT_PREREQUISITE_UNPARSED'
    | 'UNKNOWN_ARMOR'
    | 'UNKNOWN_SHIELD'
    | 'UNKNOWN_WEAPON'
    | 'EQUIPMENT_MODIFIER_STRIPPED'
    | 'UNKNOWN_MATERIAL'
    | 'INVALID_DRAGON_TYPE'
    | 'MATERIAL_STRENGTH_WARNING'
    | 'UNKNOWN_ABILITY'
    | 'UNKNOWN_AUGMENT'
    | 'ATTUNEMENT_OVERFLOW'
    | 'UNMAPPED_ROLL20_ENTRY'
    | 'PARITY_MISMATCH'
    | 'COMPILER_ACTION_FALLBACK'
    | 'COMPILER_ACTION_DROPPED'
    | 'UNBOUND_STRIKE_ACTION'
    | 'COMPONENT_COMPATIBILITY_WARNING';
  path: string;
  message: string;
}

export interface BuildCompileSummary {
  readonly compiledActions: number;
  readonly fallbackActions: number;
  readonly droppedActions: number;
  readonly escapeHatchUnitKeys: readonly string[];
  readonly excludedUnitKeys: readonly string[];
}

export interface ParityDiffEntry {
  stat: keyof SheetSnapshot['derivedStats'];
  compiled: number;
  snapshot: number;
  delta: number; // compiled - snapshot
}

export interface AugmentRuntimeMetadata {
  readonly augment: string;
  readonly targetAbility: string;
  readonly targetKind: 'maneuver' | 'spell';
  readonly deferred: boolean;
  readonly conditionKind?: string;
  readonly briefAllDefensesDelta?: number;
  readonly excessRank?: number;
  readonly archetypeRank?: number;
}

export interface LoadedBuild {
  compileSummary?: BuildCompileSummary;
  augmentMetadata?: readonly AugmentRuntimeMetadata[];
  diagnostics: BuildDiagnostic[];
  parityDiffs: ParityDiffEntry[];
  snapshot: CombatantSnapshot;
  spec: CharacterBuildSpec;
}
