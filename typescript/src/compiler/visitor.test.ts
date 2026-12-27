import { describe, expect, it } from 'vitest';

import {
  defenseHandle,
  effectHandle,
  type ActionAst,
  type AnyAstNode,
  type ClauseAst,
  type DurationAst,
  type TargetAst,
} from '@src/compiler/ast';
import {
  foldAst,
  foldContinue,
  foldStop,
  getAstChildren,
  mapAst,
  walkAst,
} from '@src/compiler/visitor';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

interface AstSampleParams {
  readonly defense: RiseDefense;
  readonly effectId: EngineEffectId;
  readonly secondaryEffectId: EngineEffectId;
  readonly dieCount: number;
  readonly dieSize: number;
  readonly rounds: number;
  readonly range: number;
  readonly condition: string;
}

function buildCompositeClause(params: AstSampleParams): ClauseAst {
  const pool = DicePool.xdy(params.dieCount, params.dieSize);
  const allTargets: TargetAst = {
    kind: 'target_all',
    targets: [
      { kind: 'target_single', selector: 'enemy', range: params.range },
      { kind: 'target_self' },
    ],
  };
  const eitherTargets: TargetAst = {
    kind: 'target_either',
    targets: [
      { kind: 'target_area', shape: 'burst', size: params.range, selector: 'enemy' },
      {
        kind: 'target_excluding',
        base: allTargets,
        excluded: { kind: 'target_single', selector: 'ally', range: params.range },
      },
    ],
  };
  const compositeDuration: DurationAst = {
    kind: 'duration_or',
    options: [
      {
        kind: 'duration_until_event',
        event: 'save',
        duration: { kind: 'duration_rounds', count: params.rounds },
      },
      { kind: 'duration_end_of_turn', owner: 'target' },
      { kind: 'duration_start_of_turn', owner: 'actor' },
      { kind: 'duration_permanent' },
    ],
  };
  const compositeAction: ActionAst = {
    kind: 'action_sequence',
    actions: [
      {
        kind: 'action_deal_damage',
        pool,
        damageType: 'slashing',
        target: eitherTargets,
      },
      {
        kind: 'action_choice',
        options: [
          {
            kind: 'action_apply_effect',
            effect: effectHandle(params.effectId),
            target: { kind: 'target_single', selector: 'enemy', range: params.range },
            duration: compositeDuration,
          },
          {
            kind: 'action_conditional',
            condition: params.condition,
            thenAction: {
              kind: 'action_remove_effect',
              effect: effectHandle(params.secondaryEffectId),
              target: { kind: 'target_self' },
            },
            elseAction: {
              kind: 'action_modify_roll',
              target: { kind: 'target_single', selector: 'ally', range: params.range },
              modifier: params.dieCount,
              duration: { kind: 'duration_instant' },
            },
          },
        ],
      },
    ],
  };

  return {
    kind: 'clause_sequence',
    clauses: [
      {
        kind: 'clause_all',
        clauses: [
          {
            kind: 'clause_attack',
            defense: defenseHandle(params.defense),
            target: eitherTargets,
            onHit: { kind: 'clause_action', action: compositeAction },
            onCrit: {
              kind: 'clause_trigger',
              timing: 'on_crit',
              clause: {
                kind: 'clause_action',
                action: {
                  kind: 'action_restore_health',
                  pool,
                  target: { kind: 'target_self' },
                },
              },
            },
            onMiss: {
              kind: 'clause_or',
              clauses: [
                {
                  kind: 'clause_conditional',
                  condition: params.condition,
                  thenClause: {
                    kind: 'clause_action',
                    action: {
                      kind: 'action_apply_effect',
                      effect: effectHandle(params.secondaryEffectId),
                      target: { kind: 'target_single', selector: 'enemy', range: params.range },
                    },
                    duration: { kind: 'duration_rounds', count: params.rounds },
                  },
                  elseClause: {
                    kind: 'clause_action',
                    action: {
                      kind: 'action_deal_damage',
                      pool: DicePool.flat(params.dieCount),
                    },
                    target: { kind: 'target_self' },
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

/**
 * Reusable parameter-invariance check helper asserting an AST invariant holds
 * across varying numeric, enum, and condition parameters.
 */
function assertAstInvariantAcrossParams(
  paramSets: readonly AstSampleParams[],
  check: (root: ClauseAst, params: AstSampleParams) => void,
): void {
  for (const params of paramSets) {
    check(buildCompositeClause(params), params);
  }
}

function collectKinds(node: AnyAstNode): readonly AnyAstNode['kind'][] {
  const kinds: AnyAstNode['kind'][] = [];
  walkAst(node, { enter: (current) => kinds.push(current.kind) });
  return kinds;
}

const SAMPLE_PARAM_SETS: readonly AstSampleParams[] = [
  {
    defense: 'reflex',
    effectId: 'bleed',
    secondaryEffectId: 'prone',
    dieCount: 2,
    dieSize: 6,
    rounds: 3,
    range: 4,
    condition: 'target_bloodied',
  },
  {
    defense: 'mental',
    effectId: 'frightened',
    secondaryEffectId: 'dazed',
    dieCount: 3,
    dieSize: 8,
    rounds: 2,
    range: 6,
    condition: 'flanking',
  },
];

describe('AST visitor', () => {
  it('walks every TargetAst wrapper and leaf variant', () => {
    const targetTree: TargetAst = {
      kind: 'target_all',
      targets: [
        {
          kind: 'target_either',
          targets: [{ kind: 'target_self' }, { kind: 'target_area', shape: 'cone', size: 3 }],
        },
        {
          kind: 'target_excluding',
          base: { kind: 'target_single', selector: 'creature', range: 5 },
          excluded: { kind: 'target_single', selector: 'ally', range: 5 },
        },
      ],
    };

    const kinds = collectKinds(targetTree);
    expect(kinds).toContain('target_all');
    expect(kinds).toContain('target_either');
    expect(kinds).toContain('target_excluding');
    expect(kinds).toContain('target_area');
    expect(kinds).toContain('target_self');
  });

  it('walks every DurationAst wrapper and leaf variant', () => {
    const durationTree: DurationAst = {
      kind: 'duration_or',
      options: [
        {
          kind: 'duration_until_event',
          event: 'attack',
          duration: { kind: 'duration_rounds', count: 2 },
        },
        { kind: 'duration_instant' },
        { kind: 'duration_end_of_turn', owner: 'actor' },
        { kind: 'duration_start_of_turn', owner: 'target' },
        { kind: 'duration_permanent' },
      ],
    };

    const kinds = collectKinds(durationTree);
    expect(kinds).toEqual([
      'duration_or',
      'duration_until_event',
      'duration_rounds',
      'duration_instant',
      'duration_end_of_turn',
      'duration_start_of_turn',
      'duration_permanent',
    ]);
  });

  it('walks every ActionAst wrapper and cross-union child', () => {
    const actionTree: ActionAst = {
      kind: 'action_sequence',
      actions: [
        {
          kind: 'action_choice',
          options: [
            {
              kind: 'action_conditional',
              condition: 'is_prone',
              thenAction: {
                kind: 'action_apply_effect',
                effect: effectHandle('exposed'),
                target: { kind: 'target_single', selector: 'enemy' },
                duration: { kind: 'duration_rounds', count: 1 },
              },
              elseAction: {
                kind: 'action_remove_effect',
                effect: effectHandle('braced'),
                target: { kind: 'target_self' },
              },
            },
            {
              kind: 'action_modify_roll',
              target: { kind: 'target_single', selector: 'ally' },
              modifier: 2,
              duration: { kind: 'duration_end_of_turn', owner: 'actor' },
            },
          ],
        },
      ],
    };

    const kinds = collectKinds(actionTree);
    expect(kinds).toContain('action_sequence');
    expect(kinds).toContain('action_choice');
    expect(kinds).toContain('action_conditional');
    expect(kinds).toContain('duration_rounds');
    expect(kinds).toContain('duration_end_of_turn');
  });

  it('walks every ClauseAst wrapper variant across parameter sets', () => {
    assertAstInvariantAcrossParams(SAMPLE_PARAM_SETS, (root) => {
      const kinds = new Set(collectKinds(root));
      expect(kinds.has('clause_sequence')).toBe(true);
      expect(kinds.has('clause_all')).toBe(true);
      expect(kinds.has('clause_or')).toBe(true);
      expect(kinds.has('clause_conditional')).toBe(true);
      expect(kinds.has('clause_trigger')).toBe(true);
    });
  });

  it('dispatches category-specific walkAst callbacks', () => {
    const root = buildCompositeClause(SAMPLE_PARAM_SETS[0]);
    const counts = { clause: 0, action: 0, target: 0, duration: 0 };

    walkAst(root, {
      clause: () => {
        counts.clause += 1;
      },
      action: () => {
        counts.action += 1;
      },
      target: () => {
        counts.target += 1;
      },
      duration: () => {
        counts.duration += 1;
      },
    });

    expect(counts.clause).toBeGreaterThan(0);
    expect(counts.action).toBeGreaterThan(0);
    expect(counts.target).toBeGreaterThan(0);
    expect(counts.duration).toBeGreaterThan(0);
  });

  it('preserves object identity when mapAst performs no changes', () => {
    const root = buildCompositeClause(SAMPLE_PARAM_SETS[0]);
    const mapped = mapAst(root, {});
    expect(mapped).toBe(root);
  });

  it('rewrites nested nodes bottom-up across all four unions', () => {
    assertAstInvariantAcrossParams(SAMPLE_PARAM_SETS, (root, params) => {
      const mapped = mapAst(root, {
        target: (node) =>
          node.kind === 'target_single' && node.range !== undefined
            ? { ...node, range: node.range + 2 }
            : node,
        duration: (node) =>
          node.kind === 'duration_rounds' ? { ...node, count: node.count + 1 } : node,
        action: (node) =>
          node.kind === 'action_modify_roll' ? { ...node, modifier: node.modifier + 3 } : node,
        clause: (node) =>
          node.kind === 'clause_conditional'
            ? { ...node, condition: `${node.condition}_rewritten` }
            : node,
      });

      const ranges: number[] = [];
      const roundCounts: number[] = [];
      const modifiers: number[] = [];
      const conditions: string[] = [];

      walkAst(mapped, {
        target: (node) => {
          if (node.kind === 'target_single' && node.range !== undefined) {
            ranges.push(node.range);
          }
        },
        duration: (node) => {
          if (node.kind === 'duration_rounds') {
            roundCounts.push(node.count);
          }
        },
        action: (node) => {
          if (node.kind === 'action_modify_roll') {
            modifiers.push(node.modifier);
          }
        },
        clause: (node) => {
          if (node.kind === 'clause_conditional') {
            conditions.push(node.condition);
          }
        },
      });

      expect(ranges.every((r) => r === params.range + 2)).toBe(true);
      expect(roundCounts.every((c) => c === params.rounds + 1)).toBe(true);
      expect(modifiers).toEqual([params.dieCount + 3]);
      expect(conditions).toEqual([`${params.condition}_rewritten`]);
    });
  });

  it('short-circuits foldAst on foldStop without visiting remaining siblings', () => {
    const root: ClauseAst = {
      kind: 'clause_sequence',
      clauses: [
        {
          kind: 'clause_action',
          action: {
            kind: 'action_deal_damage',
            pool: DicePool.xdy(1, 6),
            target: { kind: 'target_self' },
          },
        },
        {
          kind: 'clause_action',
          action: {
            kind: 'action_apply_effect',
            effect: effectHandle('burn'),
            target: { kind: 'target_single', selector: 'enemy' },
          },
        },
      ],
    };

    const visited: AnyAstNode['kind'][] = [];
    const found = foldAst<string | undefined>(root, undefined, (acc, node) => {
      visited.push(node.kind);
      if (node.kind === 'action_deal_damage') {
        return foldStop(node.kind);
      }
      return foldContinue(acc);
    });

    expect(found).toBe('action_deal_damage');
    expect(visited).toEqual(['clause_sequence', 'clause_action', 'action_deal_damage']);
    expect(visited).not.toContain('target_self');
    expect(visited).not.toContain('action_apply_effect');
  });

  it('folds full tree when step never requests stop', () => {
    const root = buildCompositeClause(SAMPLE_PARAM_SETS[1]);
    const count = foldAst(root, 0, (acc) => foldContinue(acc + 1));
    expect(count).toBe(collectKinds(root).length);
  });

  it('visits and rewrites action_passive_mod leaf nodes in walker and mapper', () => {
    const passiveNode: ActionAst = {
      kind: 'action_passive_mod',
      mod: { kind: 'derived_stat', stat: 'speed', value: 10 },
      sourceKey: 'spell:haste',
    };
    const root: ClauseAst = {
      kind: 'clause_action',
      action: passiveNode,
    };

    expect(getAstChildren(passiveNode)).toEqual([]);

    const walkedActions: ActionAst['kind'][] = [];
    walkAst(root, {
      action: (node) => {
        walkedActions.push(node.kind);
      },
    });
    expect(walkedActions).toEqual(['action_passive_mod']);

    expect(mapAst(root, {})).toBe(root);

    const mapped = mapAst(root, {
      action: (node) =>
        node.kind === 'action_passive_mod' && node.mod.kind === 'derived_stat'
          ? { ...node, mod: { ...node.mod, value: node.mod.value + 5 } }
          : node,
    });
    expect(mapped).not.toBe(root);
    expect(mapped.kind).toBe('clause_action');
    if (mapped.kind === 'clause_action') {
      expect(mapped.action.kind).toBe('action_passive_mod');
      if (mapped.action.kind === 'action_passive_mod') {
        expect(mapped.action.mod).toEqual({ kind: 'derived_stat', stat: 'speed', value: 15 });
      }
    }
  });
});
