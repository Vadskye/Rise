import { describe, expect, it } from 'vitest';
import { covenantKeeper } from '@src/classes/archetypes/votive';
import { alchemist, arcaneScholar } from '@src/classes/archetypes/wizard';
import { buildAugmentUnitKey, splitParheadSections } from '@src/compiler/frontends';
import { StrictCompileError } from '@src/compiler/lower';
import {
  compileArchetypeSubChoice,
  type ArchetypeSubChoiceKind,
} from '@src/compiler/lower/archetype_subchoice_lower';
import { normalizeUnitText } from '@src/compiler/normalize';
import type { IntermediateUnit } from '@src/compiler/types';

interface ExpectedSubChoice {
  readonly archetypeId: string;
  readonly abilityName: string;
  readonly title: string;
  readonly kind: ArchetypeSubChoiceKind;
  readonly rawDescription: string;
}

function findAbilityDescription(
  abilities: readonly { readonly name: string; readonly description: string }[],
  abilityName: string,
): string {
  const found = abilities.find((a) => a.name === abilityName);
  if (!found) {
    throw new Error(`Could not find archetype ability "${abilityName}".`);
  }
  return found.description;
}

function buildSubChoiceUnit(spec: ExpectedSubChoice): IntermediateUnit {
  const sections = splitParheadSections(spec.rawDescription);
  const section = sections.find((s) => s.title === spec.title);
  if (!section) {
    throw new Error(
      `Could not find \\parhead{${spec.title}} inside ${spec.archetypeId}:${spec.abilityName}.`,
    );
  }
  const unitKey = buildAugmentUnitKey(spec.archetypeId, section.title);
  return {
    corpus: 'augment',
    unitKey,
    name: section.title,
    rawText: section.rawText,
    normalizedText: normalizeUnitText(section.rawText),
  };
}

describe('archetype_subchoice_lower (Stage 5g-2a)', () => {
  const wizardScholar = arcaneScholar();
  const wizardAlchemist = alchemist();
  const votiveCovenant = covenantKeeper();

  const expectedCases: readonly ExpectedSubChoice[] = [
    {
      archetypeId: 'ArcaneScholar',
      abilityName: 'Scholastic Insight',
      title: 'Soulwoven Spell',
      kind: 'permanent_attune_spell',
      rawDescription: findAbilityDescription(wizardScholar, 'Scholastic Insight'),
    },
    {
      archetypeId: 'ArcaneScholar',
      abilityName: 'Scholastic Insight',
      title: 'Arcane Tattoo',
      kind: 'stat_bonus_choice',
      rawDescription: findAbilityDescription(wizardScholar, 'Scholastic Insight'),
    },
    {
      archetypeId: 'ArcaneScholar',
      abilityName: 'Scholastic Insight',
      title: 'Expanded Sphere Access',
      kind: 'sphere_access_grant',
      rawDescription: findAbilityDescription(wizardScholar, 'Scholastic Insight'),
    },
    {
      archetypeId: 'ArcaneScholar',
      abilityName: 'Scholastic Insight',
      title: 'Sphere Specialization',
      kind: 'sphere_specialization',
      rawDescription: findAbilityDescription(wizardScholar, 'Scholastic Insight'),
    },
    {
      archetypeId: 'CovenantKeeper',
      abilityName: 'Sacrificial Covenant++',
      title: 'Covenant of Bloodforging',
      kind: 'covenant_upgrade',
      rawDescription: findAbilityDescription(votiveCovenant, 'Sacrificial Covenant++'),
    },
    {
      archetypeId: 'CovenantKeeper',
      abilityName: 'Sacrificial Covenant++',
      title: 'Covenant of Bloodsharing',
      kind: 'covenant_upgrade',
      rawDescription: findAbilityDescription(votiveCovenant, 'Sacrificial Covenant++'),
    },
    {
      archetypeId: 'CovenantKeeper',
      abilityName: 'Sacrificial Covenant++',
      title: 'Covenant of Soulcursing',
      kind: 'covenant_upgrade',
      rawDescription: findAbilityDescription(votiveCovenant, 'Sacrificial Covenant++'),
    },
    {
      archetypeId: 'Alchemist',
      abilityName: 'Alchemical Discovery',
      title: 'Explosive Construction',
      kind: 'crafting_combat_modifier',
      rawDescription: findAbilityDescription(wizardAlchemist, 'Alchemical Discovery'),
    },
  ];

  it('compiles all 8 real \\parhead sub-choice sections with strict complete status', () => {
    for (const spec of expectedCases) {
      const unit = buildSubChoiceUnit(spec);
      const result = compileArchetypeSubChoice(unit);
      expect(result.status).toBe('complete');
      expect(result.diagnostics).toEqual([]);
      expect(result.ast).toBeDefined();
      expect(result.ast?.unitKey).toBe(`augment:${spec.archetypeId}:${spec.title}`);
      expect(result.ast?.archetypeId).toBe(spec.archetypeId);
      expect(result.ast?.title).toBe(spec.title);
      expect(result.ast?.kind).toBe(spec.kind);
      expect(result.ast?.mods.length).toBeGreaterThan(0);
    }

    const bloodforging = compileArchetypeSubChoice(
      buildSubChoiceUnit(expectedCases.find((c) => c.title === 'Covenant of Bloodforging')!),
    );
    expect(bloodforging.ast?.mods).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 3 },
      { kind: 'derived_stat', stat: 'durability', value: 5 },
    ]);

    const expandedSphere = compileArchetypeSubChoice(
      buildSubChoiceUnit(expectedCases.find((c) => c.title === 'Expanded Sphere Access')!),
    );
    expect(expandedSphere.ast?.note).toBeUndefined();
    expect(expandedSphere.ast?.mods).toEqual([
      { kind: 'non_combat_access', note: 'Access to an additional mystic sphere.' },
    ]);
  });

  it('throws StrictCompileError on wrong corpus', () => {
    const unit: IntermediateUnit = {
      corpus: 'archetype',
      unitKey: 'augment:ArcaneScholar:Soulwoven Spell',
      name: 'Soulwoven Spell',
      rawText: 'Choose a rank 1 spell.',
      normalizedText: 'Choose a rank 1 spell.',
    };
    expect(() => compileArchetypeSubChoice(unit)).toThrow(StrictCompileError);
  });

  it('throws StrictCompileError on unrecognized unitKey', () => {
    const unit: IntermediateUnit = {
      corpus: 'augment',
      unitKey: 'augment:ArcaneScholar:Unknown Insight',
      name: 'Unknown Insight',
      rawText: 'Some prose.',
      normalizedText: 'Some prose.',
    };
    expect(() => compileArchetypeSubChoice(unit)).toThrow(StrictCompileError);
  });
});
