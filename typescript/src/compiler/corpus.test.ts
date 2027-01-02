import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { allCombatStyles } from '@src/abilities/combat_styles';
import type { CharacterBuildSpec } from '@src/builds/build_spec_types';
import { parseBuildSpec } from '@src/builds/build_validator';
import { extractBuildCompileInput } from '@src/builds/extract_build_input';
import { generateStockBuildSpecs } from '@src/builds/creature_to_build_spec';
import { ARCHETYPE_REGISTRY } from '@src/builds/archetype_registry';
import { compileBuildUnits } from '@src/compiler/compile_build';
import {
  ESCAPE_HATCH_REGISTRY,
  evaluateEscapeHatches,
  findRuleOfTwoCandidates,
} from '@src/compiler/escape_hatches';
import {
  buildArchetypeUnitKey,
  buildAugmentUnitKey,
  extractAbilityUnit,
  extractArchetypeFeatureUnits,
  extractFeatUnits,
  splitParheadSections,
} from '@src/compiler/frontends';
import { parseOnly } from '@src/compiler/lower';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import {
  compileArchetypePassive,
  STAGE_5G1_ARCHETYPES,
  STAGE_5G2A_ARCHETYPES,
  STAGE_5G3_ARCHETYPES,
} from '@src/compiler/lower/archetype_passive_lower';
import { compileArchetypeSubChoice } from '@src/compiler/lower/archetype_subchoice_lower';
import { compileAugment } from '@src/compiler/lower/augment_lower';
import {
  compileFeatFeature,
  EXCLUDED_STAGE_5G1_FEAT_KEYS,
  EXCLUDED_STAGE_5G2B_FEAT_KEYS,
  STAGE_5G1_FEATS,
  STAGE_5G2B_FEATS,
} from '@src/compiler/lower/feat_passive_lower';
import { compileMaterial } from '@src/compiler/lower/material_lower';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseAbilityFromUnit } from '@src/compiler/parser/functions_like_delta';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';
import type { IntermediateUnit } from '@src/compiler/types';
import { FEATS_DATA } from '@src/generated/feats.generated';
import { DRAGON_TYPES_DATA, MATERIALS_DATA } from '@src/generated/materials.generated';
import { runRulesAudit } from '@src/scripts/audit_rules';
import ts from 'typescript';

/**
 * Monotonic corpus ratchet for the Rise rules compiler.
 * Raise `MIN_COMPILED` and tighten `MAX_ESCAPE_HATCHES` as Stages 5f-5h land.
 */
const MIN_COMPILED = 2041;
const MIN_MANEUVERS_PARSED = 302;
const MIN_MANEUVERS_COMPLETE = 302;
const MAX_MANEUVERS_ENGINE_GAP = 0;
const MIN_CANTRIPS_PARSED = 6; // 5 unmodeled utility cantrips moved to excluded_non_combat
const MIN_SPELLS_PARSED = 872; // 866 spells + 6 combat-relevant cantrips
const MIN_MARTIAL_ARCHETYPE_ROWS = 172;
const MIN_CASTER_ARCHETYPE_ROWS = 194;
const MIN_SPECIES_ARCHETYPE_ROWS = 90;
const MIN_ARCHETYPE_SUBCHOICES = 8;
const MIN_MARTIAL_FEAT_ROWS = 168;
const MIN_CASTER_FEAT_ROWS = 169;
const MAX_ESCAPE_HATCHES = 0;
const MAX_SPELL_GAP = 0;

