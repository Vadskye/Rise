import { describe, expect, it } from 'vitest';
import { normalizeUnitText } from '@src/compiler/normalize';
import { matchClausePatterns } from '@src/compiler/parser/ability_parser_helpers';
import type { ParsedClauseItem } from '@src/compiler/parser/patterns/shared';
import { DicePool } from '@src/core_mechanics/dice_pool';

function matchClause(raw: string): ParsedClauseItem | undefined {
  return matchClausePatterns(normalizeUnitText(raw));
}

describe('spell_hazards_poisons patterns', () => {
  it('parses Acid Pool and repeating subsequent-action hazard attacks', () => {
    expect(
      matchClause(
        'You create a pool of acid in a Small radius cylinder-shaped zone within Short range.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
    });
    expect(
      matchClause(
        'When you cast this spell, and during each of your subsequent actions, make an attack vs. Fortitude against everything in the area.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    });
    expect(
      matchClause(
        'During each of your subsequent actions, make an attack vs. Mental against all enemies in the area.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    });
    expect(
      matchClause(
        'When you cast this spell, and during each of your subsequent actions, make an attack vs. Armor and Reflex against any creature sharing space with it.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    });
  });

  it('parses next-turn repeat clauses', () => {
    expect(
      matchClause('At the start of your next turn, this effect repeats in the same area.'),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'next_turn_repeat',
    });
    expect(
      matchClause('At the end of your next turn, this effect repeats in the same area.'),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'next_turn_repeat',
    });
    expect(
      matchClause(
        'If you spent an ice crystal, this effect repeats in the same area at the start of your next turn.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'next_turn_repeat',
    });
  });

  it('parses Call Dust Devil delayed formation clauses', () => {
    expect(
      matchClause('When you cast this spell, you choose a Small radius within Short range.'),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    });
    expect(matchClause('A dust devil begins forming in that area.')).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    });
    expect(
      matchClause(
        'Creatures can generally identify what area the dust devil will form in with a DV 10 Awareness check.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      awarenessDv: 10,
    });
    expect(
      matchClause(
        'At the start of your next turn, the dust devil forms in your chosen area, and you make a reactive attack vs. Brawn and Reflex against everything in the area.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    });
    expect(
      matchClause(
        'If there is not at least thirty feet of open space above your chosen area, this spell fails with no effect.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      openSpaceRequiredFt: 30,
    });
  });

  it('parses Call Tornado delayed formation clauses', () => {
    expect(
      matchClause('When you cast this spell, you choose a Medium radius within Medium range.'),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    });
    expect(matchClause('A tornado begins forming in that area.')).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    });
    expect(
      matchClause(
        'Creatures can generally identify what area the tornado will form in with a DV 10 Awareness check.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      awarenessDv: 10,
    });
    expect(
      matchClause(
        'At the start of your next turn, the tornado forms in your chosen area, and you make a reactive attack vs. Brawn and Reflex against everything in the area.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    });
    expect(
      matchClause(
        'If there is not at least sixty feet of open space above your chosen area, this spell fails with no effect.',
      ),
    ).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      openSpaceRequiredFt: 60,
    });
  });

  it('parses Intensify Poison and poison progression clauses', () => {
    expect(matchClause("The poison's accuracy is equal to your accuracy with this spell.")).toEqual(
      {
        kind: 'poison_spec',
        accuracyFromSpell: true,
      },
    );
    expect(
      matchClause('If the target is not currently poisoned, this ability has no effect.'),
    ).toEqual({
      kind: 'poison_spec',
      requiresAlreadyPoisoned: true,
    });
    expect(matchClause('Choose a poison affecting the target.')).toEqual({
      kind: 'poison_spec',
      requiresAlreadyPoisoned: true,
    });
    expect(
      matchClause(
        'The poison immediately progresses by 1 stage against the target, which can have varying effects depending on the poison.',
      ),
    ).toEqual({
      kind: 'poison_spec',
      progressStages: 1,
    });
    expect(
      matchClause(
        'In addition, the target removes 1 of its successes to remove the poison, if any.',
      ),
    ).toEqual({
      kind: 'poison_spec',
      removeSuccesses: 1,
    });
    expect(matchClause('The poison progresses by an additional stage.')).toEqual({
      kind: 'poison_spec',
      progressStages: 1,
    });
  });

  it('parses Toxicology escalation-damage spells', () => {
    expect(matchClause('It deals 3d8 damage immediately and with each escalation.')).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'each_escalation',
      repeatFormula: {
        dice: DicePool.xdy(3, 8),
      },
    });
    expect(matchClause('It deals 1d8+1d6 damage immediately and with each escalation.')).toEqual({
      kind: 'hazard_repeat_spec',
      mode: 'each_escalation',
      repeatFormula: {
        dice: DicePool.xdy(1, 8),
        extraDice: DicePool.xdy(1, 6),
      },
    });
  });

  it('rejects malformed open-space heights, Awareness DVs, and poison stages', () => {
    expect(
      matchClause(
        'If there is not at least ninety feet of open space above your chosen area, this spell fails with no effect.',
      ),
    ).toBeUndefined();
    expect(
      matchClause(
        'Creatures can generally identify what area the tornado will form in with a DV high Awareness check.',
      ),
    ).toBeUndefined();
    expect(
      matchClause('The poison immediately progresses by many stages against the target.'),
    ).toBeUndefined();
    expect(
      matchClause('It deals lots of damage immediately and with each escalation.'),
    ).toBeUndefined();
  });
});
