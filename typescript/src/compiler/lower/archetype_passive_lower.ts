/**
 * Archetype passive IR lowerer (Layer 3, pure).
 * Lowers `ParsedPassive` outputs from `parser/passive_parser.ts` into pure
 * `CompiledPassiveIR` records covering all 52 active `RankAbility` rows across
 * the 15 starter-build archetypes, enforcing fail-closed `assertStrictCompileResult`.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { PassiveModPayload } from '@src/compiler/ast';
import {
  assertStrictCompileResult,
  lowerAst,
  parseOnly,
  type LowerResult,
} from '@src/compiler/lower';
import { routeEmbeddedAbility } from '@src/compiler/lower/embedded_action_lower';
import type {
  CompiledActionIR,
  CompiledFeatureBundle,
  CompiledPassiveIR,
} from '@src/compiler/lower/ir';
import {
  parsePassiveAbility,
  resolveEmbeddedAbilitySlug,
  type ParsedPassive,
} from '@src/compiler/parser/passive_parser';
import type { CompileResult, IntermediateUnit } from '@src/compiler/types';

/** Embedded active/attune abilities appearing across the 30 Stage `5g-2a` caster/hybrid archetypes. */
export const STAGE_5G2A_EMBEDDED_ABILITIES: ReadonlySet<string> = new Set([
  'exchange_soul_fragment',
  'exchange_vitality',
  'miracle',
  'elemental_infusion',
  'elemental_control',
  'divine_aid',
  'vital_restoration',
  'revivify',
  'denounce_the_heathens',
  'form_of_the_bear',
  'form_of_the_bull',
  'form_of_the_constrictor',
  'form_of_the_fish',
  'form_of_the_hawk',
  'form_of_the_hound',
  'form_of_the_monkey',
  'form_of_the_rat',
  'form_of_the_viper',
  'form_of_the_wolf',
  'myriad_form',
  'photosynthesis',
  'plantspeaker',
  'shift_body',
  'shifting_claw',
  'lay_on_hands',
  'smite',
  'detect_anathema',
  'pass_judgment',
]);

/** Embedded active/attune abilities appearing across the 15 Stage `5c` archetypes. */
export const ARCHETYPE_EMBEDDED_ABILITIES: ReadonlySet<string> = new Set([
  'mage_armor',
  'second_wind',
  'resilient_blow',
  'disciplined_blow',
  'adaptive_blow',
  'savage_rush',
  'darkstalker',
  'contingency',
  'sneak_attack',
]);

// Temporary until Stage 5h unifies 5c + 5g sets.
/** All 52 new embedded ability slugs across the 25 Stage `5g-1` martial archetypes. */
export const STAGE_5G1_EMBEDDED_ABILITIES: ReadonlySet<string> = new Set([
  // barbarian.ts (3)
  'rage',
  'aggravated_violence',
  'feral_frenzy',
  // fighter.ts (13)
  'cleansing_discipline',
  'sentinel_s_challenge',
  'dogpile',
  'duck_and_cover',
  'follow_my_lead',
  'group_up',
  'hold_the_line',
  'keep_moving',
  'lead_from_the_front',
  'rush',
  'stand_your_ground',
  'coordinated_charge',
  'shifting_stance',
  // monk.ts (18)
  'death_from_above',
  'abandon_the_fragile_self',
  'burst_of_blinding_speed',
  'calm_the_inner_tempest',
  'extend_the_flow_of_ki',
  'flash_step',
  'flurry_of_a_thousand_cuts',
  'hear_the_rustling_wings',
  'kindle_the_living_flame',
  'leap_of_the_heavens',
  'rest_atop_the_precipice',
  'scale_the_highest_tower',
  'shelter_from_falling_rain',
  'step_between_the_mystic_worlds',
  'thread_the_eye_of_the_storm',
  'surpass_the_mortal_limits',
  'invested_blow',
  'perfect_blow',
  // ranger.ts (15)
  'animal_companion',
  'tag_team_takedown',
  'banestrike',
  'quarry',
  'anchoring',
  'bring_down',
  'coordinated_stealth',
  'decoy',
  'distraction',
  'swarm_hunter',
  'titanslayer',
  'vigilant',
  'wolfpack',
  'no_escape',
  'ambush',
  // rogue.ts (3)
  'assassination',
  'fool_them_once',
  'what_s_that_over_there',
]);

