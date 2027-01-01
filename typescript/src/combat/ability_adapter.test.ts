import { beforeEach, describe, expect, it } from 'vitest';
import { standardizeManeuver, standardizeSpell } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import {
  clearAllCharacterSheets,
  createCharacterSheet,
} from '@src/character_sheet/current_character_sheet';
import {
  adaptActiveAbilityToActionSpec,
  adaptDefaultAttackToActionSpec,
  enrichCompiledAttackFromAbility,
  parseStaminaCost,
  snapshotCreature,
} from '@src/combat/ability_adapter';
import { getDefaultAttack } from '@src/combat/combat_turn';
import { normalizeTagString } from '@src/core_mechanics/tag_utils';
import { getRawWeaponTags } from '@src/monsters/weapons';

let nextSheetId = 0;

function makePc(baseClass: 'fighter' | 'monk' | 'rogue' | 'wizard', level: number): Creature {
  const sheet = createCharacterSheet(`${baseClass}_${level}_${nextSheetId++}`);
  const creature = new Creature(sheet);
  creature.setProperties({
    name: `Test ${baseClass}`,
    alignment: 'neutral',
    base_class: baseClass,
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    elite: false,
    level,
    size: 'medium',
  });
  creature.setBaseAttributes([3, 3, 2, 2, 2, 2]);
  return creature;
}

function makeMonster(size: 'medium' | 'huge' = 'medium'): Creature {
  const sheet = createCharacterSheet(`monster_${size}_${nextSheetId++}`);
  const creature = new Creature(sheet);
  creature.setProperties({
    name: 'Test Brute',
    alignment: 'chaotic evil',
    base_class: 'brute',
    creature_origin: 'natural',
    creature_types: ['beast'],
    elite: false,
    monster_type: 'standard',
    level: 7,
    size,
  });
  creature.setBaseAttributes([4, 2, 3, 0, 2, 0]);
  return creature;
}

beforeEach(() => {
  clearAllCharacterSheets();
});

describe('normalizeTagString and getRawWeaponTags', () => {
  it('strips LaTeX macros, braces, whitespace, and lowercases tag strings', () => {
    expect(normalizeTagString('\\atCreation')).toBe('creation');
    expect(normalizeTagString(' \\glossterm{mundane} ')).toBe('mundane');
    expect(normalizeTagString('\\abilitytag{Impact}')).toBe('impact');
    expect(normalizeTagString('\\weapontag{Light}')).toBe('light');
  });

  it('returns unfiltered raw weapon tags from STANDARD_WEAPONS', () => {
    expect(getRawWeaponTags('smallsword')).toContain('Light');
    expect(getRawWeaponTags('greatsword')).toContain('Heavy');
    expect(getRawWeaponTags('broadsword')).toContain('Versatile Grip');
    expect(getRawWeaponTags('warhammer')).toContain('Impact');
    expect(getRawWeaponTags('kama')).toContain('Keen');
    expect(getRawWeaponTags('sap')).toContain('Subdual');
    expect(
      getRawWeaponTags('longbow').some((t) => typeof t === 'object' && t.kind === 'Projectile'),
    ).toBe(true);
    expect(
      getRawWeaponTags('spear').some((t) => typeof t === 'object' && t.kind === 'Thrown'),
    ).toBe(true);
    expect(
      getRawWeaponTags('greatsword').some((t) => typeof t === 'object' && t.kind === 'Sweeping'),
    ).toBe(true);
  });
});

