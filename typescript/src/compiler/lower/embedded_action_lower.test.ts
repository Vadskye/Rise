import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARCHETYPE_REGISTRY } from '@src/builds/archetype_registry';
import {
  buildArchetypeUnitKey,
  extractFeatUnits,
  type FeatFeatureUnit,
} from '@src/compiler/frontends';
import {
  ARCHETYPE_EMBEDDED_ABILITIES,
  STAGE_5G1_EMBEDDED_ABILITIES,
} from '@src/compiler/lower/archetype_passive_lower';
import {
  routeEmbeddedAbility,
  type EmbeddedActionOutcome,
} from '@src/compiler/lower/embedded_action_lower';
import { compileFeatFeature } from '@src/compiler/lower/feat_passive_lower';
import { normalizeUnitText } from '@src/compiler/normalize';
import {
  extractEmbeddedAbilities,
  resolveEmbeddedAbilitySlug,
  type EmbeddedAbilityBlock,
} from '@src/compiler/parser/passive_embedded';
import type { IntermediateUnit } from '@src/compiler/types';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { FEATS_DATA } from '@src/generated/feats.generated';

const MARTIAL_ARCHETYPES: readonly string[] = [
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

const STAGE_5G1_FEAT_EMBEDDED_KEYS: readonly string[] = [
  'feat_feature:Duelist:6:0',
  'feat_feature:Heavenly Warrior:6:0',
  'feat_feature:Heavenly Warrior:18:0',
  'feat_feature:Juggernaut:6:0',
  'feat_feature:Leadership:1:0',
  'feat_feature:Martial Training:6:0',
  'feat_feature:Medicine Specialization:6:0',
  'feat_feature:Null:6:0',
  'feat_feature:Regenerator:1:0',
  'feat_feature:Shieldbearer:6:0',
  'feat_feature:Sniper:1:0',
  'feat_feature:Whirlwind Warrior:6:0',
];

const ACTION_LOWER_PATH = path.resolve(__dirname, './action_lower.ts');
const ACTION_SUPPORT_LOWER_PATH = path.resolve(__dirname, './action_support_lower.ts');
const EMBEDDED_LOWER_PATH = path.resolve(__dirname, './embedded_action_lower.ts');

interface CollectedBlock {
  readonly corpus: 'archetype' | 'feat_feature';
  readonly unitKey: string;
  readonly rank?: number;
  readonly level?: number;
  readonly block: EmbeddedAbilityBlock;
}

function collectNew5g1ArchetypeBlocks(): readonly CollectedBlock[] {
  const out: CollectedBlock[] = [];
  for (const archId of MARTIAL_ARCHETYPES) {
    const entry = ARCHETYPE_REGISTRY[archId as keyof typeof ARCHETYPE_REGISTRY];
    for (const ability of entry.getRankAbilities()) {
      const unitKey = buildArchetypeUnitKey(archId, ability.rank, ability.name, 0);
      const { embeddedAbilities } = extractEmbeddedAbilities(
        normalizeUnitText(ability.description),
        ability.name,
      );
      for (const block of embeddedAbilities) {
        const slug = resolveEmbeddedAbilitySlug(block.name);
        if (ARCHETYPE_EMBEDDED_ABILITIES.has(slug)) {
          continue;
        }
        out.push({
          corpus: 'archetype',
          unitKey,
          rank: ability.rank,
          block,
        });
      }
    }
  }
  return out;
}

function collectNew5g1FeatBlocks(): readonly CollectedBlock[] {
  const featUnits = extractFeatUnits(FEATS_DATA);
  const byKey = new Map<string, FeatFeatureUnit>(featUnits.map((u) => [u.unitKey, u]));
  const out: CollectedBlock[] = [];
  for (const unitKey of STAGE_5G1_FEAT_EMBEDDED_KEYS) {
    const fu = byKey.get(unitKey);
    if (!fu) {
      throw new Error(`Missing expected 5g-1 feat feature unit "${unitKey}".`);
    }
    for (const emb of fu.embeddedAbilities) {
      out.push({
        corpus: 'feat_feature',
        unitKey,
        ...(fu.level !== undefined ? { level: fu.level } : {}),
        block: {
          macro: emb.env.toLowerCase(),
          name: emb.name,
          rawBody: normalizeUnitText(emb.rawText),
        },
      });
    }
  }
  return out;
}

function assertValidOutcome(entry: CollectedBlock, outcome: EmbeddedActionOutcome): void {
  expect(outcome.slug.length).toBeGreaterThan(0);
  if (outcome.status === 'compiled') {
    expect(outcome.ir.sourceKind).toBe(entry.corpus);
    expect(outcome.ir.unitKey).toBe(entry.unitKey);
    if (outcome.ir.kind === 'self_buff' || outcome.ir.kind === 'heal') {
      expect(outcome.ir.isMagical).toBe(entry.block.macro.startsWith('magical'));
    }
  } else {
    expect(['unsupported_engine_gap', 'pending_choice']).toContain(outcome.status);
    expect(['PENDING_CHOICE', 'NON_COMBAT_CLAUSE', 'UNPARSED_CLAUSE']).toContain(
      outcome.reasonCode,
    );
    expect(outcome.reason.trim().length).toBeGreaterThan(0);
  }
}

describe('embedded_action_lower (Stage 5g-1, 52 archetype + 12 feat = 64 blocks)', () => {
  const archetypeBlocks = collectNew5g1ArchetypeBlocks();
  const featBlocks = collectNew5g1FeatBlocks();
  const allNewBlocks = [...archetypeBlocks, ...featBlocks];

  it('matches all 52 new martial archetype slugs and 12 feat embedded blocks with zero drops', () => {
    expect(archetypeBlocks).toHaveLength(52);
    expect(featBlocks).toHaveLength(12);
    expect(allNewBlocks).toHaveLength(64);

    const archSlugs = new Set(archetypeBlocks.map((b) => resolveEmbeddedAbilitySlug(b.block.name)));
    expect([...archSlugs].sort()).toEqual([...STAGE_5G1_EMBEDDED_ABILITIES].sort());
  });

  it('routes every new 5g-1 embedded block deterministically without throwing', () => {
    const outcomesByKey = new Map<string, EmbeddedActionOutcome>();
    for (const entry of allNewBlocks) {
      const ctx = {
        corpus: entry.corpus,
        unitKey: entry.unitKey,
        ...(entry.rank !== undefined ? { rank: entry.rank } : {}),
        ...(entry.level !== undefined ? { level: entry.level } : {}),
      };
      const first = routeEmbeddedAbility(entry.block, ctx);
      const second = routeEmbeddedAbility(entry.block, ctx);
      expect(second).toEqual(first);
      assertValidOutcome(entry, first);
      outcomesByKey.set(first.slug, first);
    }

    expect(outcomesByKey.size).toBe(64);

    // Explicit classification checks
    expect(outcomesByKey.get('animal_companion')).toMatchObject({
      status: 'pending_choice',
      reasonCode: 'PENDING_CHOICE',
    });
    expect(outcomesByKey.get('shifting_stance')).toMatchObject({
      status: 'pending_choice',
      reasonCode: 'PENDING_CHOICE',
    });
    expect(outcomesByKey.get('versatile_blow')).toMatchObject({
      status: 'compiled',
      slug: 'versatile_blow',
    });
    expect(outcomesByKey.get('scale_the_highest_tower')).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'NON_COMBAT_CLAUSE',
    });
    expect(outcomesByKey.get('calm_the_inner_tempest')).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'NON_COMBAT_CLAUSE',
    });
    expect(outcomesByKey.get('tag_team_takedown')).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'UNPARSED_CLAUSE',
    });
    expect(outcomesByKey.get('group_up')).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'UNPARSED_CLAUSE',
    });
    expect(outcomesByKey.get('lead_from_the_front')).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'UNPARSED_CLAUSE',
    });
  });

  it('compiles Ghostblade:6:0 Spectral Slice cleanly with accurate sourceKind', () => {
    const spectral = extractFeatUnits(FEATS_DATA).find(
      (u) => u.unitKey === 'feat_feature:Ghostblade:6:0',
    )!;
    const emb = spectral.embeddedAbilities[0];
    const outcome = routeEmbeddedAbility(
      {
        macro: emb.env.toLowerCase(),
        name: emb.name,
        rawBody: normalizeUnitText(emb.rawText),
      },
      { corpus: 'feat_feature', unitKey: spectral.unitKey, level: 11 },
    );
    expect(outcome.status).toBe('compiled');
    if (outcome.status === 'compiled') {
      expect(outcome.ir.kind).toBe('attack');
      expect(outcome.ir.sourceKind).toBe('feat_feature');
      if (outcome.ir.kind === 'attack') {
        expect(outcome.ir.useHigherPower).toBe(true);
      }
    }
  });

  it('compiles all 12 new 5g-1 feat features via compileFeatFeature without throwing', () => {
    const featUnits = extractFeatUnits(FEATS_DATA);
    const byKey = new Map(featUnits.map((u) => [u.unitKey, u]));
    for (const unitKey of STAGE_5G1_FEAT_EMBEDDED_KEYS) {
      const unit = byKey.get(unitKey)!;
      const compiled = compileFeatFeature(unit, { level: unit.level ?? 1 });
      expect(compiled.status).toBe('complete');
      expect(compiled.ast?.kind).toBe('bundle');
      if (compiled.ast?.kind === 'bundle') {
        const refCount =
          compiled.ast.bundle.passive?.mods.filter((m) => m.kind === 'embedded_action_ref')
            .length ?? 0;
        const actionCount = compiled.ast.bundle.actions.length;
        expect(refCount + actionCount).toBe(unit.embeddedAbilities.length);
      }
    }
  });

  it('preserves surrounding passive prose alongside embedded blocks in compileFeatFeature', () => {
    const rawText =
      'You gain a +2 bonus to your Fortitude defense. \\beginactiveabilityGroup UpMinor action Each target gains a +1 bonus to their Armor defense if it is adjacent to another ally.\\endactiveability';
    const unit: IntermediateUnit = {
      corpus: 'feat_feature',
      unitKey: 'feat_feature:Test Combo:6:0',
      name: 'Test Combo',
      level: 6,
      rawText,
      normalizedText: normalizeUnitText(rawText),
    };
    const result = compileFeatFeature(unit, { level: 6 });
    expect(result.status).toBe('complete');
    expect(result.ast?.kind).toBe('bundle');
    if (result.ast?.kind === 'bundle') {
      expect(result.ast.bundle.passive?.mods).toEqual([
        { kind: 'derived_stat', stat: 'fortitude', value: 2 },
        expect.objectContaining({
          kind: 'embedded_action_ref',
          slug: 'group_up',
          status: 'unsupported_engine_gap',
        }),
      ]);
      expect(result.ast.bundle.actions).toEqual([]);
    }
  });

  it('enforces purity and acyclic imports', () => {
    const actionLowerSrc = fs.readFileSync(ACTION_LOWER_PATH, 'utf8');
    const actionSupportSrc = fs.readFileSync(ACTION_SUPPORT_LOWER_PATH, 'utf8');
    const embeddedLowerSrc = fs.readFileSync(EMBEDDED_LOWER_PATH, 'utf8');

    expect(actionLowerSrc).not.toMatch(/embedded_action_lower/);
    expect(actionSupportSrc).not.toMatch(/embedded_action_lower/);
    expect(embeddedLowerSrc).not.toMatch(/@src\/(combat|builds|classes\/archetypes)\//);
  });

  it('routes former deferred slugs directly to honest classification codes with zero deferred placeholders', () => {
    const miracle = routeEmbeddedAbility(
      {
        macro: 'magicalactiveability',
        name: 'Miracle',
        rawBody: 'Miracle Standard action Unparseable placeholder text.',
      },
      { corpus: 'archetype', unitKey: 'archetype:ClericDivineMagic:9:Miracle:0', rank: 9 },
    );
    expect(miracle.status).toBe('unsupported_engine_gap');
    if (miracle.status === 'unsupported_engine_gap') {
      expect(miracle.reasonCode).toBe('NON_COMBAT_CLAUSE');
      expect(miracle.reason).not.toMatch(/Deferred until Stage 5f-b/i);
    }

    const twinspell = routeEmbeddedAbility(
      {
        macro: 'magicalactiveability',
        name: 'Twinspell',
        rawBody: 'Twinspell Standard action Unparseable placeholder text.',
      },
      { corpus: 'feat_feature', unitKey: 'feat_feature:Twinhand Spellcaster:6:0', level: 6 },
    );
    expect(twinspell.status).toBe('unsupported_engine_gap');
    if (twinspell.status === 'unsupported_engine_gap') {
      expect(twinspell.reasonCode).toBe('UNPARSED_CLAUSE');
      expect(twinspell.reason).not.toMatch(/Deferred until Stage 5f-b/i);
    }
  });
});