/** Canonical list of the 15 archetypes covered by the Stage `5c` starter-build slice. */
export const STAGE_5C_ARCHETYPES: readonly string[] = [
  'ArcaneScholar',
  'Assassin',
  'BattleforgedResilience',
  'ClericDivineMagic',
  'CombatDiscipline',
  'CombatTrickster',
  'DivineSpellMastery',
  'DomainInfluence',
  'EquipmentTraining',
  'JackOfAllTrades',
  'MartialMastery',
  'OutlandSavage',
  'PrimalWarrior',
  'SchoolSpecialist',
  'WizardArcaneMagic',
];

/** Canonical list of the 25 martial archetypes covered by Stage `5g-1` (Barbarian, Fighter, Monk, Ranger, Rogue). */
export const STAGE_5G1_ARCHETYPES: readonly string[] = [
  'Airdancer',
  'Assassin',
  'Bard',
  'BattleforgedResilience',
  'Battlerager',
  'Beastmaster',
  'BoundaryWarden',
  'CombatDiscipline',
  'CombatTrickster',
  'EquipmentTraining',
  'EsotericWarrior',
  'Huntmaster',
  'JackOfAllTrades',
  'Ki',
  'MartialMastery',
  'OutlandSavage',
  'PerfectedForm',
  'PrimalWarrior',
  'Scout',
  'Sentinel',
  'SuaveScoundrel',
  'Tactician',
  'Totemist',
  'TranscendentSage',
  'WildernessWarrior',
];

// Temporary until Stage 5h unifies 5c + 5g sets (and post-5f-b embedded pass compiles them).
/** All 12 new embedded ability slugs across the 10 Stage `5g-3` uncommon species archetypes. */
export const STAGE_5G3_EMBEDDED_ABILITIES: ReadonlySet<string> = new Set([
  'sharpening_slash',
  'dragon_breath',
  'consume_wealth',
  'fey_charm',
  'luring_song',
  'siren_song',
  'essence_spike',
  'ingest_object',
  'animate_plants',
  'charming_gaze',
  'creature_of_the_night',
  'dominating_gaze',
]);

/** Canonical list of the 10 uncommon species archetypes covered by Stage `5g-3`. */
export const STAGE_5G3_ARCHETYPES: readonly string[] = [
  'Automaton',
  'Dragon',
  'Dryad',
  'Harpy',
  'Incarnation',
  'Naiad',
  'Oozeborn',
  'Treant',
  'Troll',
  'Vampire',
];

/** Canonical list of the 30 caster/hybrid archetypes covered by Stage `5g-2a`. */
export const STAGE_5G2A_ARCHETYPES: readonly string[] = [
  // Cleric (5)
  'ClericDivineMagic',
  'DivineSpellMastery',
  'DomainInfluence',
  'Healer',
  'Preacher',
  // Druid (5)
  'Elementalist',
  'NatureMagic',
  'NatureSpellMastery',
  'Oakheart',
  'Shifter',
  // Paladin (5)
  'DevotedParagon',
  'DivineSpellExpertise',
  'PaladinDivineMagic',
  'StalwartGuardian',
  'ZealousWarrior',
  // Sorcerer (5)
  'ArcaneSpellIntuition',
  'DraconicMagic',
  'InnateArcanist',
  'SorcererArcaneMagic',
  'WildMagic',
  // Votive (5)
  'CovenantKeeper',
  'PactMagic',
  'PactSpellMastery',
  'PactboundWarrior',
  'Soulforged',
  // Wizard (5)
  'Alchemist',
  'ArcaneScholar',
  'ArcaneSpellMastery',
  'SchoolSpecialist',
  'WizardArcaneMagic',
];

/**
 * Parses an archetype `IntermediateUnit` into a `CompileResult<ParsedPassive>`.
 * Fails closed (`status: 'unsupported'`) on empty or unrecognized passive prose.
 */
export function parseArchetypePassiveUnit(unit: IntermediateUnit): CompileResult<ParsedPassive> {
  const parsed = parsePassiveAbility(unit.normalizedText, unit.name, unit.unitKey);
  if (!parsed.ok) {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: parsed.reasonCode,
          clauseText: parsed.message,
        },
      ],
    };
  }
  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'complete',
    ast: parsed.passive,
    diagnostics: [],
  };
}

/**
 * Lowers a `ParsedPassive` into a pure `CompiledPassiveIR` record.
 * Validates corpus kind and preserves non-empty `mods` covering static stats,
 * conditional clauses (`Armor Expertise`, `Battle-Scarred`), `Mage Armor`'s
 * free-hand buckler rule, embedded active ability routing, `pending_choice`,
 * and `non_combat_access` markers.
 */
