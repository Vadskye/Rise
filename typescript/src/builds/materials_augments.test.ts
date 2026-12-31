import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { evaluateOutcome } from '@src/combat/combat_math';
import { resolveAttack } from '@src/combat/combat_turn';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
  TeamFightStats,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import {
  applyCompiledAugmentsToSnapshot,
  applyCompiledMaterialsToSnapshot,
  extractAugmentUnits,
} from '@src/builds/material_augment_adapter';
import { translateActionIr } from '@src/builds/compiler_adapter';
import { loadBuildSpec, loadRawBuild } from '@src/builds/build_loader';
import type { CharacterBuildSpec } from '@src/builds/build_spec_types';
import type { CompiledAugmentIR } from '@src/compiler/lower/ir';
import { compileAugment, resolveManeuverAugmentDelta } from '@src/compiler/lower/augment_lower';
import { compileMaterial } from '@src/compiler/lower/material_lower';
import { DRAGON_TYPES_DATA, MATERIALS_DATA } from '@src/generated/materials.generated';

function makeEmptyTeamStats(initialTotalHp: number): TeamFightStats {
  return {
    initialTotalHp,
    attacks: 0,
    hits: 0,
    targetAttempts: 0,
    actionHits: 0,
    dpr: {
      baseDamage: 0,
      power: 0,
      extraDice: 0,
      extraFlat: 0,
      damagePenalties: 0,
      critBonus: 0,
      explosionBonus: 0,
      featBonus: 0,
      archetypeBonus: 0,
      materialBonus: 0,
      augmentBonus: 0,
      buffDebuffDelta: 0,
      halfOnMiss: 0,
      dotDamage: 0,
      zoneDamage: 0,
      delayedDamage: 0,
      totalDamage: 0,
    },
    dprByCombatant: {},
    dprByAbility: {},
    vitalWoundsTaken: 0,
  };
}

function makeRuntime(snapshot: CombatantSnapshot): CombatantRuntimeState {
  return {
    hp: snapshot.maxHp,
    vitalWounds: {
      wounds: [],
      priorNegativeThresholdCount: 0,
      isDying: false,
      isDead: false,
    },
    stamina: {
      current: snapshot.maxStamina,
      effectiveMax: snapshot.maxStamina,
      penalty: 0,
    },
    attunements: [],
    sustainedAbilityNames: [],
    cooldowns: {},
    effects: [],
    rangeBand: 'adjacent',
    engagedWithIds: [],
    turnActions: { standard: true, move: true, minor: true, elite: false },
    bonusAttacksRemaining: 0,
    speedDelta: 0,
    defeated: false,
  };
}

function makeFightState(
  attacker: CombatantSnapshot,
  defender: CombatantSnapshot,
  seed: number = 42,
): FightState {
  return {
    snapshots: {
      [attacker.id]: attacker,
      [defender.id]: defender,
    },
    combatants: {
      [attacker.id]: makeRuntime(attacker),
      [defender.id]: makeRuntime(defender),
    },
    teamOrder: [attacker.teamName, defender.teamName],
    aliveIdsByTeam: {
      [attacker.teamName]: [attacker.id],
      [defender.teamName]: [defender.id],
    },
    teamStats: {
      [attacker.teamName]: makeEmptyTeamStats(attacker.maxHp),
      [defender.teamName]: makeEmptyTeamStats(defender.maxHp),
    },
    zones: [],
    delayedEffects: [],
    nextZoneId: 1,
    nextEffectOrder: 1,
    round: 1,
    verbose: false,
    rng: createSeededRng(seed),
  };
}

function makeMartialSpec(overrides: Partial<CharacterBuildSpec> = {}): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Material Tester',
    source: 'authored',
    identity: {
      baseClass: 'fighter',
      level: 10,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 3,
      dexterity: 2,
      constitution: 2,
      intelligence: 0,
      perception: 1,
      willpower: 1,
    },
    attributeScaling: {
      strength: 2,
      dexterity: 1,
    },
    archetypes: [{ archetype: 'MartialMastery', rank: 4 }],
    feats: [],
    equipment: {
      bodyArmor: 'mail shirt',
      weapons: ['broadsword'],
    },
    abilities: {
      maneuvers: ['Steady Slam'],
      spells: [],
    },
    ...overrides,
  };
}

