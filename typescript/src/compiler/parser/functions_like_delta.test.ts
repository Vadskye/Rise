import { describe, expect, it } from 'vitest';
import { allCombatStyles } from '@src/abilities/combat_styles';
import { allMysticSpheres } from '@src/abilities/mystic_spheres';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { compileActiveAbility } from '@src/compiler/lower/action_lower';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import {
  applyFunctionsLikeDeltas,
  parseAbilityFromUnit,
} from '@src/compiler/parser/functions_like_delta';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';
import { DicePool } from '@src/core_mechanics/dice_pool';

const combinedIndex = buildAbilityIndex({
  combatStyles: allCombatStyles,
  mysticSpheres: allMysticSpheres,
});

function findSpell(name: string) {
  for (const sphere of allMysticSpheres) {
    const found = sphere.spells.find((s) => s.name === name);
    if (found) {
      return found;
    }
  }
  throw new Error(`Spell not found: ${name}`);
}

function findManeuver(name: string) {
  for (const style of allCombatStyles) {
    const found = style.maneuvers.find((m) => m.name === name);
    if (found) {
      return found;
    }
  }
  throw new Error(`Maneuver not found: ${name}`);
}

describe('functions_like_delta', () => {
  it('promotes mass: true spells from Attune to Attune (target) via caller override', () => {
    const baseParsed = parseActiveAbility(
      'Cost: 1 stamina\nType: Attune\nYou are briefly shielded.',
      'spell:mock_base',
    );
    expect(baseParsed.ok).toBe(true);
    if (!baseParsed.ok) {
      return;
    }

    const massWithType = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: [],
      mass: true,
      callerKey: 'spell:mass mock',
      callerType: { kind: 'attune', target: true },
      callerCost: { kind: 'stamina', amount: 2 },
    });
    expect(massWithType.ok).toBe(true);
    if (!massWithType.ok) {
      return;
    }
    expect(massWithType.ability.sourceKey).toBe('spell:mass mock');
    expect(massWithType.ability.abilityType).toEqual({ kind: 'attune', target: true });
    expect(massWithType.ability.cost).toEqual({ kind: 'stamina', amount: 2 });

    const massInferred = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: [],
      mass: true,
      callerKey: 'spell:mass mock inferred',
    });
    expect(massInferred.ok).toBe(true);
    if (!massInferred.ok) {
      return;
    }
    expect(massInferred.ability.abilityType).toEqual({ kind: 'attune', target: true });

    // Confirm real corpus extraction sets baseNormalizedText & caller type for mass spells
    const massPhasing = findSpell('Mass Phasing Blade');
    const { unit, diagnostics } = extractAbilityUnit('spell', massPhasing, combinedIndex);
    expect(diagnostics).toEqual([]);
    expect(unit.metadata?.functionsLikeBase).toBe('spell:Phasing Blade');
    expect(typeof unit.metadata?.baseNormalizedText).toBe('string');
    expect(unit.metadata?.mass).toBe(true);
    expect(unit.type).toBe('Attune (target)');
  });

  it('merges all 13 maneuver functionsLike deltas via parseAbilityFromUnit', () => {
    const expectedManeuvers = [
      'Stay Down',
      'Sweep and Slam',
      'Takedown',
      'Body Bludgeon+',
      'Strangle',
      'Muzzling Grapple',
      'Muzzling Grapple+',
      'Steal Weapon',
      'Rain of Arrows+',
      'Leap Slam+',
      'Flamboyant Parry',
      'Redirecting Parry',
      'Reflective Parry',
    ];

    for (const name of expectedManeuvers) {
      const maneuver = findManeuver(name);
      const { unit, diagnostics } = extractAbilityUnit('maneuver', maneuver, combinedIndex);
      expect(diagnostics, `${name} extract diagnostics`).toEqual([]);
      expect(unit.metadata?.functionsLikeBase, `${name} functionsLikeBase`).toBeDefined();
      expect(typeof unit.metadata?.baseNormalizedText, `${name} baseNormalizedText`).toBe('string');

      const parsed = parseAbilityFromUnit(unit);
      expect(parsed.ok, `${name} parse result`).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.sourceKey).toBe(unit.unitKey);
      }
    }

    // Spot-check Sweep and Slam damage override and Takedown prone rider
    const sweep = extractAbilityUnit(
      'maneuver',
      findManeuver('Sweep and Slam'),
      combinedIndex,
    ).unit;
    const sweepParsed = parseAbilityFromUnit(sweep);
    expect(sweepParsed.ok).toBe(true);
    if (sweepParsed.ok) {
      expect(sweepParsed.ability.damageFormula?.dice).toEqual(DicePool.xdy(1, 8));
      expect(sweepParsed.ability.damageFormula?.powerFactor).toBe(1);
    }

    const takedown = extractAbilityUnit('maneuver', findManeuver('Takedown'), combinedIndex).unit;
    const takedownParsed = parseAbilityFromUnit(takedown);
    expect(takedownParsed.ok).toBe(true);
    if (takedownParsed.ok) {
      expect(takedownParsed.ability.hitEffects.some((e) => e.effect === 'prone')).toBe(true);
    }
  });

  it('applies spell deltas including damage_upgrade, normal_attunement, and also_briefly_shielded', () => {
    const baseParsed = parseActiveAbility(
      'Type: Attune (deep)\nYou are briefly shielded.',
      'spell:base_shield',
    );
    expect(baseParsed.ok).toBe(true);
    if (!baseParsed.ok) {
      return;
    }

    const normalAttune = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: ['it is a normal attunement instead of a \\glossterm{deep attunement}.'],
      callerKey: 'spell:efficient_shield',
      callerRank: 5,
    });
    expect(normalAttune.ok).toBe(true);
    if (!normalAttune.ok) {
      return;
    }
    expect(normalAttune.ability.abilityType).toEqual({ kind: 'attune' });

    const fireShieldUnit = extractAbilityUnit(
      'spell',
      findSpell('Fire Shield'),
      combinedIndex,
    ).unit;
    const fireShieldParsed = parseAbilityFromUnit(fireShieldUnit);
    expect(fireShieldParsed.ok).toBe(true);
    if (!fireShieldParsed.ok) {
      return;
    }

    const mightyFireShield = applyFunctionsLikeDeltas({
      base: fireShieldParsed.ability,
      exceptThatChain: [
        'the damage increases to \\damageranksix, and any extra damage is doubled.',
      ],
      callerKey: 'spell:mighty fire shield',
      callerRank: 8,
    });
    expect(mightyFireShield.ok).toBe(true);
    if (!mightyFireShield.ok) {
      return;
    }
    expect(mightyFireShield.ability.damageFormula?.doubleExtraDamage).toBe(true);
    expect(mightyFireShield.ability.reactiveAttack?.damageFormula.doubleExtraDamage).toBe(true);
  });

  it('fails closed on unrecognized exceptThat delta prose and unknown trailing sentences', () => {
    const baseParsed = parseActiveAbility('You are briefly shielded.', 'spell:base');
    expect(baseParsed.ok).toBe(true);
    if (!baseParsed.ok) {
      return;
    }

    const res = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: ['the target turns into a sentient turnip for three moons.'],
      callerKey: 'spell:unknown_delta',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reasonCode).toBe('UNPARSED_CLAUSE');
      expect(res.sourceKey).toBe('spell:unknown_delta');
      expect(res.unparsedClauses).toHaveLength(1);
    }

    const trailingUnknown = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: [
        'the damage increases to 2d6 damage + power. In addition, the target dances a polka.',
      ],
      callerKey: 'spell:unknown_trailing',
    });
    expect(trailingUnknown.ok).toBe(false);
    if (!trailingUnknown.ok) {
      expect(trailingUnknown.reasonCode).toBe('UNPARSED_CLAUSE');
      expect(trailingUnknown.unparsedClauses).toEqual(['the target dances a polka']);
    }

    // Bespoke narrative deltas stay fail-closed
    for (const bespokeName of ['Amnesiac Charm', 'Deep Earthen Anchor']) {
      const { unit } = extractAbilityUnit('spell', findSpell(bespokeName), combinedIndex);
      const parsed = parseAbilityFromUnit(unit);
      expect(parsed.ok, `${bespokeName} should fail closed`).toBe(false);
      if (!parsed.ok) {
        expect(parsed.reasonCode).toBe('UNPARSED_CLAUSE');
      }
    }
  });

  it('applies Stage 5f-d multi-sentence spell deltas via applyFunctionsLikeDeltas', () => {
    const baseParsed = parseActiveAbility(
      'Make an attack vs. Fortitude against 1 creature within Medium range. The target takes 1d6 damage + power.',
      'spell:mock_attack_base',
    );
    expect(baseParsed.ok).toBe(true);
    if (!baseParsed.ok) {
      return;
    }

    // Damage increase + injury-condition rider
    const light = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: [
        'the damage increases to 2d6 damage + power. On injury, the target also becomes dazzled as a condition.',
      ],
      callerKey: 'spell:mighty light of divinity',
    });
    expect(light.ok).toBe(true);
    if (light.ok) {
      expect(light.ability.damageFormula?.dice).toEqual(DicePool.xdy(2, 6));
      expect(light.ability.damageFormula?.powerFactor).toBe(1);
      expect(light.ability.injuryEffects).toContainEqual({
        effect: 'dazzled',
        duration: 'condition',
      });
    }

    // Push distance increase with crit distance
    const push = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: ['the push distance increases to 30 feet, or 60 feet on a critical hit.'],
      callerKey: 'spell:intense wind tunnel',
    });
    expect(push.ok).toBe(true);
    if (push.ok) {
      expect(push.ability.spatialRiders).toContainEqual({
        kind: 'push_or_pull_feet',
        direction: 'away',
        feet: 30,
      });
    }

    // Multi-sentence accuracy bonus override + double extra damage
    const aging = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: [
        'the damage increases to 1d6 damage plus 1d6 per 2 power, and any extra damage is doubled. In addition, the accuracy bonus increases to +4.',
      ],
      callerKey: 'spell:mighty unstable aging',
    });
    expect(aging.ok).toBe(true);
    if (aging.ok) {
      expect(aging.ability.damageFormula?.doubleExtraDamage).toBe(true);
      expect(aging.ability.clause.kind).toBe('clause_attack');
      if (aging.ability.clause.kind === 'clause_attack') {
        expect(aging.ability.clause.options?.accuracyModifier).toBe(4);
      }
    }

    // Multi-sentence wall area/range/HP delta
    const waterWall = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: [
        'the area increases to a Large wall of water within Long range. In addition, the hit points of the wall increase to 3 times your power.',
      ],
      callerKey: 'spell:massive wall of water',
    });
    expect(waterWall.ok).toBe(true);
    if (waterWall.ok) {
      expect(waterWall.ability.areaSpec?.size).toBe('large');
      expect(waterWall.ability.areaSpec?.range).toBe('long');
      expect(waterWall.ability.targetRange).toBe('long');
      expect(waterWall.ability.zoneBarrierSpec?.kind).toBe('wall');
    }

    // Multi-sentence target-scope / mass area + immunity note
    const massMind = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: [
        'the attack affects all enemies in a Small within Medium range. If the target would be immune to mind blank, it is also immune to this spell, and vice versa.',
      ],
      callerKey: 'spell:mass mind blank',
    });
    expect(massMind.ok).toBe(true);
    if (massMind.ok) {
      expect(massMind.ability.areaSpec?.selector).toBe('enemies');
      expect(massMind.ability.areaSpec?.size).toBe('small');
      expect(massMind.ability.areaSpec?.range).toBe('medium');
    }

    // Multi-sentence damage + healing increase
    const lifesteal = applyFunctionsLikeDeltas({
      base: baseParsed.ability,
      exceptThatChain: [
        'the damage increases to 1d6 damage plus 1d6 per 2 power, and any extra damage is doubled. In addition, the healing increases to 6d6 hit points plus 1d6 per power.',
      ],
      callerKey: 'spell:mighty lifesteal',
    });
    expect(lifesteal.ok).toBe(true);
    if (lifesteal.ok) {
      expect(lifesteal.ability.damageFormula?.doubleExtraDamage).toBe(true);
      expect(lifesteal.ability.healSpec?.dice).toEqual(DicePool.xdy(6, 6));
      expect(lifesteal.ability.healSpec?.powerMultiplier).toBe(1);
    }
  });

  it('parses 20 of the 22 Stage 5f-d spell deltas from the real corpus', () => {
    const expectedPassing = [
      'Intense Wind Tunnel',
      'Massive Wall of Water',
      'Mighty Light of Divinity',
      'Mighty Frightening Condemnation',
      'Mighty Unstable Aging',
      'Mass Mind Blank',
      'Mighty Psionic Blast',
      'Blade Perimeter',
      'Mystic Bridge',
      'Massive Mystic Barrier',
      'Invulnerable Barrier',
      'Massive Wall of Light',
      'Inescapable Ignition',
      'Massive Pyrohemia',
      'Visions of Omnipresent Doom',
      'Sturdy Wall of Force',
      'Massive Wall of Force',
      'Massive Wall of Stone',
      'Massive Wall of Thorns',
      'Mighty Lifesteal',
    ];

    for (const spellName of expectedPassing) {
      const { unit, diagnostics } = extractAbilityUnit(
        'spell',
        findSpell(spellName),
        combinedIndex,
      );
      expect(diagnostics, `${spellName} extract diagnostics`).toEqual([]);
      const parsed = parseAbilityFromUnit(unit);
      expect(parsed.ok, `${spellName} parse result`).toBe(true);
    }
  });

  it('keeps Fire Shield, Arcane Surge, Haste, and Delayed Fireball lowering cleanly', () => {
    for (const spellName of ['Fire Shield', 'Arcane Surge', 'Haste', 'Delayed Fireball']) {
      const { unit, diagnostics } = extractAbilityUnit(
        'spell',
        findSpell(spellName),
        combinedIndex,
      );
      expect(diagnostics, `${spellName} diagnostics`).toEqual([]);
      const compiled = compileActiveAbility(unit);
      expect(compiled.unitKey).toBe(`spell:${spellName.toLowerCase()}`);
    }
  });
});
