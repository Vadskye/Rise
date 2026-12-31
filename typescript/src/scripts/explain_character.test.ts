import { describe, expect, it } from 'vitest';
import type { AugmentRuntimeMetadata } from '@src/builds/build_spec_types';
import { DicePool } from '@src/core_mechanics/dice_pool';
import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatantSnapshot,
} from '@src/combat/combat_types';
import {
  formatActionAiPreviewLines,
  formatCompilerSummaryLines,
  formatSnapshotActions,
} from './explain_character';

function makeSnapshot(
  actions: CombatActionSpec[],
  overrides: Partial<CombatantSnapshot> = {},
): CombatantSnapshot {
  return {
    id: 'test_pc',
    name: 'Test PC',
    teamName: 'PCs',
    isMonster: false,
    elite: false,
    level: 10,
    rank: 4,
    size: 'medium',
    dexterity: 2,
    hasShield: false,
    maxHp: 50,
    injuryPoint: 15,
    maxStamina: 3,
    maxAttunementPoints: 4,
    baseAccuracy: 5,
    brawlingAccuracy: 6,
    strikeAccuracyBonus: 1,
    mundaneNonProjectileAccuracy: 2,
    mundanePower: 7,
    magicalPower: 11,
    defenses: {
      armor_defense: 15,
      brawn: 15,
      fortitude: 14,
      reflex: 14,
      mental: 12,
    },
    weaponDiceIncrement: 0,
    vitalRollsBonus: 0,
    speed: 30,
    hooks: [],
    targetPreference: 'Random',
    simHints: {},
    weapons: [
      {
        name: 'talon',
        damageDice: DicePool.d8(),
        accuracy: 2,
        powerMultiplier: 0.5,
        critAccuracyBonus: 0,
        isLight: false,
        isHeavy: false,
        isRanged: false,
        isProjectile: false,
        isThrown: false,
        isImpact: false,
        isKeen: false,
        isNatural: true,
        enhancementBonus: 0,
        sweepingCount: 0,
        rawTags: [],
      },
    ],
    tagDefenses: {
      immune: new Set(),
      resistant: new Set(),
      vulnerable: new Set(),
    },
    actions,
    ...overrides,
  };
}

function makeAttack(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
    name: 'Ground Slam',
    usageTime: 'standard',
    isMagical: false,
    isBrawling: false,
    isStrike: true,
    isRanged: false,
    isProjectile: false,
    useHigherPower: false,
    defenses: ['brawn'],
    areaRank: null,
    tags: [],
    rank: 1,
    weaponAccuracy: 2,
    scalingAccuracyBonus: 0,
    accuracyModifier: -1,
    critAccuracyBonus: 0,
    damageDice: DicePool.d8(),
    weaponMultiplier: 1,
    globalMultiplier: 1,
    powerMultiplier: 0.5,
    extraDamageDice: DicePool.empty(),
    extraDamageFlat: 0,
    isIndirectDamage: false,
    isSubdual: false,
    halfOnMiss: false,
    impactMissThreshold: 0,
    sweepingCount: 0,
    cooldown: 0,
    staminaCost: 0,
    debuffsToApply: [],
    hooks: [],
    sourceKind: 'maneuver',
    weaponIndex: 0,
    ...overrides,
  };
}

