import { beforeEach, describe, expect, it } from 'vitest';
import { loadBuildSpec } from '@src/builds/build_loader';
import type { CharacterBuildSpec } from '@src/builds/build_spec_types';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { CombatScenario } from '@src/combat/combat_scenario';
import type { DprAttribution } from '@src/combat/combat_types';

const MAX_TEST_WALL_MS = 5_000;

function sumDprComponents(dpr: DprAttribution): number {
  // Matches combat_math.test.ts assertAdditiveInvariant: explosionBonus is informational
  // (already reflected inside rolled dice / critBonus), not an extra additive term.
  return (
    dpr.baseDamage +
    dpr.power +
    dpr.extraDice +
    dpr.extraFlat +
    dpr.damagePenalties +
    dpr.critBonus +
    dpr.featBonus +
    dpr.archetypeBonus +
    dpr.materialBonus +
    dpr.augmentBonus +
    dpr.buffDebuffDelta +
    dpr.halfOnMiss +
    dpr.dotDamage +
    dpr.zoneDamage +
    dpr.delayedDamage
  );
}

function assertDprInvariants(
  dpr: DprAttribution,
  label: string,
  options: { hasMaterial?: boolean; hasAugment?: boolean } = {},
): void {
  expect(Number.isFinite(dpr.totalDamage), `${label} totalDamage should be finite`).toBe(true);
  expect(dpr.totalDamage, `${label} totalDamage should be > 0`).toBeGreaterThan(0);

  const componentSum = sumDprComponents(dpr);
  expect(componentSum, `${label} additive DprAttribution sum invariant`).toBeCloseTo(
    dpr.totalDamage,
    6,
  );

  if (options.hasMaterial) {
    expect(dpr.materialBonus, `${label} materialBonus should be >= 0`).toBeGreaterThanOrEqual(0);
  }
  if (options.hasAugment) {
    expect(dpr.augmentBonus, `${label} augmentBonus should be >= 0`).toBeGreaterThanOrEqual(0);
  }
}

function makeBarbarianSpec(): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Smoke Barbarian',
    source: 'authored',
    identity: {
      baseClass: 'barbarian',
      level: 20,
      size: 'medium',
      alignment: 'chaotic neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 4,
      dexterity: 2,
      constitution: 4,
      intelligence: 0,
      perception: 1,
      willpower: 2,
    },
    attributeScaling: {
      strength: 2,
      constitution: 2,
    },
    archetypes: [
      { archetype: 'Battlerager', rank: 6 },
      { archetype: 'BattleforgedResilience', rank: 4 },
    ],
    feats: [{ name: 'Toughness' }, { name: 'Greatweapon Warrior' }],
    equipment: {
      bodyArmor: 'buff leather',
      weapons: ['greatsword'],
      specialMaterials: [{ weaponIndex: 0, material: 'Adamantine' }],
    },
    abilities: {
      maneuvers: ['Steady Slam'],
      spells: [],
      augments: [
        {
          augment: 'Mighty Maneuver',
          targetAbility: 'Steady Slam',
          excessRank: 3,
        },
      ],
    },
  };
}

function makeFighterSpec(): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Smoke Fighter',
    source: 'authored',
    identity: {
      baseClass: 'fighter',
      level: 20,
      size: 'medium',
      alignment: 'lawful neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 4,
      dexterity: 2,
      constitution: 3,
      intelligence: 0,
      perception: 1,
      willpower: 1,
    },
    attributeScaling: {
      strength: 2,
      constitution: 1,
      dexterity: 1,
    },
    archetypes: [
      { archetype: 'MartialMastery', rank: 6 },
      { archetype: 'Sentinel', rank: 4 },
    ],
    feats: [{ name: 'Shieldbearer' }, { name: 'Whirlwind Warrior' }],
    equipment: {
      bodyArmor: 'mail shirt',
      shield: 'standard shield',
      weapons: ['broadsword'],
      specialMaterials: [{ weaponIndex: 0, material: 'Diamondsteel' }],
    },
    abilities: {
      maneuvers: ['Steady Slam', 'Whirlwind'],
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
  };
}

function makeMonkSpec(): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Smoke Monk',
    source: 'authored',
    identity: {
      baseClass: 'monk',
      level: 20,
      size: 'medium',
      alignment: 'lawful neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 2,
      dexterity: 4,
      constitution: 2,
      intelligence: 0,
      perception: 2,
      willpower: 3,
    },
    attributeScaling: {
      dexterity: 2,
      willpower: 2,
    },
    archetypes: [
      { archetype: 'PerfectedForm', rank: 5 },
      { archetype: 'Ki', rank: 5 },
    ],
    feats: [{ name: 'Duelist' }, { name: 'Toughness' }],
    equipment: {
      bodyArmor: 'buff leather',
      weapons: ['fists'],
      specialMaterials: [{ weaponIndex: 0, material: 'Starmetal' }],
    },
    abilities: {
      maneuvers: ['Whirlwind'],
      spells: [],
      augments: [
        {
          augment: 'Mighty Maneuver',
          targetAbility: 'Whirlwind',
          excessRank: 2,
        },
      ],
    },
  };
}

