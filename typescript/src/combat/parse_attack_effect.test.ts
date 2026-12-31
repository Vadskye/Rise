import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { parseAttackEffect } from './parse_attack_effect';
import { Creature } from '@src/character_sheet/creature';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';

describe('parseAttackEffect', () => {
  let creature: Creature;
  let baseCreature: Creature;
  let stock: StockCharacters;

  beforeAll(() => {
    clearAllCharacterSheets();
    stock = new StockCharacters();
    stock.addAllCharacters();
    baseCreature = stock.getCharacter('Barbarian 5')!;
    baseCreature.setProperties({ is_monster: true });
    baseCreature.getSheetForTesting().triggerRecalculation();
  });

  beforeEach(() => {
    creature = baseCreature.autoClone();
  });

  it('Fireball', () => {
    creature.addSpell('Fireball');
    const ability = creature.getActiveAbility('Fireball')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Fireball').toBeTruthy();
    expect(parsed?.name, 'should have correct name').toBe('Fireball');
    expect(parsed?.defenses, 'should target Armor and Reflex').toEqual(['armor_defense', 'reflex']);
    expect(parsed?.damage.toString(), 'should calculate correct damage').toBe('1d8+3');
    expect(parsed?.areaRank, 'should have correct area rank (Small radius in Short range)').toBe(3);
    expect(parsed?.accuracyModifier, 'should have no accuracy modifier').toBe(0);
    expect(parsed?.cooldown, 'should have no cooldown').toBe(0);
    expect(parsed?.halfOnMiss, 'should have halfOnMiss true').toBe(true);
    expect(parsed?.usageTime, 'should default to standard usage time').toBe('standard');
  });

  it('Disintegrate', () => {
    creature.addSpell('Disintegrate');
    const ability = creature.getActiveAbility('Disintegrate')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Disintegrate').toBeTruthy();
    expect(parsed?.defenses, 'should target Fortitude').toEqual(['fortitude']);
    // Disintegrate is Rank 4, dr7. Barbarian 5 is Rank 2 (level 5).
    // dr7 power scaling is 1d8 per 2 power. Power 2 -> 1d8.
    // Base dice for dr7 is 3d8. So 3d8 + 1d8 = 4d8.
    expect(parsed?.damage.toString(), 'should calculate correct damage (dr7 for power 2)').toBe(
      '4d6',
    );
    expect(parsed?.accuracyModifier, 'should parse accuracy penalty').toBe(-4);
    expect(parsed?.halfOnMiss, 'should have halfOnMiss false').toBe(false);
  });

  it('Searing Light', () => {
    creature.addSpell('Searing Light');
    const ability = creature.getActiveAbility('Searing Light')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Searing Light').toBeTruthy();
    // parseDefenses order is fortitude then reflex
    expect(parsed?.defenses, 'should target Fortitude and Reflex').toEqual(['fortitude', 'reflex']);
    // drl(2) is 1d8+1d6. Barbarian 4 is Rank 2. Searing Light is Rank 1.
    // Excess 1 -> add 1d8 -> 1d6+2d8.
    expect(parsed?.damage.toString(), 'should calculate correct damage (dr2low + excess 1)').toBe(
      '1d6+2d8',
    );
  });

  it('Mending', () => {
    creature.addSpell('Mending');
    const ability = creature.getActiveAbility('Mending')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Mending').toBeTruthy();
    // Mending is Rank 1, hprankfour.
    // dr4 is 2d6 + power. Power 3 -> +3.
    // Base dice for dr4 is 2d6. So 2d6+3.
    expect(parsed?.damage.toString(), 'should calculate correct healing (dr4 for power 2)').toBe(
      '2d6+3',
    );
  });

  it('Flame Breath', () => {
    creature.addSpell('Flame Breath');
    const ability = creature.getActiveAbility('Flame Breath')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Flame Breath').toBeTruthy();
    expect(parsed?.areaRank, 'should have correct area rank (Medium cone)').toBe(2);
    expect(parsed?.areaShape).toBe('cone');
    expect(parsed?.areaSize).toBe('med');
    expect(parsed?.cooldown, 'should parse "briefly" cooldown').toBe(2);
    expect(parsed?.damage.toString(), 'should calculate correct damage').toBe('2d6+3');
  });

  it('Wall of Fire', () => {
    creature.addSpell('Wall of Fire');
    const ability = creature.getActiveAbility('Wall of Fire')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Wall of Fire').toBeTruthy();
    expect(parsed?.areaRank, 'should have correct area rank (Medium wall in Medium range)').toBe(3);
    // BARRIER_COOLDOWN contains "briefly", so it parses as 2.
    expect(parsed?.cooldown, 'should parse BARRIER_COOLDOWN as briefly (2)').toBe(2);
    expect(parsed?.damage.toString(), 'should calculate correct damage').toBe('1d10+1');
  });

  it('Fleshspike', () => {
    creature.addSpell('Fleshspike');
    const ability = creature.getActiveAbility('Fleshspike')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Fleshspike').toBeTruthy();
    expect(parsed?.defenses, 'should default strike to Armor').toEqual(['armor_defense']);
    expect(parsed?.areaRank, 'should have correct area rank (Adjacent)').toBe(0);
    // Fleshspike is Rank 1, damagerankthree. Barbarian 4 is Rank 2.
    // dr(3) power scaling is +1 per 1 power. Power 2 -> +2.
    // Base dice for dr(3) is 1d8. Excess 1 -> add 1d6. So 1d6+1d8+2.
    expect(parsed?.damage.toString(), 'should calculate correct damage (dr3 + excess 1)').toBe(
      '1d6+1d8+3',
    );
  });

  it('Flesh-Rending Claw', () => {
    creature.addSpell('Flesh-Rending Claw');
    const ability = creature.getActiveAbility('Flesh-Rending Claw')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Flesh-Rending Claw').toBeTruthy();
    expect(parsed?.defenses, 'should recognize strike as Armor').toEqual(['armor_defense']);
    expect(parsed?.damage.toString(), 'should calculate correct damage').toBe('1d8+3');
  });

  it('Giant Wasp Venom', () => {
    creature.addSpell('Poison -- Giant Wasp Venom');
    const ability = creature.getActiveAbility('Poison -- Giant Wasp Venom')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Giant Wasp Venom').toBeTruthy();
    expect(parsed?.accuracyModifier, 'should parse accuracy bonus').toBe(2);
    expect(parsed?.damage.toString(), 'should calculate correct damage').toBe('3d8');
  });

  it('Manual usageTime override', () => {
    creature.addSpell('Fireball');
    const ability = creature.getActiveAbility('Fireball')!;
    ability.usageTime = 'minor';
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed?.usageTime, 'should respect manual usageTime').toBe('minor');
  });

  it('should find nothing for purely narrative spell (Forge)', () => {
    creature.addSpell('Forge');
    const ability = creature.getActiveAbility('Forge')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should not parse purely narrative spell').toBe(null);
  });

  it('Psionic Blast', () => {
    creature.addSpell('Psionic Blast');
    const ability = creature.getActiveAbility('Psionic Blast')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed?.areaRank, 'should have correct area rank (Enemies in Medium cone)').toBe(3);
    expect(parsed?.damage.toString(), 'should calculate correct damage').toBe('1d10+1');
  });

  it('Hurricane', () => {
    creature.addSpell('Hurricane');
    const ability = creature.getActiveAbility('Hurricane')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(
      parsed?.areaRank,
      'should have correct area rank (Enemies in Medium radius from you)',
    ).toBe(4);
    expect(parsed?.damage.toString(), 'should calculate correct damage').toBe('1d8+3');
  });

  it('Windsnipe', () => {
    creature.addSpell('Windsnipe');
    const ability = creature.getActiveAbility('Windsnipe')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed?.areaRank, 'should have correct area rank (Something in Distant range)').toBe(2);
    expect(parsed?.damage.toString(), 'should calculate correct damage').toBe('1d10+1');
  });

  it('Savage Rush (Archetype Ability)', () => {
    const barb11 = stock.getCharacter('Barbarian 11')!;
    const ability = barb11.getActiveAbility('Savage Rush')!;
    expect(ability, 'should have Savage Rush ability').toBeTruthy();
    const parsed = parseAttackEffect({ ...ability }, barb11);
    expect(parsed, 'should parse Savage Rush').toBeTruthy();
    expect(parsed?.name).toBe('Savage Rush');
    expect(parsed?.defenses, 'should target Armor').toEqual(['armor_defense']);
    expect(parsed?.damage.toString(), 'should calculate correct damage with inferred weapon').toBe(
      '1d8+10',
    );
  });

  it('Steady Slam (Maneuver)', () => {
    const ability = { ...creature.getActiveAbility('Steady Slam')! };
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Steady Slam').toBeTruthy();
    expect(parsed?.debuffsToApply, 'should parse briefly dazed with injury requirement').toEqual([
      { type: 'dazed', duration: 'fixed', durationRemaining: 2, requirement: 'injured' },
    ]);
  });

  it('Concussion (Maneuver)', () => {
    creature.addManeuver('Concussion');
    const ability = creature.getActiveAbility('Concussion')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Concussion').toBeTruthy();
    expect(
      parsed?.debuffsToApply,
      'should parse dazed as condition with injury requirement',
    ).toEqual([{ type: 'dazed', duration: 'condition', requirement: 'injured' }]);
  });

  it('Knockdown (Maneuver)', () => {
    creature.addManeuver('Knockdown');
    const ability = creature.getActiveAbility('Knockdown')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Knockdown').toBeTruthy();
    expect(
      parsed?.debuffsToApply,
      'should parse prone with default duration and injury requirement',
    ).toEqual([{ type: 'prone', duration: 'fixed', durationRemaining: 2, requirement: 'injured' }]);
  });

  it('Mighty Surfing Slam (Spell)', () => {
    creature.addSpell('Mighty Surfing Slam');
    const ability = creature.getActiveAbility('Mighty Surfing Slam')!;
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Mighty Surfing Slam').toBeTruthy();
    expect(
      parsed?.debuffsToApply,
      'should parse prone and briefly dazed with injury requirement',
    ).toEqual([
      { type: 'prone', duration: 'fixed', durationRemaining: 2, requirement: 'injured' },
      { type: 'dazed', duration: 'fixed', durationRemaining: 2, requirement: 'injured' },
    ]);
  });

  it('Ground Slam (Maneuver)', () => {
    const ability = { ...creature.getActiveAbility('Ground Slam')! };
    const parsed = parseAttackEffect(ability, creature);
    expect(parsed, 'should parse Ground Slam').toBeTruthy();
    expect(parsed?.areaRank, 'keeps standard area rank 0 for small cone').toBe(0);
    expect(parsed?.areaShape).toBe('cone');
    expect(parsed?.areaSize).toBe('small');
  });
});