export function lowerArchetypePassive(
  parsed: ParsedPassive,
  unit: IntermediateUnit,
): LowerResult<CompiledPassiveIR> {
  if (unit.corpus !== 'archetype') {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Corpus "${unit.corpus}" cannot lower through archetype_passive_lower.`,
        },
      ],
    };
  }

  if (parsed.mods.length === 0) {
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Archetype unit "${unit.unitKey}" produced no passive modifiers or markers.`,
        },
      ],
    };
  }

  // Ensure every embedded block maps cleanly to an explicit IR payload:
  // - Mage Armor lowers to `optional_shield_armor` (free hand gives +2 Armor / +1 durability,
  //   fixing legacy `wizard.ts:612-621`'s +2 durability bug).
  // - Other embedded abilities keep explicit `pending_choice` (`owner: '5g'`) markers.
  for (const embedded of parsed.embeddedAbilities) {
    const slug = resolveEmbeddedAbilitySlug(embedded.name);
    if (slug === 'mage_armor') {
      const hasMageArmorMod = parsed.mods.some((m) => m.kind === 'optional_shield_armor');
      if (!hasMageArmorMod) {
        return {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          diagnostics: [
            {
              corpus: unit.corpus,
              unitKey: unit.unitKey,
              status: 'unsupported',
              reasonCode: 'UNPARSED_CLAUSE',
              clauseText: `Embedded Mage Armor in "${unit.unitKey}" lacked optional_shield_armor payload.`,
            },
          ],
        };
      }
    } else if (
      !ARCHETYPE_EMBEDDED_ABILITIES.has(slug) &&
      !STAGE_5G1_EMBEDDED_ABILITIES.has(slug) &&
      !STAGE_5G2A_EMBEDDED_ABILITIES.has(slug) &&
      !STAGE_5G3_EMBEDDED_ABILITIES.has(slug)
    ) {
      return {
        corpus: unit.corpus,
        unitKey: unit.unitKey,
        status: 'unsupported',
        diagnostics: [
          {
            corpus: unit.corpus,
            unitKey: unit.unitKey,
            status: 'unsupported',
            reasonCode: 'UNPARSED_CLAUSE',
            clauseText: `Unexpected embedded archetype ability "${embedded.name}" (${slug}) in "${unit.unitKey}".`,
          },
        ],
      };
    }
  }

  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'complete',
    output: {
      unitKey: unit.unitKey,
      name: unit.name,
      mods: parsed.mods,
    },
    diagnostics: [],
  };
}

/**
 * Parses and strictly lowers an archetype `IntermediateUnit` into a fail-closed
 * `CompileResult<CompiledFeatureBundle>`. Throws `StrictCompileError` on any non-complete result.
 */
export function compileArchetypePassive(
  unit: IntermediateUnit,
): CompileResult<CompiledFeatureBundle> {
  const parsedResult = assertStrictCompileResult(parseOnly(unit, parseArchetypePassiveUnit));
  const loweredResult = assertStrictCompileResult(
    lowerAst(parsedResult.ast!, unit, lowerArchetypePassive),
  );
  const actions: CompiledActionIR[] = [];
  const embeddedRefMods: PassiveModPayload[] = [];
  for (const embedded of parsedResult.ast!.embeddedAbilities) {
    const slug = resolveEmbeddedAbilitySlug(embedded.name);
    if (slug === 'mage_armor') {
      continue;
    }
    const outcome = routeEmbeddedAbility(embedded, {
      corpus: 'archetype',
      unitKey: unit.unitKey,
      ...(unit.rank !== undefined ? { rank: unit.rank } : {}),
    });
    if (outcome.status === 'compiled') {
      actions.push(outcome.ir);
    } else {
      embeddedRefMods.push({
        kind: 'embedded_action_ref',
        slug: outcome.slug,
        status: outcome.status,
        reason: outcome.reason,
      });
    }
  }
  const basePassive = loweredResult.output!;
  const passive: CompiledPassiveIR =
    embeddedRefMods.length > 0
      ? { ...basePassive, mods: [...basePassive.mods, ...embeddedRefMods] }
      : basePassive;
  return {
    corpus: loweredResult.corpus,
    unitKey: loweredResult.unitKey,
    status: loweredResult.status,
    ast: {
      passive,
      actions,
    },
    diagnostics: loweredResult.diagnostics,
  };
}
