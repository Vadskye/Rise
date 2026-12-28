import { describe, expect, it } from 'vitest';
import { normalizeUnitText } from '@src/compiler/normalize';
import { matchClausePatterns } from '@src/compiler/parser/ability_parser_helpers';
import type { ParsedClauseItem } from '@src/compiler/parser/patterns/shared';

function matchClause(raw: string): ParsedClauseItem | undefined {
  return matchClausePatterns(normalizeUnitText(raw));
}

describe('spell_zones_barriers patterns', () => {
  it('parses Wall of Wind clauses', () => {
    expect(matchClause('You create a Medium wall of wind within Long range.')).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    });
    expect(matchClause('It does not block passage or significantly obstruct sight.')).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      blocksPassage: false,
      obstructsSight: false,
    });
    expect(
      matchClause('However, ranged strikes that pass through the wall take a -4 accuracy penalty.'),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      rangedPenaltyThrough: -4,
    });
  });

  it('parses Blade Barrier clauses (including duplicate "the the" typo)', () => {
    expect(matchClause('You create a Medium wall of whirling blades within Medium range.')).toEqual(
      {
        kind: 'zone_barrier_spec',
        barrierKind: 'barrier',
      },
    );
    expect(
      matchClause(
        'The wall provides cover against attacks made through it, though it takes no damage from attacks that hit it.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    });
    expect(
      matchClause(
        'In addition, whenever something passes through the the wall, you make a reactive attack vs. Armor against it.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    });
    expect(matchClause('Generally, this is only possible for Large or larger creatures.')).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    });
  });

  it('parses wall HP formulas, destruction, and pass-blocking', () => {
    expect(
      matchClause(
        'It has hit points equal to twice your power, and is destroyed when its hit points become negative.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'twice_power',
    });
    expect(
      matchClause(
        'The wall has hit points equal to twice times your power, and is destroyed when its hit points become negative.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'twice_power',
    });
    expect(
      matchClause(
        'The wall has hit points equal to 3 times your power, and is destroyed when its hit points become negative.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'fixed',
    });
    expect(matchClause('The wall has hit points equal to your power.')).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'power',
    });
    expect(matchClause('Nothing can pass through the wall until it is destroyed.')).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
      blocksPassage: true,
    });
    expect(
      matchClause(
        'The wall is visible as a shimmering magical membrane that does not block sight.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      obstructsSight: false,
    });
  });

  it('parses Dust Storm expanding zone clauses', () => {
    expect(matchClause('You create a dust storm in a zone around you.')).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
      growsOverTime: true,
    });
    expect(matchClause('The area affected by the storm increases over time.')).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
      growsOverTime: true,
    });
    expect(
      matchClause(
        'It affects a Large radius in the first turn, a Huge radius in the second turn, and a Gargantuan radius in all subsequent turns.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
      growsOverTime: true,
    });
    expect(
      matchClause(
        "Any effect which increases or changes this spell's area affects all of its areas equally, not just the area in the first turn.",
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
      growsOverTime: true,
    });
  });

  it('parses Bramblepatch undergrowth clauses', () => {
    expect(
      matchClause('Choose 1 unattended, nonmagical Tiny radius zone of earth within Medium range.'),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    });
    expect(
      matchClause(
        'Brambles and similar small plants grow in the area, making it light undergrowth.',
      ),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    });
    expect(
      matchClause('If it was already light undergrowth, it becomes heavy undergrowth instead.'),
    ).toEqual({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    });
  });

  it('rejects malformed HP multipliers, ranged penalties, and radius sizes', () => {
    expect(
      matchClause(
        'The wall has hit points equal to many times your power, and is destroyed when its hit points become negative.',
      ),
    ).toBeUndefined();
    expect(
      matchClause(
        'However, ranged strikes that pass through the wall take a -lots accuracy penalty.',
      ),
    ).toBeUndefined();
    expect(
      matchClause(
        'It affects a Colossal radius in the first turn, a Huge radius in the second turn, and a Gargantuan radius in all subsequent turns.',
      ),
    ).toBeUndefined();
  });
});