function loadArchetypeEmbeddedBlock(
  archId: string,
  abilityName: string,
): {
  readonly block: EmbeddedAbilityBlock;
  readonly unitKey: string;
} {
  const entry = ARCHETYPE_REGISTRY[archId as keyof typeof ARCHETYPE_REGISTRY];
  const ab = entry.getRankAbilities().find((a) => a.name === abilityName);
  if (!ab) {
    throw new Error(`Missing archetype ability "${archId}:${abilityName}".`);
  }
  const { embeddedAbilities } = extractEmbeddedAbilities(
    normalizeUnitText(ab.description),
    ab.name,
  );
  const block = embeddedAbilities[0];
  if (!block) {
    throw new Error(`Missing embedded block for "${archId}:${abilityName}".`);
  }
  return {
    block,
    unitKey: buildArchetypeUnitKey(archId, ab.rank, ab.name, 0),
  };
}

describe('embedded_action_lower (Step 3: 6 archetype standard-action abilities)', () => {
  it('compiles Adaptive Blow across ranks 3..7 with variantChoices and rank scaling', () => {
    const { block, unitKey } = loadArchetypeEmbeddedBlock('EquipmentTraining', 'Adaptive Blow');
    const expectedWeaponMult = new Map<number, number>([
      [3, 2],
      [4, 3],
      [5, 3],
      [6, 5],
      [7, 8],
    ]);
    for (const rank of [3, 4, 5, 6, 7]) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'archetype', unitKey, rank });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'attack') {
        expect(outcome.ir.options.isStrike).toBe(true);
        expect(outcome.ir.options.weaponMultiplier).toBe(expectedWeaponMult.get(rank));
        expect(outcome.ir.options.variantChoices).toEqual([
          { label: 'Keen', addTag: 'keen' },
          { label: 'Impact', addTag: 'impact' },
          { label: 'Subdual', addTag: 'subdual' },
          { label: 'Sweeping', addTag: 'sweeping' },
        ]);
        if (rank >= 5) {
          expect(outcome.ir.options.extraDamage?.powerFactor).toBe(0.5);
        } else {
          expect(outcome.ir.options.extraDamage).toBeUndefined();
        }
      }
    }
  });

  it('compiles Disciplined Blow across ranks 3..7 with cannotExplode, halfOnMiss, and extra damage scaling', () => {
    const { block, unitKey } = loadArchetypeEmbeddedBlock('CombatDiscipline', 'Disciplined Blow');
    const expectedWeaponMult = new Map<number, number | undefined>([
      [3, undefined],
      [4, 2],
      [5, 2],
      [6, 4],
      [7, 4],
    ]);
    for (const rank of [3, 4, 5, 6, 7]) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'archetype', unitKey, rank });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'attack') {
        expect(outcome.ir.options.isStrike).toBe(true);
        expect(outcome.ir.options.cannotExplode).toBe(true);
        expect(outcome.ir.options.halfOnMiss).toBe(true);
        expect(outcome.ir.options.weaponMultiplier).toBe(expectedWeaponMult.get(rank));
        expect(outcome.ir.options.extraDamage?.powerFactor).toBe(rank >= 5 ? 1 : 0.5);
        if (rank === 7) {
          expect(outcome.ir.options.extraDamage?.powerPerDie).toEqual({
            dieSize: 6,
            powerDivisor: 2,
          });
        } else {
          expect(outcome.ir.options.extraDamage?.powerPerDie).toBeUndefined();
        }
      }
    }
  });

  it("compiles Sentinel's Challenge across ranks 3..7 with goaded hook, accuracy replacement, and global multiplier", () => {
    const { block, unitKey } = loadArchetypeEmbeddedBlock('Sentinel', "Sentinel's Challenge");
    const expectedAcc = new Map<number, number | undefined>([
      [3, undefined],
      [4, 1],
      [5, 1],
      [6, 2],
      [7, 2],
    ]);
    const expectedGlobalMult = new Map<number, number | undefined>([
      [3, undefined],
      [4, undefined],
      [5, 2],
      [6, 2],
      [7, 3],
    ]);
    for (const rank of [3, 4, 5, 6, 7]) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'archetype', unitKey, rank });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'attack') {
        expect(outcome.ir.options.isStrike).toBe(true);
        expect(outcome.ir.options.accuracyModifier).toBe(expectedAcc.get(rank));
        expect(outcome.ir.options.globalMultiplier).toBe(expectedGlobalMult.get(rank));
        expect(outcome.ir.hooks).toContainEqual({
          trigger: 'onHit',
          kind: 'apply_effect',
          effectId: 'goaded',
        });
        expect(outcome.ir.goadedUpgradeShortRest).toBe(true);
      }
    }
  });

  it('compiles Cleansing Discipline as a self_buff across ranks 3..7', () => {
    const { block, unitKey } = loadArchetypeEmbeddedBlock(
      'CombatDiscipline',
      'Cleansing Discipline',
    );
    for (const rank of [3, 4, 5, 6, 7]) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'archetype', unitKey, rank });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'self_buff') {
        expect(outcome.ir.isMagical).toBe(false);
        expect(outcome.ir.targetScope).toBe('self');
        expect(outcome.ir.removeConditions).toBe(99);
        expect(outcome.ir.briefConditionImmunity).toBe(true);
      }
    }
  });

  it('compiles Resilient Blow across ranks 3..7 with brief injury-point mitigation and rank upgrades', () => {
    const { block, unitKey } = loadArchetypeEmbeddedBlock(
      'BattleforgedResilience',
      'Resilient Blow',
    );
    const expectedGlobalMult = new Map<number, number | undefined>([
      [3, undefined],
      [4, undefined],
      [5, 2],
      [6, 2],
      [7, 3],
    ]);
    for (const rank of [3, 4, 5, 6, 7]) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'archetype', unitKey, rank });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'attack') {
        expect(outcome.ir.options.isStrike).toBe(true);
        expect(outcome.ir.options.isMelee).toBe(true);
        expect(outcome.ir.briefHalfHpLossBelowInjuryPoint).toBe(true);
        expect(outcome.ir.options.accuracyModifier).toBe(rank >= 4 ? 1 : undefined);
        expect(outcome.ir.options.globalMultiplier).toBe(expectedGlobalMult.get(rank));
      }
    }
  });

  it('compiles Aggravated Violence across ranks 3..7 with conditionalMultiplier and rank upgrades', () => {
    const { block, unitKey } = loadArchetypeEmbeddedBlock('Battlerager', 'Aggravated Violence');
    const expectedWeaponMult = new Map<number, number | undefined>([
      [3, undefined],
      [4, undefined],
      [5, 2],
      [6, 3],
      [7, 3],
    ]);
    for (const rank of [3, 4, 5, 6, 7]) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'archetype', unitKey, rank });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'attack') {
        expect(outcome.ir.options.isStrike).toBe(true);
        expect(outcome.ir.options.isMelee).toBe(true);
        expect(outcome.ir.options.accuracyModifier).toBe(rank >= 4 ? 1 : undefined);
        expect(outcome.ir.options.weaponMultiplier).toBe(expectedWeaponMult.get(rank));
        expect(outcome.ir.options.conditionalMultiplier).toEqual({
          requires: 'damaged_you_since_last_turn',
          multiplier: rank >= 7 ? 3 : 2,
        });
      }
    }
  });

  it('compiles Smite from .tex across ranks 1..7 with hybrid power and rank scaling', () => {
    const { block, unitKey } = loadArchetypeEmbeddedBlock('ZealousWarrior', 'Smite');
    const expectedWeaponMult = new Map<number, number | undefined>([
      [1, undefined],
      [2, undefined],
      [3, undefined],
      [4, 2],
      [5, 2],
      [6, 4],
      [7, 4],
    ]);
    for (const rank of [1, 2, 3, 4, 5, 6, 7]) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'archetype', unitKey, rank });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'attack') {
        expect(outcome.ir.isMagical).toBe(true);
        expect(outcome.ir.options.isStrike).toBe(true);
        expect(outcome.ir.hybridPowerStrengthFactor).toBe(rank >= 2 ? 1 : 0.5);
        expect(outcome.ir.options.weaponMultiplier).toBe(expectedWeaponMult.get(rank));
        if (rank >= 3) {
          expect(outcome.ir.options.extraDamage?.powerFactor).toBe(rank >= 5 ? 1 : 0.5);
        } else {
          expect(outcome.ir.options.extraDamage).toBeUndefined();
        }
        if (rank === 7) {
          expect(outcome.ir.options.extraDamage?.powerPerDie).toEqual({
            dieSize: 6,
            powerDivisor: 2,
          });
        } else {
          expect(outcome.ir.options.extraDamage?.powerPerDie).toBeUndefined();
        }
      }
    }
  });

  it('compiles Elemental Infusion from .tex across ranks 1..7 with elemental tag choices, hybrid power, and rank scaling', () => {
    const { block, unitKey } = loadArchetypeEmbeddedBlock('Elementalist', 'Elemental Infusion');
    const expectedWeaponMult = new Map<number, number | undefined>([
      [1, undefined],
      [2, undefined],
      [3, undefined],
      [4, 2],
      [5, 2],
      [6, 4],
      [7, 4],
    ]);
    for (const rank of [1, 2, 3, 4, 5, 6, 7]) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'archetype', unitKey, rank });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'attack') {
        expect(outcome.ir.isMagical).toBe(true);
        expect(outcome.ir.options.isStrike).toBe(true);
        expect(outcome.ir.options.variantChoices).toEqual([
          { label: 'Air' },
          { label: 'Earth' },
          { label: 'Fire' },
          { label: 'Water' },
        ]);
        expect(outcome.ir.hybridPowerStrengthFactor).toBe(rank >= 2 ? 0.5 : undefined);
        expect(outcome.ir.options.weaponMultiplier).toBe(expectedWeaponMult.get(rank));
        if (rank >= 3) {
          expect(outcome.ir.options.extraDamage?.powerFactor).toBe(rank >= 5 ? 1 : 0.5);
        } else {
          expect(outcome.ir.options.extraDamage).toBeUndefined();
        }
        if (rank === 7) {
          expect(outcome.ir.options.extraDamage?.powerPerDie).toEqual({
            dieSize: 6,
            powerDivisor: 2,
          });
        } else {
          expect(outcome.ir.options.extraDamage?.powerPerDie).toBeUndefined();
        }
      }
    }
  });

  it('rejects malformed tag choices, orphan tag notes, invalid multipliers, and unranked upgrades', () => {
    const malformedTag = routeEmbeddedAbility(
      {
        macro: 'activeability',
        name: 'Bad Tag Strike',
        rawBody:
          'Bad Tag Strike Standard action Make a strike. In addition, choose 1 of the following tags: Keen, Impact, or Bogus.',
      },
      { corpus: 'archetype', unitKey: 'archetype:Test:3:Bad Tag Strike:0', rank: 3 },
    );
    expect(malformedTag).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'UNPARSED_CLAUSE',
    });

    const orphanTagNote = routeEmbeddedAbility(
      {
        macro: 'activeability',
        name: 'Orphan Note Strike',
        rawBody:
          'Orphan Note Strike Standard action Make a strike. The strike gains the benefit of your chosen tag if it did not already have that tag.',
      },
      { corpus: 'archetype', unitKey: 'archetype:Test:3:Orphan Note Strike:0', rank: 3 },
    );
    expect(orphanTagNote).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'UNPARSED_CLAUSE',
    });

    const malformedMult = routeEmbeddedAbility(
      {
        macro: 'activeability',
        name: 'Bad Mult Strike',
        rawBody:
          'Bad Mult Strike Standard action Make a strike. 6 The strike deals 7 times weapon damage.',
      },
      { corpus: 'archetype', unitKey: 'archetype:Test:3:Bad Mult Strike:0', rank: 6 },
    );
    expect(malformedMult).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'UNPARSED_CLAUSE',
    });

    const unrankedUpgrade = routeEmbeddedAbility(
      {
        macro: 'activeability',
        name: 'Unranked Upgrade Strike',
        rawBody:
          'Unranked Upgrade Strike Standard action Make a strike. The strike deals 5 times weapon damage.',
      },
      { corpus: 'archetype', unitKey: 'archetype:Test:3:Unranked Upgrade Strike:0', rank: 3 },
    );
    expect(unrankedUpgrade).toMatchObject({
      status: 'unsupported_engine_gap',
      reasonCode: 'UNPARSED_CLAUSE',
    });
  });
});

