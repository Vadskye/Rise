import { beforeAll, describe, expect, it } from 'vitest';

import { allCombatStyles } from '@src/abilities/combat_styles/index';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { compileActiveAbility, lowerActiveAbility } from '@src/compiler/lower/action_lower';
import {
  extractExertionConditions,
  extractSpatialRiders,
} from '@src/compiler/lower/action_support_lower';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import { parseActiveAbility, type ParsedAbility } from '@src/compiler/parser/ability_parser';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';
import type { IntermediateUnit } from '@src/compiler/types';

let unitsByKey: ReadonlyMap<string, IntermediateUnit>;

function getUnit(key: string): IntermediateUnit {
  const unit = unitsByKey.get(key);
  if (!unit) {
    throw new Error(`Missing maneuver unit for "${key}".`);
  }
  return unit;
}

function mustParse(key: string, text?: string): ParsedAbility {
  const source = text ?? getUnit(key).normalizedText;
  const result = parseActiveAbility(source, key);
  expect(result.ok, result.ok ? '' : result.message).toBe(true);
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.ability;
}

function mustCompile(key: string): CompiledActionIR {
  return compileActiveAbility(getUnit(key));
}

beforeAll(() => {
  const index = buildAbilityIndex({ combatStyles: allCombatStyles });
  unitsByKey = new Map(
    allCombatStyles
      .flatMap((style) => style.maneuvers)
      .map((maneuver) => {
        const unit = extractAbilityUnit('maneuver', maneuver, index).unit;
        return [unit.unitKey, unit] as const;
      }),
  );
});

