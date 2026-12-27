import { describe, expect, it } from 'vitest';
import { createCursor } from '@src/compiler/combinators';
import { createPatternRegistry, type PatternDef } from '@src/compiler/pattern_dsl';

describe('createPatternRegistry validation', () => {
  it('rejects exact duplicate pattern templates', () => {
    const defs: PatternDef[] = [
      {
        id: 'deal_a',
        slots: [
          { kind: 'literal', text: 'deal' },
          { kind: 'int', capture: 'amount' },
        ],
      },
      {
        id: 'deal_b',
        slots: [
          { kind: 'literal', text: 'deal' },
          { kind: 'int', capture: 'value' },
        ],
      },
    ];
    expect(() => createPatternRegistry(defs)).toThrow(/Duplicate pattern template/);
  });

  it('rejects literal-prefix collisions', () => {
    const defs: PatternDef[] = [
      {
        id: 'short_apply',
        slots: [
          { kind: 'literal', text: 'apply' },
          { kind: 'literal', text: 'prone' },
        ],
      },
      {
        id: 'long_apply',
        slots: [
          { kind: 'literal', text: 'apply' },
          { kind: 'literal', text: 'prone' },
          { kind: 'literal', text: 'briefly' },
        ],
      },
    ];
    expect(() => createPatternRegistry(defs)).toThrow(/Literal-prefix collision/);
  });

  it('rejects overlapping finite-enum slots across patterns', () => {
    const defs: PatternDef[] = [
      {
        id: 'target_def_a',
        slots: [
          { kind: 'literal', text: 'vs' },
          { kind: 'defense', capture: 'def', values: ['Armor', 'Reflex'] },
        ],
      },
      {
        id: 'target_def_b',
        slots: [
          { kind: 'literal', text: 'vs' },
          { kind: 'defense', capture: 'def', values: ['Reflex', 'Mental'] },
        ],
      },
    ];
    expect(() => createPatternRegistry(defs)).toThrow(/Overlapping finite-enum slots/);
  });

  it('rejects literal colliding with a finite-enum slot', () => {
    const defs: PatternDef[] = [
      {
        id: 'effect_enum',
        slots: [
          { kind: 'literal', text: 'gain' },
          { kind: 'effect', capture: 'eff', values: ['braced', 'shielded'] },
        ],
      },
      {
        id: 'effect_lit',
        slots: [
          { kind: 'literal', text: 'gain' },
          { kind: 'literal', text: 'braced' },
        ],
      },
    ];
    expect(() => createPatternRegistry(defs)).toThrow(/Overlapping finite-enum slots/);
  });

  it('allows overlaps inside a documented priorityGroup and dispatches higher priority first', () => {
    const registry = createPatternRegistry([
      {
        id: 'general_apply',
        priorityGroup: 'apply_condition',
        priority: 1,
        slots: [
          { kind: 'literal', text: 'apply' },
          { kind: 'effect', capture: 'eff', values: ['prone', 'dazed'] },
        ],
      },
      {
        id: 'specific_prone',
        priorityGroup: 'apply_condition',
        priority: 10,
        slots: [
          { kind: 'literal', text: 'apply' },
          { kind: 'literal', text: 'prone' },
        ],
      },
    ]);
    const res = registry.parse(createCursor('apply prone'));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.patternId).toBe('specific_prone');
    }
  });

  it('excludes open-ended rest tails from shadowing validation', () => {
    const registry = createPatternRegistry([
      {
        id: 'exact_deal',
        slots: [
          { kind: 'literal', text: 'deal' },
          { kind: 'int', capture: 'amount' },
          { kind: 'literal', text: 'damage' },
        ],
      },
      {
        id: 'open_deal',
        slots: [
          { kind: 'literal', text: 'deal' },
          { kind: 'rest', capture: 'tail', stopAt: ['.'] },
        ],
      },
    ]);
    const res = registry.parse(createCursor('deal 5 damage'));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.patternId).toBe('exact_deal');
      expect(res.value.captures.amount).toBe('5');
    }
  });

  it('rejects rest slot placed before the final position', () => {
    expect(() =>
      createPatternRegistry([
        {
          id: 'bad_rest',
          slots: [
            { kind: 'rest', capture: 'tail' },
            { kind: 'literal', text: 'damage' },
          ],
        },
      ]),
    ).toThrow(/final top-level slot/);
  });

  it('rejects optional group without an explicit capture flag name', () => {
    expect(() =>
      createPatternRegistry([
        {
          id: 'unflagged_opt',
          slots: [
            { kind: 'literal', text: 'deal' },
            { kind: 'int', capture: 'amount' },
            { kind: 'optional', slots: [{ kind: 'literal', text: 'fire' }] },
            { kind: 'literal', text: 'damage' },
          ],
        },
      ]),
    ).toThrow(/non-empty "capture" flag name/);
  });

  it('rejects blank optional capture flag name and nested unflagged optionals', () => {
    expect(() =>
      createPatternRegistry([
        {
          id: 'blank_opt',
          slots: [
            { kind: 'literal', text: 'hit' },
            { kind: 'optional', capture: '   ', slots: [{ kind: 'literal', text: 'hard' }] },
          ],
        },
      ]),
    ).toThrow(/non-empty "capture" flag name/);
    expect(() =>
      createPatternRegistry([
        {
          id: 'nested_unflagged',
          slots: [
            {
              kind: 'optional',
              capture: 'outer',
              slots: [{ kind: 'optional', slots: [{ kind: 'literal', text: 'x' }] }],
            },
          ],
        },
      ]),
    ).toThrow(/non-empty "capture" flag name/);
  });
});

