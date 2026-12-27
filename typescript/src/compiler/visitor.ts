/**
 * Single never-exhaustive traversal module for all compiler AST unions (Layer 2).
 * Provides bottom-up `mapAst`, pre-order `walkAst`, and short-circuiting `foldAst`
 * over `ClauseAst`, `TargetAst`, `DurationAst`, and `ActionAst`.
 */

import type { ActionAst, AnyAstNode, ClauseAst, DurationAst, TargetAst } from '@src/compiler/ast';

export function assertNever(value: never): never {
  throw new Error(`Unhandled compiler variant: ${String(value)}`);
}

export interface AstMapper {
  readonly clause?: (node: ClauseAst) => ClauseAst;
  readonly target?: (node: TargetAst) => TargetAst;
  readonly duration?: (node: DurationAst) => DurationAst;
  readonly action?: (node: ActionAst) => ActionAst;
}

export interface AstWalker {
  readonly enter?: (node: AnyAstNode) => void;
  readonly clause?: (node: ClauseAst) => void;
  readonly target?: (node: TargetAst) => void;
  readonly duration?: (node: DurationAst) => void;
  readonly action?: (node: ActionAst) => void;
}

export interface FoldStep<TAcc> {
  readonly acc: TAcc;
  readonly stop?: boolean;
}

export type AstFolder<TAcc> = (acc: TAcc, node: AnyAstNode) => FoldStep<TAcc>;

export function foldContinue<TAcc>(acc: TAcc): FoldStep<TAcc> {
  return { acc };
}

export function foldStop<TAcc>(acc: TAcc): FoldStep<TAcc> {
  return { acc, stop: true };
}

function mapArray<T extends AnyAstNode>(items: readonly T[], mapper: AstMapper): readonly T[] {
  let changed = false;
  const next = items.map((item) => {
    const mapped = mapAst(item, mapper) as T;
    if (mapped !== item) {
      changed = true;
    }
    return mapped;
  });
  return changed ? next : items;
}

function applyClause(node: ClauseAst, mapper: AstMapper): ClauseAst {
  return mapper.clause ? mapper.clause(node) : node;
}

function applyTarget(node: TargetAst, mapper: AstMapper): TargetAst {
  return mapper.target ? mapper.target(node) : node;
}

function applyDuration(node: DurationAst, mapper: AstMapper): DurationAst {
  return mapper.duration ? mapper.duration(node) : node;
}

function applyAction(node: ActionAst, mapper: AstMapper): ActionAst {
  return mapper.action ? mapper.action(node) : node;
}

/**
 * Returns direct child AST nodes in canonical left-to-right traversal order.
 * Single source of truth for `walkAst` and `foldAst`.
 */
export function getAstChildren(node: AnyAstNode): readonly AnyAstNode[] {
  switch (node.kind) {
    case 'target_self':
    case 'target_single':
    case 'target_area':
    case 'duration_instant':
    case 'duration_rounds':
    case 'duration_end_of_turn':
    case 'duration_start_of_turn':
    case 'duration_permanent':
    case 'action_passive_mod':
      return [];
    case 'target_all':
    case 'target_either':
      return node.targets;
    case 'target_excluding':
      return [node.base, node.excluded];
    case 'duration_until_event':
      return [node.duration];
    case 'duration_or':
      return node.options;
    case 'action_deal_damage':
      return node.target ? [node.target] : [];
    case 'action_apply_effect':
      return node.duration ? [node.target, node.duration] : [node.target];
    case 'action_remove_effect':
    case 'action_restore_health':
      return [node.target];
    case 'action_modify_roll':
      return node.duration ? [node.target, node.duration] : [node.target];
    case 'action_sequence':
      return node.actions;
    case 'action_choice':
      return node.options;
    case 'action_conditional':
      return node.elseAction ? [node.thenAction, node.elseAction] : [node.thenAction];
    case 'clause_attack': {
      const children: AnyAstNode[] = [node.target, node.onHit];
      if (node.onCrit) {
        children.push(node.onCrit);
      }
      if (node.onMiss) {
        children.push(node.onMiss);
      }
      return children;
    }
    case 'clause_action': {
      const children: AnyAstNode[] = [node.action];
      if (node.target) {
        children.push(node.target);
      }
      if (node.duration) {
        children.push(node.duration);
      }
      return children;
    }
    case 'clause_trigger':
      return [node.clause];
    case 'clause_sequence':
    case 'clause_all':
    case 'clause_or':
      return node.clauses;
    case 'clause_conditional':
      return node.elseClause ? [node.thenClause, node.elseClause] : [node.thenClause];
    default:
      return assertNever(node);
  }
}