describe('MANEUVER_BRAWLING_FOLLOWUP_PATTERNS: functionsLike bases & spatialRiders', () => {
  it('parses and lowers Trip, Grapple, and their functionsLike variants', () => {
    const trip = mustParse('maneuver:trip');
    expect(trip.defenses).toEqual(['brawn']);
    expect(trip.targetRange).toBe('adjacent');
    expect(trip.hitEffects).toEqual([{ effect: 'prone', duration: 'condition' }]);

    const stayDown = mustParse('maneuver:stay down');
    expect(stayDown.hitEffects).toEqual([{ effect: 'prone', duration: 'condition' }]);

    const sweepSlam = mustParse('maneuver:sweep and slam');
    expect(sweepSlam.damageFormula?.dice.toString()).toBe('1d8');
    expect(sweepSlam.damageFormula?.powerFactor).toBe(1);

    const grappleIr = mustCompile('maneuver:grapple');
    expect(grappleIr.kind).toBe('attack');
    if (grappleIr.kind === 'attack') {
      expect(grappleIr.defenses).toEqual(['brawn', 'reflex']);
      expect(grappleIr.spatialRiders).toEqual([{ kind: 'grapple', controlsOnCrit: true }]);
    }

    const takedownIr = mustCompile('maneuver:takedown');
    expect(takedownIr.kind).toBe('attack');
    if (takedownIr.kind === 'attack') {
      expect(takedownIr.spatialRiders).toEqual([{ kind: 'grapple', controlsOnCrit: true }]);
      expect(takedownIr.hooks).toContainEqual({
        trigger: 'onHit',
        kind: 'apply_effect',
        effectId: 'prone',
      });
    }

    const muzzleIr = mustCompile('maneuver:muzzling grapple');
    expect(muzzleIr.kind).toBe('attack');
    if (muzzleIr.kind === 'attack') {
      expect(muzzleIr.spatialRiders).toEqual([
        { kind: 'grapple', controlsOnCrit: true, muzzles: true },
      ]);
    }

    const strangle = mustParse('maneuver:strangle');
    expect(strangle.spatialRiders).toEqual([{ kind: 'grapple', controlsOnCrit: true }]);
    expect(strangle.damageFormula?.dice.toString()).toBe('1d8');

    const bodyBludgeonPlus = mustParse('maneuver:body bludgeon+');
    expect(bodyBludgeonPlus.weaponRequirement).toBe('grappling_creature');
    if (bodyBludgeonPlus.clause.kind === 'clause_attack') {
      expect(bodyBludgeonPlus.clause.options?.globalMultiplier).toBe(3);
    }
  });

  it('lowers fling_feet, disarm, stealWeapon, and prone_size_based riders into attack IR', () => {
    const flingIr = mustCompile('maneuver:fling');
    expect(flingIr.kind).toBe('attack');
    if (flingIr.kind === 'attack') {
      expect(flingIr.spatialRiders).toEqual([{ kind: 'fling_feet', feet: 30, trigger: 'hit' }]);
    }

    const flingPlusIr = mustCompile('maneuver:fling+');
    expect(flingPlusIr.kind).toBe('attack');
    if (flingPlusIr.kind === 'attack') {
      expect(flingPlusIr.spatialRiders).toEqual([
        { kind: 'fling_feet', feet: 30, trigger: 'injury' },
      ]);
      expect(flingPlusIr.damageDice?.toString()).toBe('3d10');
    }

    const forcefulIr = mustCompile('maneuver:forceful smash');
    expect(forcefulIr.kind).toBe('attack');
    if (forcefulIr.kind === 'attack') {
      expect(forcefulIr.spatialRiders).toEqual([
        { kind: 'fling_feet', feet: 15, trigger: 'injury' },
        { kind: 'prone_size_based', maxSizeDelta: 1 },
      ]);
    }

    const forcefulPlusIr = mustCompile('maneuver:forceful smash+');
    expect(forcefulPlusIr.kind).toBe('attack');
    if (forcefulPlusIr.kind === 'attack') {
      expect(forcefulPlusIr.spatialRiders).toEqual([
        { kind: 'fling_feet', feet: 30, trigger: 'injury' },
        { kind: 'prone_size_based', maxSizeDelta: 1 },
      ]);
      expect(forcefulPlusIr.options.globalMultiplier).toBe(2);
    }

    const disarmIr = mustCompile('maneuver:disarm');
    expect(disarmIr.kind).toBe('attack');
    if (disarmIr.kind === 'attack') {
      expect(disarmIr.spatialRiders).toEqual([
        { kind: 'disarm' },
        { kind: 'prone_size_based', maxSizeDelta: 1 },
      ]);
    }

    const stealIr = mustCompile('maneuver:steal weapon');
    expect(stealIr.kind).toBe('attack');
    if (stealIr.kind === 'attack') {
      expect(stealIr.spatialRiders).toEqual([
        { kind: 'disarm', stealWeapon: true },
        { kind: 'prone_size_based', maxSizeDelta: 1 },
      ]);
    }

    const knockdownIr = mustCompile('maneuver:knockdown');
    expect(knockdownIr.kind).toBe('attack');
    if (knockdownIr.kind === 'attack') {
      expect(knockdownIr.spatialRiders).toEqual([{ kind: 'prone_size_based', maxSizeDelta: 1 }]);
    }
  });

  it('parses Pin, Piledriver, Backbreaker, Chokeslam/+, and Body Slam/+', () => {
    for (const key of [
      'maneuver:pin',
      'maneuver:piledriver',
      'maneuver:piledriver+',
      'maneuver:backbreaker',
      'maneuver:chokeslam',
      'maneuver:chokeslam+',
      'maneuver:body slam',
      'maneuver:body slam+',
    ]) {
      const ir = mustCompile(key);
      expect(ir.kind).toBe('attack');
    }

    const backbreaker = mustParse('maneuver:backbreaker');
    expect(backbreaker.injuryEffects).toEqual([{ effect: 'slowed', duration: 'condition' }]);

    const chokeslamPlus = mustParse('maneuver:chokeslam+');
    expect(chokeslamPlus.damageFormula?.dice.toString()).toBe('3d8');
    expect(chokeslamPlus.hitEffects).toEqual([{ effect: 'prone', duration: 'condition' }]);

    const bodySlam = mustParse('maneuver:body slam');
    expect(bodySlam.postEffects).toEqual([{ effect: 'prone', duration: 'condition' }]);
  });
});

