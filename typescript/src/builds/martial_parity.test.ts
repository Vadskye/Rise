import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import type { ClassArchetype } from '@src/classes/types';
import { STAGE_5G1_ARCHETYPES } from '@src/compiler/lower/archetype_passive_lower';
import type { BodyArmor, Shield } from '@src/equipment/armor';
import { withBuiltCreature } from './build_loader';
import type { BuildAttributes, CharacterBuildSpec } from './build_spec_types';

type MartialArchetype = Exclude<ClassArchetype, 'Blank'>;

type MartialBaseClass = 'barbarian' | 'fighter' | 'monk' | 'ranger' | 'rogue';

interface ClassBaseline {
  readonly baseClass: MartialBaseClass;
  readonly baseAttributes: BuildAttributes;
  readonly bodyArmor?: BodyArmor;
  readonly shield?: Shield;
  readonly weapons: readonly string[];
}

const CLASS_BASELINES: Record<MartialBaseClass, ClassBaseline> = {
  barbarian: {
    baseClass: 'barbarian',
    baseAttributes: {
      strength: 4,
      dexterity: 2,
      constitution: 4,
      intelligence: 0,
      perception: 2,
      willpower: 1,
    },
    bodyArmor: 'rawhide',
    weapons: ['greataxe'],
  },
  fighter: {
    baseClass: 'fighter',
    baseAttributes: {
      strength: 4,
      dexterity: 2,
      constitution: 3,
      intelligence: 0,
      perception: 2,
      willpower: 1,
    },
    bodyArmor: 'mail shirt',
    weapons: ['greatsword'],
  },
  monk: {
    baseClass: 'monk',
    baseAttributes: {
      strength: 2,
      dexterity: 4,
      constitution: 2,
      intelligence: 1,
      perception: 3,
      willpower: 2,
    },
    weapons: ['fists'],
  },
  ranger: {
    baseClass: 'ranger',
    baseAttributes: {
      strength: 2,
      dexterity: 4,
      constitution: 2,
      intelligence: 1,
      perception: 3,
      willpower: 1,
    },
    bodyArmor: 'buff leather',
    weapons: ['longbow'],
  },
  rogue: {
    baseClass: 'rogue',
    baseAttributes: {
      strength: 1,
      dexterity: 4,
      constitution: 2,
      intelligence: 2,
      perception: 3,
      willpower: 1,
    },
    bodyArmor: 'buff leather',
    weapons: ['smallsword'],
  },
};

const ARCHETYPE_TO_CLASS: Record<string, MartialBaseClass> = {
  // Barbarian
  BattleforgedResilience: 'barbarian',
  Battlerager: 'barbarian',
  OutlandSavage: 'barbarian',
  PrimalWarrior: 'barbarian',
  Totemist: 'barbarian',
  // Fighter
  CombatDiscipline: 'fighter',
  EquipmentTraining: 'fighter',
  MartialMastery: 'fighter',
  Sentinel: 'fighter',
  Tactician: 'fighter',
  // Monk
  Airdancer: 'monk',
  EsotericWarrior: 'monk',
  Ki: 'monk',
  PerfectedForm: 'monk',
  TranscendentSage: 'monk',
  // Ranger
  Beastmaster: 'ranger',
  BoundaryWarden: 'ranger',
  Huntmaster: 'ranger',
  Scout: 'ranger',
  WildernessWarrior: 'ranger',
  // Rogue
  Assassin: 'rogue',
  Bard: 'rogue',
  CombatTrickster: 'rogue',
  JackOfAllTrades: 'rogue',
  SuaveScoundrel: 'rogue',
};

const RANKS = [1, 2, 3, 4, 5, 6, 7] as const;

function makeSpec(archetype: MartialArchetype, rank: number): CharacterBuildSpec {
  const baseClass = ARCHETYPE_TO_CLASS[archetype];
  if (!baseClass) {
    throw new Error(`No canonical martial class mapped for archetype '${archetype}'.`);
  }
  const baseline = CLASS_BASELINES[baseClass];
  return {
    schemaVersion: 1,
    name: `Parity ${archetype} R${rank}`,
    source: 'authored',
    identity: {
      baseClass: baseline.baseClass,
      level: rank * 3,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: { ...baseline.baseAttributes },
    attributeScaling: {},
    archetypes: [{ archetype, rank }],
    feats: [],
    equipment: {
      ...(baseline.bodyArmor ? { bodyArmor: baseline.bodyArmor } : {}),
      ...(baseline.shield ? { shield: baseline.shield } : {}),
      weapons: [...baseline.weapons],
      weaponMults: [],
    },
    abilities: {
      maneuvers: [],
      spells: [],
    },
  };
}

describe('martial_parity (25 archetypes x ranks 1-7)', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('compiles all 175 archetype/rank pairs with valid derived stats', () => {
    let comparisons = 0;

    for (const rawArchetype of STAGE_5G1_ARCHETYPES) {
      const archetype = rawArchetype as Exclude<ClassArchetype, 'Blank'>;
      for (const rank of RANKS) {
        comparisons += 1;
        const spec = makeSpec(archetype, rank);
        withBuiltCreature(spec, { throwOnError: true }, (ctx) => {
          expect(ctx.compiled).toBeDefined();
          expect(ctx.creature.calculateRank()).toBe(rank);
          expect(ctx.creature.hit_points).toBeGreaterThan(0);
          expect(Number.isFinite(ctx.creature.armor_defense)).toBe(true);
          expect(Number.isFinite(ctx.creature.brawn)).toBe(true);
          expect(Number.isFinite(ctx.creature.fortitude)).toBe(true);
          expect(Number.isFinite(ctx.creature.reflex)).toBe(true);
          expect(Number.isFinite(ctx.creature.mental)).toBe(true);
          expect(Number.isFinite(ctx.creature.initiative)).toBe(true);
        });
      }
    }

    expect(comparisons).toBe(175);
  }, 30_000);
});
