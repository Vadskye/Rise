/**
 * Pure archetype augment parser (Layer 3).
 * Parses all 14 unique maneuver augment titles (30 units) and all 14 unique spell augment
 * titles (21 units) across the archetype corpus (51 units / 28 unique titles total)
 * strictly and fail-closed.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type {
  AugmentCondition,
  CompiledManeuverAugmentEffect,
  CompiledSpellAugmentEffect,
  ManeuverAugmentEligibility,
} from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import type { CompileReasonCode, IntermediateUnit } from '@src/compiler/types';

/** Parsed maneuver augment payload prior to IR lowering. */
export interface ParsedManeuverAugment {
  readonly targetKind: 'maneuver';
  readonly unitKey: string;
  readonly name: string;
  readonly effects: readonly CompiledManeuverAugmentEffect[];
  readonly condition?: AugmentCondition;
  readonly conditionDoublesBonus?: boolean;
  readonly eligibility?: ManeuverAugmentEligibility;
  readonly eligibilityNote?: string;
}

/** Parsed spell augment payload prior to IR lowering. */
export interface ParsedSpellAugment {
  readonly targetKind: 'spell';
  readonly unitKey: string;
  readonly name: string;
  readonly tradition?: 'arcane' | 'divine' | 'nature' | 'pact';
  readonly effects: readonly CompiledSpellAugmentEffect[];
  readonly condition?: AugmentCondition;
  readonly eligibilityNote?: string;
}

export type ParsedAugment = ParsedManeuverAugment | ParsedSpellAugment;

export type AugmentParseResult =
  | { readonly ok: true; readonly parsed: ParsedAugment }
  | {
      readonly ok: false;
      readonly reasonCode: CompileReasonCode;
      readonly message: string;
    };

type ManeuverBodyParser = (text: string, unitKey: string, name: string) => AugmentParseResult;

type SpellBodyParser = (text: string, unitKey: string, name: string) => AugmentParseResult;

function fail(message: string): AugmentParseResult {
  return { ok: false, reasonCode: 'UNPARSED_CLAUSE', message };
}