describe('PatternRegistry parsing and negative optional tests', () => {
  const registry = createPatternRegistry([
    {
      id: 'deal_damage',
      slots: [
        { kind: 'literal', text: 'deal' },
        { kind: 'dice', capture: 'dice' },
        {
          kind: 'optional',
          capture: 'hasElement',
          slots: [{ kind: 'keyword', capture: 'element', values: ['fire', 'cold'] }],
        },
        { kind: 'literal', text: 'damage' },
      ],
    },
    {
      id: 'brief_effect',
      slots: [
        { kind: 'literal', text: 'gain' },
        { kind: 'effect', capture: 'effect', values: ['braced', 'shielded'] },
        {
          kind: 'optional',
          capture: 'isBrief',
          slots: [
            { kind: 'literal', text: 'for' },
            { kind: 'int', capture: 'rounds' },
            { kind: 'literal', text: 'rounds' },
          ],
        },
      ],
    },
  ]);

  it('captures explicit flag true when optional clause is present', () => {
    const res = registry.parse(createCursor('deal 2d6 fire damage'));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.captures).toEqual({ dice: '2d6', element: 'fire' });
      expect(res.value.flags).toEqual({ hasElement: true });
    }
  });

  it('captures explicit flag false when optional clause is absent', () => {
    const res = registry.parse(createCursor('deal 2d6 damage'));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.captures).toEqual({ dice: '2d6' });
      expect(res.value.flags).toEqual({ hasElement: false });
    }
  });

  it('rejects invalid keyword inside optional slot instead of silently matching', () => {
    const res = registry.parse(createCursor('deal 2d6 poison damage'));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.pos).toBe(2);
      expect([...res.expected].sort()).toEqual(['cold', 'damage', 'fire']);
    }
  });

  it('rejects malformed finite-enum effect at parse time', () => {
    const res = registry.parse(createCursor('gain invincible'));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.pos).toBe(1);
      expect([...res.expected].sort()).toEqual(['braced', 'shielded']);
    }
  });

  it('backtracks cleanly and records false flag when optional fails mid-clause', () => {
    const res = registry.parse(createCursor('gain braced for many rounds'));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.flags).toEqual({ isBrief: false });
      expect(res.cursor.index).toBe(2);
      expect(res.furthestErr?.pos).toBe(3);
      expect([...(res.furthestErr?.expected ?? [])]).toEqual(['int']);
    }
  });
});
