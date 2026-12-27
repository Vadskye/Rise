import { describe, expect, it } from 'vitest';
import { createCursor } from '@src/compiler/combinators';
import {
  compilePatternTemplate,
  createPatternBuilder,
  createPatternRegistry,
  type PatternDef,
} from '@src/compiler/pattern_dsl';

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

  it('collects multiple simultaneous collisions in one thrown error', () => {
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
      {
        id: 'prefix_short',
        slots: [
          { kind: 'literal', text: 'apply' },
          { kind: 'literal', text: 'prone' },
        ],
      },
      {
        id: 'prefix_long',
        slots: [
          { kind: 'literal', text: 'apply' },
          { kind: 'literal', text: 'prone' },
          { kind: 'literal', text: 'briefly' },
        ],
      },
      {
        id: 'enum_a',
        slots: [
          { kind: 'literal', text: 'vs' },
          { kind: 'defense', capture: 'def', values: ['Armor', 'Reflex'] },
        ],
      },
      {
        id: 'enum_b',
        slots: [
          { kind: 'literal', text: 'vs' },
          { kind: 'defense', capture: 'def', values: ['Reflex', 'Mental'] },
        ],
      },
    ];

    let message = '';
    try {
      createPatternRegistry(defs);
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }

    expect(message).toContain('Pattern registry validation failed with 3 error(s):');
    expect(message).toContain('1. Duplicate pattern template between "deal_a" and "deal_b".');
    expect(message).toContain(
      '2. Literal-prefix collision between "prefix_short" and "prefix_long".',
    );
    expect(message).toContain('3. Overlapping finite-enum slots between "enum_a" and "enum_b".');
  });

  it('reports duplicate id and invalid optional/rest together without cascading crash', () => {
    const defs: PatternDef[] = [
      {
        id: 'dup_id',
        slots: [{ kind: 'literal', text: 'strike' }],
      },
      {
        id: 'dup_id',
        slots: [
          { kind: 'rest', capture: 'tail' },
          { kind: 'optional', slots: [{ kind: 'literal', text: 'hard' }] },
          {
            kind: 'optional',
            capture: 'outer',
            slots: [{ kind: 'optional', slots: [{ kind: 'literal', text: 'nested' }] }],
          },
        ],
      },
    ];

    let message = '';
    try {
      createPatternRegistry(defs);
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }

    expect(message).toContain('Pattern registry validation failed with 4 error(s):');
    expect(message).toContain('1. Duplicate pattern id "dup_id".');
    expect(message).toContain(
      '2. Pattern "dup_id": open "rest" tail slot must only appear as the final top-level slot.',
    );
    expect(message).toContain(
      '3. Pattern "dup_id": optional group must declare a non-empty "capture" flag name.',
    );
    expect(message).toContain(
      '4. Pattern "dup_id": optional group must declare a non-empty "capture" flag name.',
    );
  });

  it('preserves exact single collision error message without numbered wrapper', () => {
    const defs: PatternDef[] = [
      {
        id: 'only_a',
        slots: [
          { kind: 'literal', text: 'deal' },
          { kind: 'int', capture: 'amount' },
        ],
      },
      {
        id: 'only_b',
        slots: [
          { kind: 'literal', text: 'deal' },
          { kind: 'int', capture: 'value' },
        ],
      },
    ];

    expect(() => createPatternRegistry(defs)).toThrow(
      'Duplicate pattern template between "only_a" and "only_b". Place them in a documented priorityGroup with distinct priority values if intentional.',
    );
  });

  it('deduplicates repeated pair errors across optional expansions to one entry', () => {
    const defs: PatternDef[] = [
      {
        id: 'opt_a',
        slots: [
          { kind: 'literal', text: 'deal' },
          { kind: 'optional', capture: 'hasElemA', slots: [{ kind: 'literal', text: 'fire' }] },
          { kind: 'literal', text: 'damage' },
        ],
      },
      {
        id: 'opt_b',
        slots: [
          { kind: 'literal', text: 'deal' },
          { kind: 'optional', capture: 'hasElemB', slots: [{ kind: 'literal', text: 'fire' }] },
          { kind: 'literal', text: 'damage' },
        ],
      },
      {
        id: 'other_a',
        slots: [{ kind: 'literal', text: 'shove' }],
      },
      {
        id: 'other_b',
        slots: [{ kind: 'literal', text: 'shove' }],
      },
    ];

    let message = '';
    try {
      createPatternRegistry(defs);
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }

    expect(message).toContain('Pattern registry validation failed with 2 error(s):');
    const occurrences =
      message.split('Duplicate pattern template between "opt_a" and "opt_b".').length - 1;
    expect(occurrences).toBe(1);
    expect(message).toContain('2. Duplicate pattern template between "other_a" and "other_b".');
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

describe('compilePatternTemplate and createPatternBuilder', () => {
  const enumSets = {
    effect: ['braced', 'prone', 'dazed'],
    defense: ['armor', 'reflex', 'fortitude'],
    element: ['fire', 'cold'],
  } as const;

  it('compiles literals, int, dice, effect, defense, EnumKey, inline keywords, rest, and optionals', () => {
    const slots = compilePatternTemplate(
      'full_template',
      'deal {dmg:dice} [hasElem: {elem:element}] for {n:int} against {def:defense} applying {eff:effect} {mode:once|twice} {tail:...}',
      enumSets,
    );
    expect(slots).toEqual([
      { kind: 'literal', text: 'deal' },
      { kind: 'dice', capture: 'dmg' },
      {
        kind: 'optional',
        capture: 'hasElem',
        slots: [{ kind: 'keyword', capture: 'elem', values: ['fire', 'cold'] }],
      },
      { kind: 'literal', text: 'for' },
      { kind: 'int', capture: 'n' },
      { kind: 'literal', text: 'against' },
      { kind: 'defense', capture: 'def', values: ['armor', 'reflex', 'fortitude'] },
      { kind: 'literal', text: 'applying' },
      { kind: 'effect', capture: 'eff', values: ['braced', 'prone', 'dazed'] },
      { kind: 'keyword', capture: 'mode', values: ['once', 'twice'] },
      { kind: 'rest', capture: 'tail' },
    ]);
  });

  it('builds validated registries with createPatternBuilder and enforces collision checks', () => {
    const pat = createPatternBuilder(enumSets);
    const registry = createPatternRegistry([
      pat(
        'strike_bonus',
        'gain {eff:effect} [isBrief: for {n:int} rounds]',
        (m) => ({
          id: m.patternId,
          eff: m.captures.eff,
          brief: m.flags.isBrief,
          rounds: m.captures.n,
        }),
        { priority: 5, priorityGroup: 'gain' },
      ),
      pat('strike_element', 'hit with {elem:element} {mode:burst|beam}', (m) => ({
        id: m.patternId,
        eff: m.captures.elem,
        brief: false,
        rounds: m.captures.mode,
      })),
    ]);

    const hit = registry.parse(createCursor('gain braced for 2 rounds'));
    expect(hit.ok).toBe(true);
    if (hit.ok) {
      expect(hit.value).toEqual({
        id: 'strike_bonus',
        eff: 'braced',
        brief: true,
        rounds: '2',
      });
    }

    const elemHit = registry.parse(createCursor('hit with cold beam'));
    expect(elemHit.ok).toBe(true);
    if (elemHit.ok) {
      expect(elemHit.value).toEqual({
        id: 'strike_element',
        eff: 'cold',
        brief: false,
        rounds: 'beam',
      });
    }

    expect(() =>
      createPatternRegistry([
        pat('dup_a', 'apply {eff:effect}', () => null),
        pat('dup_b', 'apply prone', () => null),
      ]),
    ).toThrow(/Overlapping finite-enum slots/);
  });

  it('rejects unknown kinds/enum keys, missing required sets, and malformed inline options', () => {
    expect(() => compilePatternTemplate('bad_enum', 'use {x:missingKey}', enumSets)).toThrow(
      /unknown slot kind or enum key "missingKey"/,
    );
    expect(() => compilePatternTemplate('missing_effect', 'gain {x:effect}', {})).toThrow(
      /missing required enum set "effect"/,
    );
    expect(() => compilePatternTemplate('missing_defense', 'vs {x:defense}', {})).toThrow(
      /missing required enum set "defense"/,
    );
    expect(() => compilePatternTemplate('empty_opt', 'mode {m:fast|}', enumSets)).toThrow(
      /empty option/,
    );
    expect(() => compilePatternTemplate('empty_template', '   ', enumSets)).toThrow(
      /must not be empty/,
    );
  });

  it('rejects unclosed [, nested [, missing flag:, and non-final or optional rest tails', () => {
    expect(() => compilePatternTemplate('unclosed', 'hit [opt: hard', enumSets)).toThrow(
      /unclosed optional group/,
    );
    expect(() => compilePatternTemplate('unexpected_close', 'hit ]', enumSets)).toThrow(
      /unexpected "\]"/,
    );
    expect(() => compilePatternTemplate('nested', 'hit [outer: a [inner: b]]', enumSets)).toThrow(
      /nested optional group/,
    );
    expect(() => compilePatternTemplate('no_flag', 'hit [hard]', enumSets)).toThrow(
      /explicit "flag:" prefix/,
    );
    expect(() => compilePatternTemplate('non_final_rest', '{tail:...} damage', enumSets)).toThrow(
      /final top-level slot/,
    );
    expect(() => compilePatternTemplate('opt_rest', 'hit [extra: {tail:...}]', enumSets)).toThrow(
      /final top-level slot/,
    );
  });
});