const STAGE_5G2A_SUBCHOICE_SPECS: readonly {
  readonly archetypeId: string;
  readonly abilityName: string;
  readonly title: string;
}[] = [
  { archetypeId: 'ArcaneScholar', abilityName: 'Scholastic Insight', title: 'Soulwoven Spell' },
  { archetypeId: 'ArcaneScholar', abilityName: 'Scholastic Insight', title: 'Arcane Tattoo' },
  {
    archetypeId: 'ArcaneScholar',
    abilityName: 'Scholastic Insight',
    title: 'Expanded Sphere Access',
  },
  {
    archetypeId: 'ArcaneScholar',
    abilityName: 'Scholastic Insight',
    title: 'Sphere Specialization',
  },
  {
    archetypeId: 'CovenantKeeper',
    abilityName: 'Sacrificial Covenant++',
    title: 'Covenant of Bloodforging',
  },
  {
    archetypeId: 'CovenantKeeper',
    abilityName: 'Sacrificial Covenant++',
    title: 'Covenant of Bloodsharing',
  },
  {
    archetypeId: 'CovenantKeeper',
    abilityName: 'Sacrificial Covenant++',
    title: 'Covenant of Soulcursing',
  },
  {
    archetypeId: 'Alchemist',
    abilityName: 'Alchemical Discovery',
    title: 'Explosive Construction',
  },
];

const BUILDS_DIR = path.resolve(__dirname, '../../data/builds');
const ARCHETYPES_DIR = path.resolve(__dirname, '../classes/archetypes');
const NON_AUGMENT_SPELL_HEADERS = new Set(['Soulwoven Spell']);

