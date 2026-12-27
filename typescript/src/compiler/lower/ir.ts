/**
 * Pure compiler Intermediate Representation (IR) for lowered builds (Layer 0/3 boundary).
 * Contains zero imports from `src/combat/` or `src/builds/` so compiler modules remain
 * pure and acyclic; `src/builds/compiler_adapter.ts` translates this IR into runtime specs.
 */

import type {
  AreaSizeCode,
  AttackClauseOptions,
  PassiveModPayload,
  RangeBandCode,
} from '@src/compiler/ast';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

/** Action economy slot required to activate a compiled ability. */
export type IrUsageTime = 'standard' | 'minor' | 'elite' | 'triggered';

/** Duration / maintenance model for a compiled ability. */
export type IrDurationType =
  | 'instant'
  | 'sustain_minor'
  | 'sustain_standard'
  | 'attune'
  | 'attune_deep';

/** Serialized combat hook attached to a compiled attack or self-buff action. */
export interface CompiledHookIR {
  readonly trigger: 'onHit' | 'onCrit' | 'onInjury' | 'onMiss' | 'onAttacked' | 'onBeingHit';
  readonly kind: 'dot' | 'apply_effect' | 'retaliate' | 'delayed_damage' | 'multihit_crit';
  readonly effectId?: EngineEffectId;
  readonly dice?: DicePool;
  readonly powerMultiplier?: 0 | 0.5 | 1;
  readonly isMagical?: boolean;
  readonly defenses?: readonly RiseDefense[];
  readonly delayTurns?: number;
  readonly areaShape?: 'cone' | 'radius' | 'line' | 'burst';
  readonly areaSize?: AreaSizeCode;
}

/** Closed discriminated union of compiled active combat actions. */
export type CompiledActionIR =
  | {
      readonly kind: 'attack';
      readonly unitKey: string;
      readonly name: string;
      readonly sourceKind: 'maneuver' | 'spell' | 'cantrip' | 'feat_feature';
      readonly rank: number;
      readonly isMagical: boolean;
      readonly defenses: readonly RiseDefense[];
      readonly damageDice?: DicePool;
      readonly powerMultiplier: 0 | 0.5 | 1;
      readonly useHigherPower?: boolean;
      readonly areaShape?: 'cone' | 'radius' | 'line' | 'burst';
      readonly areaSize?: AreaSizeCode;
      readonly range?: RangeBandCode;
      readonly usageTime: IrUsageTime;
      readonly durationType?: IrDurationType;
      readonly options: AttackClauseOptions;
      readonly hooks: readonly CompiledHookIR[];
      readonly preSelfEffects?: readonly EngineEffectId[];
      readonly postSelfEffects?: readonly EngineEffectId[];
      readonly escapeHatch?: boolean;
    }
  | {
      readonly kind: 'self_buff';
      readonly unitKey: string;
      readonly name: string;
      readonly sourceKind: 'maneuver' | 'spell' | 'cantrip';
      readonly usageTime: IrUsageTime;
      readonly durationType: IrDurationType;
      readonly durationRemaining?: number;
      readonly selfDamageFractionMaxHp?: number;
      readonly requireInjured?: boolean;
      readonly effects: readonly {
        readonly effectId: EngineEffectId;
        readonly duration: 'fixed' | 'attuned' | 'sustained';
      }[];
      readonly speedBonus?: number;
      readonly hooks?: readonly CompiledHookIR[];
    };

/** Compiled passive modifier group emitted for an archetype rank, feat feature, or material. */
export interface CompiledPassiveIR {
  readonly unitKey: string;
  readonly name: string;
  readonly mods: readonly PassiveModPayload[];
}

/** Complete pure IR output for a compiled character build. */
export interface CompiledBuildIR {
  readonly passives: readonly CompiledPassiveIR[];
  readonly actions: readonly CompiledActionIR[];
  readonly escapeHatchUnitKeys: readonly string[];
  readonly excludedUnitKeys: readonly string[];
}
