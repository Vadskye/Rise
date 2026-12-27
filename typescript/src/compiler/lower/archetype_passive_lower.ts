/**
 * Archetype passive IR lowerer (Layer 3, pure).
 * Lowers `ParsedPassive` outputs from `parser/passive_parser.ts` into pure
 * `CompiledPassiveIR` records covering all 52 active `RankAbility` rows across
 * the 15 starter-build archetypes, enforcing fail-closed `assertStrictCompileResult`.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import {
  assertStrictCompileResult,
  lowerAst,
  parseOnly,
  type LowerResult,
} from '@src/compiler/lower';
import type { CompiledPassiveIR } from '@src/compiler/lower/ir';
import {
  parsePassiveAbility,
  resolveEmbeddedAbilitySlug,
  type ParsedPassive,
} from '@src/compiler/parser/passive_parser';
import type { CompileResult, IntermediateUnit } from '@src/compiler/types';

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
    } else if (!ARCHETYPE_EMBEDDED_ABILITIES.has(slug)) {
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
 * `CompileResult<CompiledPassiveIR>`. Throws `StrictCompileError` on any non-complete result.
 */
export function compileArchetypePassive(unit: IntermediateUnit): CompileResult<CompiledPassiveIR> {
  const parsedResult = assertStrictCompileResult(parseOnly(unit, parseArchetypePassiveUnit));
  const loweredResult = assertStrictCompileResult(
    lowerAst(parsedResult.ast!, unit, lowerArchetypePassive),
  );
  return {
    corpus: loweredResult.corpus,
    unitKey: loweredResult.unitKey,
    status: loweredResult.status,
    ast: loweredResult.output!,
    diagnostics: loweredResult.diagnostics,
  };
}