describe('parseStaminaCost', () => {
  it('parses numeric stamina costs from ability.cost and boolean flag, ignoring optional/target-paid/monsters', () => {
    const paid = standardizeManeuver({
      name: 'Power Swing',
      rank: 1,
      roles: ['burst'],
      cost: 'One \\glossterm{stamina}.',
      effect: 'Make a melee strike.',
    });
    expect(parseStaminaCost(paid, false)).toBe(1);
    expect(parseStaminaCost(paid, true)).toBe(0);

    const twoStamina = standardizeManeuver({
      name: 'Burst',
      rank: 3,
      roles: ['burst'],
      cost: 'Two \\glossterm{stamina}, and you are \\dazed as a \\glossterm{condition}.',
      effect: 'Make a melee strike.',
    });
    expect(parseStaminaCost(twoStamina, false)).toBe(2);

    const optional = standardizeSpell({
      name: 'Flexible Cast',
      rank: 1,
      roles: ['burst'],
      cost: 'One optional \\glossterm{stamina} (see text).',
      effect: 'Deal \\damagerankone damage vs. Reflex.',
    });
    expect(parseStaminaCost(optional, false)).toBe(0);

    const minorOptional = standardizeSpell({
      name: 'Quick Cast',
      rank: 1,
      roles: ['burst'],
      cost: 'You can spend one \\glossterm{stamina} to use this ability as a \\glossterm{minor action}.',
      effect: 'Deal \\damagerankone damage vs. Reflex.',
    });
    expect(parseStaminaCost(minorOptional, false)).toBe(0);

    const fromTarget = standardizeSpell({
      name: 'Drain',
      rank: 1,
      roles: ['hazard'],
      cost: 'One \\glossterm{stamina} from the target.',
      effect: 'Deal \\damagerankone damage vs. Fortitude.',
    });
    expect(parseStaminaCost(fromTarget, false)).toBe(0);

    const boolFlag = standardizeManeuver({
      name: 'Flagged',
      rank: 1,
      roles: ['burst'],
      staminaCost: true,
      effect: 'Make a melee strike.',
    });
    expect(parseStaminaCost(boolFlag, false)).toBe(1);
  });
});

describe('snapshotCreature', () => {
  it('expands legacy plural weapons into two singular WeaponSnapshot entries and adds size-based Sweeping', () => {
    const rogue = makePc('rogue', 4);
    rogue.addWeapon('smallswords');
    const rogueSnap = snapshotCreature(rogue, 'PCs', []);

    expect(rogueSnap.weapons.map((w) => w.name)).toEqual(['smallsword', 'smallsword']);
    expect(rogueSnap.weapons[0].isLight).toBe(true);
    expect(rogueSnap.weapons[0].accuracy).toBe(1);
    expect(rogueSnap.weapons[0].damageDice.toString()).toBe('1d4');
    expect(rogueSnap.isMonster).toBe(false);
    expect(rogueSnap.maxAttunementPoints).toBe(rogue.attunement_points);

    const monster = makeMonster('huge');
    monster.addWeapon('claws');
    monster.addImmunity('\\atCreation, \\glossterm{mundane}');
    monster.addResistant('Cold, Earth');
    monster.addVulnerability('Fire');
    const monsterSnap = snapshotCreature(monster, 'Monsters', []);

    expect(monsterSnap.isMonster).toBe(true);
    expect(monsterSnap.weapons.map((w) => w.name)).toEqual(['claw', 'claw']);
    // Huge size adds Sweeping (1) to each weapon.
    expect(monsterSnap.weapons[0].sweepingCount).toBe(1);
    expect(monsterSnap.tagDefenses.immune.has('creation')).toBe(true);
    expect(monsterSnap.tagDefenses.immune.has('mundane')).toBe(true);
    expect(monsterSnap.tagDefenses.resistant.has('cold')).toBe(true);
    expect(monsterSnap.tagDefenses.resistant.has('earth')).toBe(true);
    expect(monsterSnap.tagDefenses.vulnerable.has('fire')).toBe(true);
  });

  it('infers unarmed fists from active abilities when no weapons are equipped (Monk)', () => {
    const monk = makePc('monk', 1);
    monk.addWeaponMult('fists');
    const snap = snapshotCreature(monk, 'PCs', []);

    expect(snap.weapons.map((w) => w.name)).toEqual(['fist', 'fist']);
    expect(snap.weapons[0].isLight).toBe(false);
    expect(snap.weapons[0].damageDice.toString()).toBe('1d6');
  });
});

