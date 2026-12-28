/**
 * Pure lowerer for the 8 Stage `5g-2a` archetype `\parhead` sub-choice rows
 * (Layer 3, pure).
 *
 * Keyed strictly by canonical `unitKey` (`augment:<ArchetypeId>:<Title>`) with
 * `unit.corpus === 'augment'`. Fails closed via `assertStrictCompileResult`
 * (throwing `StrictCompileError`) on wrong corpus or unrecognized `unitKey`.
 *
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { PassiveModPayload } from '@src/compiler/ast';
import { assertStrictCompileResult } from '@src/compiler/lower';
import type { CompileResult, IntermediateUnit } from '@src/compiler/types';

export type ArchetypeSubChoiceKind =
  | 'stat_bonus_choice'
  | 'sphere_access_grant'
  | 'sphere_specialization'
  | 'permanent_attune_spell'
  | 'covenant_upgrade'
  | 'crafting_combat_modifier';

export interface CompiledArchetypeSubChoiceIR {
  readonly unitKey: string;
  readonly archetypeId: string;
  readonly title: string;
  readonly kind: ArchetypeSubChoiceKind;
  readonly mods: readonly PassiveModPayload[];
  readonly note?: string;
}

interface SubChoiceSpec {
  readonly archetypeId: string;
  readonly title: string;
  readonly kind: ArchetypeSubChoiceKind;
  readonly mods: readonly PassiveModPayload[];
  readonly note?: string;
}

const ARCHETYPE_SUBCHOICE_SPECS: Readonly<Record<string, SubChoiceSpec>> = {
  'augment:ArcaneScholar:Soulwoven Spell': {
    archetypeId: 'ArcaneScholar',
    title: 'Soulwoven Spell',
    kind: 'permanent_attune_spell',
    mods: [{ kind: 'pending_choice', owner: '5g', choiceKind: 'soulwoven_spell' }],
    note: 'Permanent rank 1 non-deep Attune spell.',
  },
  'augment:ArcaneScholar:Arcane Tattoo': {
    archetypeId: 'ArcaneScholar',
    title: 'Arcane Tattoo',
    kind: 'stat_bonus_choice',
    mods: [{ kind: 'pending_choice', owner: '5g', choiceKind: 'arcane_tattoo' }],
    note: '+3 Brawn, Fortitude, Reflex, or Mental defense.',
  },
  'augment:ArcaneScholar:Expanded Sphere Access': {
    archetypeId: 'ArcaneScholar',
    title: 'Expanded Sphere Access',
    kind: 'sphere_access_grant',
    mods: [{ kind: 'non_combat_access', note: 'Access to an additional mystic sphere.' }],
  },
  'augment:ArcaneScholar:Sphere Specialization': {
    archetypeId: 'ArcaneScholar',
    title: 'Sphere Specialization',
    kind: 'sphere_specialization',
    mods: [{ kind: 'pending_choice', owner: '5g', choiceKind: 'sphere_specialization' }],
    note: '+1 accuracy with chosen sphere; lose another sphere.',
  },
  'augment:CovenantKeeper:Covenant of Bloodforging': {
    archetypeId: 'CovenantKeeper',
    title: 'Covenant of Bloodforging',
    kind: 'covenant_upgrade',
    // Rank 7 prose says +3/+5 verbatim while rank 1 medium armor grants +4/+5 at votive.ts:137-139.
    mods: [
      { kind: 'derived_stat', stat: 'armor_defense', value: 3 },
      { kind: 'derived_stat', stat: 'durability', value: 5 },
    ],
    note: 'Verbatim rank 7 prose (note: rank 1 medium armor already grants +4/+5 at votive.ts:137-139).',
  },
  'augment:CovenantKeeper:Covenant of Bloodsharing': {
    archetypeId: 'CovenantKeeper',
    title: 'Covenant of Bloodsharing',
    kind: 'covenant_upgrade',
    mods: [{ kind: 'pending_choice', owner: '5g', choiceKind: 'covenant_bloodsharing' }],
    note: 'Healing increases to 3d8 + 1d8 per 2 power.',
  },
  'augment:CovenantKeeper:Covenant of Soulcursing': {
    archetypeId: 'CovenantKeeper',
    title: 'Covenant of Soulcursing',
    kind: 'covenant_upgrade',
    mods: [{ kind: 'pending_choice', owner: '5g', choiceKind: 'covenant_soulcursing' }],
    note: 'Converts conditions into Curse effects ignoring Curse cap.',
  },
  'augment:Alchemist:Explosive Construction': {
    archetypeId: 'Alchemist',
    title: 'Explosive Construction',
    kind: 'crafting_combat_modifier',
    mods: [{ kind: 'pending_choice', owner: '5g', choiceKind: 'explosive_construction' }],
    note: '+2 accuracy with damaging alchemical items; backlash on roll of 1 or 2.',
  },
};

/**
 * Compiles one of the 8 Stage `5g-2a` archetype `\parhead` sub-choice rows into
 * a pure `CompiledArchetypeSubChoiceIR` record.
 * Throws `StrictCompileError` on wrong corpus or unrecognized `unitKey`.
 */
export function compileArchetypeSubChoice(
  unit: IntermediateUnit,
): CompileResult<CompiledArchetypeSubChoiceIR> {
  if (unit.corpus !== 'augment') {
    return assertStrictCompileResult({
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Corpus "${unit.corpus}" cannot compile through archetype_subchoice_lower.`,
        },
      ],
    });
  }

  const spec = Object.prototype.hasOwnProperty.call(ARCHETYPE_SUBCHOICE_SPECS, unit.unitKey)
    ? ARCHETYPE_SUBCHOICE_SPECS[unit.unitKey]
    : undefined;
  if (!spec) {
    return assertStrictCompileResult({
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'unsupported',
      diagnostics: [
        {
          corpus: unit.corpus,
          unitKey: unit.unitKey,
          status: 'unsupported',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: `Unrecognized archetype sub-choice unitKey "${unit.unitKey}".`,
        },
      ],
    });
  }

  const ir: CompiledArchetypeSubChoiceIR = {
    unitKey: unit.unitKey,
    archetypeId: spec.archetypeId,
    title: spec.title,
    kind: spec.kind,
    mods: spec.mods,
    ...(spec.note !== undefined ? { note: spec.note } : {}),
  };

  return assertStrictCompileResult({
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'complete',
    ast: ir,
    diagnostics: [],
  });
}
