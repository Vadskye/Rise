import { beforeAll, describe, expect, it } from 'vitest';

import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility, type ParsedAbility } from '@src/compiler/parser/ability_parser';
import {
  sectionFromLabel,
  segmentSentences,
  splitIntoSentences,
  stripHeaderMetadata,
} from '@src/compiler/parser/sentence_segmenter';
import { FEATS_DATA } from '@src/generated/feats.generated';
import { runRulesAudit } from '@src/scripts/audit_rules';

const STARTER_MANEUVER_KEYS = [
  'maneuver:steady slam',
  'maneuver:heartpiercer',
  'maneuver:desperate pierce',
  'maneuver:pure precision',
  'maneuver:crush the fallen',
  'maneuver:eye poke',
  'maneuver:fake out',
  'maneuver:bloodletter',
  'maneuver:sneak attack 4',
  'maneuver:two-weapon rend',
  'maneuver:twinblade carver',
  'maneuver:twinblade exposure',
  'maneuver:desperate double flurry',
  'maneuver:muscle burst',
  'maneuver:double damage',
  'maneuver:building frenzy',
  'maneuver:blood trance',
] as const;

const STARTER_SPELL_KEYS = [
  'spell:armor bolt rank 4',
  'spell:fortitude bolt rank 4',
  'spell:reflex cone rank 4',
  'spell:fireball',
  'spell:delayed fireball',
  'spell:mighty fan of flames',
  'spell:fire shield',
  'spell:arcane surge',
  'spell:haste',
] as const;

let normalizedByKey: ReadonlyMap<string, string>;
let spectralSliceText: string;

function mustParse(key: string, text?: string): ParsedAbility {
  const source = text ?? normalizedByKey.get(key);
  if (source === undefined) {
    throw new Error(`Missing corpus unit text for "${key}".`);
  }
  const result = parseActiveAbility(source, key);
  expect(result.ok, result.ok ? '' : result.message).toBe(true);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.ability;
}

beforeAll(() => {
  const report = runRulesAudit({});
  normalizedByKey = new Map(report.units.map((u) => [u.unitKey, u.normalizedText]));

  const ghostblade = FEATS_DATA.find((f) => f.name === 'Ghostblade');
  const spectral = ghostblade?.features.find((ft) => ft.name === 'Spectral Slice');
  const raw = spectral?.embeddedAbilities[0]?.rawText;
  if (!raw) {
    throw new Error('Missing Ghostblade Spectral Slice embedded ability in FEATS_DATA.');
  }
  spectralSliceText = normalizeUnitText(raw);
});