describe('adaptActiveAbilityToActionSpec', () => {
  it('decomposes strike damage without double-baking power or mutating input ability', () => {
    const fighter = makePc('fighter', 7); // Rank 3
    fighter.addWeapon('warhammer'); // Impact, Versatile Grip, acc -1, 1d8, powerMult 0.5
    const snap = snapshotCreature(fighter, 'PCs', []);

    const maneuver = standardizeManeuver({
      name: 'Crushing Blow',
      rank: 1,
      roles: ['burst'],
      cost: 'One \\glossterm{stamina}.',
      scaling: 'double_accuracy',
      tags: ['Brawling'],
      effect: 'Make a melee strike. The strike deals double weapon damage and 3 extra damage.',
    });
    expect(maneuver.weapon).toBeUndefined();

    const spec = adaptActiveAbilityToActionSpec(maneuver, fighter, snap.weapons);
    expect(spec).not.toBeNull();
    // Original ability must not be mutated by adaptActiveAbilityToActionSpec.
    expect(maneuver.weapon).toBeUndefined();

    expect(spec!.isStrike).toBe(true);
    expect(spec!.isBrawling).toBe(true);
    expect(spec!.weaponAccuracy).toBe(-1);
    expect(spec!.scalingAccuracyBonus).toBe(4); // 2 * (rank 3 - rank 1)
    expect(spec!.damageDice.toString()).toBe('1d8'); // Un-multiplied weapon dice
    expect(spec!.weaponMultiplier).toBe(2);
    expect(spec!.globalMultiplier).toBe(1);
    expect(spec!.powerMultiplier).toBe(0.5);
    expect(spec!.extraDamageFlat).toBe(3);
    expect(spec!.impactMissThreshold).toBe(5);
    expect(spec!.staminaCost).toBe(1);
    expect(spec!.sourceKind).toBe('maneuver');
    expect(spec!.weaponIndex).toBe(0);
  });

  it('binds weaponIndex to the matching weapon snapshot and omits it for synthesized fallbacks', () => {
    const fighter = makePc('fighter', 7);
    fighter.addWeapon('smallsword');
    fighter.addWeapon('warhammer');
    const snap = snapshotCreature(fighter, 'PCs', []);

    const offhandStrike = standardizeManeuver({
      name: 'Hammer Blow',
      rank: 1,
      roles: ['burst'],
      weapon: 'warhammer',
      effect: 'Make a melee strike.',
    });
    const offhandSpec = adaptActiveAbilityToActionSpec(offhandStrike, fighter, snap.weapons);
    expect(offhandSpec!.weaponIndex).toBe(1);

    const fallbackStrike = standardizeManeuver({
      name: 'Fallback Claw',
      rank: 1,
      roles: ['burst'],
      weapon: 'greatsword',
      effect: 'Make a melee strike.',
    });
    const fallbackSpec = adaptActiveAbilityToActionSpec(fallbackStrike, fighter, snap.weapons);
    expect(fallbackSpec!.weaponIndex).toBeUndefined();
  });

  it('omits implicit Mighty Maneuver scaling when addManeuver is called with defaultScaling: false', () => {
    const fighterDefault = makePc('fighter', 7); // Rank 3
    fighterDefault.addManeuver('Ground Slam'); // Rank 1 strike maneuver
    expect(fighterDefault.getActiveAbility('Ground Slam')?.scaling).toBe('damage');

    const fighterOptOut = makePc('fighter', 7);
    fighterOptOut.addManeuver('Ground Slam', { defaultScaling: false });
    expect(fighterOptOut.getActiveAbility('Ground Slam')?.scaling).toBeUndefined();
  });

  it('normalizes plural weapons on strike abilities and preserves spell DR pools with powerMultiplier = 0', () => {
    const monster = makeMonster('huge');
    monster.addWeapon('fists');
    const monsterSnap = snapshotCreature(monster, 'Monsters', []);
    const slam = standardizeManeuver({
      name: 'Steady Slam+',
      rank: 1,
      roles: ['burst'],
      tags: ['Impact'],
      weapon: 'fists',
      cost: 'One \\glossterm{stamina}.',
      effect: 'Make a melee strike. It deals double damage.',
    });
    const slamSpec = adaptActiveAbilityToActionSpec(slam, monster, monsterSnap.weapons);
    expect(slam.weapon).toBe('fists');
    expect(slamSpec!.damageDice.toString()).toBe('1d8'); // 1d6 stepped +1 for level 7 monster
    expect(slamSpec!.globalMultiplier).toBe(2);
    expect(slamSpec!.impactMissThreshold).toBe(5);
    expect(slamSpec!.sweepingCount).toBe(1);
    expect(slamSpec!.staminaCost).toBe(0); // Monsters pay 0 stamina.

    const wizard = makePc('wizard', 4);
    const spell = standardizeSpell({
      name: 'Fire Burst',
      rank: 1,
      roles: ['burst'],
      tags: ['Fire'],
      attack: {
        targeting: 'Small radius within \\shortrange vs. Reflex.',
        hit: 'Deal \\damageranktwo damage.',
        halfOnMiss: true,
      },
    });
    const spellSpec = adaptActiveAbilityToActionSpec(spell, wizard, []);
    expect(spellSpec).not.toBeNull();
    expect(spellSpec!.isStrike).toBe(false);
    expect(spellSpec!.powerMultiplier).toBe(0);
    expect(spellSpec!.halfOnMiss).toBe(true);
    expect(spellSpec!.tags).toEqual(['Fire']);
    expect(spellSpec!.sourceKind).toBe('spell');
  });

  it('adapts default attacks cleanly', () => {
    const fighter = makePc('fighter', 4);
    const def = getDefaultAttack(fighter);
    const spec = adaptDefaultAttackToActionSpec(def, fighter);
    expect(spec.sourceKind).toBe('default');
    expect(spec.powerMultiplier).toBe(0);
    expect(spec.damageDice).toBe(def.damage);
  });

  it('auto-binds unbound strike abilities to best weapon instead of shield', () => {
    const fighter = makePc('fighter', 5);
    fighter.addWeapon('standard shield');
    fighter.addWeapon('heavy pick');
    const snap = snapshotCreature(fighter, 'Party', []);

    const strike = standardizeManeuver({
      name: 'Power Blow',
      rank: 1,
      roles: ['burst'],
      effect: 'Make a melee strike.',
    });
    const spec = adaptActiveAbilityToActionSpec(strike, fighter, snap.weapons);
    expect(spec).not.toBeNull();
    expect(spec!.weaponBinding).toBe('auto');
    expect(snap.weapons[spec!.weaponIndex!].name).toBe('heavy pick');
    expect(snap.weapons.some((w) => w.name === 'standard shield')).toBe(true);

    const explicitStrike = standardizeManeuver({
      name: 'Shield Bash',
      rank: 1,
      roles: ['maim'],
      weapon: 'standard shield',
      effect: 'Make a melee strike.',
    });
    const explicitSpec = adaptActiveAbilityToActionSpec(explicitStrike, fighter, snap.weapons);
    expect(explicitSpec!.weaponBinding).toBe('explicit');
    expect(snap.weapons[explicitSpec!.weaponIndex!].name).toBe('standard shield');
  });

  it('sets cooldown from compiled Cost: clause, ignores \\briefly debuff text, and preserves excess-rank damage scaling', () => {
    const fighter = makePc('fighter', 4);
    const compiledCooldownAbility = standardizeManeuver({
      name: 'Brief Cooldown Strike',
      rank: 1,
      roles: ['burst'],
      cost: "You briefly can't use this ability again.",
      effect: 'Make a melee strike.',
    });
    const compiledCooldownSpec = adaptActiveAbilityToActionSpec(
      compiledCooldownAbility,
      fighter,
      [],
    );
    expect(compiledCooldownSpec, 'Compiled cooldown ability should be adapted').not.toBeNull();
    expect(compiledCooldownSpec?.provenance).toBe('compiled');
    expect(compiledCooldownSpec?.cooldown, 'Cooldown should be 2 for brief Cost:').toBe(2);

    const steadySlam = standardizeManeuver({
      name: 'Steady Slam',
      rank: 1,
      roles: ['burst', 'maim'],
      effect: `
        Make a melee \\glossterm{strike} with a +1 accuracy bonus.
        You cannot get a \\glossterm{critical hit} with this strike.
        \\injury If your attack result hits the target's Fortitude defense, it is \\briefly \\dazed.
      `,
    });
    const steadySlamSpec = adaptActiveAbilityToActionSpec(steadySlam, fighter, []);
    expect(steadySlamSpec, 'Steady Slam should be adapted').not.toBeNull();
    expect(steadySlamSpec?.provenance).toBe('compiled');
    expect(steadySlamSpec?.cooldown, 'Cooldown should be 0 despite \\briefly \\dazed').toBe(0);

    const highRankFighter = makePc('fighter', 11);
    highRankFighter.addWeapon('warhammer');
    const snap = snapshotCreature(highRankFighter, 'PCs', []);
    const scalingStrike = standardizeManeuver({
      name: 'Scaling Strike',
      rank: 1,
      roles: ['burst'],
      scaling: 'damage',
      effect: 'Make a melee strike.',
    });
    const scalingSpec = adaptActiveAbilityToActionSpec(
      scalingStrike,
      highRankFighter,
      snap.weapons,
    );
    expect(scalingSpec, 'Scaling strike should be adapted').not.toBeNull();
    expect(scalingSpec?.provenance).toBe('compiled');
    const excessRank = Math.max(0, highRankFighter.calculateRank() - 1);
    expect(scalingSpec?.extraDamageFlat).toBe(2 * excessRank);
  });

  it('scales compiled damage-rank abilities with creature power and excess rank', () => {
    const monster = makeMonster('medium');
    monster.setProperties({
      name: 'High Rank Caster',
      alignment: 'neutral',
      base_class: 'brute',
      creature_origin: 'natural',
      creature_types: ['humanoid'],
      elite: false,
      monster_type: 'standard',
      level: 13, // Rank 6
      size: 'medium',
    });
    monster.setBaseAttributes([1, 2, 2, 5, 2, 2]);
    const spell = standardizeSpell({
      name: 'Arcane Blast',
      rank: 2,
      roles: ['burst'],
      scaling: 'damage',
      attack: {
        targeting: 'Single target within \\shortrange vs. Reflex.',
        hit: 'Deal \\damagerankfour damage.',
        halfOnMiss: true,
      },
    });
    const spec = adaptActiveAbilityToActionSpec(spell, monster, []);
    expect(spec).not.toBeNull();
    expect(spec!.isStrike).toBe(false);
    // Must include creature magical power / excess-rank bonus (not bare unscaled IR dice).
    expect(spec!.damageDice.flatModifier).toBeGreaterThan(0);
    expect(spec!.damageDice.dice.length).toBeGreaterThan(0);
  });

  it('keeps strike abilities classified as strikes when effect has a secondary damagerank rider', () => {
    const monster = makeMonster('huge');
    monster.addWeapon('greatclub');
    const snap = snapshotCreature(monster, 'Monsters', []);
    const strike = standardizeManeuver({
      name: 'Festering Greatclub',
      rank: 1,
      roles: ['burst'],
      weapon: 'greatclub',
      effect:
        'Make a melee strike. The target takes \\damagerankone poison damage at the start of its next turn.',
    });
    const spec = adaptActiveAbilityToActionSpec(strike, monster, snap.weapons);
    expect(spec).not.toBeNull();
    expect(spec!.isStrike).toBe(true);
    expect(spec!.weaponAccuracy).toBe(snap.weapons[0].accuracy);
    expect(spec!.damageDice.toString()).toBe(snap.weapons[0].damageDice.toString());
  });

  it('does not treat conditional double-damage clauses as an unconditional globalMultiplier', () => {
    const rogue = makePc('rogue', 11);
    rogue.addWeapon('smallswords');
    const snap = snapshotCreature(rogue, 'Party', []);
    const sneak = standardizeManeuver({
      name: 'Sneak Attack',
      rank: 1,
      roles: ['burst'],
      effect:
        "Make a strike against a creature within Short range. If the target didn't know you were present in the combat at the start of your turn, the strike deals double damage.",
    });
    const spec = adaptActiveAbilityToActionSpec(sneak, rogue, snap.weapons);
    expect(spec).not.toBeNull();
    expect(spec!.globalMultiplier).toBe(1);
  });

  it('zeros powerMultiplier when damage-rank scaling bakes power into damageDice', () => {
    const caster = makePc('wizard', 11);
    const power = caster.getRelevantPower(true);
    const cone = standardizeSpell({
      name: 'Test Reflex Cone',
      rank: 4,
      roles: ['clear'],
      scaling: 'damage',
      attack: {
        targeting: 'Make an attack vs. Reflex against everything in a \\medarea cone from you.',
        hit: '\\damagerankthree.',
        halfOnMiss: true,
      },
    });
    const spec = adaptActiveAbilityToActionSpec(cone, caster, []);
    expect(spec, 'Spell should adapt').not.toBeNull();
    expect(spec!.damageDice.flatModifier, 'Relevant power should be baked into damageDice').toBe(
      power,
    );
    expect(spec!.powerMultiplier, 'powerMultiplier must be 0 to avoid double-counting power').toBe(
      0,
    );
  });
});

