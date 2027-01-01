import { MonsterAttackUsageTime } from '@src/character_sheet/sheet_worker';
import { RiseAbilityDefinitionTag } from '@src/character_sheet/rise_data';
import { AbilityRole } from '@src/abilities';
import { MonsterWeapon } from '@src/monsters/weapons';
import { SphereName } from '@src/abilities/mystic_spheres';
import type { AreaSizeCode } from '@src/compiler/ast';
import { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';

// This is a fully defined active ability with all necessary fields to be converted to
// LaTeX. This can be used for spells and maneuvers, but not rituals, since rituals have
// several unique properties.
export interface ActiveAbility {
  attack?: ActiveAbilityAttack;
  cost?: string;
  effect?: string;
  forMonster?: boolean;
  functionsLike?: FunctionsLike;
  staminaCost?: boolean;
  isMagical: boolean;
  kind: ActiveAbilityKind;
  materialCost?: boolean;
  name: string;
  narrative?: string;
  rank: ActiveAbilityRank;
  // A spell can have multiple roles if it has multiple effects, or if its effect is
  // intrinsically versatile.
  roles: AbilityRole[];
  scaling?: ActiveAbilityScaling;
  tableText?: string;
  tags?: RiseAbilityDefinitionTag[];
  // TODO: rename this to 'duration'
  type?: ActiveAbilityDurationType;
  usageTime?: ActiveAbilityUsageTime;
  // TODO: this should be a more generic Weapon type if we add support for non-monster
  // weapons.
  weapon?: MonsterWeapon;
}

export type ActiveAbilityKind = 'cantrip' | 'spell' | 'maneuver' | 'ritual';

// This is the type used to write maneuvers in `combat_styles/`. It's missing some
// inferrable data fields that are shared between all maneuvers.
// Although player-facing maneuvers in combat styles cannot be ranks 2/4/6, monster
// maneuvers can have those ranks, and maneuver-like player abilites can have those ranks,
// so we don't draw a distinction at the type level.
export interface ManeuverDefinition extends Omit<
  ActiveAbility,
  'isMagical' | 'kind' | 'usageTime'
> {
  usageTime?: MonsterAttackUsageTime;
}

// This is the type used to write cantrips in `mystic_spheres/`. It's missing some
// inferrable data fields that are shared between all cantrips.
export interface CantripDefinition extends Omit<ActiveAbility, 'isMagical' | 'kind' | 'rank'> {
  // It's convenient to be able to test cantrip.rank in several places.
  rank?: never;
}

// This is the type used to write spells in `mystic_spheres/`. It's missing some
// inferrable data fields that are shared between all spells.
export type SpellDefinition = Omit<ActiveAbility, 'isMagical' | 'kind'>;

export type RitualCastingTime = '24 hours' | 'one minute' | 'one hour' | 'special' | 'one week';
export interface Ritual extends RitualDefinition {
  kind: 'ritual';
  isMagical: true;
}

// This is the type used to write rituals. It's missing some
// inferrable data fields that are shared between all rituals.
export interface RitualDefinition extends Omit<ActiveAbility, 'isMagical' | 'kind' | 'usageTime'> {
  // Every ritual must explicitly define whether it costs stamina.
  // This is used by the LaTeX generator to determine whether to include the standard
  // ritual stamina cost text to the ability description.
  staminaCost: boolean;
  materialCost?: boolean;
  sphereEffects?: Partial<Record<SphereName, string>>;
  spheres: SphereName[];
  usageTime: RitualCastingTime;
}

// Cantrips are rank 0.
export type ActiveAbilityRank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type ActiveAbilityScaling =
  | 'accuracy'
  | 'double_accuracy'
  | 'damage'
  | 'damage_minus_one'
  | 'strike_damage'
  | 'healing'
  | ({ special?: string } & Record<string, string>);

export type ActiveAbilityDurationType =
  | 'Attune'
  | 'Attune (deep)'
  | 'Attune (deep, target)'
  | 'Attune (target)'
  | 'Sustain (minor)'
  | 'Sustain (standard)'
  | 'Sustain (attunable, minor)'
  | 'Sustain (attunable, standard)';

export interface FunctionsLike {
  abilityType?: 'cantrip' | 'spell' | 'maneuver' | 'ability' | 'ritual';
  exceptThat?: string;
  mass?: boolean;
  oneYear?: boolean;
  name: string;
}

export interface ActiveAbilityAttack {
  crit?: string | null;
  hit: string;
  injury?: string;
  halfOnMiss?: boolean;
  miss?: string;
  targeting: string;
}

export interface ParsedDebuff {
  type: string;
  duration: 'fixed' | 'condition' | 'poison' | 'circumstance';
  durationRemaining?: number;
  requirement?: 'injured';
}

export interface SimulatorReadyAttack {
  // -- Defensive Metadata --
  /** Which defense(s) the attack targets. The attack must hit all listed defenses. */
  defenses: RiseDefense[];
  /** Area rank, as defined in docs/standard_area_ranks.md. Used to estimate how many targets an ability hits in combat. Larger areas can hit more enemies, though we won't actually simulate a battlemap or creature positions. If null, the attack is single target. */
  areaRank: number | null;
  /** Optional area shape metadata used by AI targeting (e.g. cone target counts). */
  areaShape?: 'cone' | 'radius' | 'line' | 'burst';
  /** Optional area size metadata used by AI targeting (e.g. cone target counts). */
  areaSize?: AreaSizeCode;
  /** Attack-local accuracy modifier. */
  accuracyModifier: number;
  /** How much damage the attack deals on a hit. */
  damage: DicePool;
  /** How many rounds the creature must wait before using this ability again. */
  cooldown: number;
  debuffsToApply?: ParsedDebuff[];
  halfOnMiss: boolean;
  // This is redundant with the base ability, but it's convenient to have SimulatorReadyAttack bundle all necessary information.
  name: string;
  usageTime: ActiveAbilityUsageTime;
}

export type ActiveAbilityUsageTime = MonsterAttackUsageTime | RitualCastingTime;

export function standardizeCantrip(cantrip: CantripDefinition): ActiveAbility {
  return {
    isMagical: true,
    ...cantrip,
    kind: 'cantrip',
    rank: 0,
  };
}

export function standardizeManeuver(maneuver: ManeuverDefinition): ActiveAbility {
  return {
    isMagical: false,
    ...maneuver,
    kind: 'maneuver',
  };
}

export function standardizeSpell(spell: SpellDefinition): ActiveAbility {
  return {
    isMagical: true,
    ...spell,
    kind: 'spell',
  };
}

export function standardizeRitual(ritual: RitualDefinition): Ritual {
  return {
    isMagical: true,
    ...ritual,
    kind: 'ritual',
  };
}

export function isStrikeAbility(ability: Pick<ActiveAbility, 'effect' | 'weapon'>): boolean {
  if (ability.weapon) {
    return true;
  }
  if (!ability.effect) {
    return false;
  }
  return /\b[mM]ake (?:a|two|three|\d+)?.*(strike\b|\\glossterm{strike})/.test(ability.effect);
}