describe('parseActiveAbility: 17 starter maneuvers', () => {
  it('parses every starter maneuver without unparsed clauses', () => {
    expect(STARTER_MANEUVER_KEYS).toHaveLength(17);
    for (const key of STARTER_MANEUVER_KEYS) {
      mustParse(key);
    }
  });

  it('extracts strike options for Steady Slam, Heartpiercer, Desperate Pierce, and Pure Precision', () => {
    const steady = mustParse('maneuver:steady slam');
    expect(steady.clause.kind).toBe('clause_attack');
    if (steady.clause.kind === 'clause_attack') {
      expect(steady.clause.options).toEqual({
        isStrike: true,
        isMelee: true,
        accuracyModifier: 1,
        cannotCrit: true,
        conditionalExtra: {
          defense: 'fortitude',
          hitConditionEffect: 'dazed',
          triggerOn: 'injury',
        },
      });
    }

    const heartpiercer = mustParse('maneuver:heartpiercer');
    expect(heartpiercer.clause.kind).toBe('clause_attack');
    if (heartpiercer.clause.kind === 'clause_attack') {
      expect(heartpiercer.clause.options).toEqual({
        isStrike: true,
        accuracyModifier: -1,
        critAccuracyBonus: 5,
      });
    }

    const desperate = mustParse('maneuver:desperate pierce');
    expect(desperate.cost).toEqual({ kind: 'see_text' });
    expect(desperate.clause.kind).toBe('clause_attack');
    if (desperate.clause.kind === 'clause_attack') {
      expect(desperate.clause.options).toEqual({
        isStrike: true,
        cannotDesperateExertion: true,
        reroll: { mode: 'replace_with_bonus', staminaCost: 1, accuracyBonus: 4 },
      });
    }

    const precision = mustParse('maneuver:pure precision');
    expect(precision.clause.kind).toBe('clause_attack');
    if (precision.clause.kind === 'clause_attack') {
      expect(precision.clause.options).toEqual({
        isStrike: true,
        accuracyModifier: 4,
      });
    }
  });

  it('extracts conditional damage, riders, and boilerplate constants for rogue maneuvers', () => {
    const crush = mustParse('maneuver:crush the fallen');
    if (crush.clause.kind === 'clause_attack') {
      expect(crush.clause.options?.extraDamage).toEqual({
        requires: 'prone',
        powerFactor: 0.5,
      });
    }

    const eyePoke = mustParse('maneuver:eye poke');
    expect(eyePoke.hitEffects).toEqual([{ effect: 'dazzled', duration: 'brief' }]);

    const fakeOut = mustParse('maneuver:fake out');
    if (fakeOut.clause.kind === 'clause_attack') {
      expect(fakeOut.clause.options?.conditionalExtra).toEqual({
        defense: 'reflex',
        extraDamagePowerFactor: 0.5,
        missAccuracyPenalty: -2,
        missPenaltyDuration: 'fixed',
      });
    }

    const bloodletter = mustParse('maneuver:bloodletter');
    expect(bloodletter.boilerplateConstants).toContain('MULTIHIT_CRIT');
    expect(bloodletter.dotSpecs).toEqual([
      {
        trigger: 'injury',
        effect: 'bleed',
        duration: 'brief',
        formula: { kind: 'power_fraction', powerFactor: 0.5 },
      },
    ]);

    const sneak = mustParse('maneuver:sneak attack 4');
    if (sneak.clause.kind === 'clause_attack') {
      expect(sneak.clause.options?.extraDamage?.requires).toBe('unaware_or_ally');
      expect(sneak.clause.options?.extraDamage?.dice?.toString()).toBe('2d8');
      expect(sneak.clause.options?.extraDamage?.doubleIfFullyUnaware).toBe(true);
      expect(sneak.clause.options?.extraDamage?.noIfCritImmune).toBe(true);
    }
  });

  it('extracts dual-strike, bleed rider, multi-strike, and buff maneuver structures', () => {
    const rend = mustParse('maneuver:two-weapon rend');
    expect(rend.bespokeRider).toBeUndefined();
    expect(rend.dotSpecs).toEqual([
      {
        trigger: 'hit',
        effect: 'bleed',
        duration: 'brief',
        formula: { kind: 'strike_damage' },
      },
    ]);
    if (rend.clause.kind === 'clause_attack') {
      expect(rend.clause.options).toEqual({
        isStrike: true,
        isDualStrike: true,
        reroll: { mode: 'lower' },
      });
    }

    const carver = mustParse('maneuver:twinblade carver');
    if (carver.clause.kind === 'clause_attack') {
      expect(carver.clause.options).toEqual({
        isStrike: true,
        isDualStrike: true,
        weaponMultiplier: 2,
      });
    }

    const exposure = mustParse('maneuver:twinblade exposure');
    expect(exposure.injuryEffects).toEqual([{ effect: 'exposed', duration: 'brief' }]);

    const flurry = mustParse('maneuver:desperate double flurry');
    expect(flurry.cost).toEqual({ kind: 'stamina', amount: 1 });
    if (flurry.clause.kind === 'clause_attack') {
      expect(flurry.clause.options).toEqual({
        isStrike: true,
        strikeCount: 2,
        accuracyModifier: -2,
        staminaCost: 1,
        cannotDesperateExertion: true,
      });
    }

    const muscle = mustParse('maneuver:muscle burst');
    expect(muscle.preEffects).toEqual([{ effect: 'empowered', duration: 'brief' }]);
    expect(muscle.clause.kind).toBe('clause_sequence');

    const doubleDmg = mustParse('maneuver:double damage');
    if (doubleDmg.clause.kind === 'clause_attack') {
      expect(doubleDmg.clause.options).toEqual({
        isStrike: true,
        accuracyModifier: -1,
        globalMultiplier: 2,
      });
    }

    const frenzy = mustParse('maneuver:building frenzy');
    expect(frenzy.postEffects).toEqual([{ effect: 'focused', duration: 'brief' }]);
    expect(frenzy.clause.kind).toBe('clause_sequence');

    const bloodTrance = mustParse('maneuver:blood trance');
    expect(bloodTrance.abilityType).toEqual({ kind: 'sustain', action: 'standard' });
    expect(bloodTrance.selfHpLossFraction).toBe(0.25);
    expect(bloodTrance.requireInjured).toBe(true);
    expect(bloodTrance.preEffects).toEqual([
      { effect: 'primed', duration: 'brief' },
      { effect: 'empowered', duration: 'brief' },
    ]);
  });
});