function collapseWhitespace(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function normalizeAugmentTitle(rawTitle: string): string {
  return collapseWhitespace(normalizeUnitText(rawTitle));
}

function okManeuver(
  unitKey: string,
  name: string,
  effects: readonly CompiledManeuverAugmentEffect[],
  extras: {
    readonly condition?: AugmentCondition;
    readonly conditionDoublesBonus?: boolean;
    readonly eligibility?: ManeuverAugmentEligibility;
    readonly eligibilityNote?: string;
  } = {},
): AugmentParseResult {
  return {
    ok: true,
    parsed: {
      targetKind: 'maneuver',
      unitKey,
      name,
      effects,
      ...(extras.condition ? { condition: extras.condition } : {}),
      ...(extras.conditionDoublesBonus !== undefined
        ? { conditionDoublesBonus: extras.conditionDoublesBonus }
        : {}),
      ...(extras.eligibility ? { eligibility: extras.eligibility } : {}),
      ...(extras.eligibilityNote ? { eligibilityNote: extras.eligibilityNote } : {}),
    },
  };
}

function okSpell(
  unitKey: string,
  name: string,
  tradition: 'arcane' | 'divine' | 'nature' | 'pact',
  effects: readonly CompiledSpellAugmentEffect[],
  extras: {
    readonly condition?: AugmentCondition;
    readonly eligibilityNote?: string;
  } = {},
): AugmentParseResult {
  return {
    ok: true,
    parsed: {
      targetKind: 'spell',
      unitKey,
      name,
      tradition,
      effects,
      ...(extras.condition ? { condition: extras.condition } : {}),
      ...(extras.eligibilityNote ? { eligibilityNote: extras.eligibilityNote } : {}),
    },
  };
}

function asTradition(raw: string): 'arcane' | 'divine' | 'nature' | 'pact' {
  return raw as 'arcane' | 'divine' | 'nature' | 'pact';
}

function matchExact(
  text: string,
  pattern: RegExp,
  name: string,
  build: (match: RegExpMatchArray) => AugmentParseResult,
): AugmentParseResult {
  const match = text.match(pattern);
  if (!match) {
    return fail(`Unrecognized prose for augment "${name}": ${text}`);
  }
  return build(match);
}

const AMBUSH_RE =
  /^You deal extra damage equal to 3 times your excess rank against creatures that you did not attack since the start of your last turn\.$/;

const COUNTER_RE =
  /^You gain an accuracy bonus equal to twice your excess rank against creatures who attacked you since your last turn\.$/;

const DEBILITATING_RE =
  /^You gain an accuracy bonus equal to twice your excess rank\. However, the maneuver deals half damage\. (You can only apply this augment to maneuvers that can deal damage\.)$/;

const DEFENSIVE_RE =
  /^When you use the maneuver, you briefly gain a bonus to all defenses equal to half your excess rank \(minimum 1\)\. (You can only apply this augment to maneuvers which cause you to make a strike\.)$/;

const FINISHING_RE =
  /^You gain an accuracy bonus equal to twice your excess rank against creatures who are injured\.$/;

const FLURRY_RE =
  /^You make an extra strike with the maneuver, but each strike deals half damage\. In addition, each strike deals extra damage equal to your excess rank\. (You can only apply this augment to maneuvers which cause you to make a strike\.)$/;

const MIGHTY_RE = /^You deal extra damage equal to twice your excess rank\.$/;

const MOBILE_RE =
  /^You can walk up to 5 feet per excess rank before or after using your chosen maneuver, up to a maximum distance equal to your speed\. This does not reduce your available movement\. In addition, you gain an accuracy bonus equal to your excess rank\. (You cannot apply this augment to maneuvers that already allow you to move using 1 of your movement modes\.)$/;

const OVERPOWERING_RE =
  /^You gain an accuracy bonus equal to twice your excess rank against creatures with a Strength lower than yours\.$/;

const PRECISE_RE =
  /^You gain an accuracy bonus equal to your excess rank, and you deal extra damage equal to your excess rank\. In addition, your longshot penalty with the maneuver is reduced by an amount equal to your excess rank\.$/;

const RECKLESS_RE =
  /^You gain an accuracy bonus equal to twice your excess rank\. However, you briefly take a -2 penalty to your defenses after you use the maneuver\. (You can only apply this augment to maneuvers which cause you to make a (?:brawling attack or melee strike|melee strike or brawling attack)\.)$/;

const SLICK_RE =
  /^You gain an accuracy bonus equal to twice your excess rank against creatures with a lower Dexterity than yours\.$/;

const SPELLFUSED_RE =
  /^Choose a ranged pact spell you know that does not have the Attune or Sustain tags\. Its rank must not exceed your excess rank with the maneuver\. Each target of the maneuver is also affected by that spell, using separate attack rolls for the spell and maneuver\. This replaces any area that the spell would normally affect\. Your attack with the spell is a reactive attack\. You do not spend time casting the spell, but each target must still meet any targeting requirements for the spell, such as being a living creature\. You treat your rank with that spell as being equal to your excess rank, which limits the bonuses it gains from rank scaling\. Whenever you increase your rank in this archetype, you can change which spell you know with this maneuver\. (You can only apply this augment to maneuvers which cause you to make a melee strike, and you must choose a different spell each time you apply this augment to a maneuver\.) After you use this maneuver, you briefly can't use any spellfused maneuvers\.$/;

const SUPERIOR_RE =
  /^You gain an accuracy bonus equal to your excess rank, and you deal extra damage equal to your excess rank\. These bonuses are doubled against creatures with a character rank lower than yours\.$/;

const MANEUVER_AUGMENT_PARSERS: Readonly<Record<string, ManeuverBodyParser>> = {
  'Ambush Maneuver': (text, unitKey, name) =>
    matchExact(text, AMBUSH_RE, name, () =>
      okManeuver(unitKey, name, [{ kind: 'extra_damage_per_excess', perRank: 3 }], {
        condition: { kind: 'not_attacked_since_start_of_last_turn' },
      }),
    ),
  'Counter Maneuver': (text, unitKey, name) =>
    matchExact(text, COUNTER_RE, name, () =>
      okManeuver(unitKey, name, [{ kind: 'accuracy_per_excess', perRank: 2 }], {
        condition: { kind: 'attacked_self_since_last_turn' },
      }),
    ),
  'Debilitating Maneuver': (text, unitKey, name) =>
    matchExact(text, DEBILITATING_RE, name, (m) =>
      okManeuver(
        unitKey,
        name,
        [
          { kind: 'accuracy_per_excess', perRank: 2 },
          { kind: 'damage_multiplier', multiplier: 0.5 },
        ],
        { eligibility: 'damaging', eligibilityNote: m[1] },
      ),
    ),
  'Defensive Maneuver': (text, unitKey, name) =>
    matchExact(text, DEFENSIVE_RE, name, (m) =>
      okManeuver(unitKey, name, [{ kind: 'brief_all_defenses_half_excess_min_1' }], {
        eligibility: 'strike',
        eligibilityNote: m[1],
      }),
    ),
  'Finishing Maneuver': (text, unitKey, name) =>
    matchExact(text, FINISHING_RE, name, () =>
      okManeuver(unitKey, name, [{ kind: 'accuracy_per_excess', perRank: 2 }], {
        condition: { kind: 'injured_target' },
      }),
    ),
  'Flurry Maneuver': (text, unitKey, name) =>
    matchExact(text, FLURRY_RE, name, (m) =>
      okManeuver(
        unitKey,
        name,
        [{ kind: 'extra_strike', strikeDamageMultiplier: 0.5, extraDamagePerExcess: 1 }],
        { eligibility: 'strike', eligibilityNote: m[1] },
      ),
    ),
  'Mighty Maneuver': (text, unitKey, name) =>
    matchExact(text, MIGHTY_RE, name, () =>
      okManeuver(unitKey, name, [{ kind: 'extra_damage_per_excess', perRank: 2 }]),
    ),
  'Mobile Maneuver': (text, unitKey, name) =>
    matchExact(text, MOBILE_RE, name, (m) =>
      okManeuver(
        unitKey,
        name,
        [
          { kind: 'walk_feet_per_excess', feetPerRank: 5 },
          { kind: 'accuracy_per_excess', perRank: 1 },
        ],
        { eligibility: 'non_movement', eligibilityNote: m[1] },
      ),
    ),
  'Overpowering Maneuver': (text, unitKey, name) =>
    matchExact(text, OVERPOWERING_RE, name, () =>
      okManeuver(unitKey, name, [{ kind: 'accuracy_per_excess', perRank: 2 }], {
        condition: { kind: 'lower_strength_target' },
      }),
    ),
  'Precise Maneuver': (text, unitKey, name) =>
    matchExact(text, PRECISE_RE, name, () =>
      okManeuver(unitKey, name, [
        { kind: 'accuracy_per_excess', perRank: 1 },
        { kind: 'extra_damage_per_excess', perRank: 1 },
        { kind: 'longshot_reduction_per_excess', perRank: 1 },
      ]),
    ),
  'Reckless Maneuver': (text, unitKey, name) =>
    matchExact(text, RECKLESS_RE, name, (m) =>
      okManeuver(
        unitKey,
        name,
        [
          { kind: 'accuracy_per_excess', perRank: 2 },
          { kind: 'brief_all_defenses_flat', value: -2 },
        ],
        { eligibility: 'melee_strike_or_brawling', eligibilityNote: m[1] },
      ),
    ),
  'Slick Maneuver': (text, unitKey, name) =>
    matchExact(text, SLICK_RE, name, () =>
      okManeuver(unitKey, name, [{ kind: 'accuracy_per_excess', perRank: 2 }], {
        condition: { kind: 'lower_dexterity_target' },
      }),
    ),
  'Spellfused Maneuver': (text, unitKey, name) =>
    matchExact(text, SPELLFUSED_RE, name, (m) =>
      okManeuver(unitKey, name, [{ kind: 'spellfused_reactive_spell' }], {
        eligibility: 'melee_strike',
        eligibilityNote: m[1],
      }),
    ),
  'Superior Maneuver': (text, unitKey, name) =>
    matchExact(text, SUPERIOR_RE, name, () =>
      okManeuver(
        unitKey,
        name,
        [
          { kind: 'accuracy_per_excess', perRank: 1 },
          { kind: 'extra_damage_per_excess', perRank: 1 },
        ],
        { condition: { kind: 'lower_rank_target' }, conditionDoublesBonus: true },
      ),
    ),
};

/** Canonical list of the 14 unique maneuver augment titles supported by this parser. */
export const MANEUVER_AUGMENT_TITLES: readonly string[] = Object.keys(MANEUVER_AUGMENT_PARSERS);

const AIRBORNE_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know with a standard range: Short, Medium, Long, Distant, or Extreme\. It gains the Air tag\. In addition, you increase that spell's range to the next standard range category, to a maximum of Extreme range\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const CALCULATED_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know\. As a minor action, you can calculate the effect that the spell would have\. When you do, roll 1d10\. If you cast that spell this turn, you use that die result as your accuracy roll for any attacks this turn, exploding as normal if the die result was a 10\. After calculating in this way, you briefly cannot do so again, whether or not you cast the spell\. You cannot choose this ability multiple times\.$/;

const DESPERATE_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know\. When you cast the spell, you may choose to reduce your stamina by 1\. If you do, you become empowered and focused that turn\. However, you cannot use the desperate exertion ability to affect the spell\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const DISTANT_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know with a standard range: Short, Medium, Long, Distant, or Extreme\. You increase that spell's range to the next standard range category, to a maximum of Extreme range\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const DRAGONBREATH_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know that has a standard area: Tiny, Small, Medium, Large, Huge, or Gargantuan\. (It must not have a range, and it must not create an emanation\.) The spell's area becomes a cone instead of its normal shape\. In addition, if the area was not originally a line, the area increases to (?:to )?the next standard area category, to a maximum of a Gargantuan area\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const ENERGETIC_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know\. You add any one of the following tags to that spell: Cold, Fire, or Electricity\. In addition, if it deals damage, it gains extra damage equal to your rank in this archetype\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const FLOODING_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know with a standard area: Tiny, Small, Medium, Large, Huge, or Gargantuan\. It gains the Water tag\. In addition, you increase that spell's area to the next standard area category, to a maximum of a Gargantuan area\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const GROUNDED_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know\. It gains the Earth tag\. In addition, if you are grounded when you cast the spell, you gain a \+2 accuracy bonus with that spell this turn\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const INCENDIARY_SPELL_RE =
  /^Choose a damaging (arcane|divine|nature|pact) spell you know\. It gains the Fire tag\. When you cast the spell, it briefly creates a zone of flames in its area\. (If the spell does not normally affect an area, the flames appear in the space of each target\.) At the end of your next turn, the spell's effect repeats in that area\. The repeat deals half damage\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const POWERFUL_SPELL_RE =
  /^Choose a damaging (arcane|divine|nature|pact) spell you know\. It deals extra damage equal to your rank in this archetype\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const PRECISE_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know\. You gain a \+1 accuracy bonus with that spell\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const RESEARCHED_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know\. You use your Intelligence in place of your Willpower to determine your power with that spell\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const SMITING_SPELL_RE =
  /^Choose a damaging (arcane|divine|nature|pact) spell you know\. It deals extra damage equal to your rank in this archetype\. In addition, your allies are immune to damage from that spell\. You can choose this ability multiple times, choosing a different spell each time\.$/;

const WIDENED_SPELL_RE =
  /^Choose (?:an|a) (arcane|divine|nature|pact) spell you know with a standard area: Tiny, Small, Medium, Large, Huge, or Gargantuan\. (?:(The spell cannot also be affected by the Dragonbreath Spell metamagic\.) )?You increase that spell's area to the next standard area category, to a maximum of a Gargantuan area\. You can choose this ability multiple times, choosing a different spell each time\.$/;

/** Registry covering all 14 unique spell augment titles. */
const SPELL_AUGMENT_PARSERS: Readonly<Record<string, SpellBodyParser>> = {
  'Airborne Spell': (text, unitKey, name) =>
    matchExact(text, AIRBORNE_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [
        { kind: 'add_tag_options', tags: ['Air'] },
        { kind: 'range_step_delta', delta: 1 },
      ]),
    ),
  'Calculated Spell': (text, unitKey, name) =>
    matchExact(text, CALCULATED_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [{ kind: 'calculated_roll' }]),
    ),
  'Desperate Spell': (text, unitKey, name) =>
    matchExact(text, DESPERATE_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [
        { kind: 'desperate_exertion_boost', staminaCost: 1 },
      ]),
    ),
  'Distant Spell': (text, unitKey, name) =>
    matchExact(text, DISTANT_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [{ kind: 'range_step_delta', delta: 1 }]),
    ),
  'Dragonbreath Spell': (text, unitKey, name) =>
    matchExact(text, DRAGONBREATH_SPELL_RE, name, (m) =>
      okSpell(
        unitKey,
        name,
        asTradition(m[1]),
        [{ kind: 'force_cone_area' }, { kind: 'area_step_delta', delta: 1 }],
        { eligibilityNote: m[2] },
      ),
    ),
  'Energetic Spell': (text, unitKey, name) =>
    matchExact(text, ENERGETIC_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [
        { kind: 'add_tag_options', tags: ['Cold', 'Fire', 'Electricity'] },
        { kind: 'extra_damage_per_archetype_rank', perRank: 1 },
      ]),
    ),
  'Flooding Spell': (text, unitKey, name) =>
    matchExact(text, FLOODING_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [
        { kind: 'add_tag_options', tags: ['Water'] },
        { kind: 'area_step_delta', delta: 1 },
      ]),
    ),
  'Grounded Spell': (text, unitKey, name) =>
    matchExact(text, GROUNDED_SPELL_RE, name, (m) =>
      okSpell(
        unitKey,
        name,
        asTradition(m[1]),
        [
          { kind: 'add_tag_options', tags: ['Earth'] },
          { kind: 'accuracy_flat', value: 2 },
        ],
        { condition: { kind: 'grounded_caster' } },
      ),
    ),
  'Incendiary Spell': (text, unitKey, name) =>
    matchExact(text, INCENDIARY_SPELL_RE, name, (m) =>
      okSpell(
        unitKey,
        name,
        asTradition(m[1]),
        [
          { kind: 'add_tag_options', tags: ['Fire'] },
          { kind: 'incendiary_zone_repeat', repeatDamageMultiplier: 0.5 },
        ],
        { eligibilityNote: m[2] },
      ),
    ),
  'Powerful Spell': (text, unitKey, name) =>
    matchExact(text, POWERFUL_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [
        { kind: 'extra_damage_per_archetype_rank', perRank: 1 },
      ]),
    ),
  'Precise Spell': (text, unitKey, name) =>
    matchExact(text, PRECISE_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [{ kind: 'accuracy_flat', value: 1 }]),
    ),
  'Researched Spell': (text, unitKey, name) =>
    matchExact(text, RESEARCHED_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [
        { kind: 'power_attr_override', attribute: 'intelligence' },
      ]),
    ),
  'Smiting Spell': (text, unitKey, name) =>
    matchExact(text, SMITING_SPELL_RE, name, (m) =>
      okSpell(unitKey, name, asTradition(m[1]), [
        { kind: 'extra_damage_per_archetype_rank', perRank: 1 },
        { kind: 'ally_immune' },
      ]),
    ),
  'Widened Spell': (text, unitKey, name) =>
    matchExact(text, WIDENED_SPELL_RE, name, (m) =>
      okSpell(
        unitKey,
        name,
        asTradition(m[1]),
        [{ kind: 'area_step_delta', delta: 1 }],
        m[2] ? { eligibilityNote: m[2] } : {},
      ),
    ),
};

/** Canonical list of the 14 unique spell augment titles supported by this parser. */
export const SPELL_AUGMENT_TITLES: readonly string[] = Object.keys(SPELL_AUGMENT_PARSERS);

/**
 * Parses an augment `IntermediateUnit` into a typed `ParsedAugment`.
 * Fails closed with `UNPARSED_CLAUSE` for unknown titles or malformed prose.
 */
export function parseAugment(unit: IntermediateUnit): AugmentParseResult {
  if (unit.corpus !== 'augment') {
    return fail(`Corpus "${unit.corpus}" cannot parse through augment_parser.`);
  }

  const normalizedName = normalizeAugmentTitle(unit.name);
  const body = collapseWhitespace(unit.normalizedText);
  if (body.length === 0) {
    return fail(`Empty prose for augment "${normalizedName}".`);
  }

  const maneuverParser = MANEUVER_AUGMENT_PARSERS[normalizedName];
  if (maneuverParser) {
    return maneuverParser(body, unit.unitKey, normalizedName);
  }

  const spellParser = SPELL_AUGMENT_PARSERS[normalizedName];
  if (spellParser) {
    return spellParser(body, unit.unitKey, normalizedName);
  }

  return fail(`Unknown augment title "${normalizedName}".`);
}
