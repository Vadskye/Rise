import { describe, expect, it } from 'vitest';
import { unbreakableDefense } from '@src/abilities/combat_styles/unbreakable_defense';
import {
  BOILERPLATE_CONSTANTS,
  extractConstantMatches,
  matchWholeConstant,
  type BoilerplateConstantKey,
} from '@src/compiler/constants_match';
import {
  buildAbilityUnitKey,
  buildArchetypeUnitKey,
  buildAugmentUnitKey,
  buildFeatFeatureUnitKey,
  buildMaterialUnitKey,
  extractAbilityUnit,
  extractArchetypeEmbeddedAbilityNames,
  extractArchetypeFeatureUnits,
  extractFeatUnits,
  extractMaterialUnits,
  sliceRankClauses,
  splitParheadSections,
} from '@src/compiler/frontends';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';
import { FEATS_DATA } from '@src/generated/feats.generated';

const ALL_CONSTANT_KEYS = Object.keys(BOILERPLATE_CONSTANTS) as BoilerplateConstantKey[];

describe('constants_match', () => {
  it('matches all 12 constants.ts boilerplate entries as whole fields with whitespace collapsed', () => {
    expect(ALL_CONSTANT_KEYS).toHaveLength(12);

    for (const key of ALL_CONSTANT_KEYS) {
      const value = BOILERPLATE_CONSTANTS[key];
      const noisy = `  \n\t ${value.replace(/ /g, '  \n  ')} \t `;
      expect(matchWholeConstant(noisy), `whole-field match for ${key}`).toBe(key);

      const extracted = extractConstantMatches(noisy);
      expect(extracted.wholeMatch, `extract wholeMatch for ${key}`).toBe(key);
      expect(extracted.matches.map((m) => m.key)).toEqual([key]);
      expect(extracted.remainderSentences).toEqual([]);
    }
  });

  it('matches all 12 constants as standalone sentences inside multi-sentence fields', () => {
    for (const key of ALL_CONSTANT_KEYS) {
      const value = BOILERPLATE_CONSTANTS[key];
      const combined = `Lead effect happens.  ${value}\n  Trailing clause remains.`;
      const extracted = extractConstantMatches(combined);

      expect(extracted.wholeMatch).toBeUndefined();
      expect(
        extracted.matches.map((m) => m.key),
        `multi-sentence match for ${key}`,
      ).toEqual([key]);
      expect(extracted.remainderSentences).toEqual([
        'Lead effect happens.',
        'Trailing clause remains.',
      ]);
      const match = extracted.matches[0];
      expect(extracted.collapsedText.slice(match.start, match.end)).toBe(value);
    }

    const curlyBriefCooldown = 'Deal damage. You \\briefly can\u2019t use this ability again.';
    expect(extractConstantMatches(curlyBriefCooldown).matches.map((m) => m.key)).toEqual([
      'BRIEF_COOLDOWN',
    ]);
  });
});

