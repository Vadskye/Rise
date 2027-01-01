import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { compileBuildUnits } from '@src/compiler/compile_build';
import { extractArchetypeFeatureUnits } from '@src/compiler/frontends';
import {
  compileAugment,
  resolveManeuverAugmentDelta,
  resolveSpellAugmentDelta,
} from '@src/compiler/lower/augment_lower';
import type { CompiledAugmentIR } from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import {
  MANEUVER_AUGMENT_TITLES,
  parseAugment,
  SPELL_AUGMENT_TITLES,
} from '@src/compiler/parser/augment_parser';
import type { IntermediateUnit } from '@src/compiler/types';
import { MATERIALS_DATA } from '@src/generated/materials.generated';

const ARCHETYPES_DIR = path.resolve(__dirname, '../classes/archetypes');

function unwrapStringLiteral(node: ts.Expression): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return undefined;
}

const NON_AUGMENT_SPELL_HEADERS = new Set(['Soulwoven Spell']);

function collectLiveAugmentUnits(): {
  readonly maneuverUnits: readonly IntermediateUnit[];
  readonly spellUnits: readonly IntermediateUnit[];
  readonly allUnits: readonly IntermediateUnit[];
} {
  const maneuverUnits: IntermediateUnit[] = [];
  const spellUnits: IntermediateUnit[] = [];
  const files = fs
    .readdirSync(ARCHETYPES_DIR)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .sort();

  for (const file of files) {
    const filePath = path.join(ARCHETYPES_DIR, file);
    const archetypeId = file.replace(/\.ts$/, '');
    const sourceText = fs.readFileSync(filePath, 'utf8');
    const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);

    const visit = (node: ts.Node): void => {
      if (ts.isObjectLiteralExpression(node)) {
        let name: string | undefined;
        let description: string | undefined;

        for (const prop of node.properties) {
          if (!ts.isPropertyAssignment(prop)) {
            continue;
          }
          const key = ts.isIdentifier(prop.name)
            ? prop.name.text
            : ts.isStringLiteral(prop.name)
              ? prop.name.text
              : undefined;
          if (key === 'name') {
            name = unwrapStringLiteral(prop.initializer);
          } else if (key === 'description') {
            description = unwrapStringLiteral(prop.initializer);
          }
        }

        if (name && description) {
          const extracted = extractArchetypeFeatureUnits({
            archetypeId,
            name,
            rawText: description,
            sourcePath: filePath,
          });
          for (const unit of extracted) {
            if (unit.corpus !== 'augment') {
              continue;
            }
            const normalizedName = normalizeUnitText(unit.name);
            if (NON_AUGMENT_SPELL_HEADERS.has(normalizedName)) {
              continue;
            }
            if (name === 'Augmented Maneuvers') {
              maneuverUnits.push(unit);
            } else if (normalizedName.endsWith(' Spell')) {
              spellUnits.push(unit);
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
  }

  return {
    maneuverUnits,
    spellUnits,
    allUnits: [...maneuverUnits, ...spellUnits],
  };
}

function expectManeuverIR(
  unit: IntermediateUnit,
): Extract<CompiledAugmentIR, { targetKind: 'maneuver' }> {
  const result = compileAugment(unit);
  expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
    'complete',
  );
  expect(result.diagnostics).toEqual([]);
  expect(result.output?.targetKind).toBe('maneuver');
  return result.output as Extract<CompiledAugmentIR, { targetKind: 'maneuver' }>;
}

function expectSpellIR(
  unit: IntermediateUnit,
): Extract<CompiledAugmentIR, { targetKind: 'spell' }> {
  const result = compileAugment(unit);
  expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
    'complete',
  );
  expect(result.diagnostics).toEqual([]);
  expect(result.output?.targetKind).toBe('spell');
  return result.output as Extract<CompiledAugmentIR, { targetKind: 'spell' }>;
}

const LIVE_AUGMENTS = collectLiveAugmentUnits();

describe('maneuver augments parser and lowerer', () => {
  const liveUnits = LIVE_AUGMENTS.maneuverUnits;

  it('compiles all 30 live maneuver augment units across 14 unique titles strictly complete', () => {
    expect(MANEUVER_AUGMENT_TITLES).toHaveLength(14);
    expect(liveUnits).toHaveLength(30);

    const seenTitles = new Set<string>();
    for (const unit of liveUnits) {
      const ir = expectManeuverIR(unit);
      seenTitles.add(ir.name);
      expect(ir.effects.length).toBeGreaterThan(0);
    }

    expect([...seenTitles].sort()).toEqual([...MANEUVER_AUGMENT_TITLES].sort());
  });

  it('accepts both Reckless Maneuver phrasing variants (barbarian and votive)', () => {
    const recklessUnits = liveUnits.filter(
      (u) => normalizeUnitText(u.name) === 'Reckless Maneuver',
    );
    expect(recklessUnits).toHaveLength(2);

    for (const unit of recklessUnits) {
      const ir = expectManeuverIR(unit);
      expect(ir.effects).toEqual([
        { kind: 'accuracy_per_excess', perRank: 2 },
        { kind: 'brief_all_defenses_flat', value: -2 },
      ]);
      const delta = resolveManeuverAugmentDelta(ir, 3);
      expect(delta.accuracyBonus).toBe(6);
      expect(delta.briefAllDefensesDelta).toBe(-2);
    }
  });

  it('scales Defensive Maneuver with Math.max(1, Math.floor(excessRank / 2))', () => {
    const unit = liveUnits.find((u) => normalizeUnitText(u.name) === 'Defensive Maneuver');
    expect(unit).toBeDefined();
    const ir = expectManeuverIR(unit!);

    const results = [0, 1, 2, 3, 4].map(
      (rank) => resolveManeuverAugmentDelta(ir, rank).briefAllDefensesDelta,
    );
    expect(results).toEqual([1, 1, 1, 1, 2]);
  });

  it('scales Flurry Maneuver, Mighty Maneuver, Mobile Maneuver, Precise Maneuver, and Superior Maneuver', () => {
    const byName = (name: string): Extract<CompiledAugmentIR, { targetKind: 'maneuver' }> => {
      const unit = liveUnits.find((u) => normalizeUnitText(u.name) === name);
      expect(unit, `Missing live unit for ${name}`).toBeDefined();
      return expectManeuverIR(unit!);
    };

    const flurry = resolveManeuverAugmentDelta(byName('Flurry Maneuver'), 3);
    expect(flurry.extraStrikes).toBe(1);
    expect(flurry.strikeDamageMultiplier).toBe(0.5);
    expect(flurry.extraDamagePerStrike).toBe(3);

    const mighty = resolveManeuverAugmentDelta(byName('Mighty Maneuver'), 4);
    expect(mighty.extraDamageBonus).toBe(8);
    expect(mighty.accuracyBonus).toBe(0);

    const mobile = resolveManeuverAugmentDelta(byName('Mobile Maneuver'), 2);
    expect(mobile.walkFeetBonus).toBe(10);
    expect(mobile.accuracyBonus).toBe(2);

    const precise = resolveManeuverAugmentDelta(byName('Precise Maneuver'), 3);
    expect(precise.accuracyBonus).toBe(3);
    expect(precise.extraDamageBonus).toBe(3);
    expect(precise.longshotPenaltyReduction).toBe(3);

    const superior = resolveManeuverAugmentDelta(byName('Superior Maneuver'), 2);
    expect(superior.accuracyBonus).toBe(2);
    expect(superior.extraDamageBonus).toBe(2);
    expect(superior.condition).toEqual({ kind: 'lower_rank_target' });
    expect(superior.conditionDoublesBonus).toBe(true);

    expect(byName('Debilitating Maneuver').eligibility).toBe('damaging');
    expect(byName('Defensive Maneuver').eligibility).toBe('strike');
    expect(byName('Flurry Maneuver').eligibility).toBe('strike');
    expect(byName('Mobile Maneuver').eligibility).toBe('non_movement');
    expect(byName('Reckless Maneuver').eligibility).toBe('melee_strike_or_brawling');
    expect(byName('Spellfused Maneuver').eligibility).toBe('melee_strike');
    expect(byName('Mighty Maneuver').eligibility).toBeUndefined();
  });

  it('compiles Spellfused Maneuver despite the trailing \\sparkle macro', () => {
    const unit = liveUnits.find((u) => u.name.includes('Spellfused Maneuver'));
    expect(unit).toBeDefined();
    const ir = expectManeuverIR(unit!);
    expect(ir.name).toBe('Spellfused Maneuver');
    const delta = resolveManeuverAugmentDelta(ir, 3);
    expect(delta.triggersSpellfusedReactiveSpell).toBe(true);
  });

  it('rejects negative and non-integer excessRank values cleanly', () => {
    const unit = liveUnits.find((u) => normalizeUnitText(u.name) === 'Mighty Maneuver');
    const ir = expectManeuverIR(unit!);

    expect(() => resolveManeuverAugmentDelta(ir, -1)).toThrow(RangeError);
    expect(() => resolveManeuverAugmentDelta(ir, 1.5)).toThrow(RangeError);
    expect(() => resolveManeuverAugmentDelta(ir, Number.NaN)).toThrow(RangeError);
  });

  it('fails closed on unknown titles, malformed prose, trailing clauses, empty prose, and wrong corpus', () => {
    const baseUnit: IntermediateUnit = {
      corpus: 'augment',
      unitKey: 'augment:fighter:Mighty Maneuver',
      name: 'Mighty Maneuver',
      rawText: 'You deal extra damage equal to twice your excess rank.',
      normalizedText: 'You deal extra damage equal to twice your excess rank.',
    };

    const cases: readonly IntermediateUnit[] = [
      { ...baseUnit, name: 'Mystery Maneuver', unitKey: 'augment:fighter:Mystery Maneuver' },
      {
        ...baseUnit,
        normalizedText: 'You deal extra damage equal to five times your excess rank.',
      },
      {
        ...baseUnit,
        normalizedText:
          'You deal extra damage equal to twice your excess rank. Also you fly 30 feet.',
      },
      { ...baseUnit, normalizedText: '   ' },
      { ...baseUnit, corpus: 'maneuver' },
    ];

    for (const badUnit of cases) {
      expect(parseAugment(badUnit).ok).toBe(false);
      const compiled = compileAugment(badUnit);
      expect(compiled.status).toBe('unsupported');
      expect(compiled.diagnostics).toHaveLength(1);
      expect(compiled.diagnostics[0].reasonCode).toBe('UNPARSED_CLAUSE');
    }
  });
});

describe('spell augments parser, lowerer, and 51/51 corpus gate', () => {
  const liveSpellUnits = LIVE_AUGMENTS.spellUnits;

  it('compiles all 51 live 5d augment units (30 maneuver + 21 spell) across 28 unique titles strictly complete', () => {
    expect(SPELL_AUGMENT_TITLES).toHaveLength(14);
    expect(liveSpellUnits).toHaveLength(21);
    expect(LIVE_AUGMENTS.allUnits).toHaveLength(51);

    const seenSpellTitles = new Set<string>();
    for (const unit of liveSpellUnits) {
      const ir = expectSpellIR(unit);
      seenSpellTitles.add(ir.name);
      expect(ir.effects.length).toBeGreaterThan(0);
      expect(['arcane', 'divine', 'nature', 'pact']).toContain(ir.tradition);
    }
    expect([...seenSpellTitles].sort()).toEqual([...SPELL_AUGMENT_TITLES].sort());

    const seenAllTitles = new Set<string>();
    for (const unit of LIVE_AUGMENTS.allUnits) {
      const result = compileAugment(unit);
      expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
        'complete',
      );
      expect(result.diagnostics).toEqual([]);
      seenAllTitles.add(result.output!.name);
    }
    expect(seenAllTitles.size).toBe(28);
  });

  it('handles Dragonbreath Spell source typo ("to to") and Widened Spell sorcerer restriction', () => {
    const dragonbreathUnit = liveSpellUnits.find(
      (u) => normalizeUnitText(u.name) === 'Dragonbreath Spell',
    );
    expect(dragonbreathUnit).toBeDefined();
    expect(dragonbreathUnit!.normalizedText).toContain('to to the next');

    const dbIr = expectSpellIR(dragonbreathUnit!);
    expect(dbIr.tradition).toBe('arcane');
    expect(dbIr.effects).toEqual([
      { kind: 'force_cone_area' },
      { kind: 'area_step_delta', delta: 1 },
    ]);
    expect(dbIr.eligibilityNote).toBe(
      'It must not have a range, and it must not create an emanation.',
    );

    const widenedUnits = liveSpellUnits.filter(
      (u) => normalizeUnitText(u.name) === 'Widened Spell',
    );
    expect(widenedUnits).toHaveLength(4);
    const sorcererWidened = widenedUnits.find((u) => u.unitKey.includes(':sorcerer:'));
    expect(sorcererWidened).toBeDefined();
    expect(expectSpellIR(sorcererWidened!).eligibilityNote).toBe(
      'The spell cannot also be affected by the Dragonbreath Spell metamagic.',
    );
  });

  it('scales archetypeRank-based spell augments and keeps flat augments rank-invariant', () => {
    const byName = (name: string): Extract<CompiledAugmentIR, { targetKind: 'spell' }> => {
      const unit = liveSpellUnits.find((u) => normalizeUnitText(u.name) === name);
      expect(unit, `Missing live unit for ${name}`).toBeDefined();
      return expectSpellIR(unit!);
    };

    const energetic = byName('Energetic Spell');
    expect(resolveSpellAugmentDelta(energetic, 3).extraDamageBonus).toBe(3);
    expect(resolveSpellAugmentDelta(energetic, 3).addTagOptions).toEqual([
      'Cold',
      'Fire',
      'Electricity',
    ]);

    const powerful = byName('Powerful Spell');
    expect(resolveSpellAugmentDelta(powerful, 4).extraDamageBonus).toBe(4);
    expect(resolveSpellAugmentDelta(powerful, 0).extraDamageBonus).toBe(0);

    const smiting = byName('Smiting Spell');
    const smitingDelta = resolveSpellAugmentDelta(smiting, 5);
    expect(smitingDelta.extraDamageBonus).toBe(5);
    expect(smitingDelta.allyImmune).toBe(true);

    const precise = byName('Precise Spell');
    expect(resolveSpellAugmentDelta(precise, 1).accuracyBonus).toBe(1);
    expect(resolveSpellAugmentDelta(precise, 5).accuracyBonus).toBe(1);

    const distant = byName('Distant Spell');
    expect(resolveSpellAugmentDelta(distant, 1).rangeStepDelta).toBe(1);
    expect(resolveSpellAugmentDelta(distant, 5).rangeStepDelta).toBe(1);

    const grounded = byName('Grounded Spell');
    const groundedDelta = resolveSpellAugmentDelta(grounded, 3);
    expect(groundedDelta.accuracyBonus).toBe(2);
    expect(groundedDelta.addTagOptions).toEqual(['Earth']);
    expect(groundedDelta.condition).toEqual({ kind: 'grounded_caster' });

    const incendiary = byName('Incendiary Spell');
    const incendiaryDelta = resolveSpellAugmentDelta(incendiary, 3);
    expect(incendiaryDelta.addTagOptions).toEqual(['Fire']);
    expect(incendiaryDelta.incendiaryRepeatDamageMultiplier).toBe(0.5);

    const researched = byName('Researched Spell');
    expect(resolveSpellAugmentDelta(researched, 2).powerAttrOverride).toBe('intelligence');

    const calculated = byName('Calculated Spell');
    expect(resolveSpellAugmentDelta(calculated, 2).calculatedRoll).toBe(true);

    const desperate = byName('Desperate Spell');
    expect(resolveSpellAugmentDelta(desperate, 2).desperateExertionStaminaCost).toBe(1);
  });

  it('rejects negative and non-integer archetypeRank values for spell augments', () => {
    const unit = liveSpellUnits.find((u) => normalizeUnitText(u.name) === 'Powerful Spell');
    const ir = expectSpellIR(unit!);

    expect(() => resolveSpellAugmentDelta(ir, -1)).toThrow(RangeError);
    expect(() => resolveSpellAugmentDelta(ir, 2.5)).toThrow(RangeError);
    expect(() => resolveSpellAugmentDelta(ir, Number.NaN)).toThrow(RangeError);
  });

  it('fails closed on unknown or malformed spell augment prose', () => {
    const baseUnit: IntermediateUnit = {
      corpus: 'augment',
      unitKey: 'augment:cleric:Precise Spell',
      name: 'Precise Spell',
      rawText: 'Choose a divine spell you know. You gain a +1 accuracy bonus with that spell.',
      normalizedText:
        'Choose a divine spell you know. You gain a +1 accuracy bonus with that spell. You can choose this ability multiple times, choosing a different spell each time.',
    };

    const cases: readonly IntermediateUnit[] = [
      { ...baseUnit, name: 'Mystery Spell', unitKey: 'augment:cleric:Mystery Spell' },
      {
        ...baseUnit,
        normalizedText:
          'Choose a divine spell you know. You gain a +3 accuracy bonus with that spell. You can choose this ability multiple times, choosing a different spell each time.',
      },
      {
        ...baseUnit,
        normalizedText:
          'Choose a shadow spell you know. You gain a +1 accuracy bonus with that spell. You can choose this ability multiple times, choosing a different spell each time.',
      },
      {
        ...baseUnit,
        normalizedText: `${baseUnit.normalizedText} Also it stuns the target.`,
      },
    ];

    for (const badUnit of cases) {
      expect(parseAugment(badUnit).ok).toBe(false);
      const compiled = compileAugment(badUnit);
      expect(compiled.status).toBe('unsupported');
      expect(compiled.diagnostics).toHaveLength(1);
      expect(compiled.diagnostics[0].reasonCode).toBe('UNPARSED_CLAUSE');
    }
  });

  it('wires optional materialEntries and augmentUnits into compileBuildUnits with backward compatibility', () => {
    const emptyCompiled = compileBuildUnits({
      archetypeUnits: [],
      featUnits: [],
      actionUnits: [],
    });
    expect(emptyCompiled.materials).toEqual([]);
    expect(emptyCompiled.augments).toEqual([]);

    const adamantine = MATERIALS_DATA.find((m) => m.id === 'adamantine');
    expect(adamantine).toBeDefined();
    const mightyUnit = LIVE_AUGMENTS.maneuverUnits.find(
      (u) => normalizeUnitText(u.name) === 'Mighty Maneuver',
    );
    const distantUnit = liveSpellUnits.find((u) => normalizeUnitText(u.name) === 'Distant Spell');
    expect(mightyUnit).toBeDefined();
    expect(distantUnit).toBeDefined();

    const populatedCompiled = compileBuildUnits({
      archetypeUnits: [],
      featUnits: [],
      actionUnits: [],
      materialEntries: [{ record: adamantine! }],
      augmentUnits: [mightyUnit!, distantUnit!],
    });
    expect(populatedCompiled.materials).toHaveLength(1);
    expect(populatedCompiled.materials![0].materialId).toBe('adamantine');
    expect(populatedCompiled.augments).toHaveLength(2);
    expect(populatedCompiled.augments!.map((a) => a.targetKind)).toEqual(['maneuver', 'spell']);
  });
});
