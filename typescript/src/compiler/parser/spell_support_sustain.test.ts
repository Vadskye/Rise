import { describe, expect, it } from 'vitest';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { matchClausePatterns } from '@src/compiler/parser/ability_parser_helpers';
import type { ParsedClauseItem } from '@src/compiler/parser/patterns/shared';
import { DicePool } from '@src/core_mechanics/dice_pool';

function matchClause(raw: string): ParsedClauseItem | undefined {
  return matchClausePatterns(normalizeUnitText(raw));
}

describe('spell_support_sustain patterns', () => {
  it('parses Crystal Growth clauses and full cantrip', () => {
    const text =
      'If you have no ice crystals, you gain 1 ice crystal. Whenever you sustain this spell, if you have exactly 1 ice crystal, it does not melt this turn.';
    const result = parseActiveAbility(normalizeUnitText(text), 'cantrip:crystal growth');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.ability.sustainTriggerSpec).toEqual({
      phase: 'on_sustain',
      iceCrystalDelta: 0,
    });
    expect(matchClause('If you have no ice crystals, you gain 1 ice crystal.')).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    });
  });

  it('parses Flow of Life end-of-turn healing cantrip', () => {
    const text = 'At the end of your turn, you regain hit points equal to your power (minimum 1).';
    const result = parseActiveAbility(normalizeUnitText(text), 'cantrip:flow of life');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.ability.targetScope).toBe('self');
    expect(result.ability.healSpec).toEqual({
      powerMultiplier: 1,
      self: true,
    });
  });

  it('parses Aquatic Freedom and Feather Fall cantrips', () => {
    const aquatic = parseActiveAbility(
      normalizeUnitText('You gain a slow swim speed.'),
      'cantrip:aquatic freedom',
    );
    expect(aquatic.ok).toBe(true);
    if (aquatic.ok) {
      expect(aquatic.ability.sustainTriggerSpec).toEqual({
        phase: 'on_cast_or_sustain',
      });
    }

    const featherFall = parseActiveAbility(
      normalizeUnitText(
        'Choose yourself or an ally within Long range. Until your next turn, the target treats all falls as if they were 30 feet shorter for the purpose of determining falling damage.',
      ),
      'cantrip:feather fall',
    );
    expect(featherFall.ok).toBe(true);
    if (featherFall.ok) {
      expect(featherFall.ability.targetScope).toBe('self_and_allies');
      expect(featherFall.ability.sustainTriggerSpec).toEqual({
        phase: 'on_cast_or_sustain',
      });
    }
  });

  it('parses Instant Reversal -- Attack reroll and dismissal cantrip', () => {
    const text = [
      'Whenever you make an attack roll, you can reroll it.',
      'After you do, this ability is dismissed.',
      'You can decide to activate this effect after you learn whether the original roll hit or missed.',
      'However, you must use it before you learn what the effects of a hit would be, such as the damage it would deal on a hit.',
    ].join(' ');
    const result = parseActiveAbility(
      normalizeUnitText(text),
      'cantrip:instant reversal -- attack',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.ability.sustainTriggerSpec?.phase).toBe('on_attack_roll');
    expect(matchClause('Whenever you make an attack roll, you can reroll it.')).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'on_attack_roll',
      dismissOnUse: true,
    });
    expect(matchClause('After you do, this ability is dismissed.')).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    });
  });

  it('parses sustain/attune maintenance, ice crystals, and dismiss clauses', () => {
    expect(
      matchClause(
        'Whenever you cast or sustain this spell, you briefly take half damage from all sources.',
      ),
    ).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    });
    expect(
      matchClause(
        'Whenever you cast or sustain this spell, you are briefly surrounded by a protective bubble of water.',
      ),
    ).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    });
    expect(
      matchClause(
        'Whenever you cast or sustain this spell, you briefly blink in and out of existence in response to attacks.',
      ),
    ).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    });
    expect(
      matchClause(
        'At the end of your turn, if you are injured, this effect is dismissed unless you spend an ice crystal.',
      ),
    ).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
      dismissOnUse: true,
      iceCrystalDelta: -1,
    });
    expect(
      matchClause(
        'At the end of your turn, if you are standing on a Medium or larger freezable liquid and have no ice crystals, you gain an ice crystal.',
      ),
    ).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
      iceCrystalDelta: 1,
    });
    expect(
      matchClause('After you enhance a strike in this way, this ability is dismissed.'),
    ).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    });
    expect(matchClause('At the end of that turn, this ability is dismissed.')).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
      dismissOnUse: true,
    });
    expect(matchClause('Then, you gain an ice crystal.')).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    });
  });

  it('parses representative Vivimancy, Prayer, and Channel Divinity heals and cleanses', () => {
    expect(matchClause('The target regains 1d8 hit points + power.')).toEqual({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: DicePool.xdy(1, 8),
      powerMultiplier: 1,
    });
    expect(
      matchClause('The target regains 1d10 hit points + half power and is briefly shielded.'),
    ).toEqual({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: DicePool.xdy(1, 10),
      powerMultiplier: 0.5,
    });
    expect(matchClause('The target regains 3d6 hit points plus 1d6 per 2 power.')).toEqual({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: DicePool.xdy(3, 6),
      powerMultiplier: 1,
    });
    expect(
      matchClause(
        'The target regains 3d10 hit points plus 1d10 per 2 power and removes 1 of its vital wounds.',
      ),
    ).toEqual({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: DicePool.xdy(3, 10),
      powerMultiplier: 1,
    });
    expect(
      matchClause('You and all allies within a Large radius from you each regain 2d8 hit points.'),
    ).toEqual({
      kind: 'heal_clause',
      targetScope: 'self_and_allies',
      dice: DicePool.xdy(2, 8),
      powerMultiplier: 0,
    });
    expect(matchClause('At the end of your next turn, your faith is rewarded.')).toEqual({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
    });
    expect(
      matchClause(
        'This causes you to regain 1d6 hit points plus 1d6 per 2 power, and you become briefly focused.',
      ),
    ).toEqual({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: DicePool.xdy(1, 6),
      powerMultiplier: 1,
      self: true,
    });
    expect(
      matchClause(
        'At the start of your next turn, each creature in the area regains 1d8 hit points + power.',
      ),
    ).toEqual({
      kind: 'heal_clause',
      targetScope: 'self_and_allies',
      dice: DicePool.xdy(1, 8),
      powerMultiplier: 1,
    });
    expect(matchClause('2 allies within Medium range can each remove a condition.')).toEqual({
      kind: 'cleanse_clause',
      count: 1,
      targetScope: 'ally',
    });
    expect(matchClause('Each ally within a Large radius from you can remove a condition.')).toEqual(
      {
        kind: 'cleanse_clause',
        count: 1,
        targetScope: 'ally',
      },
    );
    expect(
      matchClause(
        'At the end of its turn, each target may remove 1 condition of its choice affecting it.',
      ),
    ).toEqual({
      kind: 'cleanse_clause',
      count: 1,
      targetScope: 'ally',
    });
    expect(matchClause('If you do, you regain 2d6 hit points + power.')).toEqual({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: DicePool.xdy(2, 6),
      powerMultiplier: 1,
      self: true,
    });
  });

  it('rejects malformed sustain, heal, and utility clauses', () => {
    expect(matchClause('The target regains banana hit points + power.')).toBeUndefined();
    expect(matchClause('Choose yourself or an ally within Galactic range.')).toBeUndefined();
    expect(matchClause('You gain a supersonic swim speed.')).toBeUndefined();
    expect(
      matchClause('Whenever you roll dice, you can reroll everything forever.'),
    ).toBeUndefined();
  });
});