describe('parseActiveAbility: 9 starter spells', () => {
  it('parses every starter spell without unparsed clauses', () => {
    expect(STARTER_SPELL_KEYS).toHaveLength(9);
    for (const key of STARTER_SPELL_KEYS) {
      mustParse(key);
    }
  });

  it('extracts bolt, cone, fireball, and mighty fan of flames structures', () => {
    const armorBolt = mustParse('spell:armor bolt rank 4');
    expect(armorBolt.defenses).toEqual(['armor_defense']);
    expect(armorBolt.targetRange).toBe('short');
    expect(armorBolt.damageFormula?.dice.toString()).toBe('1d6');
    expect(armorBolt.damageFormula?.powerPerDie?.die.toString()).toBe('1d6');
    expect(armorBolt.damageFormula?.powerPerDie?.powerPer).toBe(2);
    expect(armorBolt.damageFormula?.doubleExtraDamage).toBe(true);

    const fortBolt = mustParse('spell:fortitude bolt rank 4');
    expect(fortBolt.defenses).toEqual(['fortitude']);

    const cone = mustParse('spell:reflex cone rank 4');
    expect(cone.defenses).toEqual(['reflex']);
    expect(cone.areaSpec).toEqual({ shape: 'cone', size: 'med', selector: 'everything' });
    expect(cone.damageFormula?.dice.toString()).toBe('1d8');
    expect(cone.damageFormula?.powerFactor).toBe(1);
    if (cone.clause.kind === 'clause_attack') {
      expect(cone.clause.options?.halfOnMiss).toBe(true);
    }

    const fireball = mustParse('spell:fireball');
    expect(fireball.defenses).toEqual(['armor_defense', 'reflex']);
    expect(fireball.areaSpec).toEqual({
      shape: 'radius',
      size: 'small',
      range: 'short',
      selector: 'everything',
    });

    const fan = mustParse('spell:mighty fan of flames');
    expect(fan.boilerplateConstants).toContain('MULTIHIT_CRIT');
    expect(fan.boilerplateConstants).toContain('BURNING_HALF');
    expect(fan.dotSpecs).toHaveLength(1);
    expect(fan.dotSpecs[0].effect).toBe('burn');
    expect(fan.dotSpecs[0].noDotOnMiss).toBe(true);
  });

  it('extracts delayed fireball hook, fire shield reactive attack, arcane surge, and haste passive mod', () => {
    const delayed = mustParse('spell:delayed fireball');
    expect(delayed.defenses).toEqual(['armor_defense', 'reflex']);
    expect(delayed.areaSpec).toEqual({
      shape: 'radius',
      size: 'med',
      range: 'short',
      selector: 'everything',
    });
    expect(delayed.delayedHook).toEqual({
      kind: 'delayed_detonation',
      delayTurns: 1,
      timing: 'end_of_next_turn',
      beadSize: 'fine',
      range: 'short',
      cancelDamageType: 'cold',
    });
    expect(delayed.damageFormula?.dice.toString()).toBe('1d6');
    expect(delayed.damageFormula?.powerPerDie?.powerPer).toBe(2);

    const shield = mustParse('spell:fire shield');
    expect(shield.preEffects).toEqual([{ effect: 'empowered', duration: 'brief' }]);
    expect(shield.reactiveAttack?.defenses).toEqual(['armor_defense', 'reflex']);
    expect(shield.reactiveAttack?.damageFormula.dice.toString()).toBe('1d8');

    const surge = mustParse('spell:arcane surge');
    expect(surge.abilityType).toEqual({ kind: 'sustain', action: 'standard' });
    expect(surge.preEffects).toEqual([{ effect: 'maximized', duration: 'brief' }]);

    const haste = mustParse('spell:haste');
    expect(haste.abilityType).toEqual({ kind: 'attune' });
    expect(haste.speedBonus).toEqual({ amount: 10, bonusType: 'enhancement' });
    expect(haste.clause).toEqual({
      kind: 'clause_action',
      action: {
        kind: 'action_passive_mod',
        mod: { kind: 'derived_stat', stat: 'speed', value: 10 },
        sourceKey: 'spell:haste',
      },
    });
  });
});