describe('formatSnapshotActions', () => {
  it('skips default/weapon actions and formats bound strike accuracy with mundaneNonProjectileAccuracy', () => {
    const snap = makeSnapshot([
      makeAttack({ name: 'Default Attack', sourceKind: 'default' }),
      makeAttack({ name: 'Talon Strike', sourceKind: 'weapon' }),
      makeAttack(),
    ]);

    const lines = formatSnapshotActions(snap);
    expect(lines).toHaveLength(1);
    // eff = base(5) + mundaneNonProj(2) + weaponAcc(2) + strikeBonus(1) + accMod(-1) + scaling(0) = +9
    expect(lines[0]).toContain('Ground Slam (maneuver, rank 1, weapon=talon[0])');
    expect(lines[0]).toContain('eff=+9');
    expect(lines[0]).toContain('weaponAcc=+2');
    expect(lines[0]).toContain('accMod=-1');
    expect(lines[0]).toContain('dice=1d8');
    // floorAwayFromZero(7 * 0.5) = +3
    expect(lines[0]).toContain('power=0.5x mundane (+3)');
  });

  it('resolves power source for useHigherPower and isMagical using floorAwayFromZero', () => {
    const snap = makeSnapshot([
      makeAttack({ name: 'Higher Strike', useHigherPower: true, powerMultiplier: 0.5 }),
      makeAttack({
        name: 'Arcane Strike',
        isMagical: true,
        isProjectile: true,
        powerMultiplier: 0.5,
      }),
    ]);

    const lines = formatSnapshotActions(snap);
    expect(lines).toHaveLength(2);
    // magicalPower (11) > mundanePower (7) -> floorAwayFromZero(11 * 0.5) = +5
    expect(lines[0]).toContain('power=0.5x magical (+5)');
    // Magical attack does not receive mundaneNonProjectileAccuracy (+2)
    // eff = base(5) + weaponAcc(2) + strikeBonus(1) + accMod(-1) = +7
    expect(lines[1]).toContain('eff=+7');
    expect(lines[1]).toContain('power=0.5x magical (+5)');
  });

  it('renders active augment hooks and deferred augmentMetadata annotations', () => {
    const snap = makeSnapshot([
      makeAttack({
        name: 'Ground Slam',
        hooks: [
          {
            trigger: 'onAttackRoll',
            effect: { kind: 'extra_damage', flat: 3, source: 'augment' },
          },
        ],
      }),
    ]);
    const meta: AugmentRuntimeMetadata[] = [
      {
        augment: 'Superior Maneuver',
        targetAbility: 'Ground Slam',
        targetKind: 'maneuver',
        deferred: false,
        excessRank: 3,
      },
      {
        augment: 'Overpowering Maneuver',
        targetAbility: 'Ground Slam',
        targetKind: 'maneuver',
        deferred: true,
        conditionKind: 'lower_strength_target',
        excessRank: 2,
      },
    ];

    const lines = formatSnapshotActions(snap, meta);
    expect(lines[0]).toContain('augmentHooks=[extra_damage(+3)]');
    expect(lines[1]).toContain('augment: Superior Maneuver (excessRank=3)');
    expect(lines[2]).toContain(
      'augment: Overpowering Maneuver [deferred: lower_strength_target, excessRank=2]',
    );
  });

  it('formats non-attack actions cleanly', () => {
    const snap = makeSnapshot([
      {
        kind: 'buff',
        name: 'Ostentatious Flex',
        usageTime: 'minor',
        cooldown: 0,
        staminaCost: 0,
        sourceKind: 'maneuver',
        targetScope: 'self',
        isMagical: false,
        tags: [],
        rank: 'rank 1',
        hooks: [],
      } as unknown as CombatActionSpec,
    ]);

    const lines = formatSnapshotActions(snap);
    expect(lines).toEqual(['  - Ostentatious Flex [buff, maneuver]']);
  });

  it('renders legacy and compiled provenance labels on attack and non-attack actions', () => {
    const snap = makeSnapshot([
      makeAttack({ name: 'Disciplined Blow', provenance: 'legacy' }),
      makeAttack({ name: 'Fireball', sourceKind: 'spell', provenance: 'compiled' }),
      {
        kind: 'self_buff',
        name: 'Arcane Surge',
        usageTime: 'standard',
        cooldown: 0,
        staminaCost: 0,
        sourceKind: 'spell',
        provenance: 'compiled',
        isMagical: true,
        tags: [],
        rank: 1,
        hooks: [],
        effectsToApply: [],
      } as unknown as CombatActionSpec,
    ]);

    const lines = formatSnapshotActions(snap);
    expect(lines[0]).toContain('Disciplined Blow (maneuver, rank 1, legacy, weapon=talon[0])');
    expect(lines[1]).toContain('Fireball (spell, rank 1, compiled, weapon=talon[0])');
    expect(lines[2]).toBe('  - Arcane Surge [self_buff, spell, compiled]');
  });

  it('emits legacy-parser note in compiler summary only when compiled.actions is empty and legacy actions exist', () => {
    const baseCtx = {
      spec: {
        schemaVersion: 1 as const,
        name: 'Test',
        identity: { baseClass: 'fighter' as const, level: 10, size: 'medium' as const },
        baseAttributes: {
          strength: 0,
          dexterity: 0,
          constitution: 0,
          intelligence: 0,
          perception: 0,
          willpower: 0,
        },
        attributeScaling: {},
        archetypes: [],
        feats: [],
        equipment: { weapons: [] },
        abilities: { maneuvers: [], spells: [] },
      },
      diagnostics: [],
      parityDiffs: [],
      compiled: {
        passives: [],
        actions: [],
        actionFallbacks: [],
        escapeHatchUnitKeys: [],
        excludedUnitKeys: [],
      },
    };

    const withLegacy = formatCompilerSummaryLines({
      ...baseCtx,
      snapshot: makeSnapshot([makeAttack({ provenance: 'legacy' })]),
    });
    expect(withLegacy.some((l) => l.includes('used the legacy parser'))).toBe(true);

    const withoutLegacy = formatCompilerSummaryLines({
      ...baseCtx,
      snapshot: makeSnapshot([makeAttack({ provenance: 'compiled' })]),
    });
    expect(withoutLegacy.some((l) => l.includes('used the legacy parser'))).toBe(false);
  });

  it('flags unbound strike actions explicitly in formatSnapshotActions', () => {
    const snap = makeSnapshot([
      makeAttack({
        name: 'Adaptive Blow (Impact)',
        weaponIndex: undefined,
        damageDice: DicePool.empty(),
        weaponMultiplier: 3,
        impactMissThreshold: 5,
      }),
    ]);

    const lines = formatSnapshotActions(snap);
    expect(lines[0]).toContain('weapon=UNBOUND');
    expect(lines[0]).toContain('impact>=5');
  });

  it('formats ranked AI scoring preview lines for non-elite attacks', () => {
    const snap = makeSnapshot([
      makeAttack({
        name: 'Default attack',
        sourceKind: 'default',
        isStrike: false,
        weaponIndex: undefined,
        damageDice: DicePool.d6(),
        powerMultiplier: 0,
      }),
      makeAttack({
        name: 'Power Strike',
        weaponIndex: 0,
        damageDice: DicePool.xdy(2, 8),
        weaponMultiplier: 2,
        powerMultiplier: 1,
        critAccuracyBonus: 2,
      }),
    ]);

    const lines = formatActionAiPreviewLines(snap);
    expect(lines[0]).toContain('Action AI Scoring Preview');
    expect(lines[2]).toContain('* Power Strike');
    expect(lines[2]).toContain('talon');
    expect(lines[2]).toContain('2x(2d8)');
    expect(lines[2]).toContain('critAcc=+2');
  });
});
