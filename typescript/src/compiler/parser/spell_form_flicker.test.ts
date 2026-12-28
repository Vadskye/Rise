import { describe, expect, it } from 'vitest';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { DicePool } from '@src/core_mechanics/dice_pool';

function parse(raw: string, key: string) {
  return parseActiveAbility(normalizeUnitText(raw), key);
}

describe('spell_form_flicker patterns', () => {
  it('parses air walk, skate, and skyskate movement clauses', () => {
    const airWalk = parse(
      'You can walk on air up to a foot above the ground. This allows you to ignore difficult terrain from all sources other than creature abilities. The extra height is insufficient to change your space in battle.',
      'spell:air walk',
    );
    expect(airWalk.ok).toBe(true);
    if (airWalk.ok) {
      expect(airWalk.ability.unmodeledDomain).toBe('movement_mode');
    }

    const skate = parse(
      'You can move on top of water as if it were land. This also works on other liquids that can be frozen like water.',
      'spell:skate',
    );
    expect(skate.ok).toBe(true);
    if (skate.ok) {
      expect(skate.ability.unmodeledDomain).toBe('movement_mode');
    }

    const skyskate = parse(
      'Whenever you move using your walk speed, you can leave a trail of ice behind you. The ice lasts briefly before disappearing. While you are leaving a trail of ice behind you, you can move into thin air by walking on your own ice trail, just as if it was solid ground. If you are still standing on your own ice trail when it disappears, you fall. Creatures following closely behind you while you move may also be able to use your ice trail. However, most Large or larger creatures will break the ice trail if they step onto it, which may cause both of you to fall.',
      'spell:skyskate',
    );
    expect(skyskate.ok).toBe(true);
    if (skyskate.ok) {
      expect(skyskate.ability.unmodeledDomain).toBe('movement_mode');
    }
  });

  it('parses phasestep and fluid motion', () => {
    const phasestep = parse(
      'When you move using your speed, you can move through creatures freely. You must still end your movement in an unoccupied space. If you are not able to move normally, such as if you are grappled, this spell does not help you.',
      'spell:phasestep',
    );
    expect(phasestep.ok).toBe(true);
    if (phasestep.ok) {
      expect(phasestep.ability.unmodeledDomain).toBe('movement_mode');
    }

    const fluid = parse(
      'When you move using your speed, you can shapeshift into a rushing flow of water with a volume roughly equal to your normal volume until your movement is complete. You can only transform into water in this way once during your movement, and you return to your normal form at the end of the movement. While transformed into water, you may move wherever water could go. However, you cannot take other actions, such as jumping, attacking, or casting spells. Your speed is halved when moving up a steep slope and doubled when moving down a steep slope. You may move through squares occupied by enemies without penalty. When you transform into water, you stop being grappled. If the water is split, you may reform from anywhere the water has reached, to as little as a single ounce of water. If not even an ounce of water exists contiguously, your body reforms from all of the largest available sections of water, cut into pieces of appropriate size. This usually causes you to die.',
      'spell:fluid motion',
    );
    expect(fluid.ok).toBe(true);
    if (fluid.ok) {
      expect(fluid.ability.unmodeledDomain).toBe('movement_mode');
    }
  });

  it('parses Astral Expanse flicker, return damage, translocation, and transposition typo', () => {
    const banishment = parse(
      'If the target is injured, it flickers to a nearby safe location in the Astral Expanse. It does not return until the end of your next turn. After it returns, it becomes immune to flickering in this way until it finishes a short rest.',
      'spell:banishment',
    );
    expect(banishment.ok).toBe(true);

    const translocation = parse(
      'You teleport the target up to 30 feet.',
      'spell:hostile translocation',
    );
    expect(translocation.ok).toBe(true);
    if (translocation.ok) {
      expect(translocation.ability.spatialRiders).toContainEqual({
        kind: 'teleport_feet',
        feet: 30,
      });
    }

    const jaunt = parse('When it returns, it takes 1d6 damage + half power.', 'spell:astral jaunt');
    expect(jaunt.ok).toBe(true);
    if (jaunt.ok) {
      expect(jaunt.ability.damageFormula).toEqual({
        dice: DicePool.xdy(1, 6),
        powerFactor: 0.5,
      });
    }

    const empowered = parse(
      'When it returns, it takes 3d6 damage plus 1d6 per 2 power, and any extra damage is doubled.',
      'spell:empowered astral jaunt',
    );
    expect(empowered.ok).toBe(true);
    if (empowered.ok) {
      expect(empowered.ability.damageFormula).toEqual({
        dice: DicePool.xdy(3, 6),
        powerPerDie: { die: DicePool.xdy(1, 6), powerPer: 2 },
        doubleExtraDamage: true,
      });
    }

    const instability = parse(
      "At the start of your turn, you may flicker to a nearby safe location in the Astral Expanse as a free action. You do not return until your next turn. After you flicker in this way, you briefly can't flicker with this ability.",
      'spell:astral instability',
    );
    expect(instability.ok).toBe(true);

    const transposition = parse(
      'The number of targets affected by this spell cannot by modified by abilities.',
      'spell:hostile transposition',
    );
    expect(transposition.ok).toBe(true);

    const refuge = parse(
      'Choose yourself or 1 Medium or smaller ally or unattended object within Medium range. You flicker the target into a nearby safe location in the Astral Expanse. When you cast this spell, you choose how many turns the target spends in the Astral Expanse, up to a maximum of 5 turns. It returns at the end of the last turn.',
      'spell:astral refuge',
    );
    expect(refuge.ok).toBe(true);
  });

  it('parses divine might size shifts, tentacles, stonefist, earthbind, shadowstep, and flourishing grass', () => {
    const might = parse(
      'Your size increases by 1 size category. Increasing your size gives you a +1 bonus to Strength for the purpose of determining your weight limits, a -1 penalty to your Reflex defense, and a -4 penalty to your Stealth skill.',
      'spell:divine might',
    );
    expect(might.ok).toBe(true);
    if (might.ok) {
      expect(might.ability.unmodeledDomain).toBe('natural_weapon_form');
    }

    const greaterMight = parse(
      'Your size increases by 2 size categories. This gives you a +2 bonus to Strength for the purpose of determining your weight limits, a -2 penalty to your Reflex defense, and a -10 penalty to Stealth.',
      'spell:greater divine might',
    );
    expect(greaterMight.ok).toBe(true);

    const tentacle = parse(
      'You gain an aqueous tentacle that replaces 1 of your free hands. You can still use it as a free hand with no loss of dexterity, allowing you to manipulate objects up to 10 feet away from you.',
      'spell:aqueous tentacle',
    );
    expect(tentacle.ok).toBe(true);

    const octopus = parse(
      'The tentacles are not dextrous enough to function as free hands. Whenever you make a strike with the tentacles, you can attack with all of the tentacles at once, with each tentacle attacking a different target. Alternately, you can make dual strikes with the tentacles. You cannot make dual strikes by combining the tentacles with any other weapon.',
      'spell:octopus tentacles',
    );
    expect(octopus.ok).toBe(true);

    const stonefist = parse(
      'You gain a stonefist natural weapon that replaces 1 of your free hands. The weapon deals 1d10 bludgeoning damage and has the Impact and Resonating weapon tags.',
      'spell:stonefist',
    );
    expect(stonefist.ok).toBe(true);

    const earthbind = parse(
      'Make an attack vs. Brawn against up to 2 creatures within Medium range that are no more than 60 feet above a stable surface that could support their weight. As a condition, the target is pulled towards the ground with great force, approximately doubling the gravity it experiences. It is unable to use any fly speed or glide speed, and its jump distance is halved. Standing up from a prone position costs its full speed rather than only half its speed.',
      'spell:earthbind',
    );
    expect(earthbind.ok).toBe(true);
    if (earthbind.ok) {
      expect(earthbind.ability.defenses).toEqual(['brawn']);
    }

    const shadowstep = parse(
      'It has no verbal components. You teleport into an unoccupied location within Short range on a stable surface that can support your weight. If you would not be shadowed in that location, this teleportation fails without effect. Unlike most teleportation effects, both your departure and arrival with this spell are silent.',
      'spell:shadowstep slice',
    );
    expect(shadowstep.ok).toBe(true);
    if (shadowstep.ok) {
      expect(shadowstep.ability.spatialRiders).toContainEqual({
        kind: 'teleport_feet',
        feet: 0,
      });
    }

    const grass = parse(
      'At the start of your turn, you may choose to cause grass to extend out onto the ground in your space as a free action. Whenever your location changes by any means, the grass disappears.',
      'spell:flourishing grass',
    );
    expect(grass.ok).toBe(true);
    if (grass.ok) {
      expect(grass.ability.unmodeledDomain).toBe('non_combat_utility');
    }
  });

  it('rejects unrecognized form/flicker prose fail-closed', () => {
    const res = parse(
      'You flicker sideways into a marshmallow pocket dimension.',
      'spell:bad_flicker',
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reasonCode).toBe('UNPARSED_CLAUSE');
    }
  });
});
