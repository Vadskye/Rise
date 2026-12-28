import { describe, expect, it } from 'vitest';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';

function parse(raw: string, key: string) {
  return parseActiveAbility(normalizeUnitText(raw), key);
}

describe('spell_movement_polymorph patterns', () => {
  it('parses Aeromancy Skyseal attack, hover fling, and fly-speed restrictions', () => {
    const res = parse(
      'Make an attack vs. Brawn against all Huge or smaller grounded enemies in a Large radius from you. The target is briefly borne aloft by heavy winds. You fling it 5 feet upwards, where it hovers in midair, which normally makes it unsteady. Although it cannot use a walk speed or most other normal movement modes while midair, it gains an average fly speed with a 5 foot height limit that it intuitively knows how to use. Although it can move around in the air with this fly speed, it cannot get lower than 5 feet above the ground. The target does not gain a fly speed.',
      'spell:skyseal',
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ability.areaSpec?.shape).toBe('radius');
      expect(res.ability.areaSpec?.size).toBe('large');
      expect(res.ability.areaSpec?.groundedSameSurface).toBe(true);
      expect(res.ability.spatialRiders).toContainEqual({
        kind: 'fling_feet',
        feet: 5,
        trigger: 'hit',
      });
    }
  });

  it('parses Hurricane clockwise push and upward fling', () => {
    const res = parse(
      'In addition, the target is pushed 15 feet clockwise around you. Its final position should be the same distance from you as its starting position. You also fling the target 15 feet upwards.',
      'spell:hurricane',
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ability.spatialRiders).toContainEqual({
        kind: 'push_or_pull_feet',
        direction: 'clockwise',
        feet: 15,
      });
      expect(res.ability.spatialRiders).toContainEqual({
        kind: 'fling_feet',
        feet: 15,
        trigger: 'hit',
      });
    }
  });

  it('parses Windtheft pull-toward-you rider', () => {
    const res = parse(
      "Make an attack vs. Reflex against 1 object within Medium range. The object must have a weight category of Small or less. If the object is attended by a creature, the attack must also beat the attending creature's Brawn and Reflex defenses. As long as the object is not held in 2 hands or well secured, you fling the object up to 60 feet towards you. You can use a free hand to catch the object if it reaches you.",
      'spell:windtheft',
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ability.spatialRiders).toContainEqual({
        kind: 'push_or_pull_feet',
        direction: 'toward',
        feet: 60,
      });
    }
  });

  it('parses Flight movement mode grant with movement_mode domain tag', () => {
    const res = parse(
      'You gain a slow fly speed with a maximum height of 15 feet.',
      'spell:flight',
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ability.unmodeledDomain).toBe('movement_mode');
    }
  });

  it('parses Natural Weapon cantrip with natural_weapon_form domain tag', () => {
    const res = parse(
      'You gain either 1 bite natural weapon or 2 claws. For details, see Natural Weapons.',
      'cantrip:natural weapon',
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ability.unmodeledDomain).toBe('natural_weapon_form');
    }
  });

  it('parses teleport destination on stable surface as teleport_feet rider', () => {
    const res = parse(
      'You teleport into an unoccupied destination on a stable surface within Short range.',
      'spell:dimension hop',
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ability.spatialRiders).toContainEqual({
        kind: 'teleport_feet',
        feet: 0,
      });
    }
  });

  it('rejects unrecognized movement prose fail-closed', () => {
    const res = parse('You phase sideways into the astral banana dimension.', 'spell:bad_move');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reasonCode).toBe('UNPARSED_CLAUSE');
    }
  });
});
