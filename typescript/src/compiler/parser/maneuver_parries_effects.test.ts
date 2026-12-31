import { beforeAll, describe, expect, it } from 'vitest';

import { allCombatStyles } from '@src/abilities/combat_styles';
import {
  BLEEDING_HALF,
  BRIEF_COOLDOWN,
  BRIEF_PRONE,
  CRIT_BECOMES_CONDITION,
  INJURY_CRIT,
  MINOR_STAMINA,
  MULTIHIT_CRIT,
} from '@src/abilities/constants';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { compileActiveAbility } from '@src/compiler/lower/action_lower';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';
import type { IntermediateUnit } from '@src/compiler/types';

let unitByKey: ReadonlyMap<string, IntermediateUnit>;

function getUnit(key: string): IntermediateUnit {
  const unit = unitByKey.get(key);
  if (!unit) {
    throw new Error(`Missing maneuver unit "${key}".`);
  }
  return unit;
}

function mustCompile(key: string): CompiledActionIR {
  return compileActiveAbility(getUnit(key));
}

beforeAll(() => {
  const index = buildAbilityIndex({ combatStyles: allCombatStyles });
  const map = new Map<string, IntermediateUnit>();
  for (const style of allCombatStyles) {
    for (const maneuver of style.maneuvers) {
      const { unit } = extractAbilityUnit('maneuver', maneuver, index);
      map.set(unit.unitKey, unit);
    }
  }
  unitByKey = map;
});

describe('maneuver_parries_effects: retaliate & parry stances', () => {
  it('compiles Counterstrike, Counter Sweep, and Counter Flurry as non-magical onAttacked retaliate hooks', () => {
    for (const key of [
      'maneuver:counterstrike',
      'maneuver:counter sweep',
      'maneuver:counter flurry',
    ]) {
      const ir = mustCompile(key);
      expect(ir.kind).toBe('self_buff');
      if (ir.kind === 'self_buff') {
        expect(ir.hooks).toEqual([{ trigger: 'onAttacked', kind: 'retaliate', isMagical: false }]);
      }
    }
  });

  it('compiles Parry as a sustained self_buff with braced and shielded', () => {
    const ir = mustCompile('maneuver:parry');
    expect(ir.kind).toBe('self_buff');
    if (ir.kind === 'self_buff') {
      expect(ir.durationType).toBe('sustain_standard');
      expect(ir.effects).toEqual([
        { effectId: 'braced', duration: 'sustained' },
        { effectId: 'shielded', duration: 'sustained' },
      ]);
    }
  });

  it('compiles Flamboyant Parry with non-magical onMissAgainstSelf retaliate hook', () => {
    const ir = mustCompile('maneuver:flamboyant parry');
    expect(ir.kind).toBe('self_buff');
    if (ir.kind === 'self_buff') {
      expect(ir.effects.map((e) => e.effectId)).toEqual(['braced', 'shielded']);
      expect(ir.hooks).toEqual([
        { trigger: 'onMissAgainstSelf', kind: 'retaliate', isMagical: false },
      ]);
    }
  });

  it('compiles Redirecting Parry and Reflective Parry with redirect_attack spatial riders', () => {
    const redirecting = mustCompile('maneuver:redirecting parry');
    expect(redirecting.kind).toBe('self_buff');
    if (redirecting.kind === 'self_buff') {
      expect(redirecting.spatialRiders).toEqual([
        { kind: 'redirect_attack', scope: 'melee_strike' },
      ]);
      expect(redirecting.hooks).toEqual([
        { trigger: 'onMissAgainstSelf', kind: 'retaliate', isMagical: false },
      ]);
    }

    const reflective = mustCompile('maneuver:reflective parry');
    expect(reflective.kind).toBe('self_buff');
    if (reflective.kind === 'self_buff') {
      expect(reflective.spatialRiders).toEqual([
        { kind: 'redirect_attack', scope: 'targeted_attack' },
      ]);
      expect(reflective.hooks).toEqual([
        { trigger: 'onMissAgainstSelf', kind: 'retaliate', isMagical: false },
      ]);
    }
  });
});