describe('parseActiveAbility: Ghostblade:6:0 Spectral Slice', () => {
  it('parses defense override, power basis, dual secondary checks, and rank upgrades', () => {
    const spectral = mustParse('feat_feature:Ghostblade:6:0', spectralSliceText);
    expect(spectral.defenseOverride).toEqual({
      defense: 'reflex',
      replaces: 'armor_defense',
    });
    expect(spectral.powerBasis).toBe('higher_of_mundane_or_magical');
    expect(spectral.hitEffects).toEqual([{ effect: 'slowed', duration: 'brief' }]);
    expect(spectral.injuryEffects).toEqual([{ effect: 'slowed', duration: 'condition' }]);
    expect(spectral.rankUpgrades).toHaveLength(4);
    expect(spectral.rankUpgrades[0]).toEqual({ level: 9, kind: 'double_weapon_damage' });
    expect(spectral.rankUpgrades[1]).toEqual({
      level: 12,
      kind: 'extra_damage_power_factor',
      powerFactor: 0.5,
    });
    expect(spectral.rankUpgrades[2].level).toBe(15);
    expect(spectral.rankUpgrades[2].dice?.toString()).toBe('2d6');
    expect(spectral.rankUpgrades[2].powerFactor).toBe(0.5);
    expect(spectral.rankUpgrades[3].level).toBe(18);
    expect(spectral.rankUpgrades[3].dice?.toString()).toBe('4d6');
    expect(spectral.rankUpgrades[3].powerFactor).toBe(1);
  });
});

describe('parseActiveAbility: negative / reject cases', () => {
  it('rejects empty text and unrecognized prose clauses', () => {
    const empty = parseActiveAbility('   ', 'test:empty');
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.reasonCode).toBe('UNPARSED_CLAUSE');
    }

    const unknown = parseActiveAbility('Summon a flock of metaphysical ducks.', 'test:unknown');
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.reasonCode).toBe('UNPARSED_CLAUSE');
      expect(unknown.unparsedClauses).toEqual(['Summon a flock of metaphysical ducks.']);
    }
  });

  it('rejects malformed defense keyword and trailing unrecognized clauses', () => {
    const badDef = parseActiveAbility(
      'Make an attack vs. Potato against a creature within Short range.',
      'test:bad_def',
    );
    expect(badDef.ok).toBe(false);

    const trailing = parseActiveAbility(
      'Make a strike with a +2 accuracy bonus. Also turn the sky purple.',
      'test:trailing',
    );
    expect(trailing.ok).toBe(false);
    if (!trailing.ok) {
      expect(trailing.unparsedClauses).toEqual(['Also turn the sky purple.']);
    }
  });

  it('rejects orphan follow-up modifiers and invalid rank upgrades', () => {
    const orphanOtherwise = parseActiveAbility(
      'Make a strike. Otherwise, you briefly take a -2 accuracy penalty against the target.',
      'test:orphan_otherwise',
    );
    expect(orphanOtherwise.ok).toBe(false);

    const orphanDouble = parseActiveAbility(
      'Make a strike. This extra damage is doubled if the target is fully unaware of your attack.',
      'test:orphan_double',
    );
    expect(orphanDouble.ok).toBe(false);

    const badRank = parseActiveAbility(
      'Make a strike. 9 The strike explodes into confetti.',
      'test:bad_rank',
    );
    expect(badRank.ok).toBe(false);
  });

  it('preserves parameter invariance across varying numeric arguments', () => {
    for (const acc of [1, 3, 5]) {
      const parsed = parseActiveAbility(
        `Make a strike with a +${acc} accuracy bonus.`,
        `test:acc_${acc}`,
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok && parsed.ability.clause.kind === 'clause_attack') {
        expect(parsed.ability.clause.options?.accuracyModifier).toBe(acc);
      }
    }
  });
});

