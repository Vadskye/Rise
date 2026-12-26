import { beforeEach, describe, expect, it } from 'vitest';
import { getAttrs, setAttrs } from './roll20_shim';
import { resetDefaultCharacterSheet } from '@src/character_sheet/current_character_sheet';

beforeEach(() => {
  resetDefaultCharacterSheet();
});

// Full plate and tower shield
function setStandardFighter() {
  setAttrs({
    armor_usage_class: 'heavy',
    base_class: 'fighter',
    body_armor_defense: 5,
    body_armor_durability: 8,
    body_armor_speed: -10,
    body_armor_vital_rolls: 2,
    shield_armor_defense: 3,
    constitution_at_creation: 2,
    dexterity_at_creation: 2,
    intelligence_at_creation: 0,
    level: 10,
    perception_at_creation: 0,
    strength_at_creation: 3,
    willpower_at_creation: 1,
  });
}

// Mage armor
function setStandardWizard() {
  setAttrs({
    armor_usage_class: 'light',
    base_class: 'wizard',
    body_armor_defense: 2,
    body_armor_durability: 2,
    constitution_at_creation: 0,
    dexterity_at_creation: 1,
    intelligence_at_creation: 3,
    level: 10,
    perception_at_creation: 2,
    strength_at_creation: 0,
    willpower_at_creation: 2,
  });
}

describe('can calculate armor defense', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['armor_defense', 'armor_defense_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        armor_defense: 13,
        armor_defense_explanation: '+5 (level)  +2 (Dex)  +5 (body armor)  +1 (fighter)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['armor_defense', 'armor_defense_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        armor_defense: 8,
        armor_defense_explanation: '+5 (level)  +1 (Dex)  +2 (body armor)',
      });
    });
  });
});

describe('can calculate durability', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['durability', 'durability_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        durability: 16,
        durability_explanation: '+6 (level scaling)  +2 (Con)  +8 (body armor)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['durability', 'durability_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        durability: 8,
        durability_explanation: '+6 (level scaling)  +2 (body armor)',
      });
    });
  });
});

describe('can calculate hit points', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['hit_points_max', 'hit_points_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        hit_points_max: 74,
        hit_points_explanation: '+10 (base)  +64 (4 * durability)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['hit_points_max', 'hit_points_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        hit_points_max: 42,
        hit_points_explanation: '+10 (base)  +32 (4 * durability)',
      });
    });
  });
});

describe('can calculate injury point', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['injury_point', 'injury_point_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        injury_point: 25,
        injury_point_explanation: '+5 (base)  +20 (half (4 * level))',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['injury_point', 'injury_point_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        injury_point: 25,
        injury_point_explanation: '+5 (base)  +20 (half (4 * level))',
      });
    });
  });
});

describe('can calculate fortitude defense', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['fortitude', 'fortitude_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        fortitude: 10,
        fortitude_explanation: '+5 (level)  +2 (Con)  +3 (fighter)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['fortitude', 'fortitude_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        fortitude: 8,
        fortitude_explanation: '+5 (level)  +3 (wizard)',
      });
    });
  });
});

describe('can calculate attunement points', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['attunement_points', 'attunement_points_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        attunement_points: 4,
        attunement_points_explanation: '+4 (fighter)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['attunement_points', 'attunement_points_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        attunement_points: 5,
        attunement_points_explanation: '+5 (wizard)',
      });
    });
  });
});

describe('can calculate insight points', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['insight_points', 'insight_points_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        insight_points: 1,
        insight_points_explanation: '+1 (fighter)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['insight_points', 'insight_points_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        insight_points: 5,
        insight_points_explanation: '+3 (Int)  +2 (wizard)',
      });
    });
  });
});

describe('can calculate maximum stamina', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['maximum_stamina', 'maximum_stamina_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        maximum_stamina: 5,
        maximum_stamina_explanation: '+3 (fighter)  +2 (Con)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['maximum_stamina', 'maximum_stamina_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        maximum_stamina: 2,
        maximum_stamina_explanation: '+2 (wizard)',
      });
    });
  });
});