function loadFeatEmbeddedBlock(unitKey: string): {
  readonly block: EmbeddedAbilityBlock;
  readonly unitKey: string;
} {
  const unit = extractFeatUnits(FEATS_DATA).find((u) => u.unitKey === unitKey);
  if (!unit) {
    throw new Error(`Missing feat feature unit "${unitKey}".`);
  }
  const emb = unit.embeddedAbilities[0];
  if (!emb) {
    throw new Error(`Missing embedded ability for "${unitKey}".`);
  }
  return {
    block: {
      macro: emb.env.toLowerCase(),
      name: emb.name,
      rawBody: normalizeUnitText(emb.rawText),
    },
    unitKey: unit.unitKey,
  };
}

describe('embedded_action_lower (Step 4: 4 feat standard-action abilities)', () => {
  it('compiles Versatile Blow across levels 6, 9, 12, 15, and 18 with Precision and Power variants', () => {
    const { block, unitKey } = loadFeatEmbeddedBlock('feat_feature:Martial Training:6:0');
    const expectedVariants = new Map([
      [
        6,
        [
          { label: 'Precision', accuracyModifierDelta: 3 },
          { label: 'Power', extraDamagePowerFactor: 0.5 },
        ],
      ],
      [
        9,
        [
          { label: 'Precision', accuracyModifierDelta: 5 },
          { label: 'Power', extraDamageDice: DicePool.xdy(1, 4), extraDamagePowerFactor: 0.5 },
        ],
      ],
      [
        12,
        [
          { label: 'Precision', accuracyModifierDelta: 10 },
          { label: 'Power', extraDamageDice: DicePool.xdy(1, 4), extraDamagePowerFactor: 1 },
        ],
      ],
      [
        15,
        [
          { label: 'Precision', accuracyModifierDelta: 15 },
          { label: 'Power', extraDamageDice: DicePool.xdy(2, 8), extraDamagePowerFactor: 1 },
        ],
      ],
      [
        18,
        [
          { label: 'Precision', accuracyModifierDelta: 20 },
          {
            label: 'Power',
            extraDamageDice: DicePool.xdy(3, 6),
            extraDamagePowerPerDie: { dieSize: 6, powerDivisor: 2 },
          },
        ],
      ],
    ]);

    for (const [level, variants] of expectedVariants) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'feat_feature', unitKey, level });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'attack') {
        expect(outcome.ir.options.isStrike).toBe(true);
        expect(outcome.ir.options.variantChoices).toEqual(variants);
      }
    }
  });

  it('compiles Battle Command across levels 1, 9, and 18 with focused and accuracy bonus scaling', () => {
    const { block, unitKey } = loadFeatEmbeddedBlock('feat_feature:Leadership:1:0');
    const expectedAcc = new Map<number, number>([
      [1, 1],
      [9, 2],
      [18, 3],
    ]);

    for (const [level, acc] of expectedAcc) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'feat_feature', unitKey, level });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'self_buff') {
        expect(outcome.ir.isMagical).toBe(false);
        expect(outcome.ir.targetScope).toBe('ally');
        expect(outcome.ir.effects).toEqual([{ effectId: 'focused', duration: 'fixed' }]);
        expect(outcome.ir.accuracyBonus).toBe(acc);
      }
    }
  });

  it('compiles Regenerative Recovery across levels 1, 3, 6, 9, 12, 15, and 18', () => {
    const { block, unitKey } = loadFeatEmbeddedBlock('feat_feature:Regenerator:1:0');
    const expectedDice = new Map<number, DicePool>([
      [1, DicePool.xdy(3, 8)],
      [3, DicePool.xdy(5, 6)],
      [6, DicePool.xdy(7, 6)],
      [9, DicePool.xdy(6, 10)],
      [12, DicePool.xdy(9, 10)],
      [15, DicePool.xdy(12, 10)],
      [18, DicePool.xdy(17, 10)],
    ]);

    for (const [level, dice] of expectedDice) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'feat_feature', unitKey, level });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'heal') {
        expect(outcome.ir.isMagical).toBe(false);
        expect(outcome.ir.targetScope).toBe('self');
        expect(outcome.ir.staminaCost).toBe(1);
        expect(outcome.ir.staminaCostFromTarget).toBeUndefined();
        expect(outcome.ir.dice).toEqual(dice);
        expect(outcome.ir.doubleIfGainedVitalWoundSinceLastTurn).toBe(true);
        expect(outcome.ir.deferExcessHealingToEndOfNextTurn).toBe(true);
      }
    }
  });

  it('compiles Healing Touch across levels 1, 9, 12, 15, and 18 with staminaCostFromTarget', () => {
    const { block, unitKey } = loadFeatEmbeddedBlock('feat_feature:Medicine Specialization:6:0');
    const expectedDice = new Map<number, DicePool>([
      [1, DicePool.xdy(7, 6)],
      [9, DicePool.xdy(6, 10)],
      [12, DicePool.xdy(9, 10)],
      [15, DicePool.xdy(12, 10)],
      [18, DicePool.xdy(17, 10)],
    ]);

    for (const [level, dice] of expectedDice) {
      const outcome = routeEmbeddedAbility(block, { corpus: 'feat_feature', unitKey, level });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled' && outcome.ir.kind === 'heal') {
        expect(outcome.ir.isMagical).toBe(false);
        expect(outcome.ir.targetScope).toBe('ally');
        expect(outcome.ir.staminaCost).toBe(1);
        expect(outcome.ir.staminaCostFromTarget).toBe(true);
        expect(outcome.ir.dice).toEqual(dice);
      }
    }
  });
});