describe('frontends', () => {
  it('builds canonical unitKey templates across corpora', () => {
    expect(buildAbilityUnitKey('maneuver', 'Rain of Arrows')).toBe('maneuver:rain of arrows');
    expect(buildAbilityUnitKey('spell', 'Static Shock')).toBe('spell:static shock');
    expect(buildAbilityUnitKey('cantrip', 'Spark')).toBe('cantrip:spark');
    expect(buildAbilityUnitKey('ritual', 'Warding Circle')).toBe('ritual:warding circle');
    expect(buildFeatFeatureUnitKey('Arbalist', 1, 1)).toBe('feat_feature:Arbalist:1:1');
    expect(buildFeatFeatureUnitKey('Arbalist', null, 0)).toBe('feat_feature:Arbalist:none:0');
    expect(buildArchetypeUnitKey('barbarian', 5, 'Rage', 0)).toBe('archetype:barbarian:5:Rage:0');
    expect(buildAugmentUnitKey('cleric', 'Distant Spell')).toBe('augment:cleric:Distant Spell');
    expect(buildMaterialUnitKey('Adamantine')).toBe('material:adamantine');
  });

  it('extracts Flamboyant Parry resolved to Parry and flags missing bases loudly', () => {
    const index = buildAbilityIndex({ combatStyles: [unbreakableDefense] });
    const flamboyant = unbreakableDefense.maneuvers.find((m) => m.name === 'Flamboyant Parry')!;
    const ok = extractAbilityUnit('maneuver', flamboyant, index);

    expect(ok.diagnostics).toEqual([]);
    expect(ok.unit.unitKey).toBe('maneuver:flamboyant parry');
    expect(ok.unit.metadata?.functionsLikeBase).toBe('maneuver:Parry');
    expect(ok.unit.normalizedText).toContain('braced');
    expect(ok.unit.normalizedText).toContain('distracted');

    const missing = extractAbilityUnit(
      'maneuver',
      { name: 'Broken Move', functionsLike: { name: 'Does Not Exist' } },
      index,
    );
    expect(missing.diagnostics).toHaveLength(1);
    expect(missing.diagnostics[0].reasonCode).toBe('MISSING_BASE_ABILITY');
  });

  it('slices \\rank{N} clauses and splits \\parhead sections distinguishing augments', () => {
    const rankSample = `
      Preamble text.
      \\rank{4} You gain a \\plus1 accuracy bonus with the strike.
      \\rank{5} The strike deals double damage.
    `;
    const sliced = sliceRankClauses(rankSample);
    expect(sliced.preambleRaw).toBe('Preamble text.');
    expect(sliced.clauses.map((c) => c.rank)).toEqual([4, 5]);
    expect(sliced.clauses[0].normalizedText).toContain('+1 accuracy bonus');

    const parheadSample = `
      Intro rules.
      {
      \\parhead{Distant Spell} Choose a divine \\glossterm{spell} you know.
      \\parhead{Rituals} You gain the ability to perform divine rituals.
      \\parhead{Finishing Maneuver} You gain an accuracy bonus equal to twice your excess rank.
      }
    `;
    const sections = splitParheadSections(parheadSample);
    expect(sections).toHaveLength(3);
    expect(sections[0].title).toBe('Distant Spell');
    expect(sections[0].isAugment).toBe(true);
    expect(sections[1].title).toBe('Rituals');
    expect(sections[1].isAugment).toBe(false);
    expect(sections[2].title).toBe('Finishing Maneuver');
    expect(sections[2].isAugment).toBe(true);
    expect(sections[2].rawText.endsWith('}')).toBe(false);

    const units = extractArchetypeFeatureUnits({
      archetypeId: 'cleric',
      name: 'Metamagic',
      rawText: parheadSample,
    });
    expect(units.map((u) => u.unitKey)).toEqual([
      'augment:cleric:Distant Spell',
      'augment:cleric:Finishing Maneuver',
    ]);
  });

  it('pairs Steady Bolts -> Steady Bolts\\plus from real FEATS_DATA', () => {
    const units = extractFeatUnits(FEATS_DATA);
    const steady = units.find((u) => u.featName === 'Arbalist' && u.name === 'Steady Bolts');
    const steadyPlus = units.find(
      (u) => u.featName === 'Arbalist' && u.name === 'Steady Bolts\\plus',
    );

    expect(steady).toBeDefined();
    expect(steadyPlus).toBeDefined();
    expect(steady?.unitKey).toBe('feat_feature:Arbalist:1:1');
    expect(steadyPlus?.unitKey).toBe('feat_feature:Arbalist:12:1');
    expect(steady?.plusTargetKey).toBe(steadyPlus?.unitKey);
    expect(steadyPlus?.plusDeltaOf).toBe('Steady Bolts');
    expect(steadyPlus?.plusBaseKey).toBe(steady?.unitKey);
    expect(steady?.descriptionRaw).toContain('longshot penalty');
    expect(steady?.embeddedAbilities).toEqual([]);
  });

  it('extracts material rows through the stub front-end', () => {
    const materials = extractMaterialUnits([
      { name: 'Adamantine', source: 'equipment', rawText: 'Ignores 2 armor.', category: 'Metal' },
      { name: 'Red Dragon', source: 'dragon_types', rawText: 'Grants \\atFire resistance.' },
    ]);
    expect(materials.map((m) => m.unitKey)).toEqual(['material:adamantine', 'material:red dragon']);
    expect(materials[1].normalizedText).toContain('Fire');
  });

  it('extracts raw embedded activeability and magicalactiveability names including pre-\\rank blocks', () => {
    const raw = `
      Preamble text.
      \\begin{activeability}{Pre-Rank Slam}
        Make a melee strike.
      \\end{activeability}
      \\rank{1} You gain a spell:
      \\begin{magicalactiveability}{  Radiant Bolt  }
        Deal radiant damage.
      \\end{magicalactiveability}
      \\begin{activeability}{   }
        Ignored blank title.
      \\end{activeability}
    `;
    expect(extractArchetypeEmbeddedAbilityNames(raw)).toEqual(['Pre-Rank Slam', 'Radiant Bolt']);
    expect(extractArchetypeEmbeddedAbilityNames('No embedded blocks here.')).toEqual([]);
  });
});