describe('can calculate speed', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['speed', 'speed_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        speed: 20,
        speed_explanation: '+30 (base speed)  -10 (body armor)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['speed', 'speed_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        speed: 30,
        speed_explanation: '+30 (base speed)',
      });
    });
  });
});

describe('can calculate brawn defense', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['brawn', 'brawn_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        brawn: 11,
        brawn_explanation: '+5 (level)  +3 (Str)  +3 (fighter)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['brawn', 'brawn_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        brawn: 8,
        brawn_explanation: '+5 (level)  +3 (wizard)',
      });
    });
  });
});

describe('can calculate reflex defense', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['reflex', 'reflex_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        reflex: 10,
        reflex_explanation: '+5 (level)  +2 (Dex)  +3 (fighter)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['reflex', 'reflex_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        reflex: 9,
        reflex_explanation: '+5 (level)  +1 (Dex)  +3 (wizard)',
      });
    });
  });
});

describe('can calculate mental defense', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['mental', 'mental_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        mental: 9,
        mental_explanation: '+5 (level)  +1 (Wil)  +3 (fighter)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['mental', 'mental_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        mental: 10,
        mental_explanation: '+5 (level)  +2 (Wil)  +3 (wizard)',
      });
    });
  });
});

describe('can calculate jump distance', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(
      [
        'horizontal_jump_distance',
        'horizontal_jump_distance_explanation',
        'vertical_jump_distance',
      ],
      (attrs) => {
        expect(attrs).toMatchObject({
          horizontal_jump_distance: 10,
          horizontal_jump_distance_explanation: '+5 (base speed / 4)  +5 (strength)',
          vertical_jump_distance: 5,
        });
      },
    );
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(
      [
        'horizontal_jump_distance',
        'horizontal_jump_distance_explanation',
        'vertical_jump_distance',
      ],
      (attrs) => {
        expect(attrs).toMatchObject({
          horizontal_jump_distance: 5,
          horizontal_jump_distance_explanation: '+5 (base speed / 4)',
          vertical_jump_distance: 0,
        });
      },
    );
  });

  it('increases when size increases', () => {
    setAttrs({
      base_speed: 40,
      size: 'large',
      strength_at_creation: 0,
    });
    getAttrs(['horizontal_jump_distance', 'horizontal_jump_distance_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        horizontal_jump_distance: 10,
        horizontal_jump_distance_explanation: '+10 (base speed / 4)',
      });
    });
  });

  it('increases when speed increases', () => {
    setAttrs({
      base_speed: 30,
      size: 'medium',
      speed_permanent_modifier: 10,
      strength_at_creation: 0,
    });
    getAttrs(
      ['horizontal_jump_distance', 'horizontal_jump_distance_explanation', 'speed'],
      (attrs) => {
        expect(attrs).toMatchObject({
          speed: 40,
          horizontal_jump_distance: 10,
          horizontal_jump_distance_explanation: '+10 (base speed / 4)',
        });
      },
    );
  });
});

describe('can calculate magical power', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['magical_power', 'magical_power_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        magical_power: 6,
        magical_power_explanation: '+5 (half level)  +1 (Wil)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['magical_power', 'magical_power_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        magical_power: 7,
        magical_power_explanation: '+5 (half level)  +2 (Wil)',
      });
    });
  });
});

describe('can calculate mundane power', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['mundane_power', 'mundane_power_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        mundane_power: 8,
        mundane_power_explanation: '+5 (half level)  +3 (Str)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['mundane_power', 'mundane_power_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        mundane_power: 5,
        mundane_power_explanation: '+5 (half level)',
      });
    });
  });

  it('for wizard with Precognitive Offense (intelligence for mundane power)', () => {
    setStandardWizard();
    setAttrs({ mundane_power_attribute: 'intelligence' });
    getAttrs(['mundane_power', 'mundane_power_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        mundane_power: 8,
        mundane_power_explanation: '+5 (half level)  +3 (Int)',
      });
    });
  });
});

describe('can calculate stamina penalty', () => {
  it('when stamina is positive', () => {
    setStandardFighter();
    setAttrs({ stamina: 3 });
    getAttrs(['stamina_penalty'], (attrs) => {
      expect(attrs).toMatchObject({
        stamina_penalty: 0,
      });
    });
  });

  it('when stamina is negative', () => {
    setStandardFighter();
    setAttrs({ stamina: -2 });
    getAttrs(['stamina_penalty'], (attrs) => {
      expect(attrs).toMatchObject({
        stamina_penalty: 2,
      });
    });
  });
});

