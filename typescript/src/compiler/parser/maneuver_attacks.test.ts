import { beforeAll, describe, expect, it } from 'vitest';

import { allCombatStyles } from '@src/abilities/combat_styles/index';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { parseActiveAbility, type ParsedAbility } from '@src/compiler/parser/ability_parser';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';

let normalizedByKey: ReadonlyMap<string, string>;

function mustParse(key: string, text?: string): ParsedAbility {
  const source = text ?? normalizedByKey.get(key);
  if (source === undefined) {
    throw new Error(`Missing maneuver text for "${key}".`);
  }
  const result = parseActiveAbility(source, key);
  expect(result.ok, result.ok ? '' : result.message).toBe(true);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.ability;
}

beforeAll(() => {
  const all = allCombatStyles.flatMap((s) => s.maneuvers);
  const index = buildAbilityIndex({ combatStyles: allCombatStyles });
  normalizedByKey = new Map(
    all.map((m) => {
      const unit = extractAbilityUnit('maneuver', m, index).unit;
      return [unit.unitKey, unit.normalizedText];
    }),
  );
});

describe('MANEUVER_ATTACK_PATTERNS: multipliers & weapon requirements', () => {
  it('parses Triple Damage and Weapon Mult 4–7', () => {
    const triple = mustParse('maneuver:triple damage');
    expect(triple.clause.kind).toBe('clause_attack');
    if (triple.clause.kind === 'clause_attack') {
      expect(triple.clause.options).toEqual({ isStrike: true, globalMultiplier: 3 });
    }

    const mult4 = mustParse('maneuver:weapon mult 4');
    if (mult4.clause.kind === 'clause_attack') {
      expect(mult4.clause.options?.weaponMultiplier).toBe(3);
    }

    const mult5 = mustParse('maneuver:weapon mult 5');
    if (mult5.clause.kind === 'clause_attack') {
      expect(mult5.clause.options?.weaponMultiplier).toBe(3);
    }
    expect(mult5.extraDamagePowerFactor).toBe(0.5);

    const mult6 = mustParse('maneuver:weapon mult 6');
    if (mult6.clause.kind === 'clause_attack') {
      expect(mult6.clause.options?.weaponMultiplier).toBe(5);
    }
    expect(mult6.extraDamagePowerFactor).toBe(0.5);

    const mult7 = mustParse('maneuver:weapon mult 7');
    if (mult7.clause.kind === 'clause_attack') {
      expect(mult7.clause.options?.weaponMultiplier).toBe(6);
    }
    expect(mult7.extraDamagePowerFactor).toBe(1);
  });

  it('parses multi-strike, natural weapon punch/kick, heavy weapon, and combined multiplier strikes', () => {
    const flurry = mustParse(
      'test:flurry_triple',
      'Make 3 strikes with a -1 accuracy penalty that deal triple weapon damage.',
    );
    if (flurry.clause.kind === 'clause_attack') {
      expect(flurry.clause.options).toEqual({
        isStrike: true,
        strikeCount: 3,
        accuracyModifier: -1,
        weaponMultiplier: 3,
      });
    }

    const gutPunch = mustParse(
      'test:gut_punch',
      'Make a strike using the punch/kick natural weapon. Hit: The target is briefly sickened.',
    );
    expect(gutPunch.weaponRequirement).toBe('natural_punch_kick');
    expect(gutPunch.hitEffects).toEqual([{ effect: 'sickened', duration: 'brief' }]);

    const quiverPlus = mustParse(
      'test:quiver_plus',
      'Make a strike that deals double damage using the punch / kick natural weapon.',
    );
    expect(quiverPlus.weaponRequirement).toBe('natural_punch_kick');
    if (quiverPlus.clause.kind === 'clause_attack') {
      expect(quiverPlus.clause.options?.globalMultiplier).toBe(2);
    }

    const heavy = mustParse(
      'test:heavy',
      'Make a melee strike using a Heavy weapon that deals quadruple weapon damage.',
    );
    expect(heavy.weaponRequirement).toBe('heavy');
    if (heavy.clause.kind === 'clause_attack') {
      expect(heavy.clause.options).toEqual({
        isStrike: true,
        isMelee: true,
        weaponMultiplier: 4,
      });
    }

    const combined = mustParse(
      'test:combined_mult',
      'Make a melee strike that deals double weapon damage and triple damage overall.',
    );
    if (combined.clause.kind === 'clause_attack') {
      expect(combined.clause.options).toEqual({
        isStrike: true,
        isMelee: true,
        weaponMultiplier: 2,
        globalMultiplier: 3,
      });
    }

    const burst = mustParse('maneuver:mighty muscle burst');
    if (burst.clause.kind === 'clause_sequence') {
      const attack = burst.clause.clauses.find((c) => c.kind === 'clause_attack');
      expect(attack?.kind).toBe('clause_attack');
      if (attack?.kind === 'clause_attack') {
        expect(attack.options?.globalMultiplier).toBe(2);
      }
    }
  });
});