function dispatchWalk(node: AnyAstNode, walker: AstWalker): void {
  walker.enter?.(node);
  switch (node.kind) {
    case 'target_self':
    case 'target_single':
    case 'target_area':
    case 'target_all':
    case 'target_either':
    case 'target_excluding':
      walker.target?.(node);
      return;
    case 'duration_instant':
    case 'duration_rounds':
    case 'duration_end_of_turn':
    case 'duration_start_of_turn':
    case 'duration_permanent':
    case 'duration_until_event':
    case 'duration_or':
      walker.duration?.(node);
      return;
    case 'action_deal_damage':
    case 'action_apply_effect':
    case 'action_remove_effect':
    case 'action_restore_health':
    case 'action_modify_roll':
    case 'action_sequence':
    case 'action_choice':
    case 'action_conditional':
    case 'action_passive_mod':
      walker.action?.(node);
      return;
    case 'clause_attack':
    case 'clause_action':
    case 'clause_trigger':
    case 'clause_sequence':
    case 'clause_all':
    case 'clause_or':
    case 'clause_conditional':
      walker.clause?.(node);
      return;
    default:
      return assertNever(node);
  }
}

/**
 * Bottom-up never-exhaustive rewrite across all four AST unions.
 * Preserves object identity when neither children nor the node itself change.
 */