describe('maneuver_parries_effects: boilerplate constants & effect macros', () => {
  it('recognizes normalized boilerplate constants', () => {
    const cases: readonly (readonly [string, string])[] = [
      [CRIT_BECOMES_CONDITION, 'CRIT_BECOMES_CONDITION'],
      [BRIEF_PRONE, 'BRIEF_PRONE'],
      [BRIEF_COOLDOWN, 'BRIEF_COOLDOWN'],
      [MINOR_STAMINA, 'MINOR_STAMINA'],
      [MULTIHIT_CRIT, 'MULTIHIT_CRIT'],
      [BLEEDING_HALF, 'BLEEDING_HALF'],
    ];
    for (const [raw, expectedKey] of cases) {
      const text = normalizeUnitText(`Make a strike. Critical hit: ${raw}`);
      const parsed = parseActiveAbility(text, `test:${expectedKey}`);
      expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.boilerplateConstants).toContain(expectedKey);
      }
    }

    const injuryText = normalizeUnitText(`Make a strike. Critical hit: ${INJURY_CRIT}`);
    const injuryParsed = parseActiveAbility(injuryText, 'test:INJURY_CRIT');
    expect(injuryParsed.ok, injuryParsed.ok ? '' : injuryParsed.message).toBe(true);
  });

  it('compiles effect-macro maneuvers including secondary checks and typos', () => {
    for (const key of [
      'maneuver:i am your opponent',
      'maneuver:i am your opponent+',
      'maneuver:ostentatious flex',
      'maneuver:heavy hitter',
      'maneuver:brain scrambler',
      'maneuver:painful brow gash',
      'maneuver:blinding flurry',
      'maneuver:faster than sight',
      'maneuver:deafening shout',
      'maneuver:deafening shout+',
    ]) {
      const ir = mustCompile(key);
      expect(ir.kind).toBe('attack');
    }
  });

  it('is parameter-invariant across defenses, effect macros, and modifiers', () => {
    for (const def of ['fortitude', 'reflex', 'mental'] as const) {
      for (const eff of ['goaded', 'deafened', 'blinded'] as const) {
        const text = normalizeUnitText(
          `Make an attack vs. ${def} against all enemies adjacent to you. Hit: The target is briefly ${eff} by you.`,
        );
        const parsed = parseActiveAbility(text, `test:${def}:${eff}`);
        expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
        if (parsed.ok) {
          expect(parsed.ability.defenses).toEqual([def]);
          expect(parsed.ability.hitEffects).toEqual([{ effect: eff, duration: 'brief' }]);
        }
      }
    }

    for (const bonus of [2, 4]) {
      const text = normalizeUnitText(
        `Choose a creature you can see. Until your next turn, if that creature tries to attack you, you immediately make a melee strike with a +${bonus} accuracy bonus against them as a reactive attack if possible.`,
      );
      const parsed = parseActiveAbility(text, `test:counter:${bonus}`);
      expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.retaliateSpecs).toEqual([
          { trigger: 'onAttacked', isMagical: false },
        ]);
      }
    }
  });

  it('fails closed on unknown effect ids and malformed retaliate clauses', () => {
    const badEffect = parseActiveAbility(
      normalizeUnitText('Make a strike. Hit: The target is briefly sparkleplumed by you.'),
      'test:bad_effect',
    );
    expect(badEffect.ok).toBe(false);
    if (!badEffect.ok) {
      expect(badEffect.reasonCode).toBe('UNPARSED_CLAUSE');
    }

    const badRetaliate = parseActiveAbility(
      normalizeUnitText(
        'Until your next turn, whenever that creature sneezes at you, you make a backflip strike.',
      ),
      'test:bad_retaliate',
    );
    expect(badRetaliate.ok).toBe(false);
    if (!badRetaliate.ok) {
      expect(badRetaliate.reasonCode).toBe('UNPARSED_CLAUSE');
    }
  });
});