describe('MANEUVER_ATTACK_PATTERNS: Ranged Sneak Attack 1–7', () => {
  it('parses all 7 Ranged Sneak Attack maneuvers with short range and sneak damage dice', () => {
    const expectedDice = ['1d4', '1d6', '1d10', '2d8', '3d10', '5d10', '8d10'];
    for (let rank = 1; rank <= 7; rank++) {
      const parsed = mustParse(`maneuver:ranged sneak attack ${rank}`);
      expect(parsed.targetRange).toBe('short');
      expect(parsed.clause.kind).toBe('clause_attack');
      if (parsed.clause.kind === 'clause_attack') {
        expect(parsed.clause.options?.extraDamage?.requires).toBe('unaware_or_ally');
        expect(parsed.clause.options?.extraDamage?.dice?.toString()).toBe(expectedDice[rank - 1]);
        expect(parsed.clause.options?.extraDamage?.doubleIfFullyUnaware).toBe(true);
        expect(parsed.clause.options?.extraDamage?.noIfCritImmune).toBe(true);
      }
    }
  });
});

describe('MANEUVER_ATTACK_PATTERNS: areas, lines, surfaces & range penalties', () => {
  it('parses Ground Stomp, Ground Slam, and Mighty Stomp', () => {
    const stomp = mustParse('maneuver:ground stomp');
    expect(stomp.defenses).toEqual(['reflex']);
    expect(stomp.areaSpec).toEqual({
      shape: 'radius',
      size: 'tiny',
      selector: 'enemies',
      from: 'you',
      groundedSameSurface: true,
    });
    expect(stomp.damageFormula?.dice.toString()).toBe('1d10');
    expect(stomp.damageFormula?.powerFactor).toBe(0.5);

    const mighty = mustParse('maneuver:mighty stomp');
    expect(mighty.areaSpec?.groundedSameSurface).toBe(true);
    expect(mighty.postEffects).toEqual([{ effect: 'empowered', duration: 'brief' }]);

    const slamPlus = mustParse('maneuver:ground slam+');
    expect(slamPlus.targetStableSurface).toBe(true);
    expect(slamPlus.areaSpec).toEqual({
      shape: 'cone',
      size: 'med',
      selector: 'supported_by_surface',
      from: 'target_corner',
    });
    if (slamPlus.clause.kind === 'clause_attack') {
      expect(slamPlus.clause.options?.globalMultiplier).toBe(2);
    }
  });

  it('parses Penetrating Shot/+, Lunge, Distant Shot, and adjacent-during-movement area clauses', () => {
    const pen = mustParse('maneuver:penetrating shot');
    expect(pen.areaSpec).toEqual({
      shape: 'line',
      size: 'med',
      widthFt: 5,
      selector: 'everything',
      from: 'you',
    });
    expect(pen.rangePenalties).toEqual([
      { mode: 'weapon_max_and_longshot' },
      { mode: 'adjacent_projectile_penalty', amount: -4 },
    ]);

    const penPlus = mustParse('maneuver:penetrating shot+');
    expect(penPlus.areaSpec?.size).toBe('large');
    if (penPlus.clause.kind === 'clause_attack') {
      expect(penPlus.clause.options?.globalMultiplier).toBe(2);
    }

    const lunge = mustParse('maneuver:lunge');
    expect(lunge.areaSpec).toEqual({
      shape: 'line',
      size: 'small',
      lengthFt: 10,
      widthFt: 5,
      maxTargets: 2,
      selector: 'creature_or_object',
      from: 'you',
    });
    expect(lunge.lineConstraint).toEqual({ directlyAway: true, maxAdjacentSpaces: 1 });

    const distant = mustParse('maneuver:distant shot');
    expect(distant.rangePenalties).toEqual([{ mode: 'reduce_longshot', amount: 4 }]);

    const adjacentMove = mustParse(
      'test:adj_move',
      'Make a melee strike. The strike targets all enemies adjacent to you at any point during your movement.',
    );
    expect(adjacentMove.areaSpec).toEqual({
      shape: 'radius',
      size: 'tiny',
      selector: 'enemies',
      from: 'you',
      adjacentDuringMovement: true,
    });

    const shrapnelCorner = mustParse(
      'test:shrapnel_corner',
      'Make a melee strike against a stable surface and no other targets. Then, make an attack vs. Armor against everything in a 10 ft. wide line from 1 corner of the target space.',
    );
    expect(shrapnelCorner.targetStableSurface).toBe(true);
    expect(shrapnelCorner.surfaceExclusive).toBe(true);
    expect(shrapnelCorner.defenses).toEqual(['armor_defense']);
    expect(shrapnelCorner.areaSpec).toEqual({
      shape: 'line',
      size: 'tiny',
      widthFt: 10,
      selector: 'everything',
      from: 'target_corner',
    });
  });
});

