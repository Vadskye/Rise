/**
 * Minimal closed AST for the Rise rules compiler (Layer 1).
 * Uses typed handles over canonical core mechanics definitions and includes
 * recursive compound nodes across all four AST unions for Stage 5a.
 */

import type { SourceSpan } from '@src/compiler/types';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

export interface EffectHandle {
  readonly kind: 'effect_handle';
  readonly effectId: EngineEffectId;
}

export interface DefenseHandle {
  readonly kind: 'defense_handle';
  readonly defense: RiseDefense;
}

export function effectHandle(effectId: EngineEffectId): EffectHandle {
  return { kind: 'effect_handle', effectId };
}

export function defenseHandle(defense: RiseDefense): DefenseHandle {
  return { kind: 'defense_handle', defense };
}

export type TargetSelector = 'ally' | 'enemy' | 'creature';
export type AreaShape = 'burst' | 'cone' | 'line' | 'radius';
export type TurnOwner = 'actor' | 'target';
export type DurationEndEvent = 'save' | 'attack' | 'hit' | 'end_of_encounter';
export type TriggerTiming = 'on_hit' | 'on_crit' | 'on_miss' | 'start_of_turn' | 'end_of_turn';

export type TargetAst =
  | { readonly kind: 'target_self'; readonly span?: SourceSpan }
  | {
      readonly kind: 'target_single';
      readonly selector: TargetSelector;
      readonly range?: number;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'target_area';
      readonly shape: AreaShape;
      readonly size: number;
      readonly selector?: TargetSelector;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'target_all';
      readonly targets: readonly TargetAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'target_either';
      readonly targets: readonly TargetAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'target_excluding';
      readonly base: TargetAst;
      readonly excluded: TargetAst;
      readonly span?: SourceSpan;
    };

export type DurationAst =
  | { readonly kind: 'duration_instant'; readonly span?: SourceSpan }
  | { readonly kind: 'duration_rounds'; readonly count: number; readonly span?: SourceSpan }
  | {
      readonly kind: 'duration_end_of_turn';
      readonly owner: TurnOwner;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'duration_start_of_turn';
      readonly owner: TurnOwner;
      readonly span?: SourceSpan;
    }
  | { readonly kind: 'duration_permanent'; readonly span?: SourceSpan }
  | {
      readonly kind: 'duration_until_event';
      readonly event: DurationEndEvent;
      readonly duration: DurationAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'duration_or';
      readonly options: readonly DurationAst[];
      readonly span?: SourceSpan;
    };

export type ActionAst =
  | {
      readonly kind: 'action_deal_damage';
      readonly pool: DicePool;
      readonly damageType?: string;
      readonly target?: TargetAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_apply_effect';
      readonly effect: EffectHandle;
      readonly target: TargetAst;
      readonly duration?: DurationAst;
      readonly stacks?: number;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_remove_effect';
      readonly effect: EffectHandle;
      readonly target: TargetAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_restore_health';
      readonly pool: DicePool;
      readonly target: TargetAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_modify_roll';
      readonly target: TargetAst;
      readonly modifier: number;
      readonly duration?: DurationAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_sequence';
      readonly actions: readonly ActionAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_choice';
      readonly options: readonly ActionAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_conditional';
      readonly condition: string;
      readonly thenAction: ActionAst;
      readonly elseAction?: ActionAst;
      readonly span?: SourceSpan;
    };

export type ClauseAst =
  | {
      readonly kind: 'clause_attack';
      readonly defense: DefenseHandle;
      readonly target: TargetAst;
      readonly onHit: ClauseAst;
      readonly onCrit?: ClauseAst;
      readonly onMiss?: ClauseAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_action';
      readonly action: ActionAst;
      readonly target?: TargetAst;
      readonly duration?: DurationAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_trigger';
      readonly timing: TriggerTiming;
      readonly clause: ClauseAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_sequence';
      readonly clauses: readonly ClauseAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_all';
      readonly clauses: readonly ClauseAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_or';
      readonly clauses: readonly ClauseAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_conditional';
      readonly condition: string;
      readonly thenClause: ClauseAst;
      readonly elseClause?: ClauseAst;
      readonly span?: SourceSpan;
    };

export type AnyAstNode = ClauseAst | TargetAst | DurationAst | ActionAst;
