import { describe, expect, it } from 'vitest';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';

describe('spell_creation_mental patterns', () => {
  it('parses item/weapon/armor/shield creation and dismissal clauses', () => {
    expect(
      parseActiveAbility(
        "You can create any one weapon, shield, or body armor that you are proficient with. You can choose whether the item appears in your hand, on your body fully donned, or on the ground at your feet. It disappears when this spell's effect ends. You can attune to this spell any number of times, creating a different item each time. If you spend 10 consecutive minutes without line of effect to the item, your attunement to that item ends and it disappears.",
        'spell:forge',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        'At the start of your turn, you can choose to activate this spell as a free action. When you do, you create a shield that you are proficient with in 1 free hand. The shield can be a standard shield or tower shield, and you can choose whether it is spiked. It is automatically strapped to your arm and cannot be detached. This allows you to use it immediately, but prevents you from using that hand for any other purpose. The shield automatically disappears at the start of your next turn, but you can summon it as long as this ability lasts.',
        'spell:instant shield',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        'You can activate this effect as a minor action. When you do, your attunement to this effect ends and you briefly create a wall of indestructible shields around you. The shields give you cover against all attacks.',
        'spell:desperate shieldwall',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        "Choose 1 pool of unattended, nonmagical water within Short range. This spell creates up to 2 weapons, suits of body armor, or shields from the target pool of water. Its rank cannot exceed your spellcasting rank with this spell. The pool of water targeted must be at least as large as the largest item you create. An item created with this spell functions like a normal item of its type, with 3 exceptions: Any strikes made with a weapon created with this ability have the Cold tag. Any creature wearing body armor created with this ability is resistant to Fire attacks. Whenever a creature using items from this ability is injured by a Fire attack, all of their items from this ability are temporarily destroyed. The items are recreated in the same location at the end of that creature's next turn. If you are using an item created with this spell, you can spend it as if it were an ice crystal. This destroys the item.",
        'spell:icecraft',
      ).ok,
    ).toBe(true);
  });

  it('parses enhancement buffs, defenses, and senses', () => {
    expect(
      parseActiveAbility(
        'You gain a +15 foot enhancement bonus to the range of all of your ranged spells. This does not affect spells that do not have a range listed in feet.',
        'spell:distant spells',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        'You gain blindsense with a 60 foot range, allowing you to sense your surroundings without light. If you already have blindsense, the range of your blindsense increases by 60 feet. In addition, you gain blindsight with a 15 foot range, allowing you to see without light. If you already have blindsight, the range of your blindsight increases by 15 feet.',
        'spell:proprioception',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility('You gain a +1 enhancement bonus to all defenses.', 'spell:divine mantle')
        .ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        'You gain a +2 enhancement bonus to vital rolls and are unaffected by conditions.',
        'spell:divine offering',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        'You can become infused with divine power as a minor action. When you do, you deal 1d6 extra damage this turn.',
        'spell:divine power',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        'You are immune to Compulsion and Emotion attacks.',
        'spell:unwavering faith',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        'While swimming, you gain a +1 enhancement bonus to your Armor and Reflex defenses.',
        'spell:aquatic agility',
      ).ok,
    ).toBe(true);
  });

  it('parses illusion, charm, compulsion, amnesia, fear, and mind clauses', () => {
    expect(
      parseActiveAbility(
        "when the effect ends, the target forgets all events that transpired during the spell's duration. It becomes aware of its surroundings as if waking up from a daydream. The target is not directly aware of any magical influence on its mind, though unusually paranoid or perceptive creatures may deduce that their minds were affected.",
        'spell:amnesiac charm',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        '1d8 damage + power, and the target briefly takes a -2 penalty to its Mental defense.',
        'spell:mind scour',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        '1d8+1d6 damage, and the target briefly suffers 1 of the following effects, chosen randomly: dazzled, frightened by you, goaded by you, or -2 Reflex defense.',
        'spell:chromatic orb',
      ).ok,
    ).toBe(true);

    expect(
      parseActiveAbility(
        'Each target is resistant to Compulsion and Emotion effects. In addition, at the end of its turn, it automatically removes 1 condition from a Compulsion or Emotion effect.',
        'spell:blessing of mental clarity',
      ).ok,
    ).toBe(true);
  });
});
