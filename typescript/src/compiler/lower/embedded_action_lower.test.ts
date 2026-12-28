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
  DEFERRED_POST_5FB_SLUGS,
  STAGE_5G2A_DEFERRED_SLUGS,
  STAGE_5G2B_DEFERRED_SLUGS,
  STAGE_5G3_DEFERRED_SLUGS,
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
      status: 'pending_choice',
      reasonCode: 'PENDING_CHOICE',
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

  it('tracks 28 Stage 5g-2a + 13 Stage 5g-2b + 12 Stage 5g-3 = 53 deferred slugs with zero overlap against 5c/5g-1 sets', () => {
    expect(STAGE_5G2A_DEFERRED_SLUGS.size).toBe(28);
    expect(STAGE_5G2B_DEFERRED_SLUGS.size).toBe(13);
    expect(STAGE_5G3_DEFERRED_SLUGS.size).toBe(12);
    expect(DEFERRED_POST_5FB_SLUGS.size).toBe(53);
    for (const slug of DEFERRED_POST_5FB_SLUGS) {
      expect(ARCHETYPE_EMBEDDED_ABILITIES.has(slug)).toBe(false);
      expect(STAGE_5G1_EMBEDDED_ABILITIES.has(slug)).toBe(false);
    }

    const deferred = routeEmbeddedAbility(
      {
        macro: 'magicalactiveability',
        name: 'Miracle',
        rawBody: 'Miracle Standard action Unparseable placeholder text.',
      },
      { corpus: 'archetype', unitKey: 'archetype:ClericDivineMagic:9:Miracle:0', rank: 9 },
    );
    expect(deferred).toEqual({
      status: 'unsupported_engine_gap',
      slug: 'miracle',
      reasonCode: 'UNPARSED_CLAUSE',
      reason: 'Deferred until Stage 5f-b completes (spell/sustain/attune embedded pass).',
    });

    const deferredFeat = routeEmbeddedAbility(
      {
        macro: 'magicalactiveability',
        name: 'Twinspell',
        rawBody: 'Twinspell Standard action Unparseable placeholder text.',
      },
      { corpus: 'feat_feature', unitKey: 'feat_feature:Twinhand Spellcaster:6:0', level: 6 },
    );
    expect(deferredFeat).toEqual({
      status: 'unsupported_engine_gap',
      slug: 'twinspell',
      reasonCode: 'UNPARSED_CLAUSE',
      reason: 'Deferred until Stage 5f-b completes (spell/sustain/attune embedded pass).',
    });
  });
});
