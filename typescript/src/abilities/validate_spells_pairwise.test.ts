import { describe, expect, it } from 'vitest';
import { validateSpellsPairwise } from './validate_spells';
import { buildSpellProfile } from './spell_profile';
import { makeMockSpell, makeMockSphere } from './validate_spells_test_helpers';

describe('validateSpellsPairwise', () => {
  describe('Almost equivalent spells', () => {
    it('should flag spells that are almost equivalent with exactly one difference', () => {
      const sphere1 = makeMockSphere('Cryomancy', [
        makeMockSpell({
          name: 'Bonechill',
          rank: 2,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankfive.',
            targeting: 'Make an attack vs. Fortitude against something within \\shortrange.',
          },
        }),
        makeMockSpell({
          name: 'Cripple',
          rank: 2,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankfive.',
            targeting: 'Make an attack vs. Fortitude against a creature within \\medrange.',
          },
        }),
      ]);

      // Case 1: Option disabled (should not find almost_equivalent)
      const issuesDisabled = validateSpellsPairwise([sphere1]);
      const almost1 = issuesDisabled.find((issue) => issue.type === 'almost_equivalent');
      expect(almost1, 'Should not find almost equivalent when option is omitted').toBeFalsy();

      // Case 2: Option enabled (should find almost_equivalent under differs by range)
      const issuesEnabled = validateSpellsPairwise([sphere1], { showApproximate: true });
      const almost2 = issuesEnabled.find((issue) => issue.type === 'almost_equivalent');
      expect(almost2, 'Should find almost equivalent when option is enabled').toBeTruthy();
      expect(almost2?.differenceField).toBe('range');
      expect(almost2?.message || '').toMatch(/differ only by range/);
    });

    it('should enforce rank difference limit of 1', () => {
      const sphere1 = makeMockSphere('Cryomancy', [
        makeMockSpell({
          name: 'Ice Spear',
          rank: 1,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankfive.',
            targeting: 'Make an attack vs. Fortitude against something within \\shortrange.',
          },
        }),
        makeMockSpell({
          name: 'Great Ice Spear',
          rank: 3,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankfive.',
            targeting: 'Make an attack vs. Fortitude against something within \\shortrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1], { showApproximate: true });
      const almost = issues.find((issue) => issue.type === 'almost_equivalent');
      expect(
        almost,
        'Should not flag spells as almost equivalent if rank difference is greater than 1',
      ).toBeFalsy();
    });

    it('should enforce same damage presence constraint', () => {
      const sphere1 = makeMockSphere('Cryomancy', [
        makeMockSpell({
          name: 'Bonechill',
          rank: 2,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankfive.',
            targeting: 'Make an attack vs. Fortitude against something within \\shortrange.',
          },
        }),
        makeMockSpell({
          name: 'Freezing Touch',
          rank: 2,
          roles: ['softener'],
          attack: {
            hit: 'The target is frozen.', // No damagerank
            targeting: 'Make an attack vs. Fortitude against something within \\shortrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1], { showApproximate: true });
      const almost = issues.find((issue) => issue.type === 'almost_equivalent');
      expect(
        almost,
        'Should not flag spells as almost equivalent if one is damaging and the other is not',
      ).toBeFalsy();
    });

    it('should flag spells that differ only by roles as almost equivalent', () => {
      const sphere1 = makeMockSphere('Aeromancy', [
        makeMockSpell({
          name: 'Wind Slash',
          rank: 2,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankfour.',
            targeting: 'Make an attack vs. Armor against one creature within \\shortrange.',
          },
        }),
        makeMockSpell({
          name: 'Charged Wind Slash',
          rank: 2,
          roles: ['burst', 'exertion'],
          attack: {
            hit: '\\damagerankfour.',
            targeting: 'Make an attack vs. Armor against one creature within \\shortrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1], { showApproximate: true });
      const almost = issues.find(
        (issue) => issue.type === 'almost_equivalent' && issue.differenceField === 'roles',
      );
      expect(almost, 'Should find almost equivalent differing only by roles').toBeTruthy();
      expect(almost?.differenceField).toBe('roles');
      expect(almost?.message || '').toMatch(/differ only by roles/);
    });
  });

  describe('Redundancy and inconsistency', () => {
    it('should flag duplicate spells and damage inconsistencies', () => {
      const sphere1 = makeMockSphere('Cryomancy', [
        makeMockSpell({
          name: 'Bonechill',
          rank: 2,
          roles: ['burst', 'maim'],
          cost: 'One ice crystal.',
          attack: {
            hit: '\\damagerankfive. The target is \\slowed.',
            targeting:
              'During your next turn, you can spend a \\glossterm{standard action} to make an attack vs. Fortitude against something within \\shortrange.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Polymorph', [
        makeMockSpell({
          name: 'Cripple',
          rank: 2,
          roles: ['burst', 'maim'],
          attack: {
            hit: '\\damagerankfour. The target is \\slowed.',
            targeting:
              'During your next turn, you can spend a \\glossterm{standard action} to make an attack vs. Fortitude against a creature within \\shortrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);

      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(redundancy, 'Should find a redundancy issue').toBeTruthy();
      expect(redundancy?.spells.includes('Bonechill')).toBe(true);
      expect(redundancy?.spells.includes('Cripple')).toBe(true);

      // Modify sphere1 to have no cost
      sphere1.spells![0].cost = undefined;
      const issuesNoCost = validateSpellsPairwise([sphere1, sphere2]);
      const damageInconsistency = issuesNoCost.find(
        (issue) => issue.type === 'inconsistent_damage',
      );
      expect(
        damageInconsistency,
        'Should find inconsistent damage when higher damage spell has no cost',
      ).toBeTruthy();
    });

    it('should not flag spells with different accuracy modifiers as redundant', () => {
      const sphere1 = makeMockSphere('Polymorph', [
        makeMockSpell({
          name: 'Disintegrate',
          rank: 4,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankseven.',
            targeting:
              'Make an attack vs. Fortitude with a \\minus4 accuracy penalty against something within \\shortrange.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Umbramancy', [
        makeMockSpell({
          name: 'Devouring Shadow',
          rank: 4,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankfivelow.',
            targeting: 'Make an attack vs. Fortitude against a creature within \\shortrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Disintegrate and Devouring Shadow should not be redundant due to accuracy penalty differences',
      ).toBeFalsy();
    });

    it('should not flag spells with different roles as redundant', () => {
      const sphere1 = makeMockSphere('Aeromancy', [
        makeMockSpell({
          name: 'Wind Slash',
          rank: 2,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankfour.',
            targeting: 'Make an attack vs. Armor against one creature within \\shortrange.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Pyromancy', [
        makeMockSpell({
          name: 'Flame Dagger',
          rank: 2,
          roles: ['burst', 'dive'],
          attack: {
            hit: '\\damagerankfour.',
            targeting: 'Make an attack vs. Armor against one creature within \\shortrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Wind Slash and Flame Dagger should not be redundant due to different roles',
      ).toBeFalsy();
    });

    it('should not flag spells with different special requirements as redundant', () => {
      const sphere1 = makeMockSphere('Vivimancy', [
        makeMockSpell({
          name: 'Corpse Explosion',
          rank: 3,
          roles: ['clear'],
          attack: {
            hit: '\\damagerankfive.',
            targeting:
              'Choose one corpse. Make an attack vs. Armor and Reflex against everything within a \\smallarea radius from the corpse.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Pyromancy', [
        makeMockSpell({
          name: 'Fireball',
          rank: 3,
          roles: ['clear'],
          attack: {
            hit: '\\damagerankthree.',
            targeting:
              'Make an attack vs. Armor and Reflex against everything in a \\smallarea radius within \\shortrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Corpse Explosion and Fireball should not be redundant due to corpse requirement',
      ).toBeFalsy();
    });

    it('should not flag spells with different area sizes as redundant', () => {
      const sphere1 = makeMockSphere('Telekinesis', [
        makeMockSpell({
          name: 'Mighty Blastwave',
          rank: 4,
          roles: ['clear'],
          attack: {
            hit: '\\damagerankfive.',
            targeting:
              'Make an attack vs. Reflex against everything in a \\smallarea cone from you.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Universal', [
        makeMockSpell({
          name: 'Mighty Mystic Blast',
          rank: 4,
          roles: ['clear'],
          attack: {
            hit: '\\damagerankfour.',
            targeting: 'Make an attack vs. Reflex against everything in a \\medarea cone from you.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Mighty Blastwave and Mighty Mystic Blast should not be redundant due to area size differences',
      ).toBeFalsy();
    });

    it('should not flag poisons vs instant damage as redundant', () => {
      const sphere1 = makeMockSphere('Toxicology', [
        makeMockSpell({
          name: 'Poison -- Wyvern Venom',
          rank: 3,
          roles: ['execute'],
          attack: {
            hit: 'becomes \\glossterm{poisoned} by wyvern venom.',
            targeting: 'Make an attack vs. Fortitude against one creature.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Vivimancy', [
        makeMockSpell({
          name: 'Blood Calls to Blood',
          rank: 3,
          roles: ['execute'],
          attack: {
            hit: 'takes \\damageranksix.',
            targeting: 'Make an attack vs. Fortitude against one creature.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Poison -- Wyvern Venom and Blood Calls to Blood should not be redundant due to poison condition',
      ).toBeFalsy();
    });

    it('should not flag delayed spells vs immediate spells as redundant', () => {
      const sphere1 = makeMockSphere('Aeromancy', [
        makeMockSpell({
          name: 'Call Dust Devil',
          rank: 3,
          roles: ['clear'],
          attack: {
            hit: '\\damagerankfive.',
            targeting: 'At the start of your next turn, the dust devil forms...',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Aquamancy', [
        makeMockSpell({
          name: 'Fountain',
          rank: 3,
          roles: ['clear'],
          attack: {
            hit: '\\damagerankthree.',
            targeting: 'Make an attack against all enemies within a \\smallarea radius from you.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Call Dust Devil and Fountain should not be redundant due to delayed vs immediate damage',
      ).toBeFalsy();
    });

    it('should prioritize self range parsing over secondary range keywords', () => {
      const spell = makeMockSpell({
        name: 'Fountain',
        rank: 3,
        roles: ['clear'],
        attack: {
          hit: '\\damagerankthree.',
          targeting:
            'Make an attack against all enemies within a \\smallarea radius from you. If there is water within \\shortrange...',
        },
      });
      const profile = buildSpellProfile(spell, 'Aquamancy');
      expect(
        profile.range,
        'Fountain range should be parsed as self, prioritizing "from you" over "\\shortrange"',
      ).toBe('self');
    });

    it('should not flag chain area spells vs single target spells as redundant', () => {
      const sphere1 = makeMockSphere('Electromancy', [
        makeMockSpell({
          name: 'Arc',
          rank: 1,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankone.',
            targeting:
              'Make an attack vs. Fortitude against something within \\shortrange. This attack chains once.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Thaumaturgy', [
        makeMockSpell({
          name: 'Negate',
          rank: 1,
          roles: ['burst'],
          attack: {
            hit: '\\damagerankthree.',
            targeting:
              'Make an attack vs. Fortitude against one creature within \\shortrange. This attack automatically fails if...',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Arc and Negate should not be redundant due to area shape (chain vs single) and failure condition',
      ).toBeFalsy();
    });

    it('should not flag attunement spells vs standard spells as redundant', () => {
      const sphere1 = makeMockSphere('Electromancy', [
        makeMockSpell({
          name: 'Lightning Breath',
          rank: 3,
          roles: ['clear'],
          type: 'Attune',
          attack: {
            hit: '\\damagerankthree.',
            targeting: 'Make an attack vs. Reflex against everything in a line from you.',
          },
        }),
        makeMockSpell({
          name: 'Lightning Bolt',
          rank: 3,
          roles: ['clear'],
          attack: {
            hit: '\\damageranktwo.',
            targeting: 'Make an attack vs. Reflex against everything in a line from you.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Should not report redundancy between attunement and standard spells',
      ).toBeFalsy();
    });

    it('should not flag damaging vs non-damaging spells as redundant', () => {
      const sphere1 = makeMockSphere('Channel Divinity', [
        makeMockSpell({
          name: 'Word of Faith',
          rank: 2,
          roles: ['clear'],
          attack: {
            hit: '\\damagerankone.',
            targeting:
              'Make an attack vs. Mental against all enemies in a \\smallarea radius from you.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Umbramancy', [
        makeMockSpell({
          name: 'Fearsome Shadow Cloak',
          rank: 2,
          roles: ['generator'],
          attack: {
            hit: 'The target is \\briefly \\frightened of you.',
            targeting:
              'Make an attack vs. Mental against all enemies in a \\smallarea radius from you.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Word of Faith and Fearsome Shadow Cloak should not be redundant because one deals damage and the other does not',
      ).toBeFalsy();
    });

    it('should not flag healing vs non-healing spells as redundant', () => {
      const sphere1 = makeMockSphere('Vivimancy', [
        makeMockSpell({
          name: 'Lifesteal',
          rank: 2,
          roles: ['burst', 'healing'],
          attack: {
            hit: '\\damagerankone.',
            injury: 'If you spend stamina, you regain \\hprankfive.',
            targeting: 'Make an attack vs. Fortitude against one creature within \\medrange.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Prayer', [
        makeMockSpell({
          name: 'Inflict Wound',
          rank: 2,
          roles: ['execute'],
          attack: {
            hit: '\\damagerankone.',
            injury: '\\damagerankone again.',
            targeting: 'Make an attack vs. Fortitude against one creature within \\medrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Lifesteal and Inflict Wound should not be redundant because one heals and the other does not',
      ).toBeFalsy();
    });

    it('should not flag growing vs static area spells as redundant', () => {
      const sphere1 = makeMockSphere('Terramancy', [
        makeMockSpell({
          name: 'Volcano',
          rank: 3,
          roles: ['clear'],
          attack: {
            hit: '\\damagerankone.',
            targeting:
              'You create a volcano. The area affected by the volcano increases over time. It affects a \\smallarea radius zone in the first turn.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Pyromancy', [
        makeMockSpell({
          name: 'Fireball',
          rank: 3,
          roles: ['clear'],
          attack: {
            hit: '\\damageranktwo.',
            targeting:
              'Make an attack vs. Reflex against everything in a \\smallarea radius within \\shortrange.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Volcano and Fireball should not be redundant because Volcano area increases over time',
      ).toBeFalsy();
    });

    it('should not flag standard action vs reactive/triggered spells as redundant', () => {
      const sphere1 = makeMockSphere('Channel Divinity', [
        makeMockSpell({
          name: 'Fearful Awe',
          rank: 1,
          roles: ['flash'],
          attack: {
            hit: 'The target is \\briefly \\frightened by you.',
            targeting:
              'Make an attack vs. Mental against all \\glossterm{enemies} in a \\largearea radius from you.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Enchantment', [
        makeMockSpell({
          name: 'Curated Threat',
          rank: 1,
          roles: ['attune'],
          type: 'Attune',
          attack: {
            hit: "The target's assessment of the threat matches your intention.",
            targeting:
              'Whenever an \\glossterm{enemy} enters a \\largearea radius \\glossterm{emanation} from you, make a \\glossterm{reactive attack} vs. Mental against them.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Fearful Awe and Curated Threat should not be redundant due to reactive/triggered difference and different conditions',
      ).toBeFalsy();
    });

    it('should not flag spells with different conditions as redundant', () => {
      const sphere1 = makeMockSphere('Channel Divinity', [
        makeMockSpell({
          name: 'Enduring Fearful Awe',
          rank: 6,
          roles: ['flash'],
          attack: {
            hit: 'The target is \\frightened by you as a \\glossterm{condition}.',
            targeting:
              'Make an attack vs. Mental against all \\glossterm{enemies} in a \\largearea radius from you.',
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Enchantment', [
        makeMockSpell({
          name: 'Intense Fearsome Aura',
          rank: 6,
          roles: ['attune'],
          type: 'Attune (deep)',
          attack: {
            hit: 'The target is \\briefly \\panicked by you.',
            targeting:
              'Whenever an \\glossterm{enemy} enters a \\largearea radius \\glossterm{emanation} from you, make a \\glossterm{reactive attack} vs. Mental against them.',
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Enduring Fearful Awe and Intense Fearsome Aura should not be redundant due to condition differences (frightened vs panicked)',
      ).toBeFalsy();
    });

    it('should not flag Kinetic Rebound (attunement) and Thorns (standard) as redundant', () => {
      const telekinesis = makeMockSphere('Telekinesis', [
        makeMockSpell({
          name: 'Kinetic Rebound',
          rank: 2,
          roles: ['attune'],
          type: 'Attune (deep)',
          attack: {
            hit: '\\damagerankone.',
            targeting:
              'Whenever a creature makes a \\glossterm{melee} attack against you using a free hand or non-\\weapontag{Long} weapon, make a \\glossterm{reactive attack} vs. Brawn against them.',
          },
        }),
      ]);

      const verdamancy = makeMockSphere('Verdamancy', [
        makeMockSpell({
          name: 'Thorns',
          rank: 2,
          roles: ['focus'],
          attack: {
            hit: '\\damageranktwo.',
            targeting: `
              You are \\briefly covered in thorns.
              The thorns grant you \\glossterm{cover} from all attacks.
              In addition, whenever a creature makes a \\glossterm{melee} attack against you using a free hand or non-\\weapontag{Long} weapon, make a \\glossterm{reactive attack} vs. Armor against them.
            `,
          },
        }),
      ]);

      const issues = validateSpellsPairwise([telekinesis, verdamancy]);
      const redundancy = issues.find((issue) => issue.type === 'redundancy');
      expect(
        redundancy,
        'Kinetic Rebound and Thorns should not be redundant due to attunement vs standard duration',
      ).toBeFalsy();
    });
  });

  describe('Strictly superior spells', () => {
    it('should flag Thunderdash vs Flame Dash', () => {
      const sphere1 = makeMockSphere('Electromancy', [
        makeMockSpell({
          name: 'Thunderdash',
          rank: 3,
          roles: ['clear', 'dive'],
          attack: {
            hit: '\\damageranktwo.',
            injury: 'The target is \\briefly \\deafened.',
            halfOnMiss: true,
            targeting: `
              You teleport into an unoccupied destination on a stable surface within \\shortrange.
              Both your departure and arrival with this spell sound like a clap of thunder.
              In addition, make an attack vs. Reflex against everything in a 5 ft.\\ wide line between your starting location and your ending location.
            `,
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Pyromancy', [
        makeMockSpell({
          name: 'Flame Dash',
          rank: 3,
          roles: ['clear', 'dive'],
          attack: {
            hit: '\\damageranktwo.',
            halfOnMiss: true,
            targeting: `
              You teleport into an unoccupied destination on a stable surface within \\shortrange.
              In addition, make an attack vs. Reflex against everything in a 5 ft.\\ wide line between your starting location and your ending location.
            `,
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const superior = issues.find((issue) => issue.type === 'strictly_superior');
      expect(superior, 'Should flag Thunderdash vs Flame Dash').toBeTruthy();
      expect(superior?.spells.includes('Thunderdash')).toBe(true);
      expect(superior?.spells.includes('Flame Dash')).toBe(true);
      expect(superior?.message || '').toMatch(/Thunderdash.*strictly superior.*Flame Dash/);
    });

    it('should not flag as strictly superior if the upgraded spell has a balancing cost factor', () => {
      const sphere1 = makeMockSphere('Electromancy', [
        makeMockSpell({
          name: 'Charged Thunderdash',
          rank: 3,
          roles: ['clear', 'dive'],
          cost: '1 stamina',
          attack: {
            hit: '\\damagerankthree.',
            injury: 'The target is \\briefly \\deafened.',
            halfOnMiss: true,
            targeting: `
                You teleport into an unoccupied destination on a stable surface within \\shortrange.
                In addition, make an attack vs. Reflex against everything in a 5 ft.\\ wide line between your starting location and your ending location.
              `,
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Pyromancy', [
        makeMockSpell({
          name: 'Flame Dash',
          rank: 3,
          roles: ['clear', 'dive'],
          attack: {
            hit: '\\damageranktwo.',
            halfOnMiss: true,
            targeting: `
                You teleport into an unoccupied destination on a stable surface within \\shortrange.
                In addition, make an attack vs. Reflex against everything in a 5 ft.\\ wide line between your starting location and your ending location.
              `,
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const superior = issues.find((issue) => issue.type === 'strictly_superior');
      expect(superior, 'Should not flag when there is a balancing cost factor').toBeFalsy();
    });

    it('should not flag if the better spell has a higher rank', () => {
      const sphere1 = makeMockSphere('Electromancy', [
        makeMockSpell({
          name: 'Greater Thunderdash',
          rank: 4,
          roles: ['clear', 'dive'],
          attack: {
            hit: '\\damagerankthree.',
            injury: 'The target is \\briefly \\deafened.',
            halfOnMiss: true,
            targeting: `
              You teleport into an unoccupied destination on a stable surface within \\shortrange.
              In addition, make an attack vs. Reflex against everything in a 5 ft.\\ wide line between your starting location and your ending location.
            `,
          },
        }),
      ]);

      const sphere2 = makeMockSphere('Pyromancy', [
        makeMockSpell({
          name: 'Flame Dash',
          rank: 3,
          roles: ['clear', 'dive'],
          attack: {
            hit: '\\damageranktwo.',
            halfOnMiss: true,
            targeting: `
              You teleport into an unoccupied destination on a stable surface within \\shortrange.
              In addition, make an attack vs. Reflex against everything in a 5 ft.\\ wide line between your starting location and your ending location.
            `,
          },
        }),
      ]);

      const issues = validateSpellsPairwise([sphere1, sphere2]);
      const superior = issues.find((issue) => issue.type === 'strictly_superior');
      expect(
        superior,
        'Should not flag since rank 4 spell being better than rank 3 is expected',
      ).toBeFalsy();
    });

    describe('user-reported edge cases', () => {
      it('1. Dust Cloud vs Flame Aura (Flame Aura deals damagerankzero)', () => {
        const dustCloud = makeMockSphere('Aeromancy', [
          makeMockSpell({
            name: 'Dust Cloud',
            rank: 3,
            roles: ['flash'],
            attack: {
              hit: 'The target is \\dazzled.',
              targeting:
                'Make an attack vs. Reflex against each creature in a \\smallarea radius within \\shortrange.',
            },
          }),
        ]);

        const flameAura = makeMockSphere('Pyromancy', [
          makeMockSpell({
            name: 'Flame Aura',
            rank: 4,
            roles: ['attune'],
            attack: {
              hit: '\\damagerankzero.',
              targeting: 'Heat constantly radiates in a \\smallarea radius emanation from you.',
            },
          }),
        ]);

        const issues = validateSpellsPairwise([dustCloud, flameAura]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Dust Cloud vs Flame Aura',
        ).toBeFalsy();
      });

      it('2. Garotte vs Mighty Shielding Windblast (Mighty Shielding Windblast shields)', () => {
        const garotte = makeMockSphere('Fabrication', [
          makeMockSpell({
            name: 'Garotte',
            rank: 4,
            roles: ['burst'],
            attack: {
              hit: '\\damageranksix.',
              targeting:
                'Make an attack vs. Brawn and Reflex against one creature within \\shortrange.',
            },
          }),
        ]);

        const windblast = makeMockSphere('Aeromancy', [
          makeMockSpell({
            name: 'Mighty Shielding Windblast',
            rank: 5,
            roles: ['clear', 'turtle'],
            attack: {
              hit: '\\damagerankfive.',
              targeting:
                'Make an attack vs. Brawn and Reflex against all adjacent. Then, you are \\briefly \\shielded.',
            },
          }),
        ]);

        const issues = validateSpellsPairwise([garotte, windblast]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Garotte vs Mighty Shielding Windblast',
        ).toBeFalsy();
      });

      it('3. Desiccate vs Drowning Grasp (conditional accuracy and injury debuff)', () => {
        const desiccate = makeMockSphere('Aquamancy', [
          makeMockSpell({
            name: 'Desiccate',
            rank: 2,
            roles: ['burst'],
            attack: {
              hit: '\\damagerankthree.',
              targeting:
                'Make an attack vs. Fortitude against one creature within \\shortrange. You gain +2 accuracy if target is native to water.',
            },
          }),
        ]);

        const drowningGrasp = makeMockSphere('Aquamancy', [
          makeMockSpell({
            name: 'Drowning Grasp',
            rank: 2,
            roles: ['burst', 'maim'],
            attack: {
              hit: '\\damageranktwo.',
              injury: 'The target becomes unable to breathe air as a \\glossterm{condition}.',
              targeting: 'Make an attack vs. Fortitude against one creature you touch.',
            },
          }),
        ]);

        const issues = validateSpellsPairwise([desiccate, drowningGrasp]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Desiccate vs Drowning Grasp',
        ).toBeFalsy();
      });

      it('4. Aquajet Grasp vs Dark Grasp (Dark Grasp has difficult terrain debuff on injury)', () => {
        const aquajetGrasp = makeMockSphere('Aquamancy', [
          makeMockSpell({
            name: 'Aquajet Grasp',
            rank: 1,
            roles: ['burst', 'maim'],
            attack: {
              hit: '\\damageranktwo.',
              injury: 'You fling it.',
              targeting: 'Make an attack vs. Brawn against one creature you touch.',
            },
          }),
        ]);

        const darkGrasp = makeMockSphere('Umbramancy', [
          makeMockSpell({
            name: 'Dark Grasp',
            rank: 1,
            roles: ['burst', 'maim'],
            attack: {
              hit: '\\damageranktwolow.',
              injury: 'As a condition, target treats dim illumination as difficult terrain.',
              targeting: 'Make an attack vs. Brawn against something adjacent.',
            },
          }),
        ]);

        const issues = validateSpellsPairwise([aquajetGrasp, darkGrasp]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Aquajet Grasp vs Dark Grasp',
        ).toBeFalsy();
      });

      it('5. Entangle vs Windseal (target count and removal drawback)', () => {
        const entangle = makeMockSphere('Verdamancy', [
          makeMockSpell({
            name: 'Entangle',
            rank: 4,
            roles: ['trip'],
            attack: {
              hit: `
                The target is \\briefly \\slowed.
                This effect is immediately removed if the target takes damage from a \\atAcid or \\atFire ability.
              `,
              targeting: `
                Make an attack vs. Brawn against up to two \\glossterm{grounded} creatures within \\medrange.
                You gain a +2 accuracy bonus against each target that is in \\glossterm{undergrowth}.
              `,
            },
          }),
        ]);

        const windseal = makeMockSphere('Aeromancy', [
          makeMockSpell({
            name: 'Windseal',
            rank: 4,
            roles: ['flash'],
            attack: {
              hit: `
                The target is \\briefly \\slowed.
              `,
              targeting: `
                Make an attack vs. Brawn against up to three creatures within \\medrange.
              `,
            },
          }),
        ]);

        const issues = validateSpellsPairwise([entangle, windseal]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Entangle vs Windseal',
        ).toBeFalsy();
      });

      it('6. Mighty Windsnipe vs Distant Magic Missile (half on miss)', () => {
        const windsnipe = makeMockSphere('Aeromancy', [
          makeMockSpell({
            name: 'Mighty Windsnipe',
            rank: 7,
            roles: ['snipe'],
            attack: {
              hit: `
                \\damagerankfive.
              `,
              targeting: 'Make an attack vs. Armor against something within \\distrange.',
            },
          }),
        ]);

        const distantMM = makeMockSphere('Thaumaturgy', [
          makeMockSpell({
            name: 'Distant Magic Missile',
            rank: 7,
            roles: ['burst'],
            attack: {
              hit: `
                \\damagerankfive, and any \\glossterm{extra damage} is doubled.
              `,
              halfOnMiss: true,
              targeting: `
                Make an attack vs. Armor against something within \\longrange.
                This attack ignores \\glossterm{cover} and all \\glossterm{miss chances}.
              `,
            },
          }),
        ]);

        const issues = validateSpellsPairwise([windsnipe, distantMM]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Mighty Windsnipe vs Distant Magic Missile',
        ).toBeFalsy();
      });

      it('7. Asphyxiate vs Living Pyre (damage over time rank adjustment)', () => {
        const asphyxiate = makeMockSphere('Aeromancy', [
          makeMockSpell({
            name: 'Asphyxiate',
            rank: 2,
            roles: ['burst'],
            attack: {
              hit: `
                \\damagerankthree.
              `,
              targeting: `
                Make an attack vs. Fortitude with a \\minus2 accuracy penalty against one creature within \\medrange.
                If the target does not need to breathe air, this attack has no effect.
              `,
            },
          }),
        ]);

        const livingPyre = makeMockSphere('Pyromancy', [
          makeMockSpell({
            name: 'Living Pyre',
            rank: 3,
            roles: ['burn'],
            attack: {
              hit: `
                \\damageranktwo.
                The target also \\briefly \\debuff{burns} for \\damageranktwo.
                Any \\glossterm{extra damage} applies to both the initial damage and the burning damage.
              `,
              targeting: `
                Make an attack vs. Fortitude with a -4 accuracy penalty against a creature within \\medrange.
              `,
            },
          }),
        ]);

        const issues = validateSpellsPairwise([asphyxiate, livingPyre]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Asphyxiate vs Living Pyre',
        ).toBeFalsy();
      });

      it('8. Desiccate vs Shadow Blossom (failure chance defensive buff)', () => {
        const desiccateSpell = makeMockSphere('Aquamancy', [
          makeMockSpell({
            name: 'Desiccate',
            rank: 2,
            roles: ['burst'],
            attack: {
              hit: `
                \\damagerankthree.
              `,
              targeting: `
                Make an attack vs. Fortitude against one creature within \\shortrange.
                You gain a +2 accuracy bonus if the target is native to water.
              `,
            },
          }),
        ]);

        const shadowBlossom = makeMockSphere('Umbramancy', [
          makeMockSpell({
            name: 'Shadow Blossom',
            rank: 2,
            roles: ['clear', 'turtle'],
            attack: {
              hit: `
                \\damageranktwolow.
              `,
              targeting: `
                You must be \\glossterm{shadowed} to cast this spell.
                When you cast this spell, you wrap yourself in shadow.
                All attacks against you \\briefly have a 50\\% \\glossterm{failure chance}.
                During your next turn, you can spend a \\glossterm{standard action} to \\glossterm{teleport} to a location within \\shortrange.
                If you do, make an attack vs. Fortitude against each \\glossterm{enemy} adjacent to you.
              `,
            },
          }),
        ]);

        const issues = validateSpellsPairwise([desiccateSpell, shadowBlossom]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Desiccate vs Shadow Blossom',
        ).toBeFalsy();
      });

      it('9. Massive Windblast vs Massive Blastwave (fling vs higher damage rank)', () => {
        const massiveWindblast = makeMockSphere('Aeromancy', [
          makeMockSpell({
            name: 'Massive Windblast',
            rank: 6,
            roles: ['clear'],
            attack: {
              hit: '\\damagerankfive.',
              halfOnMiss: true,
              targeting:
                'Make an attack vs. Brawn and Reflex against everything in a \\largearea cone from you.',
            },
          }),
        ]);

        const massiveBlastwave = makeMockSphere('Telekinesis', [
          makeMockSpell({
            name: 'Massive Blastwave',
            rank: 6,
            roles: ['clear', 'maim'],
            attack: {
              hit: '\\damagerankfour.',
              injury:
                'You \\glossterm{fling} the target 15 feet away from you. This fling distance is doubled if the target is Medium or smaller.',
              halfOnMiss: true,
              targeting:
                'Make an attack vs. Brawn and Reflex against everything in a \\largearea cone from you.',
            },
          }),
        ]);

        const issues = validateSpellsPairwise([massiveWindblast, massiveBlastwave]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Massive Windblast vs Massive Blastwave',
        ).toBeFalsy();
      });

      it('10. Constraining Bubble vs Drowning Bubble (rank 6, 2 targets vs rank 7, 3 targets, injured requirement)', () => {
        const constrainingBubble = makeMockSphere('Aquamancy', [
          makeMockSpell({
            name: 'Constraining Bubble',
            rank: 6,
            roles: ['softener'],
            attack: {
              hit: 'The target is \\briefly surrounded by a bubble of water. It cannot breathe air, fly, or glide. If it does not have a \\glossterm{swim speed}, it is \\unsteady.',
              targeting:
                'Make an attack vs. Brawn against up to two Huge or smaller creatures within \\medrange.',
            },
          }),
        ]);

        const drowningBubble = makeMockSphere('Aquamancy', [
          makeMockSpell({
            name: 'Drowning Bubble',
            rank: 7,
            roles: ['maim'],
            attack: {
              hit: 'If the target is \\glossterm{injured}, it is surrounded by a bubble of water as a \\glossterm{condition}. It cannot breathe air, fly, or glide.',
              targeting:
                'Make an attack vs. Brawn against up to three Huge or smaller creatures within \\medrange.',
            },
          }),
        ]);

        const issues = validateSpellsPairwise([constrainingBubble, drowningBubble]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Constraining Bubble vs Drowning Bubble',
        ).toBeFalsy();
      });

      it('11. Geyser vs Kindled Fireburst (vertical line vs radius area types)', () => {
        const geyser = makeMockSphere('Aquamancy', [
          makeMockSpell({
            name: 'Geyser',
            rank: 2,
            roles: ['burst', 'hazard'],
            attack: {
              hit: '\\damagerankone.',
              halfOnMiss: true,
              targeting:
                'You create a geyser in a \\medarealong, 5 ft.\\ wide vertical line-shaped \\glossterm{zone} within \\shortrange.',
            },
          }),
        ]);

        const kindledFireburst = makeMockSphere('Pyromancy', [
          makeMockSpell({
            name: 'Kindled Fireburst',
            rank: 2,
            roles: ['burst'],
            attack: {
              hit: '\\damagerankone.',
              halfOnMiss: true,
              targeting:
                'Choose one Tiny or larger active fire within \\shortrange. Make an attack vs. Reflex against everything within an \\smallarea radius from it.',
            },
          }),
        ]);

        const issues = validateSpellsPairwise([geyser, kindledFireburst]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Geyser vs Kindled Fireburst',
        ).toBeFalsy();
      });

      it('13. Slow vs Hostile Timeseal (slowed vs frozen in time/cannot act/returns to normal)', () => {
        const slow = makeMockSphere('Chronomancy', [
          makeMockSpell({
            name: 'Slow',
            rank: 4,
            roles: ['maim'],
            attack: {
              hit: 'If the target is \\glossterm{injured}, it is \\slowed as a \\glossterm{condition}.',
              targeting:
                'Make an attack vs. Mental against all \\glossterm{enemies} in a \\smallarea radius within \\shortrange.',
            },
          }),
        ]);

        const hostileTimeseal = makeMockSphere('Chronomancy', [
          makeMockSpell({
            name: 'Hostile Timeseal',
            rank: 4,
            roles: ['maim'],
            attack: {
              hit: 'If the target is \\glossterm{injured}, it becomes \\briefly frozen in time. It becomes completely immune to all damage, attacks, and effects of any kind. In addition, it cannot act in any way, and the duration of other effects on it does not expire. At the end of your next turn, it returns to normal...',
              targeting:
                'Make an attack vs. Mental against all \\glossterm{enemies} in a \\smallarea radius within \\shortrange.',
            },
          }),
        ]);

        const issues = validateSpellsPairwise([slow, hostileTimeseal]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Slow vs Hostile Timeseal',
        ).toBeFalsy();
      });

      it('14. Whirlwind of Blades vs Mighty Word of Faith (enemiesOnly difference)', () => {
        const whirlwindOfBlades = makeMockSphere('Fabrication', [
          makeMockSpell({
            name: 'Whirlwind of Blades',
            rank: 4,
            roles: ['clear'],
            attack: {
              hit: `\\damagerankfive.`,
              halfOnMiss: true,
              targeting: `
                Make an attack vs. Armor against everything in a \\smallarea radius from you.
              `,
            },
          }),
        ]);

        const mightyWordOfFaith = makeMockSphere('Channel Divinity', [
          makeMockSpell({
            name: 'Mighty Word of Faith',
            rank: 5,
            roles: ['clear'],
            attack: {
              hit: `
                \\damagerankfour.
              `,
              halfOnMiss: true,
              targeting: `
                Make an attack vs. Mental against all \\glossterm{enemies} in a \\smallarea radius from you.
              `,
            },
          }),
        ]);

        const issues = validateSpellsPairwise([whirlwindOfBlades, mightyWordOfFaith]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Whirlwind of Blades vs Mighty Word of Faith',
        ).toBeFalsy();
      });

      it('15. Echoing Fearful Awe vs Cause Fear (brief vs condition)', () => {
        const testSphere = makeMockSphere('Universal', [
          makeMockSpell({
            name: 'Echoing Fearful Awe',
            rank: 4,
            roles: ['flash'] as const,
            attack: {
              hit: 'The target is \\briefly \\frightened by you.',
              targeting:
                'Make an attack vs. Mental against all \\glossterm{enemies} in a \\largearea radius from you.',
            },
          }),
          makeMockSpell({
            name: 'Cause Fear',
            rank: 5,
            roles: ['flash'] as const,
            attack: {
              hit: 'The target is \\frightened by you as a \\glossterm{condition}.',
              targeting:
                'Make an attack vs. Mental against all \\glossterm{enemies} in a \\largearea radius from you.',
            },
          }),
        ]);
        const issues = validateSpellsPairwise([testSphere]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Echoing Fearful Awe vs Cause Fear',
        ).toBeFalsy();
      });

      it('16. Frost Breath vs Flame Breath (delayed damage vs immediate)', () => {
        const testSphere = makeMockSphere('Universal', [
          makeMockSpell({
            name: 'Frost Breath',
            rank: 3,
            roles: ['clear'] as const,
            type: 'Attune',
            attack: {
              hit: 'The target feels a growing chill. At the end of its next turn, it takes \\damagerankfour.',
              halfOnMiss: true,
              targeting:
                "For the duration of this spell, you can breathe cold. You \\briefly can't use this ability again.",
            },
          }),
          makeMockSpell({
            name: 'Flame Breath',
            rank: 3,
            roles: ['clear'] as const,
            type: 'Attune',
            attack: {
              hit: '\\damagerankthree.',
              halfOnMiss: true,
              targeting:
                "For the duration of this spell, you can breathe fire. You \\briefly can't use this ability again.",
            },
          }),
        ]);
        const issues = validateSpellsPairwise([testSphere]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Frost Breath vs Flame Breath',
        ).toBeFalsy();
      });

      it('17. Bleed vs Fleshspike (conditional injury execute vs flat burst)', () => {
        const polymorph = makeMockSphere('Polymorph', [
          makeMockSpell({
            name: 'Bleed',
            rank: 1,
            roles: ['burn', 'execute'] as const,
            attack: {
              hit: '\\damagerankone.',
              injury: 'The target \\briefly \\debuff{bleeds} for \\damagerankone.',
              targeting: 'Make an attack vs. Fortitude against one creature within \\shortrange.',
            },
          }),
          makeMockSpell({
            name: 'Fleshspike',
            rank: 1,
            roles: ['burst'] as const,
            attack: {
              hit: '\\damagerankthree.',
              targeting: `
                You must have a \\glossterm{free hand} to cast this spell.
                Make an attack vs. Armor against an adjacent creature.
              `,
            },
          }),
        ]);
        const issues = validateSpellsPairwise([polymorph]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Bleed vs Fleshspike as strictly superior',
        ).toBeFalsy();
      });

      it('18. Caustic Grasp vs Fleshspike (DoT burn vs direct burst)', () => {
        const sphere = makeMockSphere('TestSphere', [
          makeMockSpell({
            name: 'Caustic Grasp',
            rank: 1,
            roles: ['burn'] as const,
            attack: {
              hit: '\\damagerankone. The target also \\briefly \\debuff{corrodes} for \\damagerankone.',
              targeting: `
                You must have a \\glossterm{free hand} to cast this spell.
                Make an attack vs. Fortitude against something you touch.
              `,
            },
          }),
          makeMockSpell({
            name: 'Fleshspike',
            rank: 1,
            roles: ['burst'] as const,
            attack: {
              hit: '\\damagerankthree.',
              targeting: `
                You must have a \\glossterm{free hand} to cast this spell.
                Make an attack vs. Armor against an adjacent creature.
              `,
            },
          }),
        ]);
        const issues = validateSpellsPairwise([sphere]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Caustic Grasp vs Fleshspike as strictly superior',
        ).toBeFalsy();
      });

      it('19. Ignition vs Burning Grasp (single-target Reflex attack has -1dr modifier)', () => {
        const pyromancy = makeMockSphere('Pyromancy', [
          makeMockSpell({
            name: 'Burning Grasp',
            rank: 2,
            roles: ['burn'],
            scaling: 'damage',
            attack: {
              hit: `
                  \\damagerankone.
                  The target also \\briefly \\debuff{burns} for \\damagerankone.
                `,
              targeting: `
                  You must have a \\glossterm{free hand} to cast this spell.
                  Make an attack vs. Reflex against something you \\glossterm{touch}.
                `,
            },
          }),
          makeMockSpell({
            name: 'Ignition',
            rank: 2,
            roles: ['burn'],
            scaling: 'damage',
            attack: {
              hit: `
                  \\damagerankone.
                  The target also \\debuff{burns} for \\damagerankone as a \\glossterm{condition}.
                `,
              targeting: `
                  Make an attack vs. Fortitude against one creature within \\shortrange.
                `,
            },
          }),
        ]);

        const issues = validateSpellsPairwise([pyromancy]);
        expect(
          issues.find((i) => i.type === 'strictly_superior'),
          'Should not flag Ignition vs Burning Grasp as strictly superior due to single-target Reflex modifier',
        ).toBeFalsy();
      });
    });
  });
});