function makeSpellcasterSpec(overrides: Partial<CharacterBuildSpec> = {}): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Augment Caster Tester',
    source: 'authored',
    identity: {
      baseClass: 'sorcerer',
      level: 10,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 0,
      dexterity: 1,
      constitution: 2,
      intelligence: 3,
      perception: 2,
      willpower: 2,
    },
    attributeScaling: {
      intelligence: 2,
      willpower: 2,
    },
    archetypes: [{ archetype: 'ArcaneSpellIntuition', rank: 4 }],
    feats: [],
    equipment: {
      bodyArmor: 'buff leather',
      weapons: [],
    },
    abilities: {
      maneuvers: [],
      spells: ['Armor Bolt Rank 4'],
    },
    ...overrides,
  };
}

describe('materials & augments end-to-end integration', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('applies Diamondsteel (+1) and Pure Diamondsteel (+2) crit accuracy respecting Miss -> Crit -> Hit ordering', () => {
    const base = loadBuildSpec(makeMartialSpec(), { useCompiler: true });
    const diamond = loadBuildSpec(
      makeMartialSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['broadsword'],
          specialMaterials: [{ weaponIndex: 0, material: 'Diamondsteel' }],
        },
      }),
      { useCompiler: true },
    );
    const pureDiamond = loadBuildSpec(
      makeMartialSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['broadsword'],
          specialMaterials: [{ weaponIndex: 0, material: 'Pure Diamondsteel' }],
        },
      }),
      { useCompiler: true },
    );

    expect(diamond.snapshot.weapons[0].critAccuracyBonus).toBe(
      base.snapshot.weapons[0].critAccuracyBonus + 1,
    );
    expect(pureDiamond.snapshot.weapons[0].critAccuracyBonus).toBe(
      base.snapshot.weapons[0].critAccuracyBonus + 2,
    );

    // Canonical Miss -> Crit -> Hit ordering:
    // If roll < targetDefense, crit accuracy CANNOT turn a miss into a hit or crit.
    const missOutcome = evaluateOutcome(9, 10, pureDiamond.snapshot.weapons[0].critAccuracyBonus);
    expect(missOutcome).toEqual({ degree: 'Miss', critCount: 0 });

    // On a roll that meets defense (18 vs 10) with +2 crit accuracy, crit threshold (+10) is met.
    const hitWithoutCrit = evaluateOutcome(18, 10, 0);
    const critWithPureDiamond = evaluateOutcome(18, 10, 2);
    expect(hitWithoutCrit).toEqual({ degree: 'Hit', critCount: 0 });
    expect(critWithPureDiamond).toEqual({ degree: 'Crit', critCount: 1 });
  });

  it('routes Adamantine, Starmetal, and Voidstone extra damage to DprAttribution.materialBonus with accuracy, tag flips, and STR warning', () => {
    const defender = loadBuildSpec(makeMartialSpec({ name: 'Defender' }), {
      useCompiler: true,
    }).snapshot;
    const lowDefenseDefender: CombatantSnapshot = {
      ...defender,
      id: 'defender',
      teamName: 'Enemies',
      maxHp: 200,
      defenses: {
        armor_defense: 1,
        brawn: 1,
        fortitude: 1,
        reflex: 1,
        mental: 1,
      },
    };

    const baseSnap = loadBuildSpec(makeMartialSpec(), { useCompiler: true }).snapshot;
    const baseStrike: AttackActionSpec = {
      ...baseSnap.actions.find((a): a is AttackActionSpec => a.kind === 'attack')!,
      name: 'Broadsword Strike',
      sourceKind: 'weapon',
      isStrike: true,
      weaponIndex: 0,
      tags: [],
      hooks: [],
      critAccuracyBonus: 0,
      weaponAccuracy: 0,
    };
    const withWeaponStrike: CombatantSnapshot = {
      ...baseSnap,
      actions: [baseStrike],
    };

    const adamantineSpec = makeMartialSpec({
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['broadsword'],
        specialMaterials: [{ weaponIndex: 0, material: 'Adamantine' }],
      },
    });
    const adamantineMat = compileMaterial(MATERIALS_DATA.find((m) => m.id === 'adamantine')!);
    const { snapshot: adamantineSnap } = applyCompiledMaterialsToSnapshot(
      withWeaponStrike,
      adamantineSpec,
      [adamantineMat],
      translateActionIr,
      {
        magicalPower: withWeaponStrike.magicalPower,
        mundanePower: withWeaponStrike.mundanePower,
        defaultRank: withWeaponStrike.rank,
      },
    );
    const adamantineStrike = adamantineSnap.actions[0] as AttackActionSpec;
    expect(
      adamantineStrike.hooks.some(
        (h) =>
          h.trigger === 'onAttackRoll' &&
          h.effect.kind === 'extra_damage' &&
          h.effect.source === 'material' &&
          h.effect.flat === 2,
      ),
    ).toBe(true);

    const attackerSnap: CombatantSnapshot = {
      ...adamantineSnap,
      id: 'attacker',
      teamName: 'Party',
    };
    const state = makeFightState(attackerSnap, lowDefenseDefender, 101);
    resolveAttack('attacker', ['defender'], adamantineStrike, state, 'Party');
    expect(state.teamStats.Party.dpr.materialBonus).toBe(2);

    // Starmetal: +2 extra damage, -1 accuracy
    const starmetalSpec = makeMartialSpec({
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['broadsword'],
        specialMaterials: [{ weaponIndex: 0, material: 'Starmetal' }],
      },
    });
    const starmetalMat = compileMaterial(MATERIALS_DATA.find((m) => m.id === 'starmetal')!);
    const { snapshot: starmetalSnap } = applyCompiledMaterialsToSnapshot(
      withWeaponStrike,
      starmetalSpec,
      [starmetalMat],
      translateActionIr,
      {
        magicalPower: withWeaponStrike.magicalPower,
        mundanePower: withWeaponStrike.mundanePower,
        defaultRank: withWeaponStrike.rank,
      },
    );
    expect(starmetalSnap.weapons[0].accuracy).toBe(baseSnap.weapons[0].accuracy - 1);
    const starmetalStrike = starmetalSnap.actions[0] as AttackActionSpec;
    expect(
      starmetalStrike.hooks.some(
        (h) =>
          h.trigger === 'onAttackRoll' &&
          h.effect.kind === 'extra_damage' &&
          h.effect.source === 'material' &&
          h.effect.flat === 2,
      ),
    ).toBe(true);

    // Voidstone on Heavy weapon adds Earth tag & warns when STR < minStrHeavy (5).
    const voidstoneBaseLoaded = loadBuildSpec(
      makeMartialSpec({
        baseAttributes: {
          strength: 1,
          dexterity: 2,
          constitution: 2,
          intelligence: 0,
          perception: 1,
          willpower: 1,
        },
        attributeScaling: {},
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['greatsword'],
        },
      }),
      { useCompiler: true },
    );
    const voidstoneSpec = makeMartialSpec({
      baseAttributes: {
        strength: 1,
        dexterity: 2,
        constitution: 2,
        intelligence: 0,
        perception: 1,
        willpower: 1,
      },
      attributeScaling: {},
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['greatsword'],
        specialMaterials: [{ weaponIndex: 0, material: 'Voidstone' }],
      },
    });
    const voidstoneLowStr = loadRawBuild(voidstoneSpec, { useCompiler: true });
    expect(
      voidstoneLowStr.diagnostics.some(
        (d) => d.code === 'MATERIAL_STRENGTH_WARNING' && d.severity === 'warning',
      ),
    ).toBe(true);
    expect(voidstoneLowStr.snapshot.weapons[0].isHeavy).toBe(true);
    expect(voidstoneLowStr.snapshot.weapons[0].accuracy).toBeLessThan(
      voidstoneBaseLoaded.snapshot.weapons[0].accuracy,
    );

    const voidstoneStrikeBase: AttackActionSpec = {
      ...voidstoneBaseLoaded.snapshot.actions.find(
        (a): a is AttackActionSpec => a.kind === 'attack',
      )!,
      name: 'Greatsword Strike',
      sourceKind: 'weapon',
      isStrike: true,
      weaponIndex: 0,
      tags: [],
      hooks: [],
      critAccuracyBonus: 0,
      weaponAccuracy: 0,
    };
    const voidstoneMat = compileMaterial(MATERIALS_DATA.find((m) => m.id === 'voidstone')!);
    const { snapshot: voidstoneApplied } = applyCompiledMaterialsToSnapshot(
      { ...voidstoneBaseLoaded.snapshot, actions: [voidstoneStrikeBase] },
      voidstoneSpec,
      [voidstoneMat],
      translateActionIr,
      {
        magicalPower: voidstoneBaseLoaded.snapshot.magicalPower,
        mundanePower: voidstoneBaseLoaded.snapshot.mundanePower,
        defaultRank: voidstoneBaseLoaded.snapshot.rank,
      },
    );
    const voidstoneStrike = voidstoneApplied.actions[0] as AttackActionSpec;
    expect(voidstoneStrike.tags).toContain('Earth');
    expect(
      voidstoneStrike.hooks.some(
        (h) =>
          h.trigger === 'onAttackRoll' &&
          h.effect.kind === 'extra_damage' &&
          h.effect.source === 'material' &&
          h.effect.dice !== undefined,
      ),
    ).toBe(true);
  });

  it('applies Mithral and Pure Mithral tag flips (non-Heavy -> Light, Heavy -> Versatile Grip without Heavy)', () => {
    const mithralBroadsword = loadBuildSpec(
      makeMartialSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['broadsword'],
          specialMaterials: [{ weaponIndex: 0, material: 'Mithral' }],
        },
      }),
      { useCompiler: true },
    );
    expect(mithralBroadsword.snapshot.weapons[0].isLight).toBe(true);
    expect(mithralBroadsword.snapshot.weapons[0].rawTags).toContain('Light');

    const baseGreatsword = loadBuildSpec(
      makeMartialSpec({
        equipment: { bodyArmor: 'mail shirt', weapons: ['greatsword'] },
      }),
      { useCompiler: true },
    );
    const pureMithralGreatsword = loadBuildSpec(
      makeMartialSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['greatsword'],
          specialMaterials: [{ weaponIndex: 0, material: 'Pure Mithral' }],
        },
      }),
      { useCompiler: true },
    );
    expect(baseGreatsword.snapshot.weapons[0].isHeavy).toBe(true);
    expect(pureMithralGreatsword.snapshot.weapons[0].isHeavy).toBe(false);
    expect(pureMithralGreatsword.snapshot.weapons[0].rawTags).not.toContain('Heavy');
    expect(pureMithralGreatsword.snapshot.weapons[0].rawTags).toContain('Versatile Grip');
    expect(pureMithralGreatsword.snapshot.weapons[0].accuracy).toBe(
      baseGreatsword.snapshot.weapons[0].accuracy + 1,
    );
  });

  it('compiles Dragonfang & Ancient Dragonfang for Red (mundane cone), Gold (magical line), and Blue (mundane line)', () => {
    const ancient = MATERIALS_DATA.find((m) => m.id === 'ancient dragonfang')!;
    const dragonfang = MATERIALS_DATA.find((m) => m.id === 'dragonfang')!;
    const red = DRAGON_TYPES_DATA.find((d) => d.dragon === 'Red')!;
    const gold = DRAGON_TYPES_DATA.find((d) => d.dragon === 'Gold')!;
    const blue = DRAGON_TYPES_DATA.find((d) => d.dragon === 'Blue')!;

    const redDf = compileMaterial(dragonfang, red);
    expect(redDf.elementTag).toBe('Fire');
    expect(redDf.embeddedAction).toBeUndefined();

    const redAncient = compileMaterial(ancient, red);
    expect(redAncient.embeddedAction?.sourceKind).toBe('material');
    expect(redAncient.embeddedAction?.isMagical).toBe(false);
    expect(redAncient.embeddedAction?.areaShape).toBe('cone');
    expect(redAncient.embeddedAction?.areaSize).toBe('med');
    expect(redAncient.embeddedAction?.cannotDualStrike).toBe(true);
    expect(redAncient.embeddedAction?.cooldown).toBe(1);

    const goldAncient = compileMaterial(ancient, gold);
    expect(goldAncient.embeddedAction?.sourceKind).toBe('material');
    expect(goldAncient.embeddedAction?.isMagical).toBe(true);
    expect(goldAncient.embeddedAction?.areaShape).toBe('line');
    expect(goldAncient.embeddedAction?.areaSize).toBe('large');
    expect(goldAncient.embeddedAction?.lineWidthFt).toBe(10);
    expect(goldAncient.embeddedAction?.cannotDualStrike).toBe(true);
    expect(goldAncient.embeddedAction?.cooldown).toBe(1);

    const blueAncient = compileMaterial(ancient, blue);
    expect(blueAncient.embeddedAction?.sourceKind).toBe('material');
    expect(blueAncient.embeddedAction?.isMagical).toBe(false);
    expect(blueAncient.embeddedAction?.areaShape).toBe('line');
    expect(blueAncient.embeddedAction?.cannotDualStrike).toBe(true);
    expect(blueAncient.embeddedAction?.cooldown).toBe(1);

    // End-to-end through loadBuildSpec
    const loaded = loadBuildSpec(
      makeMartialSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['broadsword'],
          specialMaterials: [
            { weaponIndex: 0, material: 'Ancient Dragonfang', dragonType: 'Gold' },
          ],
        },
      }),
      { useCompiler: true },
    );
    const breath = loaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Dragonfang Breath',
    );
    expect(breath).toBeDefined();
    expect(breath!.sourceKind).toBe('material');
    expect(breath!.isMagical).toBe(true);
    expect(breath!.cannotDualStrike).toBe(true);
    expect(breath!.cooldown).toBe(1);
    expect(breath!.tags).toContain('Fire');
  });

  it('isolates distinct materials across dual-wielded identical weapons per weaponIndex', () => {
    const dualSpec = makeMartialSpec({
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['smallswords'],
        specialMaterials: [
          { weaponIndex: 0, material: 'Diamondsteel' },
          { weaponIndex: 1, material: 'Adamantine' },
        ],
      },
    });
    const baseLoaded = loadBuildSpec(
      makeMartialSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['smallswords'],
        },
      }),
      { useCompiler: true },
    );
    expect(baseLoaded.snapshot.weapons).toHaveLength(2);
    const baseStrike = baseLoaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.isStrike,
    )!;
    expect(baseStrike).toBeDefined();

    const dualSnapshot: CombatantSnapshot = {
      ...baseLoaded.snapshot,
      actions: [
        {
          ...baseStrike,
          name: 'Smallsword Strike',
          sourceKind: 'weapon',
          weaponIndex: 0,
          hooks: [],
          critAccuracyBonus: 0,
        },
        {
          ...baseStrike,
          name: 'Smallsword Strike',
          sourceKind: 'weapon',
          weaponIndex: 1,
          hooks: [],
          critAccuracyBonus: 0,
        },
      ],
    };

    const diamond = compileMaterial(MATERIALS_DATA.find((m) => m.id === 'diamondsteel')!);
    const adamantine = compileMaterial(MATERIALS_DATA.find((m) => m.id === 'adamantine')!);

    const { snapshot: updated } = applyCompiledMaterialsToSnapshot(
      dualSnapshot,
      dualSpec,
      [diamond, adamantine],
      translateActionIr,
      {
        magicalPower: dualSnapshot.magicalPower,
        mundanePower: dualSnapshot.mundanePower,
        defaultRank: dualSnapshot.rank,
      },
    );

    expect(updated.weapons[0].critAccuracyBonus).toBe(
      baseLoaded.snapshot.weapons[0].critAccuracyBonus + 1,
    );
    expect(updated.weapons[1].critAccuracyBonus).toBe(
      baseLoaded.snapshot.weapons[1].critAccuracyBonus,
    );

    const strike0 = updated.actions[0] as AttackActionSpec;
    const strike1 = updated.actions[1] as AttackActionSpec;
    expect(strike0.critAccuracyBonus).toBe(1);
    expect(strike1.critAccuracyBonus).toBe(0);
    expect(
      strike0.hooks.some((h) => h.effect.kind === 'extra_damage' && h.effect.source === 'material'),
    ).toBe(false);
    expect(
      strike1.hooks.some((h) => h.effect.kind === 'extra_damage' && h.effect.source === 'material'),
    ).toBe(true);
  });

  it('scales maneuver augments by excessRank, routes extra damage to DprAttribution.augmentBonus, and computes Defensive Maneuver floor(x/2) min 1', () => {
    const baseLoaded = loadBuildSpec(makeMartialSpec(), { useCompiler: true });
    const augmentSpec = makeMartialSpec({
      archetypes: [{ archetype: 'MartialMastery', rank: 4 }],
      abilities: {
        maneuvers: ['Steady Slam'],
        spells: [],
        augments: [
          {
            augment: 'Mighty Maneuver',
            targetAbility: 'Steady Slam',
            archetype: 'MartialMastery',
            excessRank: 3,
          },
        ],
      },
    });
    const mightyUnits = extractAugmentUnits(augmentSpec);
    expect(mightyUnits).toHaveLength(1);
    const mightyCompiled = compileAugment(mightyUnits[0]);
    expect(mightyCompiled.status).toBe('complete');

    const { snapshot: augmented } = applyCompiledAugmentsToSnapshot(
      baseLoaded.snapshot,
      augmentSpec,
      [mightyCompiled.output!],
    );
    const slam = augmented.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name.toLowerCase() === 'steady slam',
    );
    expect(slam).toBeDefined();
    expect(
      slam!.hooks.some(
        (h) =>
          h.trigger === 'onAttackRoll' &&
          h.effect.kind === 'extra_damage' &&
          h.effect.source === 'augment' &&
          h.effect.flat === 6,
      ),
    ).toBe(true);

    const defenderSnap: CombatantSnapshot = {
      ...augmented,
      id: 'defender',
      teamName: 'Enemies',
      maxHp: 200,
      defenses: {
        armor_defense: 1,
        brawn: 1,
        fortitude: 1,
        reflex: 1,
        mental: 1,
      },
    };
    const attackerSnap: CombatantSnapshot = {
      ...augmented,
      id: 'attacker',
      teamName: 'Party',
    };
    const state = makeFightState(attackerSnap, defenderSnap, 202);
    resolveAttack('attacker', ['defender'], slam!, state, 'Party');
    expect(state.teamStats.Party.dpr.augmentBonus).toBe(6);

    // Defensive Maneuver: Math.max(1, Math.floor(excessRank / 2))
    const defensiveSpec = makeMartialSpec({
      archetypes: [{ archetype: 'MartialMastery', rank: 4 }],
      abilities: {
        maneuvers: ['Steady Slam'],
        spells: [],
        augments: [
          {
            augment: 'Defensive Maneuver',
            targetAbility: 'Steady Slam',
            archetype: 'MartialMastery',
          },
        ],
      },
    });
    const defensiveUnits = extractAugmentUnits(defensiveSpec);
    const defensiveUnit = defensiveUnits.find((u) => u.name === 'Defensive Maneuver');
    expect(defensiveUnit).toBeDefined();
    const compiled = compileAugment(defensiveUnit!);
    expect(compiled.status).toBe('complete');
    const ir = compiled.output as Extract<CompiledAugmentIR, { targetKind: 'maneuver' }>;
    expect(
      [0, 1, 2, 3, 4].map((x) => resolveManeuverAugmentDelta(ir, x).briefAllDefensesDelta),
    ).toEqual([1, 1, 1, 1, 2]);
  });

  it('applies archetypeRank-scaled and flat spell augments cleanly through applyCompiledAugmentsToSnapshot', () => {
    // Use stock Wizard archetypes (compiled in 5c) for the base snapshot.
    const baseLoaded = loadBuildSpec(
      makeSpellcasterSpec({
        archetypes: [{ archetype: 'WizardArcaneMagic', rank: 4 }],
      }),
      { useCompiler: true },
    );
    const baseBolt = baseLoaded.snapshot.actions.find(
      (a): a is AttackActionSpec =>
        a.kind === 'attack' && a.name.toLowerCase() === 'armor bolt rank 4',
    );
    expect(baseBolt).toBeDefined();

    const augmentSpec = makeSpellcasterSpec({
      archetypes: [{ archetype: 'ArcaneSpellIntuition', rank: 4 }],
      abilities: {
        maneuvers: [],
        spells: ['Armor Bolt Rank 4'],
        augments: [
          {
            augment: 'Distant Spell',
            targetAbility: 'Armor Bolt Rank 4',
            archetype: 'ArcaneSpellIntuition',
          },
          {
            augment: 'Widened Spell',
            targetAbility: 'Armor Bolt Rank 4',
            archetype: 'ArcaneSpellIntuition',
          },
          {
            augment: 'Precise Spell',
            targetAbility: 'Armor Bolt Rank 4',
            archetype: 'ArcaneSpellIntuition',
          },
          {
            augment: 'Energetic Spell',
            targetAbility: 'Armor Bolt Rank 4',
            archetype: 'ArcaneSpellIntuition',
          },
        ],
      },
    });
    const spellUnits = extractAugmentUnits(augmentSpec);
    expect(spellUnits).toHaveLength(4);
    const compiledSpellAugments = spellUnits.map((u) => {
      const res = compileAugment(u);
      expect(res.status, u.unitKey).toBe('complete');
      return res.output!;
    });

    const { snapshot: augmented } = applyCompiledAugmentsToSnapshot(
      baseLoaded.snapshot,
      augmentSpec,
      compiledSpellAugments,
    );

    const augBolt = augmented.actions.find(
      (a): a is AttackActionSpec =>
        a.kind === 'attack' && a.name.toLowerCase() === 'armor bolt rank 4',
    );
    expect(augBolt).toBeDefined();
    expect(augBolt!.rangeStepDelta).toBe(1);
    expect(augBolt!.areaStepDelta).toBe(1);
    expect(augBolt!.accuracyModifier).toBe(baseBolt!.accuracyModifier + 1);
    expect(
      augBolt!.hooks.some(
        (h) =>
          h.trigger === 'onAttackRoll' &&
          h.effect.kind === 'extra_damage' &&
          h.effect.source === 'augment' &&
          h.effect.flat === 4,
      ),
    ).toBe(true);
  });

  it('defers purely target-gated maneuver augments while keeping Superior Maneuver active', () => {
    const spec = makeMartialSpec({
      archetypes: [
        { archetype: 'PrimalWarrior', rank: 4 },
        { archetype: 'CombatTrickster', rank: 4 },
        { archetype: 'MartialMastery', rank: 4 },
      ],
      abilities: {
        maneuvers: ['Ground Slam'],
        spells: [],
        augments: [
          {
            augment: 'Overpowering Maneuver',
            targetAbility: 'Ground Slam',
            archetype: 'PrimalWarrior',
          },
          { augment: 'Slick Maneuver', targetAbility: 'Ground Slam', archetype: 'CombatTrickster' },
          {
            augment: 'Finishing Maneuver',
            targetAbility: 'Ground Slam',
            archetype: 'PrimalWarrior',
          },
          {
            augment: 'Superior Maneuver',
            targetAbility: 'Ground Slam',
            archetype: 'MartialMastery',
          },
        ],
      },
    });

    const baseLoaded = loadBuildSpec(
      makeMartialSpec({
        archetypes: [
          { archetype: 'PrimalWarrior', rank: 4 },
          { archetype: 'CombatTrickster', rank: 4 },
          { archetype: 'MartialMastery', rank: 4 },
        ],
        abilities: { maneuvers: ['Ground Slam'], spells: [] },
      }),
      { useCompiler: true },
    );
    const loaded = loadBuildSpec(spec, { useCompiler: true });

    const baseSlam = baseLoaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Ground Slam',
    );
    const augSlam = loaded.snapshot.actions.find(
      (a): a is AttackActionSpec => a.kind === 'attack' && a.name === 'Ground Slam',
    );
    expect(baseSlam).toBeDefined();
    expect(augSlam).toBeDefined();

    // Ground Slam is rank 1, archetype rank 4 -> excessRank = 3.
    // Superior Maneuver adds +3 accuracy and +3 extra damage (unconditional 1x base bonus).
    // Overpowering, Slick, and Finishing Maneuver are deferred and add 0 accuracy.
    expect(augSlam!.accuracyModifier).toBe(baseSlam!.accuracyModifier + 3);
    expect(
      augSlam!.hooks.some(
        (h) =>
          h.trigger === 'onAttackRoll' &&
          h.effect.kind === 'extra_damage' &&
          h.effect.source === 'augment' &&
          h.effect.flat === 3,
      ),
    ).toBe(true);

    expect(loaded.augmentMetadata).toBeDefined();
    const byName = new Map(loaded.augmentMetadata!.map((m) => [m.augment, m]));
    expect(byName.get('Overpowering Maneuver')).toMatchObject({
      deferred: true,
      conditionKind: 'lower_strength_target',
      excessRank: 3,
    });
    expect(byName.get('Slick Maneuver')).toMatchObject({
      deferred: true,
      conditionKind: 'lower_dexterity_target',
      excessRank: 3,
    });
    expect(byName.get('Finishing Maneuver')).toMatchObject({
      deferred: true,
      conditionKind: 'injured_target',
      excessRank: 3,
    });
    expect(byName.get('Superior Maneuver')).toMatchObject({
      deferred: false,
      excessRank: 3,
    });
  });
});