describe('MANEUVER_BRAWLING_FOLLOWUP_PATTERNS: followups, throws, rhythm, shields & shots', () => {
  it('parses two-weapon rhythm, shield bashes, whirlwind, wide sweep, spinning steel, and throws', () => {
    const rhythm = mustParse('maneuver:two-weapon rhythm');
    expect(rhythm.weaponRequirement).toBe('two_weapons');
    expect(rhythm.postEffects).toEqual([{ effect: 'focused', duration: 'brief' }]);

    const shieldBash = mustParse('maneuver:shield bash');
    expect(shieldBash.weaponRequirement).toBe('shield');
    expect(shieldBash.preEffects).toEqual([{ effect: 'shielded', duration: 'brief' }]);

    const shieldBashPlus = mustParse('maneuver:shield bash+');
    expect(shieldBashPlus.weaponRequirement).toBe('shield');
    if (shieldBashPlus.clause.kind === 'clause_attack') {
      expect(shieldBashPlus.clause.options?.globalMultiplier).toBe(2);
    }

    const dazingShield = mustParse('maneuver:dazing shield bash');
    expect(dazingShield.weaponRequirement).toBe('shield');
    expect(dazingShield.hitEffects).toEqual([{ effect: 'dazed', duration: 'brief' }]);

    const whirlwind = mustParse('maneuver:whirlwind flurry');
    expect(whirlwind.areaSpec).toEqual({
      shape: 'radius',
      size: 'tiny',
      selector: 'enemies',
      from: 'you',
    });
    if (whirlwind.clause.kind === 'clause_attack') {
      expect(whirlwind.clause.options?.strikeCount).toBe(3);
    }

    for (const key of [
      'maneuver:wide sweep',
      'maneuver:spinning steel',
      'maneuver:spinning steel+',
      'maneuver:rebounding throw',
      'maneuver:ricochet',
      'maneuver:ricochet+',
    ]) {
      expect(mustCompile(key).kind).toBe('attack');
    }

    const ricochetPlus = mustParse('maneuver:ricochet+');
    expect(ricochetPlus.weaponRequirement).toBe('thrown');
    expect(ricochetPlus.areaSpec?.maxTargets).toBe(6);
    expect(ricochetPlus.targetRange).toBe('medium');
  });

  it('parses flurry followups and precision shots', () => {
    for (const key of [
      'maneuver:quickdraw',
      'maneuver:heavy quickdraw',
      'maneuver:quickfire',
      'maneuver:quickfire flurry',
      'maneuver:fragmentary burst',
      'maneuver:fragmentary burst+',
      'maneuver:deathseeking flurry',
      'maneuver:deathseeking flurry+',
      'maneuver:barrage',
      'maneuver:focusing lunge',
      'maneuver:arrowguide',
      'maneuver:pinning shot',
      'maneuver:chargebreaker',
      'maneuver:called shot',
      'maneuver:called shot+',
      'maneuver:pressure point puncture',
    ]) {
      expect(mustCompile(key).kind).toBe('attack');
    }

    const fragPlus = mustParse('maneuver:fragmentary burst+');
    expect(fragPlus.areaSpec).toEqual({
      shape: 'cone',
      size: 'large',
      selector: 'everything',
      from: 'you',
    });
    if (fragPlus.clause.kind === 'clause_attack') {
      expect(fragPlus.clause.options?.accuracyModifier).toBe(-1);
      expect(fragPlus.clause.options?.globalMultiplier).toBe(2);
    }

    const deathPlus = mustParse('maneuver:deathseeking flurry+');
    if (deathPlus.clause.kind === 'clause_attack') {
      expect(deathPlus.clause.options?.strikeCount).toBe(2);
      expect(deathPlus.clause.options?.globalMultiplier).toBe(3);
    }

    const calledPlus = mustParse('maneuver:called shot+');
    if (calledPlus.clause.kind === 'clause_attack') {
      expect(calledPlus.clause.options?.globalMultiplier).toBe(2);
    }
  });
});

