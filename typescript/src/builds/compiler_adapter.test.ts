import { describe, expect, it } from 'vitest';
import type { AttackActionSpec, CombatantSnapshot, WeaponSnapshot } from '@src/combat/combat_types';
import { rebindUnboundStrikeActions } from '@src/combat/weapon_selection';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import { DicePool } from '@src/core_mechanics/dice_pool';
import {
  expandActionIrVariants,
  mergeCompiledActions,
  translateActionIr,
  type TranslateActionContext,
} from './compiler_adapter';

const DEFAULT_CTX: TranslateActionContext = {
  magicalPower: 4,
  mundanePower: 6,
  defaultRank: 2,
};

function makeAttackIr(
  overrides: Partial<Extract<CompiledActionIR, { kind: 'attack' }>> = {},
): Extract<CompiledActionIR, { kind: 'attack' }> {
  return {
    kind: 'attack',
    unitKey: 'maneuver:test_attack',
    name: 'Test Attack',
    sourceKind: 'maneuver',
    rank: 2,
    isMagical: false,
    defenses: ['armor_defense'],
    powerMultiplier: 1,
    usageTime: 'standard',
    options: { isStrike: true },
    hooks: [],
    ...overrides,
  };
}

function makeAttackSpec(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
    name: 'Test Attack',
    usageTime: 'standard',
    cooldown: 0,
    staminaCost: 0,
    isMagical: false,
    tags: [],
    rank: 2,
    hooks: [],
    sourceKind: 'maneuver',
    isBrawling: false,
    isStrike: true,
    isRanged: false,
    isProjectile: false,
    defenses: ['armor_defense'],
    areaRank: null,
    weaponAccuracy: 0,
    scalingAccuracyBonus: 0,
    accuracyModifier: 0,
    critAccuracyBonus: 0,
    damageDice: DicePool.xdy(1, 10),
    weaponMultiplier: 1,
    globalMultiplier: 1,
    powerMultiplier: 1,
    extraDamageDice: DicePool.empty(),
    extraDamageFlat: 0,
    isIndirectDamage: false,
    isSubdual: false,
    halfOnMiss: false,
    impactMissThreshold: 0,
    sweepingCount: 0,
    debuffsToApply: [],
    ...overrides,
  };
}

function makeWeapon(overrides: Partial<WeaponSnapshot> & { name: string }): WeaponSnapshot {
  return {
    accuracy: 0,
    damageDice: DicePool.xdy(1, 10),
    powerMultiplier: 1,
    rawTags: [],
    isHeavy: true,
    isLight: false,
    isImpact: false,
    isKeen: false,
    isRanged: false,
    isProjectile: false,
    isThrown: false,
    isNatural: false,
    sweepingCount: 0,
    enhancementBonus: 0,
    critAccuracyBonus: 0,
    ...overrides,
  };
}

function makeSnapshot(
  weapons: readonly WeaponSnapshot[],
  actions: readonly AttackActionSpec[],
): CombatantSnapshot {
  return {
    id: 'test-1',
    name: 'Tester',
    teamName: 'Party',
    isMonster: false,
    elite: false,
    level: 5,
    rank: 2,
    size: 'medium',
    dexterity: 2,
    hasShield: false,
    maxHp: 40,
    injuryPoint: 20,
    maxStamina: 6,
    maxAttunementPoints: 2,
    baseAccuracy: 6,
    brawlingAccuracy: 5,
    strikeAccuracyBonus: 0,
    mundanePower: 6,
    magicalPower: 4,
    defenses: {
      armor_defense: 14,
      brawn: 12,
      fortitude: 12,
      reflex: 12,
      mental: 11,
    },
    weaponDiceIncrement: 0,
    vitalRollsBonus: 0,
    speed: 30,
    tagDefenses: {
      immune: new Set(),
      resistant: new Set(),
      vulnerable: new Set(),
    },
    weapons,
    actions,
    hooks: [],
    targetPreference: 'Random',
    simHints: {},
  };
}

