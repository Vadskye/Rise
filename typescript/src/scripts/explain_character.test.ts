import { describe, expect, it } from 'vitest';
import type { AugmentRuntimeMetadata } from '@src/builds/build_spec_types';
import { DicePool } from '@src/core_mechanics/dice_pool';
import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatantSnapshot,
} from '@src/combat/combat_types';
import type { Creature } from '@src/character_sheet/creature';
import {
  formatActionAiPreviewLines,
  formatCharacterReportLines,
  formatCombatantActions,
  formatCombatantWeaponsLines,
  formatCompilerSummaryLines,
} from './explain_character_formatters';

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

describe('formatCombatantActions', () => {
  it('skips default/weapon actions and formats bound strike accuracy with mundaneNonProjectileAccuracy', () => {
    const snap = makeSnapshot([
      makeAttack({ name: 'Default Attack', sourceKind: 'default' }),
      makeAttack({ name: 'Talon Strike', sourceKind: 'weapon' }),
      makeAttack(),
    ]);

    const lines = formatCombatantActions(snap);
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

    const lines = formatCombatantActions(snap);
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

    const lines = formatCombatantActions(snap, meta);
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

    const lines = formatCombatantActions(snap);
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

    const lines = formatCombatantActions(snap);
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
        escapeHatchUnitKeys: [],
        excludedUnitKeys: [],
      },
    };

    const withLegacy = formatCompilerSummaryLines({
      ...baseCtx,
      combatant: makeSnapshot([makeAttack({ provenance: 'legacy' })]),
    });
    expect(withLegacy.some((l) => l.includes('used the legacy parser'))).toBe(true);

    const withoutLegacy = formatCompilerSummaryLines({
      ...baseCtx,
      combatant: makeSnapshot([makeAttack({ provenance: 'compiled' })]),
    });
    expect(withoutLegacy.some((l) => l.includes('used the legacy parser'))).toBe(false);
  });

  it('reports 0 missing subChoice for single-weapon Weapon Focus without explicit subChoice', () => {
    const lines = formatCompilerSummaryLines({
      spec: {
        schemaVersion: 1 as const,
        name: 'Test',
        identity: { baseClass: 'fighter' as const, level: 12, size: 'medium' as const },
        baseAttributes: {
          strength: 4,
          dexterity: 2,
          constitution: 2,
          intelligence: 0,
          perception: 0,
          willpower: 0,
        },
        attributeScaling: {},
        archetypes: [],
        feats: [{ name: 'Weapon Focus' }],
        equipment: { weapons: ['greataxe'] },
        abilities: { maneuvers: [], spells: [] },
      },
      diagnostics: [],
      parityDiffs: [],
      compiled: {
        passives: [
          {
            unitKey: 'feat_feature:Weapon Focus:accuracy',
            mods: [
              {
                kind: 'weapon_accuracy_bonus',
                bonus: 1,
                requiresSubChoice: true,
              },
            ],
          } as unknown as NonNullable<
            Parameters<typeof formatCompilerSummaryLines>[0]['compiled']
          >['passives'][number],
        ],
        actions: [],
        escapeHatchUnitKeys: [],
        excludedUnitKeys: [],
      },
    });
    expect(lines.some((l) => l.includes('0 missing subChoice'))).toBe(true);
  });

  it('flags unbound strike actions explicitly in formatCombatantActions', () => {
    const snap = makeSnapshot([
      makeAttack({
        name: 'Adaptive Blow (Impact)',
        weaponIndex: undefined,
        damageDice: DicePool.empty(),
        weaponMultiplier: 3,
        impactMissThreshold: 5,
      }),
    ]);

    const lines = formatCombatantActions(snap);
    expect(lines[0]).toContain('weapon=UNBOUND');
    expect(lines[0]).toContain('impact>=5');
  });

  it('displays extraDamageDice and extraDamageRequires in formatCombatantActions', () => {
    const snap = makeSnapshot([
      makeAttack({
        name: 'Sneak Attack',
        weaponMultiplier: 2,
        extraDamageDice: DicePool.xdy(1, 10),
        extraDamageRequires: 'unaware_or_ally',
      }),
    ]);

    const lines = formatCombatantActions(snap);
    expect(lines[0]).toContain('extraDice=1d10 (if unaware_or_ally)');
  });

  it('includes hybridPowerStrengthFactor in formatCombatantActions power and avgHit', () => {
    const base = makeSnapshot([
      makeAttack({
        name: 'Smite',
        isMagical: true,
        hybridPowerStrengthFactor: 1,
        damageDice: DicePool.xdy(1, 8),
        powerMultiplier: 1,
        extraDamagePowerFactor: 0.5,
      }),
    ]);
    const snap = { ...base, magicalPower: 10, strength: 5 };

    const lines = formatCombatantActions(snap);
    expect(lines[0]).toContain('power=1x magical+str (+15)');
    // 1d8 (4.5) + power (15) + floor(15 * 0.5) (7) = 26.5
    expect(lines[0]).toContain('avgHit=26.5');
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
    expect(lines[1]).toContain('Acc');
    expect(lines[1]).toContain('AvgHit');
    expect(lines[1]).toContain('Damage');
    expect(lines[1]).not.toContain('Dice');
    expect(lines[2]).toContain('* Power Strike');
    expect(lines[2]).toContain('talon');
    expect(lines[2]).toContain('4d8+7');
    expect(lines[2]).toContain('critAcc=+2');
    expect(lines[2]).not.toContain('targets=');
  });

  it('includes weapon multiplier, power, augment flat, unconditional extra, and global multiplier in Damage column', () => {
    const snap = makeSnapshot(
      [
        makeAttack({
          name: 'Wild Swing',
          damageDice: DicePool.d8(),
          weaponMultiplier: 2,
          powerMultiplier: 1,
          hooks: [
            {
              trigger: 'onHit',
              effect: { kind: 'extra_damage', source: 'augment', flat: 6 },
            },
          ],
        }),
        makeAttack({
          name: 'Ground Stomp',
          isStrike: false,
          weaponIndex: undefined,
          damageDice: new DicePool([{ size: 6 }, { size: 6 }, { size: 6 }, { size: 10 }], 5),
          powerMultiplier: 0,
          hooks: [
            {
              trigger: 'onHit',
              effect: { kind: 'extra_damage', source: 'augment', flat: 6 },
            },
          ],
        }),
        makeAttack({
          name: 'Big Slam',
          damageDice: DicePool.d8(),
          powerMultiplier: 1,
          globalMultiplier: 2,
        }),
        makeAttack({
          name: 'Power Pulse',
          isStrike: false,
          weaponIndex: undefined,
          damageDice: DicePool.d6(),
          powerMultiplier: 0,
          extraDamagePowerFactor: 0.5,
          extraDamagePowerPerDie: { powerDivisor: 5, dieSize: 4 },
        }),
        makeAttack({
          name: 'Fractional Mult',
          damageDice: DicePool.d8(),
          powerMultiplier: 1,
          globalMultiplier: 1.5,
        }),
      ],
      { mundanePower: 10 },
    );

    const lines = formatActionAiPreviewLines(snap);
    expect(lines.find((l) => l.includes('Wild Swing'))).toContain('2d8+16');
    expect(lines.find((l) => l.includes('Ground Stomp'))).toContain('3d6+1d10+11');
    expect(lines.find((l) => l.includes('Big Slam'))).toContain('2d8+20');
    expect(lines.find((l) => l.includes('Power Pulse'))).toContain('2d4+1d6+5');
    expect(lines.find((l) => l.includes('Fractional Mult'))).toContain('1.5x(1d8+10)');
  });

  it('shows assumed simulator target counts for sweeping weapons and area spells, omitting single-target attacks', () => {
    const snap = makeSnapshot([
      makeAttack({
        name: 'Single Strike',
        areaRank: null,
        sweepingCount: 0,
      }),
      makeAttack({
        name: 'Sweeping Slash',
        areaRank: null,
        sweepingCount: 1,
      }),
      makeAttack({
        name: 'Small Cone',
        sourceKind: 'spell',
        isMagical: true,
        isStrike: false,
        weaponIndex: undefined,
        areaRank: 0,
        areaShape: 'cone',
        areaSize: 'small',
      }),
      makeAttack({
        name: 'Med Cone',
        sourceKind: 'spell',
        isMagical: true,
        isStrike: false,
        weaponIndex: undefined,
        areaRank: 2,
        areaShape: 'cone',
        areaSize: 'med',
      }),
      makeAttack({
        name: 'Fireball',
        sourceKind: 'spell',
        isMagical: true,
        isStrike: false,
        weaponIndex: undefined,
        areaRank: 2,
        areaShape: 'radius',
        areaSize: 'med',
      }),
    ]);

    const actionLines = formatCombatantActions(snap);
    expect(actionLines.find((l) => l.includes('Single Strike'))).not.toContain('targets=');
    expect(actionLines.find((l) => l.includes('Sweeping Slash'))).toContain('sweep=1, targets=2');
    expect(actionLines.find((l) => l.includes('Small Cone'))).toContain('aoe=cone');
    expect(actionLines.find((l) => l.includes('Small Cone'))).not.toContain('targets=');
    expect(actionLines.find((l) => l.includes('Med Cone'))).toContain('aoe=cone, targets=3');
    expect(actionLines.find((l) => l.includes('Fireball'))).toContain('aoe=radius, targets=3');

    const previewLines = formatActionAiPreviewLines(snap);
    expect(previewLines.find((l) => l.includes('Single Strike'))).not.toContain('targets=');
    expect(previewLines.find((l) => l.includes('Sweeping Slash'))).toContain('sweep=1, targets=2');
    expect(previewLines.find((l) => l.includes('Small Cone'))).toContain('aoe=cone');
    expect(previewLines.find((l) => l.includes('Small Cone'))).not.toContain('targets=');
    expect(previewLines.find((l) => l.includes('Med Cone'))).toContain('aoe=cone, targets=3');
    expect(previewLines.find((l) => l.includes('Fireball'))).toContain('aoe=radius, targets=3');
  });

  it('formats conditionalExtra flags without spurious cd= on Steady Slam', () => {
    const snap = makeSnapshot([
      makeAttack({
        name: 'Steady Slam',
        cooldown: 0,
        conditionalExtra: {
          defense: 'fortitude',
          hitConditionEffect: 'dazed',
          triggerOn: 'injury',
        },
      }),
    ]);

    const actionLine = formatCombatantActions(snap).find((l) => l.includes('Steady Slam'));
    expect(actionLine).toContain('onInjury+fort->dazed');
    expect(actionLine).not.toContain('cd=');
  });

  it('shows dual-strike weapon, dice, accuracy, and conditional avgHit when dual-wielding', () => {
    const lightWeapon = {
      name: 'smallsword',
      damageDice: DicePool.xdy(1, 4),
      accuracy: 1,
      powerMultiplier: 0.5 as const,
      isLight: true,
      isHeavy: false,
      isProjectile: false,
      isRanged: false,
      isImpact: false,
      impactMissThreshold: 0 as const,
      critAccuracyBonus: 0,
      enhancementBonus: 0,
      isKeen: false,
      isThrown: false,
      isNatural: false,
      sweepingCount: 0,
      rawTags: ['Light' as const],
    };
    const snap = makeSnapshot(
      [
        makeAttack({
          name: 'Sneak Attack',
          weaponIndex: 0,
          damageDice: DicePool.xdy(1, 4),
          weaponAccuracy: 1,
          accuracyModifier: 0,
          weaponMultiplier: 2,
          powerMultiplier: 0.5,
          extraDamageDice: DicePool.xdy(1, 10),
          extraDamageRequires: 'unaware_or_ally',
        }),
      ],
      {
        dexterity: 6,
        mundanePower: 5,
        baseAccuracy: 7,
        strikeAccuracyBonus: 0,
        mundaneNonProjectileAccuracy: 0,
        hasShield: false,
        weapons: [lightWeapon, lightWeapon],
      },
    );

    const actionLines = formatCombatantActions(snap);
    expect(actionLines[0]).toContain('avgHit=7.0 (+5.5 if unaware_or_ally)');
    expect(actionLines[0]).toContain('dual[acc=+9, dice=2d4, avgHit=12.0 (+5.5 cond)]');

    const previewLines = formatActionAiPreviewLines(snap);
    expect(previewLines[0]).toContain('1v1 no allies');
    expect(previewLines[2]).toContain('smallsword x2 (dual)');
    expect(previewLines[2]).toContain('4d4+2 (+1d10)');
    expect(previewLines[2]).toContain('12 (+5.5)');
    expect(previewLines[2]).toContain('+9');
  });
});