describe('MANEUVER_ATTACK_PATTERNS: exertion conditions & deduplication', () => {
  it('collects only_if_hits on Desperate Smash/+ while keeping cost as single source of truth', () => {
    const smash = mustParse('maneuver:desperate smash');
    expect(smash.cost).toEqual({ kind: 'stamina', amount: 1 });
    expect(smash.exertionConditions).toEqual(['only_if_hits']);

    const smashPlus = mustParse('maneuver:desperate smash+');
    expect(smashPlus.cost).toEqual({ kind: 'stamina', amount: 1 });
    expect(smashPlus.exertionConditions).toEqual(['only_if_hits']);
    expect(smashPlus.extraDamagePowerFactor).toBe(0.5);
    if (smashPlus.clause.kind === 'clause_attack') {
      expect(smashPlus.clause.options?.globalMultiplier).toBe(3);
    }
  });

  it('collects header exertion conditions and deduplicates repeated conditions', () => {
    const vital = mustParse(
      'test:vital_wound',
      'Cost: 1 stamina, unless you have a vital wound. Make a strike.',
    );
    expect(vital.cost).toEqual({
      kind: 'stamina',
      amount: 1,
      exertionCondition: 'unless_vital_wound',
    });
    expect(vital.exertionConditions).toEqual(['unless_vital_wound']);

    const noMove = mustParse(
      'test:no_move',
      "Cost: You can't move for the rest of your turn. Make a strike.",
    );
    expect(noMove.cost).toEqual({ kind: 'no_move_rest_of_turn' });
    expect(noMove.exertionConditions).toEqual(['no_move_rest_of_turn']);

    const dedup = mustParse(
      'test:dedup_only_hits',
      'Cost: 1 stamina, only if the strike hits. Make a strike. This ability only reduces your stamina if the strike hits.', // nolint: mirrors Desperate Smash wording
    );
    expect(dedup.exertionConditions).toEqual(['only_if_hits']);
  });
});

describe('MANEUVER_ATTACK_PATTERNS: parameter invariance & reject cases', () => {
  it('updates structured fields across varying multipliers, dice, accuracies, and ranges', () => {
    for (const [mult, acc] of [
      [4, -1],
      [6, 2],
      [8, -3],
    ] as const) {
      const parsed = mustParse(
        `test:inv_mult_${mult}`,
        `Make a melee strike that deals ${mult} times weapon damage.`,
      );
      if (parsed.clause.kind === 'clause_attack') {
        expect(parsed.clause.options?.weaponMultiplier).toBe(mult);
      }

      const ranged = mustParse(
        `test:inv_ranged_${acc}`,
        `Make a ranged strike with a ${acc >= 0 ? `+${acc}` : acc} accuracy ${acc >= 0 ? 'bonus' : 'penalty'} that deals triple damage.`,
      );
      if (ranged.clause.kind === 'clause_attack') {
        expect(ranged.clause.options?.accuracyModifier).toBe(acc);
        expect(ranged.clause.options?.globalMultiplier).toBe(3);
      }
    }

    for (const range of ['short', 'medium', 'long'] as const) {
      const parsed = mustParse(
        `test:inv_range_${range}`,
        `Make a strike against a creature within ${range} range.`,
      );
      expect(parsed.targetRange).toBe(range);
    }

    for (const [dice, reduce] of [
      ['1d8', 2],
      ['2d6', 6],
    ] as const) {
      const dmg = mustParse(`test:inv_dice_${dice}`, `${dice} damage + half power.`);
      expect(dmg.damageFormula?.dice.toString()).toBe(dice);
      expect(dmg.damageFormula?.powerFactor).toBe(0.5);

      const pen = mustParse(
        `test:inv_reduce_${reduce}`,
        `Make a ranged strike. You reduce your longshot penalty with the strike by ${reduce}, which generally removes the penalty entirely.`,
      );
      expect(pen.rangePenalties).toEqual([{ mode: 'reduce_longshot', amount: reduce }]);
    }
  });

  it('rejects unknown range bands and unrecognized trailing text', () => {
    const badRange = parseActiveAbility(
      'Make a strike against a creature within Cosmic range.',
      'test:bad_range',
    );
    expect(badRange.ok).toBe(false);

    const badMult = parseActiveAbility(
      'Make a strike that deals sextuple weapon damage.',
      'test:bad_mult',
    );
    expect(badMult.ok).toBe(false);
  });
});