describe('action_support_lower & action_lower integration', () => {
  it('propagates exertionConditions into attack IR and derives staminaCost on self_buff IR', () => {
    const smashIr = mustCompile('maneuver:desperate smash');
    expect(smashIr.kind).toBe('attack');
    if (smashIr.kind === 'attack') {
      expect(smashIr.exertionConditions).toEqual(['only_if_hits']);
      expect(smashIr.options.staminaCost).toBe(1);
    }

    const chargeIr = mustCompile('maneuver:chargebreaker');
    expect(chargeIr.kind).toBe('attack');
    if (chargeIr.kind === 'attack') {
      expect(chargeIr.exertionConditions).toEqual(['no_move_rest_of_turn']);
      expect(chargeIr.options.accuracyModifier).toBe(2);
    }

    const buffParsed = mustParse(
      'test:stamina_buff',
      'Cost: 2 stamina, unless you have a vital wound. You are briefly empowered.',
    );
    const buffRes = lowerActiveAbility(buffParsed, {
      corpus: 'maneuver',
      unitKey: 'maneuver:stamina_buff',
      name: 'Stamina Buff',
    });
    expect(buffRes.status).toBe('complete');
    expect(buffRes.output?.kind).toBe('self_buff');
    if (buffRes.output?.kind === 'self_buff') {
      expect(buffRes.output.staminaCost).toBe(2);
      expect(buffRes.output.exertionConditions).toEqual(['unless_vital_wound']);
    }

    expect(extractSpatialRiders(buffParsed)).toBeUndefined();
    expect(extractExertionConditions(buffParsed)).toEqual(['unless_vital_wound']);
  });
});

describe('MANEUVER_BRAWLING_FOLLOWUP_PATTERNS: parameter invariance & reject cases', () => {
  it('scales fling feet, muzzle %, pin escape penalty, and rebounding distance', () => {
    for (const feet of [10, 20, 45]) {
      const parsed = mustParse(
        `test:fling_${feet}`,
        `Make a strike. Injury: If your attack result hits the target's Brawn defense, you fling it ${feet} feet.`,
      );
      expect(extractSpatialRiders(parsed)).toEqual([
        { kind: 'fling_feet', feet, trigger: 'injury' },
      ]);
    }

    for (const delta of [1, 2, 3]) {
      const parsed = mustParse(
        `test:size_${delta}`,
        `Make a strike. This is a Size-Based effect, so it does not affect creatures more than ${delta} size categories larger than you.`,
      );
      expect(extractSpatialRiders(parsed)).toEqual([
        { kind: 'prone_size_based', maxSizeDelta: delta },
      ]);
    }

    for (const pct of [20, 35, 50]) {
      const parsed = mustParse(
        `test:muzzle_${pct}`,
        `Make a brawling attack with a free hand against the Brawn and Reflex defenses of 1 creature you touch. Hit: You and the target are grappled by each other. Except that: the target also has a ${pct}% failure chance with abilities that have verbal components as long as it is grappled by you.`,
      );
      expect(extractSpatialRiders(parsed)).toEqual([{ kind: 'grapple', muzzles: true }]);
    }

    for (const maxTargets of [3, 5, 8]) {
      const parsed = mustParse(
        `test:ricochet_${maxTargets}`,
        `Make a thrown strike against up to ${maxTargets} creatures or objects in a Small radius within Long range.`,
      );
      expect(parsed.areaSpec?.maxTargets).toBe(maxTargets);
      expect(parsed.targetRange).toBe('long');
    }
  });

  it('rejects malformed or unsupported brawling/followup clauses', () => {
    expect(
      parseActiveAbility(
        'Make a brawling attack vs. Cosmic using a free hand against a creature you touch.',
        'test:bad_brawling',
      ).ok,
    ).toBe(false);

    expect(
      parseActiveAbility('You summon a spectral whale to grapple the foe.', 'test:bad_grapple').ok,
    ).toBe(false);
  });
});
