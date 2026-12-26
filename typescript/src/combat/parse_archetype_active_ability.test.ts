import { describe, expect, it } from 'vitest';
import { parseArchetypeActiveAbility } from './parse_archetype_active_ability.js';
import { battlerager } from '@src/classes/archetypes/barbarian';
import { parseAttackEffect } from './parse_attack_effect.js';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';

describe('parseArchetypeActiveAbility tests', () => {
  clearAllCharacterSheets();
  const stock = new StockCharacters();
  stock.addAllCharacters();
  const creature = stock.getCharacter('Barbarian 5')!;
  creature.setProperties({ is_monster: true });
  creature.getSheetForTesting().triggerRecalculation();

  it('parse base ability at rank 3', () => {
    const abilities = battlerager();
    const aggViolence = abilities.find((a) => a.name === 'Aggravated Violence')!;

    const parsed = parseArchetypeActiveAbility(aggViolence, 3);
    expect(parsed).toBeTruthy();
    parsed!.weapon = 'greataxe';
    expect(parsed?.name).toBe('Aggravated Violence');
    expect(parsed?.usageTime).toBe('standard');
    expect(parsed?.effect).toBe(
      'Make a melee \\glossterm{strike}. The strike deals double damage against any creature that dealt damage to you since your last turn.',
    );

    const attackEffect = parseAttackEffect(parsed!, creature);
    expect(attackEffect).toBeTruthy();
    expect(attackEffect?.damage.toString(), 'should have correct damage at rank 3').toBe('2d8+14');
  });

  it('should include rank 4 scaling at rank 4', () => {
    const abilities = battlerager();
    const aggViolence = abilities.find((a) => a.name === 'Aggravated Violence')!;

    const parsed = parseArchetypeActiveAbility(aggViolence, 4);
    expect(parsed).toBeTruthy();
    parsed!.weapon = 'greataxe';
    expect(parsed?.effect ?? '').toContain('You gain a \\plus1 accuracy bonus with the strike.');
  });

  it('should include all scaling up to rank 6 at rank 6', () => {
    const abilities = battlerager();
    const aggViolence = abilities.find((a) => a.name === 'Aggravated Violence')!;

    const parsed = parseArchetypeActiveAbility(aggViolence, 6);
    expect(parsed).toBeTruthy();
    parsed!.weapon = 'greataxe';
    expect(parsed?.effect ?? '').toContain('You gain a \\plus1 accuracy bonus with the strike.');
    expect(parsed?.effect ?? '').toContain('The strike deals double \\glossterm{weapon damage}.');
    expect(parsed?.effect ?? '').toContain('The strike deals triple \\glossterm{weapon damage}.');
    expect(parsed?.effect ?? '').not.toContain('If the strike would deal double damage');

    const attackEffect = parseAttackEffect(parsed!, creature);
    expect(attackEffect).toBeTruthy();
    expect(attackEffect?.damage.toString(), 'should have correct damage at rank 6').toBe('6d8+14');
    expect(attackEffect?.cooldown, 'should have cooldown 2 due to difficult condition').toBe(2);
  });

  it('should ignore sustainability blocks', () => {
    const abilities = battlerager();
    const rage = abilities.find((a) => a.name === 'Rage')!;

    const parsed = parseArchetypeActiveAbility(rage, 1);
    expect(parsed).toBe(null);
  });
});