describe('enrichCompiledAttackFromAbility', () => {
  it('zeros powerMultiplier when replacing damageDice with calculateDamage', () => {
    const caster = makePc('wizard', 11);
    const power = caster.getRelevantPower(true);
    const cone = standardizeSpell({
      name: 'Test Compiled Cone',
      rank: 4,
      roles: ['clear'],
      scaling: 'damage',
      attack: {
        targeting: 'Make an attack vs. Reflex against everything in a \\medarea cone from you.',
        hit: '\\damagerankthree.',
        halfOnMiss: true,
      },
    });
    const baseSpec = adaptActiveAbilityToActionSpec(cone, caster, [])!;
    const withStalePower = { ...baseSpec, powerMultiplier: 1 };

    const enriched = enrichCompiledAttackFromAbility(withStalePower, cone, caster, []);
    expect(
      enriched.damageDice.flatModifier,
      'Relevant power should be baked into enriched damageDice',
    ).toBe(power);
    expect(
      enriched.powerMultiplier,
      'powerMultiplier must be 0 to avoid double-counting power',
    ).toBe(0);
  });

  it('does not add excess-rank damage dice to damage-rank abilities without scaling', () => {
    const fighter = makePc('fighter', 11); // Rank 4 -> excessRank 3 over rank 1 Ground Stomp
    fighter.addManeuver('Ground Stomp', { defaultScaling: false });
    const groundStomp = fighter.getActiveAbility('Ground Stomp')!;
    expect(groundStomp.scaling).toBeUndefined();

    const adapted = adaptActiveAbilityToActionSpec(groundStomp, fighter, []);
    expect(adapted, 'Ground Stomp should adapt').not.toBeNull();
    // \damageranktwo base is 1d10; without scaling: 'damage', no +1d6 per excess rank.
    expect(adapted!.damageDice.dice.map((d) => d.size)).toEqual([10]);

    const enriched = enrichCompiledAttackFromAbility(adapted!, groundStomp, fighter, []);
    expect(enriched.damageDice.dice.map((d) => d.size)).toEqual([10]);

    // When scaling: 'damage' IS explicitly defined, excess-rank dice apply as expected.
    const scaledStomp = { ...groundStomp, scaling: 'damage' as const };
    const scaledAdapted = adaptActiveAbilityToActionSpec(scaledStomp, fighter, []);
    expect(scaledAdapted!.damageDice.dice.map((d) => d.size)).toEqual([6, 6, 6, 10]);
  });
});
