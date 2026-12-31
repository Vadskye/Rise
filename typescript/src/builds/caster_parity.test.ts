import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import type { ClassArchetype } from '@src/classes/types';
import { STAGE_5G2A_ARCHETYPES } from '@src/compiler/lower/archetype_passive_lower';
import type { BodyArmor, Shield } from '@src/equipment/armor';
import { withBuiltCreature } from './build_loader';
import type { BuildAttributes, CharacterBuildSpec } from './build_spec_types';

type CasterArchetype = Exclude<ClassArchetype, 'Blank'>;

type CasterBaseClass = 'cleric' | 'druid' | 'paladin' | 'sorcerer' | 'votive' | 'wizard';

interface ClassBaseline {
  readonly baseClass: CasterBaseClass;
  readonly baseAttributes: BuildAttributes;
  readonly bodyArmor?: BodyArmor;
  readonly shield?: Shield;
  readonly weapons: readonly string[];
}

const CLASS_BASELINES: Record<CasterBaseClass, ClassBaseline> = {
  cleric: {
    baseClass: 'cleric',
    baseAttributes: {
      strength: 2,
      dexterity: 1,
      constitution: 2,
      intelligence: 1,
      perception: 2,
      willpower: 4,
    },
    bodyArmor: 'mail shirt',
    shield: 'standard shield',
    weapons: ['warhammer'],
  },
  druid: {
    baseClass: 'druid',
    baseAttributes: {
      strength: 1,
      dexterity: 2,
      constitution: 2,
      intelligence: 1,
      perception: 3,
      willpower: 4,
    },
    bodyArmor: 'buff leather',
    weapons: ['spear'],
  },
  paladin: {
    baseClass: 'paladin',
    baseAttributes: {
      strength: 4,
      dexterity: 1,
      constitution: 3,
      intelligence: 0,
      perception: 1,
      willpower: 3,
    },
    bodyArmor: 'mail shirt',
    shield: 'standard shield',
    weapons: ['broadsword'],
  },
  sorcerer: {
    baseClass: 'sorcerer',
    baseAttributes: {
      strength: 0,
      dexterity: 2,
      constitution: 2,
      intelligence: 2,
      perception: 2,
      willpower: 4,
    },
    weapons: [],
  },
  votive: {
    baseClass: 'votive',
    baseAttributes: {
      strength: 1,
      dexterity: 2,
      constitution: 2,
      intelligence: 2,
      perception: 2,
      willpower: 4,
    },
    bodyArmor: 'buff leather',
    weapons: ['smallsword'],
  },
  wizard: {
    baseClass: 'wizard',
    baseAttributes: {
      strength: 0,
      dexterity: 2,
      constitution: 1,
      intelligence: 4,
      perception: 2,
      willpower: 3,
    },
    weapons: [],
  },
};

const ARCHETYPE_TO_CLASS: Record<string, CasterBaseClass> = {
  // Cleric
  ClericDivineMagic: 'cleric',
  DivineSpellMastery: 'cleric',
  DomainInfluence: 'cleric',
  Healer: 'cleric',
  Preacher: 'cleric',
  // Druid
  Elementalist: 'druid',
  NatureMagic: 'druid',
  NatureSpellMastery: 'druid',
  Oakheart: 'druid',
  Shifter: 'druid',
  // Paladin
  DevotedParagon: 'paladin',
  DivineSpellExpertise: 'paladin',
  PaladinDivineMagic: 'paladin',
  StalwartGuardian: 'paladin',
  ZealousWarrior: 'paladin',
  // Sorcerer
  ArcaneSpellIntuition: 'sorcerer',
  DraconicMagic: 'sorcerer',
  InnateArcanist: 'sorcerer',
  SorcererArcaneMagic: 'sorcerer',
  WildMagic: 'sorcerer',
  // Votive
  CovenantKeeper: 'votive',
  PactMagic: 'votive',
  PactSpellMastery: 'votive',
  PactboundWarrior: 'votive',
  Soulforged: 'votive',
  // Wizard
  Alchemist: 'wizard',
  ArcaneScholar: 'wizard',
  ArcaneSpellMastery: 'wizard',
  SchoolSpecialist: 'wizard',
  WizardArcaneMagic: 'wizard',
};

const RANKS = [1, 2, 3, 4, 5, 6, 7] as const;

function makeSpec(archetype: CasterArchetype, rank: number): CharacterBuildSpec {
  const baseClass = ARCHETYPE_TO_CLASS[archetype];
  if (!baseClass) {
    throw new Error(`No canonical caster class mapped for archetype '${archetype}'.`);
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

describe('caster_parity (30 archetypes x ranks 1-7)', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('compiles all 210 archetype/rank pairs with valid derived stats', () => {
    let comparisons = 0;

    for (const rawArchetype of STAGE_5G2A_ARCHETYPES) {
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

    expect(comparisons).toBe(210);
  }, 30_000);
});