describe('compiler_adapter', () => {
  it('translateActionIr returns a single CombatActionSpec and maps Step 1 attack fields', () => {
    const ir = makeAttackIr({
      name: 'Executioner Blow',
      options: {
        isStrike: true,
        cannotExplode: true,
        extraDamage: {
          requires: 'always',
          dice: DicePool.xdy(2, 6),
          powerFactor: 0.5,
          powerPerDie: { dieSize: 6, powerDivisor: 3 },
        },
        conditionalMultiplier: { requires: 'injured', multiplier: 2 },
      },
    });

    const spec = translateActionIr(ir, DEFAULT_CTX) as AttackActionSpec;
    expect(spec.kind).toBe('attack');
    expect(spec.cannotExplode).toBe(true);
    expect(spec.extraDamageDice.toString()).toBe('2d6');
    expect(spec.extraDamagePowerFactor).toBe(0.5);
    expect(spec.extraDamagePowerPerDie).toEqual({ dieSize: 6, powerDivisor: 3 });
    expect(spec.conditionalMultiplier).toEqual({ requires: 'injured', multiplier: 2 });
    expect('extraDamageRequires' in spec).toBe(false);
  });

  it('omits extraDamageRequires when requires is undefined or always, and preserves prone', () => {
    const alwaysSpec = translateActionIr(
      makeAttackIr({
        options: {
          isStrike: true,
          extraDamage: { requires: 'always', dice: DicePool.xdy(1, 6) },
        },
      }),
      DEFAULT_CTX,
    ) as AttackActionSpec;
    expect('extraDamageRequires' in alwaysSpec).toBe(false);

    const undefSpec = translateActionIr(
      makeAttackIr({
        options: {
          isStrike: true,
          extraDamage: { dice: DicePool.xdy(1, 6) },
        },
      }),
      DEFAULT_CTX,
    ) as AttackActionSpec;
    expect('extraDamageRequires' in undefSpec).toBe(false);

    const proneSpec = translateActionIr(
      makeAttackIr({
        options: {
          isStrike: true,
          extraDamage: { requires: 'prone', dice: DicePool.xdy(1, 6) },
        },
      }),
      DEFAULT_CTX,
    ) as AttackActionSpec;
    expect(proneSpec.extraDamageRequires).toBe('prone');
  });

  it('expandActionIrVariants returns single spec when no variantChoices exist', () => {
    const ir = makeAttackIr({ name: 'Plain Strike' });
    const expanded = expandActionIrVariants(ir, DEFAULT_CTX);
    expect(expanded).toHaveLength(1);
    expect(expanded[0].name).toBe('Plain Strike');
  });

  it('expands Adaptive Blow variants and preserves Keen/Impact/Subdual/Sweeping tags on a Keen heavy pick', () => {
    const ir = makeAttackIr({
      name: 'Adaptive Blow',
      options: {
        isStrike: true,
        accuracyModifier: 1,
        staminaCost: 1,
        variantChoices: [
          { label: 'Keen', addTag: 'keen' },
          { label: 'Impact', addTag: 'impact' },
          { label: 'Subdual', addTag: 'subdual' },
          { label: 'Sweeping', addTag: 'sweeping' },
          {
            label: 'Power',
            accuracyModifierDelta: -2,
            weaponMultiplierOverride: 2,
            extraDamageDice: DicePool.xdy(1, 6),
            extraDamagePowerFactor: 0.5,
            extraDamagePowerPerDie: { dieSize: 6, powerDivisor: 2 },
          },
        ],
      },
    });

    const variants = expandActionIrVariants(ir, DEFAULT_CTX) as AttackActionSpec[];
    expect(variants.map((v) => v.name)).toEqual([
      'Adaptive Blow (Keen)',
      'Adaptive Blow (Impact)',
      'Adaptive Blow (Subdual)',
      'Adaptive Blow (Sweeping)',
      'Adaptive Blow (Power)',
    ]);

    const powerVariant = variants[4];
    expect(powerVariant.accuracyModifier).toBe(-1);
    expect(powerVariant.weaponMultiplier).toBe(2);
    expect(powerVariant.extraDamageDice.toString()).toBe('1d6');
    expect(powerVariant.extraDamagePowerFactor).toBe(0.5);
    expect(powerVariant.extraDamagePowerPerDie).toEqual({ dieSize: 6, powerDivisor: 2 });
    expect(powerVariant.staminaCost).toBe(1);

    // Merge against an existing unbound legacy parent 'Adaptive Blow' and rebind onto Keen heavy pick.
    const legacyParent = makeAttackSpec({
      name: 'Adaptive Blow',
      weaponBinding: 'auto',
      weaponIndex: 0,
    });
    const merged = mergeCompiledActions([legacyParent], variants) as AttackActionSpec[];
    expect(merged.some((a) => a.name === 'Adaptive Blow')).toBe(false);
    expect(merged).toHaveLength(5);

    const keenPick = makeWeapon({
      name: 'heavy pick',
      isKeen: true,
      critAccuracyBonus: 2,
      rawTags: ['Keen'],
    });
    const rebound = rebindUnboundStrikeActions(makeSnapshot([keenPick], merged))
      .actions as AttackActionSpec[];
    const keen = rebound.find((a) => a.name === 'Adaptive Blow (Keen)')!;
    const impact = rebound.find((a) => a.name === 'Adaptive Blow (Impact)')!;
    const subdual = rebound.find((a) => a.name === 'Adaptive Blow (Subdual)')!;
    const sweeping = rebound.find((a) => a.name === 'Adaptive Blow (Sweeping)')!;

    expect(keen.critAccuracyBonus).toBe(2); // NOT 4
    expect(impact.impactMissThreshold).toBe(5);
    expect(subdual.isSubdual).toBe(true);
    expect(sweeping.sweepingCount).toBe(1);

    // Already-Sweeping melee weapon does not double-count; ranged weapon does not gain Sweeping.
    const sweepingBlade = makeWeapon({
      name: 'greatsword',
      sweepingCount: 2,
      rawTags: [{ kind: 'Sweeping', count: 2 }],
    });
    const reboundSweeping = rebindUnboundStrikeActions(makeSnapshot([sweepingBlade], merged))
      .actions as AttackActionSpec[];
    expect(reboundSweeping.find((a) => a.name === 'Adaptive Blow (Sweeping)')!.sweepingCount).toBe(
      2,
    );

    const bow = makeWeapon({ name: 'longbow', isRanged: true, isProjectile: true });
    const reboundRanged = rebindUnboundStrikeActions(makeSnapshot([bow], merged))
      .actions as AttackActionSpec[];
    expect(reboundRanged.find((a) => a.name === 'Adaptive Blow (Sweeping)')!.sweepingCount).toBe(0);
  });

  it('mergeCompiledActions propagates all Step 2 attack fields', () => {
    const existing = makeAttackSpec({
      name: 'Heavy Strike',
      damageDice: DicePool.xdy(1, 10),
      powerMultiplier: 0.5,
    });
    const compiled = makeAttackSpec({
      name: 'Heavy Strike',
      damageDice: DicePool.empty(),
      cannotExplode: true,
      impactMissThreshold: 5,
      isSubdual: true,
      extraDamageDice: DicePool.xdy(2, 6),
      extraDamageFlat: 3,
      extraDamagePowerFactor: 1,
      extraDamagePowerPerDie: { dieSize: 6, powerDivisor: 4 },
      powerMultiplier: 1,
      conditionalMultiplier: { requires: 'prone', multiplier: 3 },
    });

    const [merged] = mergeCompiledActions([existing], [compiled]) as AttackActionSpec[];
    expect(merged.damageDice.toString()).toBe('1d10');
    expect(merged.cannotExplode).toBe(true);
    expect(merged.impactMissThreshold).toBe(5);
    expect(merged.isSubdual).toBe(true);
    expect(merged.extraDamageDice.toString()).toBe('2d6');
    expect(merged.extraDamageFlat).toBe(3);
    expect(merged.extraDamagePowerFactor).toBe(1);
    expect(merged.extraDamagePowerPerDie).toEqual({ dieSize: 6, powerDivisor: 4 });
    // Strikes preserve the weapon's resolved powerMultiplier (just like damageDice).
    expect(merged.powerMultiplier).toBe(0.5);
    expect(merged.conditionalMultiplier).toEqual({ requires: 'prone', multiplier: 3 });

    const nonStrikeExisting = makeAttackSpec({
      name: 'Arcane Bolt',
      isStrike: false,
      powerMultiplier: 0.5,
    });
    const nonStrikeCompiled = makeAttackSpec({
      name: 'Arcane Bolt',
      isStrike: false,
      powerMultiplier: 1,
      rank: 4,
      provenance: 'compiled',
    });
    const [mergedNonStrike] = mergeCompiledActions(
      [nonStrikeExisting],
      [nonStrikeCompiled],
    ) as AttackActionSpec[];
    expect(mergedNonStrike.powerMultiplier).toBe(1);
    expect(mergedNonStrike.rank).toBe(4);
    expect(mergedNonStrike.provenance).toBe('compiled');
  });

  it('propagates unitKey through translateActionIr, expandActionIrVariants, and mergeAttackActionSpec', () => {
    const attackIr = makeAttackIr({ unitKey: 'maneuver:heavy_strike' });
    expect(translateActionIr(attackIr, DEFAULT_CTX).unitKey).toBe('maneuver:heavy_strike');

    const selfBuffIr: CompiledActionIR = {
      kind: 'self_buff',
      unitKey: 'maneuver:brace',
      name: 'Brace',
      sourceKind: 'maneuver',
      usageTime: 'minor',
      durationType: 'instant',
      targetScope: 'self',
      effects: [],
    };
    expect(translateActionIr(selfBuffIr, DEFAULT_CTX).unitKey).toBe('maneuver:brace');

    const healIr: CompiledActionIR = {
      kind: 'heal',
      unitKey: 'spell:mend',
      name: 'Mend',
      sourceKind: 'spell',
      usageTime: 'standard',
      flat: 5,
      targetScope: 'ally',
    };
    expect(translateActionIr(healIr, DEFAULT_CTX).unitKey).toBe('spell:mend');

    const variantIr = makeAttackIr({
      unitKey: 'maneuver:adaptive_blow',
      name: 'Adaptive Blow',
      options: {
        isStrike: true,
        variantChoices: [
          { label: 'Keen', addTag: 'keen' },
          { label: 'Impact', addTag: 'impact' },
        ],
      },
    });
    const expanded = expandActionIrVariants(variantIr, DEFAULT_CTX);
    expect(expanded.map((v) => v.unitKey)).toEqual([
      'maneuver:adaptive_blow',
      'maneuver:adaptive_blow',
    ]);

    const existingNoKey = makeAttackSpec({ name: 'Heavy Strike' });
    const compiledWithKey = makeAttackSpec({
      name: 'Heavy Strike',
      unitKey: 'maneuver:heavy_strike',
    });
    expect(mergeCompiledActions([existingNoKey], [compiledWithKey])[0].unitKey).toBe(
      'maneuver:heavy_strike',
    );

    const existingWithKey = makeAttackSpec({
      name: 'Heavy Strike',
      unitKey: 'maneuver:existing_key',
    });
    const compiledNoKey = makeAttackSpec({ name: 'Heavy Strike' });
    expect(mergeCompiledActions([existingWithKey], [compiledNoKey])[0].unitKey).toBe(
      'maneuver:existing_key',
    );
  });
});