function makeRangerSpec(): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Smoke Ranger',
    source: 'authored',
    identity: {
      baseClass: 'ranger',
      level: 20,
      size: 'medium',
      alignment: 'neutral good',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 1,
      dexterity: 4,
      constitution: 2,
      intelligence: 0,
      perception: 4,
      willpower: 1,
    },
    attributeScaling: {
      dexterity: 2,
      perception: 2,
    },
    archetypes: [
      { archetype: 'Huntmaster', rank: 7 },
      { archetype: 'Scout', rank: 4 },
    ],
    feats: [{ name: 'Arbalist' }, { name: 'Sniper' }],
    equipment: {
      bodyArmor: 'buff leather',
      weapons: ['heavy crossbow'],
      specialMaterials: [{ weaponIndex: 0, material: 'Voidstone' }],
    },
    abilities: {
      maneuvers: ['Steady Slam'],
      spells: [],
      augments: [
        {
          augment: 'Mighty Maneuver',
          targetAbility: 'Steady Slam',
          excessRank: 3,
        },
      ],
    },
  };
}

function makeRogueSpec(): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Smoke Rogue',
    source: 'authored',
    identity: {
      baseClass: 'rogue',
      level: 20,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 1,
      dexterity: 4,
      constitution: 2,
      intelligence: 2,
      perception: 3,
      willpower: 1,
    },
    attributeScaling: {
      dexterity: 2,
      perception: 2,
    },
    archetypes: [
      { archetype: 'Assassin', rank: 6 },
      { archetype: 'CombatTrickster', rank: 4 },
    ],
    feats: [{ name: 'Duelist' }, { name: 'Twin-Weapon Fighting' }],
    equipment: {
      bodyArmor: 'buff leather',
      weapons: ['smallsword', 'smallsword'],
      specialMaterials: [{ weaponIndex: 0, material: 'Mithral' }],
    },
    abilities: {
      maneuvers: ['Steady Slam'],
      spells: [],
      augments: [
        {
          augment: 'Mighty Maneuver',
          targetAbility: 'Steady Slam',
          excessRank: 3,
        },
      ],
    },
  };
}

interface MartialSmokeCase {
  label: string;
  spec: () => CharacterBuildSpec;
  hasMaterial: boolean;
  hasAugment: boolean;
}

const MARTIAL_CASES: readonly MartialSmokeCase[] = [
  { label: 'Barbarian', spec: makeBarbarianSpec, hasMaterial: true, hasAugment: true },
  { label: 'Fighter', spec: makeFighterSpec, hasMaterial: true, hasAugment: true },
  { label: 'Monk', spec: makeMonkSpec, hasMaterial: true, hasAugment: true },
  { label: 'Ranger', spec: makeRangerSpec, hasMaterial: true, hasAugment: true },
  { label: 'Rogue', spec: makeRogueSpec, hasMaterial: true, hasAugment: true },
];

describe('martial_sim_smoke (Stage 5g-1 + 5e maneuvers + 5d materials/augments)', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  for (const martialCase of MARTIAL_CASES) {
    it(`simulates seeded fights for ${martialCase.label} with deterministic replay and additive DPR`, () => {
      const startMs = Date.now();
      const loadedA = loadBuildSpec(martialCase.spec(), {
        useCompiler: true,
        throwOnError: false,
        teamName: `${martialCase.label} Team`,
      });
      const loadedB = loadBuildSpec(makeFighterSpec(), {
        useCompiler: true,
        throwOnError: false,
        teamName: 'Sparring Team',
      });

      const scenario = CombatScenario.fromSnapshots([
        { name: `${martialCase.label} Team`, members: [loadedA.snapshot] },
        { name: 'Sparring Team', members: [loadedB.snapshot] },
      ]);

      const run1 = scenario.simulate(20, false, { seed: 42 });
      const run2 = scenario.simulate(20, false, { seed: 42 });
      const elapsedMs = Date.now() - startMs;

      expect(run1).toEqual(run2);
      expect(elapsedMs, `${martialCase.label} wall time`).toBeLessThan(MAX_TEST_WALL_MS);

      const dprA = run1.averageDprByTeam?.[`${martialCase.label} Team`];
      const dprB = run1.averageDprByTeam?.['Sparring Team'];
      expect(dprA, `${martialCase.label} averageDprByTeam`).toBeDefined();
      expect(dprB, 'Sparring Team averageDprByTeam').toBeDefined();

      assertDprInvariants(dprA!, `${martialCase.label} Team`, {
        hasMaterial: martialCase.hasMaterial,
        hasAugment: martialCase.hasAugment,
      });
      assertDprInvariants(dprB!, 'Sparring Team', {
        hasMaterial: true,
        hasAugment: true,
      });
    });
  }
});
