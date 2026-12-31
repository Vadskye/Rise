import { describe, expect, it } from 'vitest';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import type { ParsedAbility } from '@src/compiler/parser/ability_parser_types';
import { applyPart3SpellSpec } from '@src/compiler/parser/spell_part3_specs';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';

type LowerMeta = Parameters<typeof lowerActiveAbility>[1];

function makeMovementStub(name: string): ParsedAbility {
  return {
    sourceKey: `spell:${name}`,
    clause: { kind: 'clause_sequence', clauses: [] },
    abilityType: { kind: 'attune' },
    boilerplateConstants: [],
    dotSpecs: [],
    preEffects: [],
    postEffects: [],
    hitEffects: [],
    injuryEffects: [],
    rankUpgrades: [],
    unmodeledDomain: 'movement_mode',
  };
}

function makeSpellMeta(name: string): LowerMeta {
  return {
    corpus: 'spell',
    unitKey: `spell:${name}`,
    name,
    usageTime: 'standard',
  };
}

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

describe('Part 3 Step 3: 34 movement, phasing, flicker & dash spells', () => {
  const DASH_ATTACK_SPELLS = [
    'lightbeam dash',
    'distant lightbeam dash',
    'thunderdash',
    'distant thunderdash',
    'shadowstep slice',
    'shadowstep flurry',
    'surfing slam',
    'mighty surfing slam',
  ] as const;

  const SELF_BUFF_SPELLS = [
    'agile flight',
    'flight',
    'levitate',
    'rapid flight',
    'wings of the phoenix',
    'aquatic agility',
    'aqueous form',
    'earthglide',
    'rapid earthglide',
    'solid earthglide',
    'malleable body',
    'mistform',
    'air walk',
    'dimension walk',
    'fluid motion',
    'greater phasestep',
    'phasestep',
    'misty step',
    'personal gravitation',
    'distant personal gravitation',
    'updraft',
    'astral instability',
    'astral refuge',
    'delay teleportation',
    'tactical translocation',
    'time lock -- location',
  ] as const;

  it('lowers all 8 dash/teleport attacks with cleared unmodeledDomain', () => {
    for (const name of DASH_ATTACK_SPELLS) {
      const parsed = applyPart3SpellSpec(makeMovementStub(name), `spell:${name}`);
      expect(parsed.unmodeledDomain).toBeUndefined();
      const lowered = lowerActiveAbility(parsed, makeSpellMeta(name));
      expect(lowered.status).toBe('complete');
      expect(lowered.output?.kind).toBe('attack');
    }
  });

  it('lowers all 26 movement, phasing, gravity, and flicker spells to self_buff', () => {
    for (const name of SELF_BUFF_SPELLS) {
      const parsed = applyPart3SpellSpec(makeMovementStub(name), `spell:${name}`);
      expect(parsed.unmodeledDomain).toBeUndefined();
      expect(parsed.movementSpec).toBeDefined();
      const lowered = lowerActiveAbility(parsed, makeSpellMeta(name));
      expect(lowered.status).toBe('complete');
      expect(lowered.output?.kind).toBe('self_buff');
    }
  });

  it('forwards flight, phasing, grappleEscapeFree, swim, gravity, push, and flicker fields accurately', () => {
    const agile = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('agile flight'), 'spell:agile flight'),
      makeSpellMeta('agile flight'),
    );
    expect(agile.output?.kind === 'self_buff' && agile.output.movementModes).toEqual(['fly']);
    expect(agile.output?.kind === 'self_buff' && agile.output.flightUnsteady).toBe(false);

    const stdFlight = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('flight'), 'spell:flight'),
      makeSpellMeta('flight'),
    );
    expect(stdFlight.output?.kind === 'self_buff' && stdFlight.output.flightUnsteady).toBe(true);

    const greaterPhase = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('greater phasestep'), 'spell:greater phasestep'),
      makeSpellMeta('greater phasestep'),
    );
    expect(greaterPhase.output?.kind === 'self_buff' && greaterPhase.output.phasing).toBe(
      'creatures_and_thin_objects',
    );

    const fluid = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('fluid motion'), 'spell:fluid motion'),
      makeSpellMeta('fluid motion'),
    );
    expect(fluid.output?.kind === 'self_buff' && fluid.output.grappleEscapeFree).toBe(true);

    const aquatic = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('aquatic agility'), 'spell:aquatic agility'),
      makeSpellMeta('aquatic agility'),
    );
    expect(aquatic.output?.kind === 'self_buff' && aquatic.output.swimDefenseBonus).toBe(1);

    const updraft = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('updraft'), 'spell:updraft'),
      makeSpellMeta('updraft'),
    );
    expect(updraft.output?.kind === 'self_buff' && updraft.output.pushDistanceBonusFt).toBe(10);

    const grav = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('personal gravitation'), 'spell:personal gravitation'),
      makeSpellMeta('personal gravitation'),
    );
    expect(grav.output?.kind === 'self_buff' && grav.output.gravityAnchorActive).toBe(true);

    const timeLock = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('time lock -- location'), 'spell:time lock -- location'),
      makeSpellMeta('time lock -- location'),
    );
    expect(timeLock.output?.kind === 'self_buff' && timeLock.output.flickerActive).toBe(true);
    expect(timeLock.output?.kind === 'self_buff' && timeLock.output.missChanceValue).toBe(0.5);

    const shadowSlice = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('shadowstep slice'), 'spell:shadowstep slice'),
      makeSpellMeta('shadowstep slice'),
    );
    expect(shadowSlice.output?.kind === 'attack' && shadowSlice.output.useHigherPower).toBe(true);

    const thunder = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('thunderdash'), 'spell:thunderdash'),
      makeSpellMeta('thunderdash'),
    );
    expect(thunder.output?.kind === 'attack' && thunder.output.defenses).toEqual(['fortitude']);

    const delayTp = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('delay teleportation'), 'spell:delay teleportation'),
      makeSpellMeta('delay teleportation'),
    );
    expect(delayTp.output?.kind === 'self_buff' && delayTp.output.teleportDelayAura).toBe(true);
  });
});

