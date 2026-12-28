import { MysticSphere } from '.';
import { ActiveAbilityRank } from '..';

// This contains spells that are useful for the combat simulator or for writing monsters,
// but are outside of any defined mystic sphere and not written directly into the book.

const rankWords = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];

function createSingleTargetSpell(rank: ActiveAbilityRank, defense: string) {
  // Short range
  const damageRank = rank + 1;
  const extraDamage = damageRank >= 5 ? ', and any \\glossterm{extra damage} is doubled.' : '.';
  return {
    name: `${defense} Bolt Rank ${rank}`,
    attack: {
      hit: `\\damagerank${rankWords[damageRank]}${extraDamage}`,
      targeting: `Make an attack vs. ${defense} against a creature within \\shortrange.`,
    },
    rank: rank,
    roles: ['burst' as const],
    scaling: 'damage' as const,
  };
}

function createAreaSpell(rank: ActiveAbilityRank) {
  const damageRank = (rank - 1) as ActiveAbilityRank;
  return {
    name: `Reflex Cone Rank ${rank}`,
    attack: {
      hit: `\\damagerank${rankWords[damageRank]}.`,
      halfOnMiss: true,
      targeting: `Make an attack vs. Reflex against everything in a \\medarea cone from you.`,
    },
    rank: rank,
    roles: ['clear' as const],
    scaling: 'damage' as const,
  };
}

const generatedSpells = [];
for (let r = 1; r <= 9; r++) {
  const rank = r as ActiveAbilityRank;
  generatedSpells.push(createSingleTargetSpell(rank, 'Armor'));
  generatedSpells.push(createSingleTargetSpell(rank, 'Brawn'));
  generatedSpells.push(createSingleTargetSpell(rank, 'Fortitude'));
  generatedSpells.push(createSingleTargetSpell(rank, 'Mental'));
  generatedSpells.push(createAreaSpell(rank));
}

export const nonsphereSpells: MysticSphere = {
  name: 'Non-Sphere Spells',
  shortDescription:
    'Standard spells outside of defined mystic spheres. Should not appear in the book text directly.',
  sources: ['arcane', 'divine', 'nature', 'pact'],
  spells: [
    ...generatedSpells,

    {
      name: 'True Strike',

      // Ally focused is 0.6 EA, which is a bit below rate.
      effect: `
        Choose one \\glossterm{ally} within \\medrange.
        The target becomes \\glossterm{briefly} \\focused.
      `,
      rank: 1,
      roles: ['boon'],
      tags: [],
    },
    {
      name: 'Empowered True Strike',

      // Ally focused + honed is 1.2 EA
      effect: `
        Choose one \\glossterm{ally} within \\medrange.
        The target becomes \\glossterm{briefly} \\focused and \\honed.
      `,
      rank: 7,
      roles: ['boon'],
      tags: [],
    },
  ],
};