describe('sentence_segmenter', () => {
  it('keeps abbreviations (vs., ft., lb., lbs., e.g., i.e.) inside a single sentence', () => {
    expect(splitIntoSentences('5 ft. wide line from you.')).toEqual(['5 ft. wide line from you.']);
    expect(
      splitIntoSentences('Effects (e.g. fire, i.e. burn) weigh 5 lb. or 10 lbs. total. Next.'),
    ).toEqual(['Effects (e.g. fire, i.e. burn) weigh 5 lb. or 10 lbs. total.', 'Next.']);
    expect(splitIntoSentences('Attack vs. Armor. Hit: Deal damage.')).toEqual([
      'Attack vs. Armor.',
      'Hit: Deal damage.',
    ]);
  });

  it('parses all 5 maneuver cost forms without leaving stray periods', () => {
    const standard = stripHeaderMetadata(
      normalizeUnitText('Cost: One \\glossterm{stamina}. Make a strike.'),
    );
    expect(standard.cost).toEqual({ kind: 'stamina', amount: 1 });
    expect(standard.text).toBe('Make a strike.');

    const seeTextParen = stripHeaderMetadata(
      normalizeUnitText('Cost: One \\glossterm{stamina} (see text). Make a strike.'),
    );
    expect(seeTextParen.cost).toEqual({ kind: 'stamina', amount: 1 });
    expect(seeTextParen.text).toBe('Make a strike.');

    const vitalWound = stripHeaderMetadata(
      normalizeUnitText(
        'Cost: One \\glossterm{stamina}, unless you have a \\glossterm{vital wound}. Whenever you use this.',
      ),
    );
    expect(vitalWound.cost).toEqual({
      kind: 'stamina',
      amount: 1,
      exertionCondition: 'unless_vital_wound',
    });
    expect(vitalWound.text).toBe('Whenever you use this.');

    const onlyIfHits = stripHeaderMetadata(
      normalizeUnitText('Cost: One \\glossterm{stamina}, only if the strike hits. Make a strike.'),
    );
    expect(onlyIfHits.cost).toEqual({
      kind: 'stamina',
      amount: 1,
      exertionCondition: 'only_if_hits',
    });
    expect(onlyIfHits.text).toBe('Make a strike.');

    const noMove = stripHeaderMetadata(
      normalizeUnitText("Cost: You can't move for the rest of your turn. Make a strike."),
    );
    expect(noMove.cost).toEqual({ kind: 'no_move_rest_of_turn' });
    expect(noMove.text).toBe('Make a strike.');

    const seeText = stripHeaderMetadata(normalizeUnitText('Cost: See text. Make a strike.'));
    expect(seeText.cost).toEqual({ kind: 'see_text' });
    expect(seeText.text).toBe('Make a strike.');
  });

  it('maps outcome section labels and preserves rank prefixes during segmentation', () => {
    expect(sectionFromLabel('Hit')).toBe('hit');
    expect(sectionFromLabel('Injury')).toBe('injury');
    expect(sectionFromLabel('Critical hit')).toBe('crit');
    expect(sectionFromLabel('Miss')).toBe('miss');
    expect(segmentSentences('Make a strike. Hit: Target is dazed. 9 Deal double damage.')).toEqual([
      { section: 'body', text: 'Make a strike.' },
      { section: 'hit', text: 'Target is dazed.' },
      { section: 'hit', rankLevel: 9, text: 'Deal double damage.' },
    ]);
  });
});