describe('embedded_action_lower (Step 5 Part 2 — 14 archetype standard-action abilities)', () => {
  const makeBlock = (name: string, macro = 'activeability'): EmbeddedAbilityBlock => ({
    macro,
    name,
    rawBody: `${name} Standard action Placeholder body.`,
  });

  it('compiles all 6 full archetype behaviors cleanly', () => {
    const cases: Array<{
      name: string;
      slug: string;
      rank: number;
      macro?: string;
      check?: (outcome: Extract<EmbeddedActionOutcome, { status: 'compiled' }>) => void;
    }> = [
      {
        name: 'Banestrike',
        slug: 'banestrike',
        rank: 7,
        check: (o) => {
          expect(o.ir.kind).toBe('attack');
          if (o.ir.kind === 'attack') {
            expect(o.ir.options.conditionalMultiplier).toEqual({
              requires: 'vulnerable_or_injured',
              multiplier: 3,
            });
          }
        },
      },
      {
        name: 'Perfect Blow',
        slug: 'perfect_blow',
        rank: 7,
        check: (o) => {
          expect(o.ir.kind).toBe('attack');
          if (o.ir.kind === 'attack') {
            expect(o.ir.options.weaponMultiplier).toBe(8);
            expect(o.ir.options.isMelee).toBe(true);
          }
        },
      },
      {
        name: 'Invested Blow',
        slug: 'invested_blow',
        rank: 3,
        macro: 'magicalactiveability',
        check: (o) => {
          expect(o.ir.kind).toBe('attack');
          if (o.ir.kind === 'attack') {
            expect(o.ir.isMagical).toBe(true);
            expect(o.ir.options.staminaCost).toBe(2);
            expect(o.ir.options.globalMultiplier).toBe(2);
          }
        },
      },
      {
        name: 'Feral Frenzy',
        slug: 'feral_frenzy',
        rank: 7,
        check: (o) => {
          expect(o.ir.kind).toBe('attack');
          if (o.ir.kind === 'attack') {
            expect(o.ir.options.accuracyModifier).toBe(2);
            expect(o.ir.options.extraDamage?.dice).toEqual(DicePool.xdy(1, 8));
          }
        },
      },
      {
        name: 'Sneak Attack',
        slug: 'sneak_attack',
        rank: 5,
        check: (o) => {
          expect(o.ir.kind).toBe('attack');
          expect(o.ir.spatialExclusions).toEqual(['adjacency_flanking']);
          if (o.ir.kind === 'attack') {
            expect(o.ir.options.weaponMultiplier).toBe(2);
            expect(o.ir.options.extraDamage?.requires).toBe('unaware_or_ally');
            expect(o.ir.options.extraDamage?.dice).toEqual(DicePool.xdy(3, 8));
          }
        },
      },
      {
        name: 'Assassination',
        slug: 'assassination',
        rank: 5,
        check: (o) => {
          expect(o.ir.kind).toBe('self_buff');
          expect(o.ir.spatialExclusions).toEqual(['adjacency_flanking']);
        },
      },
    ];

    for (const c of cases) {
      const outcome = routeEmbeddedAbility(makeBlock(c.name, c.macro), {
        corpus: 'archetype',
        unitKey: `archetype:test:${c.rank}:${c.name}:0`,
        rank: c.rank,
      });
      expect(outcome.status).toBe('compiled');
      expect(outcome.slug).toBe(c.slug);
      if (outcome.status === 'compiled') {
        c.check?.(outcome);
      }
    }
  });

  it('compiles all 4 approximated archetype actions with explicit spatialExclusions', () => {
    const cases: Array<{ name: string; slug: string; expected: readonly string[] }> = [
      { name: 'No Escape', slug: 'no_escape', expected: ['movement_path'] },
      { name: 'Ambush', slug: 'ambush', expected: ['movement_path'] },
      { name: 'Savage Rush', slug: 'savage_rush', expected: ['movement_path'] },
      {
        name: 'Death From Above',
        slug: 'death_from_above',
        expected: ['vertical_height', 'movement_path'],
      },
    ];

    for (const c of cases) {
      const outcome = routeEmbeddedAbility(makeBlock(c.name), {
        corpus: 'archetype',
        unitKey: `archetype:test:3:${c.name}:0`,
        rank: 3,
      });
      expect(outcome.status).toBe('compiled');
      expect(outcome.slug).toBe(c.slug);
      if (outcome.status === 'compiled') {
        expect(outcome.ir.spatialExclusions).toEqual(c.expected);
      }
    }
  });

  it("excludes Darkstalker/Darkstalker+, What's That Over There, Coordinated Charge, and Tag-Team Takedown", () => {
    const darkstalker = routeEmbeddedAbility(makeBlock('Darkstalker'), {
      corpus: 'archetype',
      unitKey: 'archetype:Assassin:3:Darkstalker:0',
      rank: 3,
    });
    expect(darkstalker).toMatchObject({
      status: 'unsupported_engine_gap',
      slug: 'darkstalker',
      reasonCode: 'NON_COMBAT_CLAUSE',
    });

    const darkstalkerPlus = routeEmbeddedAbility(makeBlock('Darkstalker+'), {
      corpus: 'archetype',
      unitKey: 'archetype:Assassin:5:Darkstalker+:0',
      rank: 5,
    });
    expect(darkstalkerPlus).toMatchObject({
      status: 'unsupported_engine_gap',
      slug: 'darkstalker_plus',
      reasonCode: 'NON_COMBAT_CLAUSE',
    });

    const whatsThat = routeEmbeddedAbility(makeBlock("What's That Over There"), {
      corpus: 'archetype',
      unitKey: "archetype:CombatTrickster:3:What's That Over There:0",
      rank: 3,
    });
    expect(whatsThat).toMatchObject({
      status: 'unsupported_engine_gap',
      slug: 'what_s_that_over_there',
      reasonCode: 'UNPARSED_CLAUSE',
      spatialExclusion: 'movement_path',
    });

    const coordCharge = routeEmbeddedAbility(makeBlock('Coordinated Charge'), {
      corpus: 'archetype',
      unitKey: 'archetype:Tactician:3:Coordinated Charge:0',
      rank: 3,
    });
    expect(coordCharge).toMatchObject({
      status: 'unsupported_engine_gap',
      slug: 'coordinated_charge',
      reasonCode: 'UNPARSED_CLAUSE',
      spatialExclusion: 'adjacency_flanking',
    });

    const tagTeam = routeEmbeddedAbility(makeBlock('Tag-Team Takedown'), {
      corpus: 'archetype',
      unitKey: 'archetype:Beastmaster:3:Tag-Team Takedown:0',
      rank: 3,
    });
    expect(tagTeam).toMatchObject({
      status: 'unsupported_engine_gap',
      slug: 'tag_team_takedown',
      reasonCode: 'UNPARSED_CLAUSE',
      spatialExclusion: 'companion_entity',
    });
  });
});