describe('Part 3 Step 4: 25 polymorph, size-delta & natural-weapon spells', () => {
  const MISROUTED_ATTACK_SPELLS = [
    'extended claw',
    'flesh-rending claw',
    'twisting claw',
    'acid breath',
    'massive acid breath',
  ] as const;

  const SELF_BUFF_POLYMORPH_SPELLS = [
    'divine might',
    'greater divine might',
    'enlarge',
    'greater enlarge',
    'mass enlarge',
    'shrink',
    'greater shrink',
    'mass shrink',
    'aqueous tentacle',
    'mass aqueous tentacle',
    'mighty aqueous tentacle',
    'stonefist',
    'mass stonefist',
    'mighty stonefist',
    'vine tentacle',
    'mighty vine tentacle',
    'octopus tentacles',
    'form of the snake',
    'form of the wolf',
    'shadowform',
  ] as const;

  it('lowers all 5 misrouted attacks with cleared unmodeledDomain', () => {
    for (const name of MISROUTED_ATTACK_SPELLS) {
      const parsed = applyPart3SpellSpec(makeMovementStub(name), `spell:${name}`);
      expect(parsed.unmodeledDomain).toBeUndefined();
      const lowered = lowerActiveAbility(parsed, makeSpellMeta(name));
      expect(lowered.status).toBe('complete');
      expect(lowered.output?.kind).toBe('attack');
    }
  });

  it('lowers all 20 size-delta, natural-weapon, and form spells to self_buff', () => {
    for (const name of SELF_BUFF_POLYMORPH_SPELLS) {
      const parsed = applyPart3SpellSpec(makeMovementStub(name), `spell:${name}`);
      expect(parsed.unmodeledDomain).toBeUndefined();
      expect(parsed.polymorphSpec).toBeDefined();
      const lowered = lowerActiveAbility(parsed, makeSpellMeta(name));
      expect(lowered.status).toBe('complete');
      expect(lowered.output?.kind).toBe('self_buff');
    }
  });

  it('verifies enlarge vs divine might Brawn diff, stonefist, octopus tentacles, shadowform, and acid breath', () => {
    const enlarge = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('enlarge'), 'spell:enlarge'),
      makeSpellMeta('enlarge'),
    );
    expect(enlarge.output?.kind === 'self_buff' && enlarge.output.sizeDelta).toBe(1);
    expect(enlarge.output?.kind === 'self_buff' && enlarge.output.speedBonus).toBe(-10);
    expect(enlarge.output?.kind === 'self_buff' && enlarge.output.defenseModifiers).toEqual([
      { defense: 'brawn', value: 1, sourceKind: 'misc' },
      { defense: 'reflex', value: -1, sourceKind: 'misc' },
    ]);

    const divineMight = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('divine might'), 'spell:divine might'),
      makeSpellMeta('divine might'),
    );
    expect(divineMight.output?.kind === 'self_buff' && divineMight.output.sizeDelta).toBe(1);
    expect(divineMight.output?.kind === 'self_buff' && divineMight.output.speedBonus).toBe(-10);
    expect(divineMight.output?.kind === 'self_buff' && divineMight.output.defenseModifiers).toEqual(
      [{ defense: 'reflex', value: -1, sourceKind: 'misc' }],
    );

    const stonefist = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('stonefist'), 'spell:stonefist'),
      makeSpellMeta('stonefist'),
    );
    expect(
      stonefist.output?.kind === 'self_buff' && stonefist.output.naturalWeaponOverlay?.isImpact,
    ).toBe(true);
    expect(
      stonefist.output?.kind === 'self_buff' &&
        stonefist.output.naturalWeaponOverlay?.replacesFreeHand,
    ).toBe(true);

    const massStonefist = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('mass stonefist'), 'spell:mass stonefist'),
      makeSpellMeta('mass stonefist'),
    );
    expect(massStonefist.output?.kind === 'self_buff' && massStonefist.output.targetScope).toBe(
      'self_and_allies',
    );

    const octopus = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('octopus tentacles'), 'spell:octopus tentacles'),
      makeSpellMeta('octopus tentacles'),
    );
    expect(
      octopus.output?.kind === 'self_buff' && octopus.output.naturalWeaponOverlay?.sweepingCount,
    ).toBe(7);

    const shadowform = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('shadowform'), 'spell:shadowform'),
      makeSpellMeta('shadowform'),
    );
    expect(shadowform.output?.kind === 'self_buff' && shadowform.output.phasing).toBe('creatures');
    expect(shadowform.output?.kind === 'self_buff' && shadowform.output.movementModes).toEqual([
      'climb',
    ]);
    expect(shadowform.output?.kind === 'self_buff' && shadowform.output.missChanceValue).toBe(0.2);
    expect(
      shadowform.output?.kind === 'self_buff' && shadowform.output.missChanceRequiresShadowed,
    ).toBe(true);
    expect(
      shadowform.output?.kind === 'self_buff' &&
        shadowform.output.effects.some((e) => e.effectId === 'prone'),
    ).toBe(true);

    const acidBreath = lowerActiveAbility(
      applyPart3SpellSpec(makeMovementStub('acid breath'), 'spell:acid breath'),
      makeSpellMeta('acid breath'),
    );
    expect(acidBreath.output?.kind === 'attack' && acidBreath.output.defenses).toEqual([
      'fortitude',
      'reflex',
    ]);
    expect(acidBreath.output?.kind === 'attack' && acidBreath.output.areaShape).toBe('cone');
    expect(acidBreath.output?.kind === 'attack' && acidBreath.output.areaSize).toBe('medium');
    expect(acidBreath.output?.kind === 'attack' && acidBreath.output.powerMultiplier).toBe(0.5);
  });
});