describe('can calculate accuracy', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['accuracy', 'accuracy_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        accuracy: 5,
        accuracy_explanation: '+5 (level)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['accuracy', 'accuracy_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        accuracy: 6,
        accuracy_explanation: '+5 (level)  +1 (Per)',
      });
    });
  });

  it('for wizard using intelligence for accuracy', () => {
    setStandardWizard();
    setAttrs({ accuracy_attribute: 'intelligence' });
    getAttrs(['accuracy', 'accuracy_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        accuracy: 6,
        accuracy_explanation: '+5 (level)  +1.5 (Int)',
      });
    });
  });
});

describe('can calculate brawling accuracy', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['brawling_accuracy', 'brawling_accuracy_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        brawling_accuracy: 6,
        brawling_accuracy_explanation: '+5 (level)  +1.5 (Str)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['brawling_accuracy', 'brawling_accuracy_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        brawling_accuracy: 5,
        brawling_accuracy_explanation: '+5 (level)',
      });
    });
  });
});

describe('can calculate initiative', () => {
  it('with custom modifiers', () => {
    setAttrs({
      dexterity_at_creation: 4,
      initiative_permanent_modifier: 2,
      initiative_permanent_explanation: 'Combat Prediction Feat',
    });
    getAttrs(['initiative', 'initiative_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        initiative: 2,
        initiative_explanation: 'Combat Prediction Feat',
      });
    });
  });
});

describe('can calculate weight limits', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['carrying_strength', 'carrying_strength_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        carrying_strength: 3,
        carrying_strength_explanation: '+3 (strength)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['carrying_strength', 'carrying_strength_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        carrying_strength: 0,
        carrying_strength_explanation: '',
      });
    });
  });
});

describe('can handle abilities known', () => {
  it('can set a known ability with a custom modifier', () => {
    setAttrs({
      combat_styles_known_permanent_modifier: 1,
      combat_styles_known_permanent_explanation: 'from class',
    });
    getAttrs(['has_combat_styles_known', 'combat_styles_known_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        has_combat_styles_known: '1',
        combat_styles_known_explanation: 'from class',
      });
    });
  });

  it('can set a known ability without a custom modifier', () => {
    setAttrs({
      combat_styles_known_permanent_modifier: 0,
      combat_styles_known_permanent_explanation: '',
    });
    getAttrs(['has_combat_styles_known', 'combat_styles_known_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        has_combat_styles_known: '0',
        combat_styles_known_explanation: '',
      });
    });
  });
});

describe('can calculate vital rolls', () => {
  it('for fighter', () => {
    setStandardFighter();
    getAttrs(['vital_rolls', 'vital_rolls_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        vital_rolls: 2,
        vital_rolls_explanation: '+2 (body armor)',
      });
    });
  });

  it('for wizard', () => {
    setStandardWizard();
    getAttrs(['vital_rolls', 'vital_rolls_explanation'], (attrs) => {
      expect(attrs).toMatchObject({
        vital_rolls: 0,
        vital_rolls_explanation: '',
      });
    });
  });
});

describe('can handle strike attacks', () => {
  // const supportedWeaponCount = 4;

  it('calculates total damage for a single weapon strike attack', () => {
    // Set initial character and weapon attributes
    setAttrs({
      // Differentiate mundane power from magical power
      strength_at_creation: 3,
      weapon_0_name: 'Psionic Broadsword',
      weapon_0_extra_damage: '1',
      weapon_0_damage_dice: '1d6',
      // This will create a row ID, which is needed for the global change listener.
      // The `generateRowID` function is mocked by `roll20_shim` to return sequential IDs.
      repeating_strikeattacks_0_attack_name: 'Double Weapon Damage',
      repeating_strikeattacks_0_is_magical: false,
      repeating_strikeattacks_0_attack_extra_damage: '0',
      repeating_strikeattacks_0_weapon_damage_multiplier: '2',
      repeating_strikeattacks_0_damage_multiplier: '1',
    });

    // Trigger a global update; Roll20 does some internal magic to update repeating
    // sections appropriately from a local update, but we can only use the global one.
    setAttrs({
      level: 10,
    });

    getAttrs(['repeating_strikeattacks_0_weapon_0_total_damage'], (attrs) => {
      expect(attrs).toMatchObject({
        repeating_strikeattacks_0_weapon_0_total_damage: '2*(1d6)+4+1+0',
      });
    });
  });
});