describe('embedded_action_lower (Part 2 feat standard-action abilities: 11)', () => {
  const makeBlock = (name: string): EmbeddedAbilityBlock => ({
    macro: 'activeability',
    name,
    rawBody: `${name} Standard action`,
  });

  it('compiles the 3 full feat behaviors (Shred Magic, Shield Slam, Aim)', () => {
    for (const [name, slug, kind] of [
      ['Shred Magic', 'shred_magic', 'attack'],
      ['Shield Slam', 'shield_slam', 'attack'],
      ['Aim', 'aim', 'self_buff'],
    ] as const) {
      const outcome = routeEmbeddedAbility(makeBlock(name), {
        corpus: 'feat_feature',
        unitKey: `feat:${slug}`,
        level: 6,
      });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled') {
        expect(outcome.slug).toBe(slug);
        expect(outcome.ir.kind).toBe(kind);
      }
    }
  });

  it('compiles the 4 approximated feat actions with spatialExclusions', () => {
    const cases: readonly (readonly [string, string, readonly string[]])[] = [
      ['Deliver the Duel', 'deliver_the_duel', ['adjacency_flanking']],
      ['Cyclone', 'cyclone', ['adjacency_flanking']],
      ['Trample', 'trample', ['movement_path']],
      ['Call to Heaven', 'call_to_heaven', ['vertical_height', 'knockback_fling']],
    ];
    for (const [name, slug, exclusions] of cases) {
      const outcome = routeEmbeddedAbility(makeBlock(name), {
        corpus: 'feat_feature',
        unitKey: `feat:${slug}`,
        level: 6,
      });
      expect(outcome.status).toBe('compiled');
      if (outcome.status === 'compiled') {
        expect(outcome.slug).toBe(slug);
        expect(outcome.ir.spatialExclusions).toEqual(exclusions);
        if (slug === 'trample' && outcome.ir.kind === 'attack') {
          expect(outcome.ir.options.halfOnMiss).toBe(true);
        }
        if (slug === 'deliver_the_duel' && outcome.ir.kind === 'attack') {
          expect(outcome.ir.options.ignoreSweeping).toBe(true);
        }
      }
    }
  });

  it('classifies the 4 narrative/social feats as NON_COMBAT_CLAUSE with narrative_social', () => {
    for (const [name, slug] of [
      ['Deceive Reality', 'deceive_reality'],
      ['Suggestion', 'suggestion'],
      ['Read Emotions', 'read_emotions'],
      ['Read Mind', 'read_mind'],
    ] as const) {
      const outcome = routeEmbeddedAbility(makeBlock(name), {
        corpus: 'feat_feature',
        unitKey: `feat:${slug}`,
        level: 6,
      });
      expect(outcome).toMatchObject({
        status: 'unsupported_engine_gap',
        slug,
        reasonCode: 'NON_COMBAT_CLAUSE',
        spatialExclusion: 'narrative_social',
      });
    }
  });
});