function collectAll5dAugmentUnits(): IntermediateUnit[] {
  const units: IntermediateUnit[] = [];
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
          if (
            key === 'name' &&
            (ts.isStringLiteral(prop.initializer) ||
              ts.isNoSubstitutionTemplateLiteral(prop.initializer))
          ) {
            name = prop.initializer.text;
          } else if (
            key === 'description' &&
            (ts.isStringLiteral(prop.initializer) ||
              ts.isNoSubstitutionTemplateLiteral(prop.initializer))
          ) {
            description = prop.initializer.text;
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
            if (name === 'Augmented Maneuvers' || normalizedName.endsWith(' Spell')) {
              units.push(unit);
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
  }

  return units;
}

const STARTER_OUTLIER_BUILD_PATHS = [
  'outliers/buff_stacking_caster.json',
  'outliers/crit_explosion_striker.json',
  'outliers/dual_strike_stacker.json',
  'outliers/stamina_burst.json',
] as const;

function loadAllStarterBuilds(): CharacterBuildSpec[] {
  const outlierBuilds: CharacterBuildSpec[] = STARTER_OUTLIER_BUILD_PATHS.map((relPath) =>
    JSON.parse(fs.readFileSync(path.join(BUILDS_DIR, relPath), 'utf8')),
  );
  const stockBuilds = generateStockBuildSpecs({ level: 11 }).map((raw) => {
    const parsed = parseBuildSpec(raw);
    if (!parsed.spec) {
      throw new Error(`Failed to parse generated stock build ${raw.name}`);
    }
    return parsed.spec;
  });
  return [...outlierBuilds, ...stockBuilds];
}

describe('corpus ratchet', () => {
  it('enforces Stage 5e corpus invariants, compiled floor, and escape-hatch ceilings', () => {
    const report = runRulesAudit();
    const builds = loadAllStarterBuilds();
    expect(builds).toHaveLength(15);

    const compiledUnitKeys = new Set<string>();
    const unitByKey = new Map<string, IntermediateUnit>();

    for (const spec of builds) {
      const input = extractBuildCompileInput(spec);
      for (const action of input.actionUnits) {
        unitByKey.set(action.unitKey, action);
      }
      const ir = compileBuildUnits(input);
      for (const passive of ir.passives) {
        compiledUnitKeys.add(passive.unitKey);
      }
      for (const action of ir.actions) {
        compiledUnitKeys.add(action.unitKey);
      }
    }

    // Stage 5d: 15/15 weapon special materials & 12/12 Dragon Types
    expect(MATERIALS_DATA).toHaveLength(15);
    expect(DRAGON_TYPES_DATA).toHaveLength(12);
    for (const material of MATERIALS_DATA) {
      const compiledMat = compileMaterial(
        material,
        material.requiresDragonType ? DRAGON_TYPES_DATA[0] : undefined,
      );
      compiledUnitKeys.add(`material:${compiledMat.materialId}`);
    }
    const ancientDragonfang = MATERIALS_DATA.find((m) => m.id === 'ancient dragonfang')!;
    for (const dragonType of DRAGON_TYPES_DATA) {
      const compiledAncient = compileMaterial(ancientDragonfang, dragonType);
      expect(compiledAncient.embeddedAction?.sourceKind).toBe('material');
    }

    // Stage 5d: 51/51 archetype augments compile strictly complete
    const augmentUnits = collectAll5dAugmentUnits();
    expect(augmentUnits).toHaveLength(51);
    for (const unit of augmentUnits) {
      const result = compileAugment(unit);
      expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
        'complete',
      );
      compiledUnitKeys.add(unit.unitKey);
    }

    // Step 3: all 302 maneuvers parse and lower complete; 0 engine gaps (Elite Cleanse graduated)
    const maneuverIndex = buildAbilityIndex({ combatStyles: allCombatStyles });
    const allManeuvers = allCombatStyles.flatMap((style) => style.maneuvers);
    expect(allManeuvers).toHaveLength(MIN_MANEUVERS_PARSED);

    let maneuversParsed = 0;
    let maneuversComplete = 0;
    const engineGapUnitKeys: string[] = [];
    const parseFailures: string[] = [];
    const lowerFailures: string[] = [];

    for (const maneuver of allManeuvers) {
      const { unit, diagnostics } = extractAbilityUnit('maneuver', maneuver, maneuverIndex);
      expect(diagnostics, `${unit.unitKey} extract diagnostics`).toEqual([]);
      if (!unitByKey.has(unit.unitKey)) {
        unitByKey.set(unit.unitKey, unit);
      }

      const parsed = parseAbilityFromUnit(unit);
      if (!parsed.ok) {
        parseFailures.push(
          `${unit.unitKey}: ${parsed.reasonCode} (${parsed.unparsedClauses.join('; ')})`,
        );
        continue;
      }
      maneuversParsed += 1;

      const lowered = lowerActiveAbility(parsed.ability, {
        corpus: unit.corpus,
        unitKey: unit.unitKey,
        name: unit.name,
        ...(unit.rank !== undefined ? { rank: unit.rank } : {}),
        ...(unit.level !== undefined ? { level: unit.level } : {}),
        ...(unit.usageTime !== undefined ? { usageTime: unit.usageTime } : {}),
      });

      if (lowered.status === 'complete') {
        maneuversComplete += 1;
        compiledUnitKeys.add(unit.unitKey);
      } else if (lowered.status === 'unsupported_engine_gap') {
        engineGapUnitKeys.push(unit.unitKey);
      } else {
        lowerFailures.push(
          `${unit.unitKey}: ${lowered.status} (${lowered.diagnostics[0]?.clauseText ?? ''})`,
        );
      }
    }

    expect(parseFailures).toEqual([]);
    expect(lowerFailures).toEqual([]);
    expect(maneuversParsed).toBeGreaterThanOrEqual(MIN_MANEUVERS_PARSED);
    expect(maneuversComplete).toBe(MIN_MANEUVERS_COMPLETE);
    expect(engineGapUnitKeys).toHaveLength(MAX_MANEUVERS_ENGINE_GAP);
    expect(engineGapUnitKeys).toEqual([]);

    // Stage 5g-1: 25 martial archetypes (172 RankAbility rows) compile with 0 UNPARSED_CLAUSE
    let martialArchetypeRows = 0;
    for (const archetypeId of STAGE_5G1_ARCHETYPES) {
      const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
      for (const ability of entry.getRankAbilities()) {
        const unit: IntermediateUnit = {
          corpus: 'archetype',
          unitKey: buildArchetypeUnitKey(archetypeId, ability.rank, ability.name, 0),
          name: ability.name,
          rank: ability.rank,
          rawText: ability.description,
          normalizedText: normalizeUnitText(ability.description),
        };
        const result = compileArchetypePassive(unit);
        expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
          'complete',
        );
        expect(
          result.diagnostics.some((d) => d.reasonCode === 'UNPARSED_CLAUSE'),
          `${unit.unitKey} UNPARSED_CLAUSE`,
        ).toBe(false);
        martialArchetypeRows += 1;
        compiledUnitKeys.add(unit.unitKey);
      }
    }
    expect(martialArchetypeRows).toBeGreaterThanOrEqual(MIN_MARTIAL_ARCHETYPE_ROWS);

    // Stage 5g-2a: 30 caster/hybrid archetypes (194 RankAbility rows) compile with 0 UNPARSED_CLAUSE
    let casterArchetypeRows = 0;
    for (const archetypeId of STAGE_5G2A_ARCHETYPES) {
      const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
      for (const ability of entry.getRankAbilities()) {
        const unit: IntermediateUnit = {
          corpus: 'archetype',
          unitKey: buildArchetypeUnitKey(archetypeId, ability.rank, ability.name, 0),
          name: ability.name,
          rank: ability.rank,
          rawText: ability.description,
          normalizedText: normalizeUnitText(ability.description),
        };
        const result = compileArchetypePassive(unit);
        expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
          'complete',
        );
        expect(
          result.diagnostics.some((d) => d.reasonCode === 'UNPARSED_CLAUSE'),
          `${unit.unitKey} UNPARSED_CLAUSE`,
        ).toBe(false);
        casterArchetypeRows += 1;
        compiledUnitKeys.add(unit.unitKey);
      }
    }
    expect(casterArchetypeRows).toBeGreaterThanOrEqual(MIN_CASTER_ARCHETYPE_ROWS);

    // Stage 5g-3: 10 uncommon species archetypes (90 RankAbility rows) compile with 0 UNPARSED_CLAUSE
    let speciesArchetypeRows = 0;
    for (const archetypeId of STAGE_5G3_ARCHETYPES) {
      const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
      for (const ability of entry.getRankAbilities()) {
        const unit: IntermediateUnit = {
          corpus: 'archetype',
          unitKey: buildArchetypeUnitKey(archetypeId, ability.rank, ability.name, 0),
          name: ability.name,
          rank: ability.rank,
          rawText: ability.description,
          normalizedText: normalizeUnitText(ability.description),
        };
        const result = compileArchetypePassive(unit);
        expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
          'complete',
        );
        expect(
          result.diagnostics.some((d) => d.reasonCode === 'UNPARSED_CLAUSE'),
          `${unit.unitKey} UNPARSED_CLAUSE`,
        ).toBe(false);
        speciesArchetypeRows += 1;
        compiledUnitKeys.add(unit.unitKey);
      }
    }
    expect(speciesArchetypeRows).toBeGreaterThanOrEqual(MIN_SPECIES_ARCHETYPE_ROWS);
    expect(
      STAGE_5G1_ARCHETYPES.length + STAGE_5G2A_ARCHETYPES.length + STAGE_5G3_ARCHETYPES.length,
    ).toBe(65);
    expect(martialArchetypeRows + casterArchetypeRows + speciesArchetypeRows).toBe(456);

    // Stage 5g-2a: 8 combat-relevant \parhead sub-choice headers compile strictly complete
    let archetypeSubChoices = 0;
    for (const spec of STAGE_5G2A_SUBCHOICE_SPECS) {
      const entry = ARCHETYPE_REGISTRY[spec.archetypeId as keyof typeof ARCHETYPE_REGISTRY];
      const ability = entry.getRankAbilities().find((a) => a.name === spec.abilityName);
      expect(ability, `missing ability ${spec.archetypeId}:${spec.abilityName}`).toBeDefined();
      const section = splitParheadSections(ability!.description).find(
        (s) => s.title === spec.title,
      );
      expect(section, `missing \\parhead{${spec.title}}`).toBeDefined();
      const unit: IntermediateUnit = {
        corpus: 'augment',
        unitKey: buildAugmentUnitKey(spec.archetypeId, section!.title),
        name: section!.title,
        rawText: section!.rawText,
        normalizedText: normalizeUnitText(section!.rawText),
      };
      const result = compileArchetypeSubChoice(unit);
      expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
        'complete',
      );
      archetypeSubChoices += 1;
      compiledUnitKeys.add(unit.unitKey);
    }
    expect(archetypeSubChoices).toBeGreaterThanOrEqual(MIN_ARCHETYPE_SUBCHOICES);

    // Stage 5g-1: 40 target feats (168 5g rows) compile with 0 UNPARSED_CLAUSE
    const stage5g1FeatSet = new Set(STAGE_5G1_FEATS);
    const martialFeatUnits = extractFeatUnits(
      FEATS_DATA.filter((feat) => stage5g1FeatSet.has(feat.name)),
    );
    let martialFeatRows = 0;
    for (const unit of martialFeatUnits) {
      const result = compileFeatFeature(unit, { level: unit.level ?? 21 });
      if (EXCLUDED_STAGE_5G1_FEAT_KEYS.has(unit.unitKey)) {
        expect(result.status, `${unit.unitKey} should be excluded_non_combat`).toBe(
          'excluded_non_combat',
        );
        continue;
      }
      expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
        'complete',
      );
      expect(
        result.diagnostics.some((d) => d.reasonCode === 'UNPARSED_CLAUSE'),
        `${unit.unitKey} UNPARSED_CLAUSE`,
      ).toBe(false);
      martialFeatRows += 1;
      compiledUnitKeys.add(unit.unitKey);
    }
    expect(martialFeatRows).toBeGreaterThanOrEqual(MIN_MARTIAL_FEAT_ROWS);

    // Stage 5g-2b: 37 remaining combat-relevant feats (169 5g rows) compile with 0 UNPARSED_CLAUSE
    const stage5g2bFeatSet = new Set(STAGE_5G2B_FEATS);
    const casterFeatUnits = extractFeatUnits(
      FEATS_DATA.filter((feat) => stage5g2bFeatSet.has(feat.name)),
    );
    let casterFeatRows = 0;
    for (const unit of casterFeatUnits) {
      const result = compileFeatFeature(unit, { level: unit.level ?? 21 });
      if (EXCLUDED_STAGE_5G2B_FEAT_KEYS.has(unit.unitKey)) {
        expect(result.status, `${unit.unitKey} should be excluded_non_combat`).toBe(
          'excluded_non_combat',
        );
        continue;
      }
      expect(result.status, `${unit.unitKey}: ${result.diagnostics[0]?.clauseText ?? ''}`).toBe(
        'complete',
      );
      expect(
        result.diagnostics.some((d) => d.reasonCode === 'UNPARSED_CLAUSE'),
        `${unit.unitKey} UNPARSED_CLAUSE`,
      ).toBe(false);
      casterFeatRows += 1;
      compiledUnitKeys.add(unit.unitKey);
    }
    expect(casterFeatRows).toBeGreaterThanOrEqual(MIN_CASTER_FEAT_ROWS);
    expect(martialFeatRows + casterFeatRows).toBe(337);

    // Full FEATS_DATA sweep: all 89 feats compile as 'complete' or 'excluded_non_combat'
    expect(FEATS_DATA).toHaveLength(89);
    const allFeatUnits = extractFeatUnits(FEATS_DATA);
    for (const unit of allFeatUnits) {
      const result = compileFeatFeature(unit, { level: unit.level ?? 21 });
      expect(
        result.status === 'complete' || result.status === 'excluded_non_combat',
        `${unit.unitKey}: unexpected status ${result.status} (${result.diagnostics[0]?.clauseText ?? ''})`,
      ).toBe(true);
      expect(
        result.diagnostics.some((d) => d.reasonCode === 'UNPARSED_CLAUSE'),
        `${unit.unitKey} UNPARSED_CLAUSE`,
      ).toBe(false);
    }

    // Stage 5f: cantrip (11/11) & spell disjoint partition (924/926 parsed; 2 bespoke deltas pinned fail-closed)
    let cantripsParsed = 0;
    let spellsParsed = 0;
    let spellsComplete = 0;
    let spellsEngineGap = 0;
    let spellOnlyEngineGap = 0;
    let spellsEscapeHatch = 0;
    const unparsedSpellKeys: string[] = [];
    const unsupportedParsedSpells: string[] = [];
    for (const unit of report.units) {
      if (
        unit.owner === 'excluded_non_combat' ||
        (unit.corpus !== 'spell' && unit.corpus !== 'cantrip')
      ) {
        continue;
      }
      const parsed = parseAbilityFromUnit(unit);
      if (!parsed.ok) {
        unparsedSpellKeys.push(unit.unitKey);
        continue;
      }
      spellsParsed += 1;
      if (unit.corpus === 'cantrip') {
        cantripsParsed += 1;
      }
      const lowered = lowerActiveAbility(parsed.ability, {
        corpus: unit.corpus,
        unitKey: unit.unitKey,
        name: unit.name,
      });
      if (unit.unitKey in ESCAPE_HATCH_REGISTRY) {
        spellsEscapeHatch += 1;
      } else if (lowered.status === 'complete') {
        spellsComplete += 1;
        compiledUnitKeys.add(unit.unitKey);
      } else if (lowered.status === 'unsupported_engine_gap') {
        spellsEngineGap += 1;
        if (unit.corpus === 'spell') {
          spellOnlyEngineGap += 1;
        }
      } else if (lowered.status === 'unsupported') {
        unsupportedParsedSpells.push(
          `${unit.unitKey}: ${lowered.diagnostics.map((d) => `${d.reasonCode}:${d.clauseText}`).join('; ')}`,
        );
      }
    }
    expect(unparsedSpellKeys.sort()).toEqual([]);
    expect(unsupportedParsedSpells).toEqual([]);
    expect(spellsComplete + spellsEngineGap + spellsEscapeHatch).toBe(spellsParsed);
    expect(cantripsParsed).toBeGreaterThanOrEqual(MIN_CANTRIPS_PARSED);
    expect(spellsParsed).toBeGreaterThanOrEqual(MIN_SPELLS_PARSED);

    const compiled = compiledUnitKeys.size;
    const escapeHatchCount = Object.keys(ESCAPE_HATCH_REGISTRY).length;
    const ruleOfTwoCandidates = findRuleOfTwoCandidates(ESCAPE_HATCH_REGISTRY);

    // Run real shadow parse via parseOnly() on every registered escape hatch.
    // An entry is graduationReady only if its bespoke/delayed marker is gone
    // and full AST parsing succeeds cleanly.
    const graduationReady = evaluateEscapeHatches(ESCAPE_HATCH_REGISTRY, (entry) => {
      const unit = unitByKey.get(entry.unitKey);
      if (!unit) {
        return {
          corpus: entry.corpus,
          unitKey: entry.unitKey,
          status: 'unsupported',
          diagnostics: [],
        };
      }
      return parseOnly(unit, (u) => {
        const result = parseAbilityFromUnit(u);
        if (!result.ok) {
          return {
            corpus: u.corpus,
            unitKey: u.unitKey,
            status: 'unsupported',
            diagnostics: [
              {
                corpus: u.corpus,
                unitKey: u.unitKey,
                status: 'unsupported',
                reasonCode: result.reasonCode,
                clauseText: result.unparsedClauses.join('; '),
              },
            ],
          };
        }
        const stillNeedsHatch =
          result.ability.bespokeRider !== undefined || result.ability.delayedHook !== undefined;
        return {
          corpus: u.corpus,
          unitKey: u.unitKey,
          status: stillNeedsHatch ? 'unsupported_engine_gap' : 'complete',
          ...(stillNeedsHatch ? {} : { ast: result.ability.clause }),
          diagnostics: [],
        };
      });
    }).filter((ev) => ev.graduationReady);

    expect(compiled).toBeGreaterThanOrEqual(MIN_COMPILED);
    expect(escapeHatchCount).toBeLessThanOrEqual(MAX_ESCAPE_HATCHES);
    expect(spellOnlyEngineGap).toBeLessThanOrEqual(MAX_SPELL_GAP);
    expect(ruleOfTwoCandidates).toEqual([]);
    expect(report.duplicateUnitKeys).toEqual([]);
    expect(graduationReady).toEqual([]);
    expect(report.unclassifiedUnitKeys).toEqual([]);
    expect(report.missingFunctionsLikeBases).toEqual([]);
  }, 15_000);
});