describe('can calculate weapon dice increment and update weapon damage', () => {
  it('with custom modifier on weapon dice increment', () => {
    setAttrs({
      weapon_0_name: 'Longsword',
      weapon_0_damage_dice: '1d8',
      weapon_0_heavy: false,
      mundane_power: 4,
      weapon_dice_increment_permanent_modifier: 1,
      weapon_dice_increment_permanent_explanation: 'Mighty Weapon',
    });

    getAttrs(
      ['weapon_dice_increment', 'weapon_0_effective_damage_dice', 'weapon_0_mundane_damage_total'],
      (attrs) => {
        expect(attrs).toMatchObject({
          weapon_dice_increment: 1,
          weapon_0_effective_damage_dice: '1d10',
          weapon_0_mundane_damage_total: '1d10+2',
        });
      },
    );
  });

  it('monster advancement gains weapon dice increment', () => {
    setAttrs({
      is_monster: true,
      level: 7,
      weapon_0_name: 'Claw',
      weapon_0_damage_dice: '1d8',
      weapon_0_heavy: false,
      mundane_power: 0,
      weapon_dice_increment_permanent_modifier: 0,
    });

    getAttrs(['weapon_dice_increment', 'weapon_0_mundane_damage_total'], (attrs) => {
      expect(attrs.weapon_dice_increment).toBe(1);
      expect(attrs.weapon_0_mundane_damage_total).toContain('1d10');
    });
  });

  it('monster at level 13 gains +2 weapon dice increment', () => {
    setAttrs({
      is_monster: true,
      level: 13,
      weapon_0_name: 'Claw',
      weapon_0_damage_dice: '1d8',
      weapon_0_heavy: false,
      mundane_power: 0,
      weapon_dice_increment_permanent_modifier: 0,
    });

    getAttrs(['weapon_dice_increment', 'weapon_0_mundane_damage_total'], (attrs) => {
      expect(attrs.weapon_dice_increment).toBe(2);
      expect(attrs.weapon_0_mundane_damage_total).toContain('2d6');
    });
  });

  it('monster at level 19 gains +3 weapon dice increment', () => {
    setAttrs({
      is_monster: true,
      level: 19,
      weapon_0_name: 'Claw',
      weapon_0_damage_dice: '1d8',
      weapon_0_heavy: false,
      mundane_power: 0,
      weapon_dice_increment_permanent_modifier: 0,
    });

    getAttrs(['weapon_dice_increment', 'weapon_0_mundane_damage_total'], (attrs) => {
      expect(attrs.weapon_dice_increment).toBe(3);
      expect(attrs.weapon_0_mundane_damage_total).toContain('2d8');
    });
  });

  it('strike attacks use effective incremented damage dice', () => {
    setAttrs({
      weapon_0_name: 'Greatsword',
      weapon_0_damage_dice: '2d6',
      weapon_0_extra_damage: '',
      weapon_0_heavy: true,
      mundane_power: 6,
      weapon_dice_increment_permanent_modifier: 1,
      repeating_strikeattacks_0_attack_name: 'Heavy Strike',
      repeating_strikeattacks_0_is_magical: false,
      repeating_strikeattacks_0_attack_extra_damage: '',
      repeating_strikeattacks_0_weapon_damage_multiplier: '1',
      repeating_strikeattacks_0_damage_multiplier: '1',
    });

    // Trigger update
    setAttrs({
      level: 5,
    });

    getAttrs(['repeating_strikeattacks_0_weapon_0_total_damage'], (attrs) => {
      expect(attrs).toMatchObject({
        repeating_strikeattacks_0_weapon_0_total_damage: '2d8+2',
      });
    });
  });
});