export function mapAst(node: ClauseAst, mapper: AstMapper): ClauseAst;
export function mapAst(node: TargetAst, mapper: AstMapper): TargetAst;
export function mapAst(node: DurationAst, mapper: AstMapper): DurationAst;
export function mapAst(node: ActionAst, mapper: AstMapper): ActionAst;
export function mapAst(node: AnyAstNode, mapper: AstMapper): AnyAstNode;
export function mapAst(node: AnyAstNode, mapper: AstMapper): AnyAstNode {
  switch (node.kind) {
    case 'target_self':
    case 'target_single':
    case 'target_area':
      return applyTarget(node, mapper);
    case 'target_all': {
      const targets = mapArray(node.targets, mapper);
      return applyTarget(targets === node.targets ? node : { ...node, targets }, mapper);
    }
    case 'target_either': {
      const targets = mapArray(node.targets, mapper);
      return applyTarget(targets === node.targets ? node : { ...node, targets }, mapper);
    }
    case 'target_excluding': {
      const base = mapAst(node.base, mapper);
      const excluded = mapAst(node.excluded, mapper);
      const next =
        base === node.base && excluded === node.excluded ? node : { ...node, base, excluded };
      return applyTarget(next, mapper);
    }
    case 'duration_instant':
    case 'duration_rounds':
    case 'duration_end_of_turn':
    case 'duration_start_of_turn':
    case 'duration_permanent':
      return applyDuration(node, mapper);
    case 'action_passive_mod':
      return applyAction(node, mapper);
    case 'duration_until_event': {
      const duration = mapAst(node.duration, mapper);
      return applyDuration(duration === node.duration ? node : { ...node, duration }, mapper);
    }
    case 'duration_or': {
      const options = mapArray(node.options, mapper);
      return applyDuration(options === node.options ? node : { ...node, options }, mapper);
    }
    case 'action_deal_damage': {
      const target = node.target ? mapAst(node.target, mapper) : undefined;
      return applyAction(target === node.target ? node : { ...node, target }, mapper);
    }
    case 'action_apply_effect': {
      const target = mapAst(node.target, mapper);
      const duration = node.duration ? mapAst(node.duration, mapper) : undefined;
      const next =
        target === node.target && duration === node.duration ? node : { ...node, target, duration };
      return applyAction(next, mapper);
    }
    case 'action_remove_effect':
    case 'action_restore_health': {
      const target = mapAst(node.target, mapper);
      return applyAction(target === node.target ? node : { ...node, target }, mapper);
    }
    case 'action_modify_roll': {
      const target = mapAst(node.target, mapper);
      const duration = node.duration ? mapAst(node.duration, mapper) : undefined;
      const next =
        target === node.target && duration === node.duration ? node : { ...node, target, duration };
      return applyAction(next, mapper);
    }
    case 'action_sequence': {
      const actions = mapArray(node.actions, mapper);
      return applyAction(actions === node.actions ? node : { ...node, actions }, mapper);
    }
    case 'action_choice': {
      const options = mapArray(node.options, mapper);
      return applyAction(options === node.options ? node : { ...node, options }, mapper);
    }
    case 'action_conditional': {
      const thenAction = mapAst(node.thenAction, mapper);
      const elseAction = node.elseAction ? mapAst(node.elseAction, mapper) : undefined;
      const next =
        thenAction === node.thenAction && elseAction === node.elseAction
          ? node
          : { ...node, thenAction, elseAction };
      return applyAction(next, mapper);
    }
    case 'clause_attack': {
      const target = mapAst(node.target, mapper);
      const onHit = mapAst(node.onHit, mapper);
      const onCrit = node.onCrit ? mapAst(node.onCrit, mapper) : undefined;
      const onMiss = node.onMiss ? mapAst(node.onMiss, mapper) : undefined;
      const next =
        target === node.target &&
        onHit === node.onHit &&
        onCrit === node.onCrit &&
        onMiss === node.onMiss
          ? node
          : { ...node, target, onHit, onCrit, onMiss };
      return applyClause(next, mapper);
    }
    case 'clause_action': {
      const action = mapAst(node.action, mapper);
      const target = node.target ? mapAst(node.target, mapper) : undefined;
      const duration = node.duration ? mapAst(node.duration, mapper) : undefined;
      const next =
        action === node.action && target === node.target && duration === node.duration
          ? node
          : { ...node, action, target, duration };
      return applyClause(next, mapper);
    }
    case 'clause_trigger': {
      const clause = mapAst(node.clause, mapper);
      return applyClause(clause === node.clause ? node : { ...node, clause }, mapper);
    }
    case 'clause_sequence':
    case 'clause_all':
    case 'clause_or': {
      const clauses = mapArray(node.clauses, mapper);
      return applyClause(clauses === node.clauses ? node : { ...node, clauses }, mapper);
    }
    case 'clause_conditional': {
      const thenClause = mapAst(node.thenClause, mapper);
      const elseClause = node.elseClause ? mapAst(node.elseClause, mapper) : undefined;
      const next =
        thenClause === node.thenClause && elseClause === node.elseClause
          ? node
          : { ...node, thenClause, elseClause };
      return applyClause(next, mapper);
    }
    default:
      return assertNever(node);
  }
}

function foldStep<TAcc>(node: AnyAstNode, acc: TAcc, step: AstFolder<TAcc>): FoldStep<TAcc> {
  const current = step(acc, node);
  if (current.stop) {
    return current;
  }
  let nextAcc = current.acc;
  for (const child of getAstChildren(node)) {
    const childResult = foldStep(child, nextAcc, step);
    nextAcc = childResult.acc;
    if (childResult.stop) {
      return { acc: nextAcc, stop: true };
    }
  }
  return { acc: nextAcc };
}

/**
 * Pre-order short-circuiting fold across all four AST unions.
 * Returning `foldStop(acc)` halts immediately without visiting descendants or remaining siblings.
 */
export function foldAst<TAcc>(node: AnyAstNode, initial: TAcc, step: AstFolder<TAcc>): TAcc {
  return foldStep(node, initial, step).acc;
}

/**
 * Pre-order traversal across all four AST unions backed by `foldAst` and `getAstChildren`.
 */
export function walkAst(node: AnyAstNode, walker: AstWalker): void {
  foldAst(node, undefined, (_, current) => {
    dispatchWalk(current, walker);
    return foldContinue(undefined);
  });
}
