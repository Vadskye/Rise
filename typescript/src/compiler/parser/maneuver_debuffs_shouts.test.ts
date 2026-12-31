import { describe, expect, it } from 'vitest';

import { allCombatStyles } from '@src/abilities/combat_styles';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { compileActiveAbility } from '@src/compiler/lower/action_lower';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';

function findManeuverUnit(styleName: string, maneuverName: string) {
  const index = buildAbilityIndex({ combatStyles: allCombatStyles });
  const style = allCombatStyles.find((s) => s.name === styleName);
  const maneuver = style?.maneuvers.find((m) => m.name === maneuverName);
  if (!maneuver) {
    throw new Error(`Missing maneuver "${maneuverName}" in style "${styleName}".`);
  }
  const { unit } = extractAbilityUnit('maneuver', maneuver, index);
  if (!unit) {
    throw new Error(`Could not extract unit for "${maneuverName}".`);
  }
  return unit;
}

describe('maneuver_debuffs_shouts patterns', () => {
  it('compiles Rapid Quaff strictly complete with drink_potion_free_hand rider', () => {
    const unit = findManeuverUnit('Flurry of Blows', 'Rapid Quaff');
    const compiled = compileActiveAbility(unit);

    expect(compiled.kind).toBe('attack');
    if (compiled.kind !== 'attack') {
      return;
    }
    expect(compiled.options.isStrike).toBe(true);
    expect(compiled.spatialRiders).toEqual([{ kind: 'drink_potion_free_hand' }]);
  });

  it('tolerates the "with that deals" typo in Brute Force: Mighty Muscle Burst', () => {
    const unit = findManeuverUnit('Brute Force', 'Mighty Muscle Burst');
    const compiled = compileActiveAbility(unit);

    expect(compiled.kind).toBe('attack');
    if (compiled.kind !== 'attack') {
      return;
    }
    expect(compiled.options.isStrike).toBe(true);
    expect(compiled.options.globalMultiplier).toBe(2);
    expect(compiled.preSelfEffects).toContain('empowered');
    expect(compiled.postSelfEffects).toContain('maximized');
  });

  it('parses and compiles representative debuff, followup, generator, DoT, and shout maneuvers', () => {
    const cases: readonly (readonly [string, string, 'attack' | 'self_buff'])[] = [
      ['Dirty Fighting', 'Feint', 'attack'],
      ['Dirty Fighting', 'Fake Out+', 'attack'],
      ['Dirty Fighting', 'Crush the Fallen+', 'attack'],
      ['Dirty Fighting', 'Injection', 'attack'],
      ['Dirty Fighting', 'Injection+', 'attack'],
      ['Dirty Fighting', 'Alchemical Admixture', 'attack'],
      ['Ebb and Flow', 'Redeeming Followup', 'attack'],
      ['Ebb and Flow', 'Victorious Followup+', 'attack'],
      ['Ebb and Flow', 'Begin the Hunt+', 'attack'],
      ['Ebb and Flow', 'Guardbreaker', 'attack'],
      ['Ebb and Flow', 'Guardbreaker+', 'attack'],
      ['Ebb and Flow', 'Aftershock+', 'attack'],
      ['Ebb and Flow', 'Full-Body Thrust', 'attack'],
      ['Ebb and Flow', 'Full-Body Thrust+', 'attack'],
      ['Flurry of Blows', 'Building Storm', 'self_buff'],
      ['Flurry of Blows', 'Building Storm+', 'self_buff'],
      ['Flurry of Blows', 'Cascading Crush', 'attack'],
      ['Flurry of Blows', 'Avalanche of Blows', 'attack'],
      ['Herald of War', 'Erupting Bonedrum', 'attack'],
      ['Rip and Tear', 'Rend the Hide', 'attack'],
      ['Rip and Tear', 'Two-Weapon Rend+', 'attack'],
      ['Rip and Tear', 'Flintspark', 'attack'],
      ['Rip and Tear', 'Flintspark+', 'attack'],
      ['Rip and Tear', 'Desperate Bloodwhirl+', 'attack'],
      ['Rip and Tear', 'Bloodletter+', 'attack'],
      ['Rip and Tear', 'Slash and Return', 'attack'],
      ['Rip and Tear', 'Tear Exposed Flesh+', 'attack'],
    ];

    for (const [styleName, maneuverName, expectedKind] of cases) {
      const unit = findManeuverUnit(styleName, maneuverName);
      const compiled = compileActiveAbility(unit);
      expect(compiled.kind, `${styleName}: ${maneuverName}`).toBe(expectedKind);
    }
  });

  it('lowers Rip and Tear DoT maneuvers to typed bleed/burn hooks', () => {
    const flintspark = compileActiveAbility(findManeuverUnit('Rip and Tear', 'Flintspark+'));
    expect(flintspark.kind).toBe('attack');
    if (flintspark.kind === 'attack') {
      expect(flintspark.hooks).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            trigger: 'onHit',
            kind: 'dot',
            effectId: 'burn',
            powerMultiplier: 1,
          }),
        ]),
      );
    }

    const bloodwhirl = compileActiveAbility(
      findManeuverUnit('Rip and Tear', 'Desperate Bloodwhirl+'),
    );
    expect(bloodwhirl.kind).toBe('attack');
    if (bloodwhirl.kind === 'attack') {
      expect(bloodwhirl.hooks).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            trigger: 'onHit',
            kind: 'dot',
            effectId: 'bleed',
            powerMultiplier: 1,
          }),
        ]),
      );
    }
  });

  it('deduplicates repeated drink_potion_free_hand riders when parsing', () => {
    const parsed = parseActiveAbility(
      'Make a strike. In addition, you can drink a potion. In addition, you can drink a potion.',
      'test:double_quaff',
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.ability.spatialRiders).toEqual([{ kind: 'drink_potion_free_hand' }]);
    }
  });

  it('maintains parameter invariance across defenses, bonuses, and multipliers', () => {
    for (const def of ['armor', 'brawn', 'fortitude', 'reflex', 'mental'] as const) {
      const parsed = parseActiveAbility(
        `Make an attack vs. ${def} against a creature adjacent to you.`,
        `test:feint:${def}`,
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.targetRange).toBe('adjacent');
        expect(parsed.ability.defenses).toHaveLength(1);
      }
    }

    for (const bonus of [1, 2, 4] as const) {
      const parsed = parseActiveAbility(
        `Make a strike. Hit: You gain a +${bonus} accuracy bonus with contact-based and injury-based poisons delivered with the strike.`,
        `test:injection:${bonus}`,
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.clause.kind).toBe('clause_attack');
      }
    }

    for (const mult of ['double', 'triple'] as const) {
      const parsed = parseActiveAbility(
        `Choose an ally, then make a melee strike that deals ${mult} damage.`,
        `test:guardbreaker:${mult}`,
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok && parsed.ability.clause.kind === 'clause_attack') {
        expect(parsed.ability.clause.options?.globalMultiplier).toBe(mult === 'double' ? 2 : 3);
      }
    }
  });

  it('rejects malformed poison/rumble clauses cleanly', () => {
    const badInjection = parseActiveAbility(
      'Make a strike. Hit: You gain a +3 accuracy bonus with banana peels delivered with the strike.',
      'test:bad_injection',
    );
    expect(badInjection.ok).toBe(false);

    const badDefense = parseActiveAbility(
      'Make an attack vs. charisma against a creature adjacent to you.',
      'test:bad_def',
    );
    expect(badDefense.ok).toBe(false);
  });

  it('preserves extra damage, conditional multipliers, and power-per-die on the 10 fixed maneuvers', () => {
    const cases: Array<readonly [string, string, (opts: Record<string, unknown>) => void]> = [
      [
        'Dirty Fighting',
        'Fake Out+',
        (opts) => {
          expect(opts.globalMultiplier).toBe(2);
          expect(opts.conditionalExtra).toMatchObject({
            defense: 'reflex',
            extraDamagePowerPerDie: { dieSize: 6, powerDivisor: 2 },
            missAccuracyPenalty: -2,
          });
        },
      ],
      [
        'Dirty Fighting',
        'Crush the Fallen+',
        (opts) => {
          expect(opts.conditionalMultiplier).toEqual({ requires: 'prone', multiplier: 3 });
        },
      ],
      [
        'Ebb and Flow',
        'Victorious Followup',
        (opts) => {
          expect(opts.accuracyModifier).toBe(-2);
          expect(opts.extraDamage).toEqual({ requires: 'hit_last_turn', powerFactor: 1 });
        },
      ],
      [
        'Ebb and Flow',
        'Victorious Followup+',
        (opts) => {
          expect(opts.accuracyModifier).toBe(-2);
          expect(opts.weaponMultiplier).toBe(4);
          expect(opts.extraDamage).toMatchObject({
            requires: 'hit_last_turn',
            powerPerDie: { dieSize: 6, powerDivisor: 2 },
          });
          expect(String((opts.extraDamage as { dice?: { toString(): string } }).dice)).toBe('3d6');
        },
      ],
      [
        'Ebb and Flow',
        'Back Into the Fray',
        (opts) => {
          expect(opts.conditionalMultiplier).toEqual({
            requires: 'no_attack_and_healed_last_turn',
            multiplier: 2,
          });
        },
      ],
      [
        'Ebb and Flow',
        'Full-Body Thrust',
        (opts) => {
          expect(opts.extraDamage).toMatchObject({ powerFactor: 0.5 });
          expect(String((opts.extraDamage as { dice?: { toString(): string } }).dice)).toBe('1d4');
        },
      ],
      [
        'Ebb and Flow',
        'Full-Body Thrust+',
        (opts) => {
          expect(opts.extraDamage).toMatchObject({
            powerPerDie: { dieSize: 8, powerDivisor: 2 },
          });
          expect(String((opts.extraDamage as { dice?: { toString(): string } }).dice)).toBe('3d8');
        },
      ],
      [
        'Mobile Hunter',
        'Momentous Impact',
        (opts) => {
          expect(opts.extraDamage).toEqual({ requires: 'moved_straight_20ft', powerFactor: 0.5 });
        },
      ],
      [
        'Rip and Tear',
        'Tear Exposed Flesh',
        (opts) => {
          expect(opts.accuracyModifier).toBe(-1);
          expect(opts.conditionalMultiplier).toEqual({ requires: 'injured', multiplier: 2 });
        },
      ],
      [
        'Rip and Tear',
        'Tear Exposed Flesh+',
        (opts) => {
          expect(opts.extraDamage).toEqual({ powerFactor: 0.5 });
          expect(opts.conditionalMultiplier).toEqual({ requires: 'injured', multiplier: 3 });
        },
      ],
    ];

    for (const [styleName, maneuverName, check] of cases) {
      const unit = findManeuverUnit(styleName, maneuverName);
      const compiled = compileActiveAbility(unit);
      expect(compiled.kind).toBe('attack');
      if (compiled.kind === 'attack') {
        check(compiled.options as Record<string, unknown>);
      }
    }
  });
});