describe('formatCombatantWeaponsLines', () => {
  it('formats weapon accuracy and effective strike accuracy including mundaneNonProjectileAccuracy', () => {
    const snap = makeSnapshot([]);
    const lines = formatCombatantWeaponsLines(snap);
    expect(lines[0]).toContain('Combatant Weapons & Strikes');
    expect(lines[1]).toContain('mundaneNonProjectileAccuracy=+2');
    // base(5) + weapon(2) + strike(1) + mundaneNonProj(2) = +10
    expect(lines[2]).toContain('talon: damage=1d8, weaponAccuracy=+2, effectiveStrikeAccuracy=+10');
  });

  it('prints (none) when combatant has no weapons', () => {
    const snap = makeSnapshot([], { weapons: [] });
    const lines = formatCombatantWeaponsLines(snap);
    expect(lines[2]).toBe('  (none)');
  });
});

describe('formatCharacterReportLines', () => {
  function makeStubCreature(): Creature {
    return {
      name: 'Test Fighter',
      level: 1,
      base_class: 'fighter',
      is_monster: false,
      elite: false,
      monster_type: '',
      strength: 2,
      dexterity: 1,
      constitution: 1,
      intelligence: 0,
      perception: 0,
      willpower: 0,
      magical_power: 0,
      magical_power_explanation: '',
      magical_power_permanent_modifier: 0,
      magical_power_attuned_modifier: 0,
      mundane_power: 2,
      mundane_power_explanation: 'STR',
      mundane_power_permanent_modifier: 0,
      mundane_power_attuned_modifier: 0,
      armor_defense: 14,
      armor_defense_explanation: 'base',
      brawn: 12,
      brawn_explanation: 'base',
      fortitude: 12,
      fortitude_explanation: 'base',
      mental: 10,
      mental_explanation: 'base',
      reflex: 11,
      reflex_explanation: 'base',
      vital_rolls: 0,
      accuracy_with_strikes: 0,
      explainProperty: (prop: string) => `${prop}=ok`,
      calculateRank: () => 1,
      getModifierRows: () => [],
    } as unknown as Creature;
  }

  it('uses unified combatant path, hides falsy monster flags, and gates repeating modifiers behind verbose', () => {
    const creature = makeStubCreature();
    const combatant = makeSnapshot([makeAttack({ name: 'Power Strike' })]);

    const compact = formatCharacterReportLines(creature, combatant, {
      label: 'Stock Character',
      verbose: false,
    });
    expect(compact.some((l) => l.includes('--- Attack Accuracy & Damage ---'))).toBe(true);
    expect(compact.some((l) => l.includes('Power Strike'))).toBe(true);
    expect(compact.some((l) => l.includes('Action AI Scoring Preview'))).toBe(true);
    expect(compact.some((l) => l.includes('Combatant Weapons & Strikes'))).toBe(true);
    expect(compact.some((l) => l.includes('Monster:'))).toBe(false);
    expect(compact.some((l) => l.includes('Elite:'))).toBe(false);
    expect(compact.some((l) => l.includes('Monster Type:'))).toBe(false);
    expect(
      compact.some((l) => l.includes('--- Repeating Modifier Rows Registered On Sheet ---')),
    ).toBe(false);

    const verbose = formatCharacterReportLines(creature, combatant, {
      label: 'Stock Character',
      verbose: true,
    });
    expect(
      verbose.some((l) => l.includes('--- Repeating Modifier Rows Registered On Sheet ---')),
    ).toBe(true);
  });
});
