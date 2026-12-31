import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import type { ClassArchetype } from '@src/classes/types';
import { STAGE_5G3_ARCHETYPES } from '@src/compiler/lower/archetype_passive_lower';
import { withBuiltCreature } from './build_loader';
import type { CharacterBuildSpec } from './build_spec_types';

type SpeciesArchetype = Exclude<ClassArchetype, 'Blank'>;

const RANKS = [1, 2, 3, 4, 5, 6, 7] as const;

function makeSpec(archetype: SpeciesArchetype, rank: number): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: `Parity ${archetype} R${rank}`,
    source: 'authored',
    identity: {
      baseClass: 'fighter',
      level: rank * 3,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 2,
      dexterity: 2,
      constitution: 2,
      intelligence: 2,
      perception: 2,
      willpower: 2,
    },
    attributeScaling: {},
    archetypes: [{ archetype, rank }],
    feats: [],
    equipment: {
      weapons: [],
      weaponMults: [],
    },
    abilities: {
      maneuvers: [],
      spells: [],
    },
  };
}

describe('species_parity (10 uncommon species archetypes x ranks 1-7)', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('compiles all 70 archetype/rank pairs with valid derived stats', () => {
    let comparisons = 0;

    for (const rawArchetype of STAGE_5G3_ARCHETYPES) {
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

    expect(comparisons).toBe(70);
  }, 30_000);
});
