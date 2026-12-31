# Ability Inspection Registry & Remaining Active-Ability Engine Gaps

> Companion ledger: [ability_inspection_and_engine_gaps_reference.md](ability_inspection_and_engine_gaps_reference.md) (baseline counts, `boardgame` comparison, exhaustive ability inventory, and test call-site list).

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `2eb90bb5e81ae03427007167723ce20d3a26b760` (dirty working tree with concurrent edits; never revert unrelated files).
- **Verified baseline (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 569 LF, `feats-lock` 89/428/32, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Session stop-and-flag rules:**
  - Keep `src/compiler/` strictly pure (no `src/combat/`, `src/builds/`, `fs`, `path`, `JSON.stringify`, `Math.random()`); never put closures in `CompiledActionIR` or `FightState`.
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Omit `*_reference.md` from execution worker briefs; inline step checklist, exact paths, and signatures.
  - Prefix every `vitest` / `prettier` / `tsx` Worker Gate with `Set-Location typescript;`.
  - Toggle checkboxes with `npm.cmd run plan:check -- [--section <heading>] ability_inspection_and_engine_gaps.md [match...]`.

### Committed Execution Plan

| Step | Scope | Mode | Model | Worker Gate |
| :--- | :--- | :--- | :--- | :--- |
| Step 1 | Pure `ability_behaviors.ts` registry, `unitKey` on `BaseActionSpec`, inspection state fields & new `CombatHookEffect` variants | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` `ability_behaviors.test.ts`, `compiler_adapter.test.ts` |
| Step 2 | Migrate `7` `conditionalMultiplier` + `4` `extraDamageRequires` predicates into `ability_behaviors.ts` & wire `combat_context`/`combat_turn`/`action_ai` | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` `combat_context.test.ts`, `action_ai.test.ts`, `combat_turn.test.ts` |
| Step 3 | Close `Elite Cleanse`, `Blessing of Mental Clarity`, `Blessing of Perseverance` & graduate `Two-Weapon Rend` from `ESCAPE_HATCH_REGISTRY` | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` `hook_dispatch.test.ts`, `escape_hatches.test.ts`, `action_lower.test.ts`, `maneuver_support.test.ts`, `ability_parser.test.ts`, `corpus.test.ts`, `audit_rules.test.ts`, `simulate_fight.test.ts` + negative `rg` gate |
| Step 4 | Typed `spatialExclusion` metadata + non-grid maneuver approximations (`Body Bludgeon`/`+`, `Rain of Arrows`/`+`, `Ricochet`/`+`) | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` `ability_behaviors.test.ts`, `action_lower.test.ts`, `corpus.test.ts` |
| Step 5 | Part 2 Archetype Standard-Action Embedded Abilities (`14`: `6` full, `4` approx, `4` classified non-combat/spatial/companion) | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` `embedded_action_lower.test.ts`, `ability_behaviors.test.ts`, `corpus.test.ts` |
| Step 6 | Part 2 Feat Standard-Action Embedded Abilities (`11`: `3` full, `4` approx, `4` non-combat), `MODULE_MAP.md` sync & final gate | `inline` (coordinator) | `inherit` | `npm.cmd run verify` + `npm.cmd run audit:rules -- --coverage` + negative `rg` gate |

Wave ordering: execute sequentially `1 → 2 → 3 → 4 → 5 → 6` (shared edits in `ability_behaviors.ts`, `action_lower.ts`, and `embedded_action_lower.ts`).

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Close remaining maneuver and Part 2 embedded active-ability engine gaps by introducing **one** pure, `boardgame`-style inspection registry (`typescript/src/combat/ability_behaviors.ts`) that:
1. Keeps all parametric attack math (dice, weapon multipliers, defenses, tags, stamina, standard buffs/debuffs) compiled in `CompiledActionIR`.
2. Centralizes **all** conditional legality, attacker-vs-defender inspection, and defender-side reactive/triggered eligibility — including migrating the `7` `conditionalMultiplier` and `4` `extraDamageRequires` variants out of ad-hoc branches in `combat_math.ts` and `combat_turn.ts`.
3. Eliminates the last maneuver `engineGap` (`Elite Cleanse`), retires the `maneuver:two-weapon rend` escape hatch, closes `2` shared cleanse/intercept spells (`Blessing of Mental Clarity`, `Blessing of Perseverance`), adds machine-readable `spatialExclusion` metadata, and classifies/implements all `14` Part 2 archetype and `11` Part 2 feat standard-action embedded abilities.

### Measurable Acceptance Criteria

- `audit:rules -- --coverage` reports **`maneuver`: `302/302` (`100.0%` combat complete, `0` `gap`, `0` `hatch`)** and **`ESCAPE_HATCH_REGISTRY` contains only `'spell:delayed fireball'`**.
- `Blessing of Mental Clarity` and `Blessing of Perseverance` compile with `status: 'complete'` (zero `rolled conditional cleanse` errors remaining in `maneuver` or `spell`).
- `routeEmbeddedAbility()` no longer returns unparsed errors for any of the `14` Part 2 archetype or `11` Part 2 feat standard-action abilities (`6+3` full, `4+4` approx w/ `spatialExclusion`, `4+4` explicit `NON_COMBAT_CLAUSE` / spatial / companion exclusions).
- Zero inline `switch (cond.requires)` in `combat_math.ts` and zero inline `action.extraDamageRequires === ...` branches in `combat_turn.ts` — both `combat_turn.ts` and `action_ai.ts` delegate to `ability_behaviors.ts`.
- `npm.cmd run verify` passes with 0 errors and `skill_map.test.ts` passes with `MODULE_MAP.md` synced.

### Non-Goals

- Full spell/cantrip backlog (`331` remaining `spell` gaps + `6` `cantrip` gaps + `spell:delayed fireball` escape hatch).
- `36` archetype + `12` feat `DEFERRED_POST_5FB_SLUGS` (post-`5f-b` spell/sustain/attune embedded pass; `evaluateDefenseEligibility` provides the slot future counters like `Countermagic` plug into).
- 2D battlemap grid geometry (adjacency, flanking, knockback/fling height, straight-line movement paths, animal companion entities) — excluded via typed `spatialExclusion` metadata.
- Rewriting the `300+` parametric maneuvers into imperative TS hook objects.

### Why This Design

- **Single inspection source:** Replacing scattered `conditionalMultiplier` / `extraDamageRequires` checks with `ability_behaviors.ts` keeps `combat_types.ts` free of single-use boolean flags and guarantees `action_ai.ts` EV math and `combat_turn.ts` resolution stay identical.
- **Preserves Rise's compiler invariants:** Unlike `boardgame`, Rise derives stats from LaTeX/TS corpora and runs exact `d10` PMFs; keying pure behavior hooks by `unitKey` keeps `CompiledActionIR` and `FightState` 100% serializable with zero `src/combat/` imports inside `src/compiler/`.
- **Rule-of-Two cleanliness:** Shared mechanics (`conditional_cleanse`, `bleed_equal_to_damage`, `prevent_next_condition`) land as reusable `CombatHookEffect` variants rather than bespoke entries.

### Risks & Mitigations

- **Variant inheritance:** `expandActionIrVariants()` emits `${ir.name} (${variant.label})` — Step 1 copies parent `unitKey` onto every expanded variant so `ability_behaviors.ts` matches them cleanly.
- **Large monoliths:** `combat_turn.ts` (`1782` LOC), `action_ai.ts` (`1093` LOC), `compiler_adapter.ts` (`950` LOC) — keep edits scoped strictly to targeted helpers.
- **Test coupling on `ESCAPE_HATCH_REGISTRY`:** `7` test files assert exact keys of `ESCAPE_HATCH_REGISTRY` (plus `maneuver_support.test.ts` for `Elite Cleanse`; all listed in Step 3); update them atomically with the graduation.

---

## §2 Concrete Contracts (Defined Once)

### §2.1 `src/combat/ability_behaviors.ts` (Pure Registry & Evaluators)

```ts
export const BEHAVIOR_CAP_LEGALITY = 1 << 0;
export const BEHAVIOR_CAP_TARGET = 1 << 1;
export const BEHAVIOR_CAP_ADJUST = 1 << 2;
export const BEHAVIOR_CAP_DEFENSE_ELIGIBILITY = 1 << 3;

export interface AttackLegalityResult {
  readonly allowed: boolean;
  readonly reason?: string;
}

export interface AttackAdjustmentResult {
  readonly accuracyBonus: number;
  readonly weaponMultiplierOverride?: number;
  readonly globalMultiplierOverride?: number;
  readonly extraDamageDice?: DicePool;
  readonly extraDamageFlat?: number;
  readonly minimumDieRoll?: number;
  readonly suppressExtraDamage?: boolean;
  readonly doubleExtraDamage?: boolean;
  readonly blocksHeavyOrDual?: boolean;
}

export interface DefenseEligibilityResult {
  readonly canTrigger: boolean;
  readonly reason?: string;
}

export interface AbilityBehaviorContext {
  readonly state: FightState;
  readonly actorId: string;
  readonly targetId?: string;
  readonly action: AttackActionSpec;
}

export interface AbilityBehavior {
  readonly unitKey: string;
  canUseAction?(ctx: Omit<AbilityBehaviorContext, 'targetId'>): AttackLegalityResult;
  canTargetDefender?(ctx: Required<AbilityBehaviorContext>): AttackLegalityResult;
  getAttackAdjustments?(ctx: Required<AbilityBehaviorContext>): Partial<AttackAdjustmentResult>;
  canTriggerDefense?(
    state: FightState,
    defenderId: string,
    trigger: 'onTurnEnd' | 'onConditionApplied' | 'onIncomingAction',
    context?: { readonly effectId?: EffectId; readonly isMagicalAction?: boolean },
  ): DefenseEligibilityResult;
}
```

- **Shared predicate map (`PREDICATE_BEHAVIORS`):** Evaluates the migrated `7` `ConditionalMultiplierRequirement` and `4` `ExtraDamageRequirement` IDs inside `ability_behaviors.ts` (keeping `moved_straight_20ft` returning `false` with a 1-line non-grid comment).
- **Derived capabilities & import hygiene:** Derive `capMask` (`BEHAVIOR_CAP_*`) dynamically from defined methods during frozen registry construction (avoiding manual bitmask drift), and gate all `evaluate*` calls through that mask. Import **types only** from `combat_types.ts` (no circular runtime imports with `effects.ts` or `combat_math.ts`).
- **Exports:** `getAbilityBehavior(unitKey)`, `getBehaviorCapabilities(unitKey)`, `evaluateActionLegality(state, actorId, action)`, `evaluateTargetLegality(state, actorId, targetId, action)`, `evaluateAttackAdjustments(state, actorId, targetId, action, baseExtraDice, baseExtraFlat, isCritImmune)`, `evaluateDefenseEligibility(...)`.
- **Fallback key rule:** If `action.unitKey` is present, look up `action.unitKey`; otherwise return `undefined` (no fuzzy name matching).

### §2.2 `combat_types.ts`, `ast.ts` & `ir.ts` Extensions

```ts
// ast.ts / ir.ts — machine-readable non-grid exclusion marker
export type SpatialExclusionKind =
  | 'adjacency_flanking'
  | 'knockback_fling'
  | 'movement_path'
  | 'vertical_height'
  | 'target_bounce'
  | 'companion_entity'
  | 'narrative_social';

// combat_types.ts — BaseActionSpec (optional, populated by compiler_adapter.ts from ir.unitKey)
readonly unitKey?: string;

// combat_types.ts — inspection snapshot/runtime fields (all optional for backward compat)
// CombatantSnapshot: hasMagicalAbilities?: boolean;
// AttunementEntry:   isMagical?: boolean;
// CombatantRuntimeState:
//   sustainedMagicalAbilityNames?: string[];
//   usedMagicalActionLastTurn?: boolean;
//   frenzyPoints?: number;          // 0..4 (Feral Frenzy)
//   investedStaminaLock?: number;   // locked stamina returned on target defeat/short rest
//   investedTargetIds?: string[];
//   ambushStartUnawareIds?: string[]; // targets unaware at combat/turn start

// combat_types.ts — new reusable CombatHookEffect variants
| {
    kind: 'conditional_cleanse';
    mode: 'roll_d10' | 'auto_by_tag';
    removeCount?: number; // default 1; roll_d10: >=7 removes 1, 10 removes 2
    tags?: readonly string[]; // e.g. ['compulsion', 'emotion']
  }
| {
    kind: 'prevent_next_condition';
    dismissSourceKey: string;
  }
| {
    kind: 'bleed_equal_to_damage';
    duration: ActiveEffectDuration;
  }
```

- **Note on `conditionalMultiplier` / `extraDamageRequires`:** Keep their **data** fields on `AttackActionSpec` and `CompiledActionIR` as declarative inputs from the compiler — **zero** new enum variants may be added for single-use abilities; all **evaluation** moves exclusively into `ability_behaviors.ts`.

---

## §3 Step 1 — Core Behavior Registry, Inspection Fields & Hook Variants

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/combat/ability_behaviors.ts` (`[new]`), `typescript/src/combat/ability_behaviors.test.ts` (`[new]`), `typescript/src/combat/combat_types.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/builds/compiler_adapter.ts`, `typescript/src/builds/compiler_adapter.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/ability_behaviors.ts src/combat/ability_behaviors.test.ts src/combat/combat_types.ts src/combat/combat_scenario.ts src/builds/compiler_adapter.ts src/builds/compiler_adapter.test.ts; npx.cmd vitest run src/combat/ability_behaviors.test.ts src/builds/compiler_adapter.test.ts`

Checklist:
- [x] Add `unitKey?: string` on `BaseActionSpec`, optional inspection/runtime fields (`hasMagicalAbilities`, `AttunementEntry.isMagical`, `sustainedMagicalAbilityNames`, `usedMagicalActionLastTurn`, `frenzyPoints`, `investedStaminaLock`, `investedTargetIds`, `ambushStartUnawareIds`), and the `3` new `CombatHookEffect` variants (`conditional_cleanse`, `prevent_next_condition`, `bleed_equal_to_damage`) in `combat_types.ts`.
- [x] Initialize new runtime fields cleanly in `combat_scenario.ts:495-520` (`frenzyPoints: 0`, `investedStaminaLock: 0`, `investedTargetIds: []`, `sustainedMagicalAbilityNames: []`, `usedMagicalActionLastTurn: false`).
- [x] Propagate `unitKey: ir.unitKey` in `compiler_adapter.ts` across `translateActionIr()`, `expandActionIrVariants()` (inherited by all variants), and `mergeAttackActionSpec()`.
- [x] Create `src/combat/ability_behaviors.ts` (`[new]`) exporting capability bitmasks, `AbilityBehavior`, `PREDICATE_BEHAVIORS` (empty until Step 2), `ABILITY_BEHAVIOR_REGISTRY` (deriving `capMask` automatically from defined hook methods at module init), `getAbilityBehavior`, `getBehaviorCapabilities`, `evaluateActionLegality`, `evaluateTargetLegality`, `evaluateAttackAdjustments`, and `evaluateDefenseEligibility`. Include 1–2 line JSDoc invariant notes enforcing zero closures in IR/`FightState` and type-only imports from `combat_types.ts`.
- [x] Create `src/combat/ability_behaviors.test.ts` (`[new]`) testing capability bitmask gating, missing-`unitKey` fast-path (`undefined`), deterministic merging of `AttackAdjustmentResult`, and `unitKey` propagation on variant expansion in `compiler_adapter.test.ts`.

---

## §4 Step 2 — Migrate Existing Predicates & Wire Combat / AI Parity

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/combat/ability_behaviors.ts`, `typescript/src/combat/ability_behaviors.test.ts`, `typescript/src/combat/combat_math.ts`, `typescript/src/combat/combat_context.ts`, `typescript/src/combat/combat_turn.ts`, `typescript/src/combat/action_ai.ts`, `typescript/src/combat/action_ai.test.ts`, `typescript/src/combat/combat_turn.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/ability_behaviors.ts src/combat/ability_behaviors.test.ts src/combat/combat_math.ts src/combat/combat_context.ts src/combat/combat_turn.ts src/combat/action_ai.ts; npx.cmd vitest run src/combat/ability_behaviors.test.ts src/combat/combat_context.test.ts src/combat/action_ai.test.ts src/combat/combat_turn.test.ts`

Checklist:
- [x] Implement all `7` `ConditionalMultiplierRequirement` and `4` `ExtraDamageRequirement` evaluators in `PREDICATE_BEHAVIORS` inside `ability_behaviors.ts` (preserving `moved_straight_20ft` → `false` with 1-line non-grid comment).
- [x] Replace `evaluateConditionalMultiplier()` body in `combat_math.ts:713-754` with a thin delegation wrapper calling `ability_behaviors.ts` (preserving `action_ai.test.ts:746-809` direct unit tests with zero churn).
- [x] Replace inline `extraDamageRequires` branches inside `resolveTargetConditionalExtraDamage()` (`combat_turn.ts:297-349`) with `evaluateAttackAdjustments()` so `combat_turn.ts` and `action_ai.ts` share one exact path.
- [x] Wire `evaluateActionLegality()` and `evaluateTargetLegality()` into `action_ai.ts` (`scoreActionForTargets` L721–839, `selectBestAction` L1063–1093) and `combat_context.ts` (`deriveAttackContext` sets `cannotTarget: true` when `evaluateTargetLegality()` rejects), plus track `usedMagicalActionLastTurn` at end of turn in `combat_turn.ts` when an actor uses a magical standard/elite action.
- [x] Wire `minimumDieRoll` support (for Step 5 `Perfect Blow`) into `action_ai.ts` PMF evaluation and `combat_turn.ts` roll clamping (1-line parity comment).
- [x] Add parity tests verifying identical multiplier, extra-damage gating, legality filtering, and `minimumDieRoll` behavior across `combat_turn.ts` and `action_ai.ts`.

---

## §5 Step 3 — Rolled Cleanse, Dismiss-on-Condition & `Two-Weapon Rend` Graduation

- **Contracts:** §2.2
- **Files:** `typescript/src/combat/hook_dispatch.ts`, `typescript/src/combat/effects.ts`, `typescript/src/combat/combat_turn.ts`, `typescript/src/compiler/lower/action_lower.ts`, `typescript/src/compiler/lower/ir.ts`, `typescript/src/compiler/escape_hatches.ts`, `typescript/src/compiler/parser/ability_parser.ts`, `typescript/src/compiler/parser/ability_clause_folder.ts`, `typescript/src/compiler/parser/patterns/maneuver_support.ts`, tests listed in `_reference.md` §6
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/hook_dispatch.ts src/combat/effects.ts src/combat/combat_turn.ts src/compiler/lower/action_lower.ts src/compiler/lower/ir.ts src/compiler/escape_hatches.ts src/compiler/parser/ability_clause_folder.ts; npx.cmd vitest run src/combat/hook_dispatch.test.ts src/compiler/escape_hatches.test.ts src/compiler/lower/action_lower.test.ts src/compiler/parser/maneuver_support.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/corpus.test.ts src/scripts/audit_rules.test.ts src/scripts/simulate_fight.test.ts`

Checklist:
- [x] Add `conditional_cleanse` handling in `hook_dispatch.ts` / `combat_turn.ts` `handleEndOfTurn()` (`roll_d10`: `1d10` via `state.rng`, `>=7` removes `1` condition, `10` removes `2` different conditions; `auto_by_tag`: removes `1` matching tagged condition, checking `evaluateDefenseEligibility()`).
- [x] Add `prevent_next_condition` interception inside `applyEffect()` (`effects.ts:143-195`): when an incoming condition targets a combatant with an active `prevent_next_condition` effect (and `evaluateDefenseEligibility()` allows), discard the new condition and dismiss that `dismissSourceKey` effect on that combatant.
- [x] Add `bleed_equal_to_damage` execution on hit in `combat_turn.ts` applying brief `bleed` with `magnitude: finalDamage` (post-crit total, per `rip_and_tear.ts:71` `"damage equal to the damage dealt by the strike"` — unlike `Body Bludgeon`, which explicitly ignores crit damage).
- [x] Update `ability_clause_folder.ts` / `ability_parser.ts` / `action_lower.ts`: replace the `conditionalCleanseOnly` hard fail at `action_lower.ts:556` to lower `Elite Cleanse` (`nonstyle_maneuvers.ts:312`, `usageTime: 'triggered'`), emit `conditional_cleanse` (`auto_by_tag`) and `prevent_next_condition` inside `lowerSelfBuffAbility()` (`action_lower.ts:434-455`) for `Attune (target)` spells `Blessing of Mental Clarity` (`prayer.ts:211-221`) and `Blessing of Perseverance` (`prayer.ts:225-234`), and lower `Two-Weapon Rend`'s bleed rider to `bleed_equal_to_damage`.
- [x] Delete `'maneuver:two-weapon rend'` from `ESCAPE_HATCH_REGISTRY` (`escape_hatches.ts:50-61`), update the `7` escape-hatch test files (`escape_hatches.test.ts`, `action_lower.test.ts`, `corpus.test.ts`, `audit_rules.test.ts`, `simulate_fight.test.ts`, `ability_parser.test.ts`, `feat_passive_lower.test.ts` incl. `L428`), and update `maneuver_support.test.ts:189-199` for `Elite Cleanse`.
- [x] **Negative `rg` gate:** `rg -n "two-weapon rend" typescript/src/compiler/escape_hatches.ts` → **0 matches** (currently matches L50–51).

---

## §6 Step 4 — Non-Grid Maneuver Approximations & `spatialExclusion` Metadata

- **Contracts:** §2.2
- **Files:** `typescript/src/compiler/ast.ts`, `typescript/src/compiler/lower/ir.ts`, `typescript/src/compiler/lower/action_lower.ts`, `typescript/src/builds/compiler_adapter.ts`, `typescript/src/combat/ability_behaviors.ts`, `typescript/src/combat/ability_behaviors.test.ts`, `typescript/src/compiler/lower/action_lower.test.ts`, `typescript/src/compiler/corpus.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/ast.ts src/compiler/lower/ir.ts src/compiler/lower/action_lower.ts src/builds/compiler_adapter.ts src/combat/ability_behaviors.ts src/combat/ability_behaviors.test.ts; npx.cmd vitest run src/combat/ability_behaviors.test.ts src/compiler/lower/action_lower.test.ts src/compiler/corpus.test.ts`

Checklist:
- [x] Add `SpatialExclusionKind` to `ast.ts` and optional `spatialExclusions?: readonly SpatialExclusionKind[]` on `CompiledActionIR` (`ir.ts`) so non-grid exclusions are typed metadata rather than comments.
- [x] Register `maneuver:body bludgeon` and `maneuver:body bludgeon+` (`dirty_fighting.ts:143,173`) in `ability_behaviors.ts`: `canTargetDefender` checks target `size` >= `'medium'` and target has `'grappled'` sourced by attacker; `getAttackAdjustments` computes `2d6 * sizeStepsAboveSmall` (`3x` on `+`); tag `spatialExclusions: ['target_bounce']` for secondary-target/carry-weight omission.
- [x] Register `maneuver:rain of arrows` and `maneuver:rain of arrows+` (`flurry_of_blows.ts:143,163`) in `ability_behaviors.ts`: `canUseAction` requires `action.isProjectile`; lower/tag delayed reactive volley (`halfOnMiss: true`, `3x` on `+`, `spatialExclusions: ['movement_path']`).
- [x] Tag `maneuver:ricochet` and `maneuver:ricochet+` (`rip_and_tear.ts:143,155`) with `spatialExclusions: ['target_bounce']` and `canUseAction` enforcing thrown weapon (`isThrown`).
- [x] Add unit tests verifying grapple/size gating on `Body Bludgeon`, projectile gating on `Rain of Arrows`, thrown gating on `Ricochet`, and `spatialExclusions` propagation through `lowerActiveAbility`.

---

## §7 Step 5 — Part 2 Archetype Standard-Action Embedded Abilities (`14`)

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/compiler/parser/patterns/archetype_standard_actions.ts`, `typescript/src/compiler/lower/action_lower.ts`, `typescript/src/compiler/lower/embedded_action_lower.ts`, `typescript/src/combat/ability_behaviors.ts`, `typescript/src/combat/combat_turn.ts`, `typescript/src/compiler/lower/embedded_action_lower.test.ts`, `typescript/src/combat/ability_behaviors.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/archetype_standard_actions.ts src/compiler/lower/embedded_action_lower.ts src/combat/ability_behaviors.ts src/combat/combat_turn.ts; npx.cmd vitest run src/compiler/lower/embedded_action_lower.test.ts src/combat/ability_behaviors.test.ts src/compiler/corpus.test.ts`

Checklist:
- [x] **Implement `6` full archetype behaviors (`ability_behaviors.ts` + parser/lowerer):**
  - `Banestrike` (`ranger.ts:196-212`, R3–R7): `vulnerable_or_injured` `2x` (`R7` `3x`).
  - `Perfect Blow` (`monk.ts:489-505`, R3–R7): melee strike, `minimumDieRoll: 5`, `2x/3x/+0.5p/5x/8x`.
  - `Invested Blow` (`monk.ts:371-394`, R3–R7): non-`Heavy` single-target `2x`, locks `2` stamina into `investedStaminaLock` until target defeat/short rest.
  - `Feral Frenzy` (`barbarian.ts:440-462`, R3–R7): `frenzyPoints` `0..4` updated end-of-turn; spend `3` for bonus strike.
  - `Sneak Attack` (`rogue.ts:9-31`, R1–R7): `Light`/`Compact` weapon gate (`canUseAction`), `unaware_or_ally` dice scaling, turn-1/unaware `2x` (`spatialExclusions: ['adjacency_flanking']`).
  - `Assassination` (`rogue.ts:109-121`, R5–R7): brief buff `2x` (`R7` `3x`) vs unaware target stacking multiplicatively with `Sneak Attack` (`spatialExclusions: ['adjacency_flanking']`).
- [x] **Implement `4` approximated archetype actions with `spatialExclusions`:** `No Escape` (`ranger.ts:335-352`), `Ambush` (`ranger.ts:431-451`), `Savage Rush` (`barbarian.ts:234-254`), `Death From Above` (`monk.ts:62-78`).
- [x] **Classify `4` explicit exclusions in `embedded_action_lower.ts`:** add `Darkstalker` / `Darkstalker+` (`NON_COMBAT_CLAUSE`) and `What's That Over There` (`spatialExclusion: 'movement_path'`, exact ASCII apostrophe key), and **update** the existing `KNOWN_ENGINE_GAP_REASONS` entries (`embedded_action_lower.ts:75,85`) for `Coordinated Charge` (`adjacency_flanking`) and `Tag-Team Takedown` (`companion_entity`) without adding duplicate keys.
- [x] Add unit tests verifying `routeEmbeddedAbility()` outcomes for all `14` abilities (including `Feral Frenzy` pool tick, `Invested Blow` stamina unlock on defeat, `Perfect Blow` die floor `5`, and `Sneak Attack`+`Assassination` `4x` stacking).

---

## §8 Step 6 — Part 2 Feat Standard-Action Embedded Abilities (`11`), Docs Sync & Final Gate

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/compiler/lower/embedded_action_lower.ts`, `typescript/src/compiler/parser/patterns/`, `typescript/src/combat/ability_behaviors.ts`, `typescript/src/combat/ability_behaviors.test.ts`, `typescript/src/compiler/lower/embedded_action_lower.test.ts`, `.agent/skills/rules-compiler/MODULE_MAP.md`, `.agent/planning/combat_simulator_roadmap.md`
- **Model:** `inherit` (coordinator inline)
- **Final Gate:** `Set-Location typescript; npm.cmd run verify; npm.cmd run audit:rules -- --coverage`

Checklist:
- [x] **Implement `3` full feat behaviors (`ability_behaviors.ts` + parser/lowerer):**
  - `Shred Magic` (`feats.generated.ts:2324-2339`, L6–L18): `+2` acc per true defender magic flag (max `+8`: `hasMagicalAbilities`, attuned to magical item, `sustainedMagicalAbilityNames.length > 0`, `usedMagicalActionLastTurn`).
  - `Shield Slam` (`feats.generated.ts:2792-2807`, L6–L18): `canUseAction` requires `attackerSnapshot.hasShield`; `getAttackAdjustments` compares attacker effective `armor` defense vs target `armor` defense (`2x`, `L18` `3x`).
  - `Aim` (`feats.generated.ts:2894-2909`, L1): minor sustain `focused` + `+1` acc vs chosen target.
- [x] **Implement `4` approximated feat actions with `spatialExclusions`:** `Deliver the Duel` (`feats.generated.ts:1092-1107`, ignores `Sweeping`, abstracts solo-enemy check), `Cyclone` (`feats.generated.ts:4698-4713`, `+3` acc on sustain), `Trample` (`feats.generated.ts:1760-1775`, DR3–DR7 `halfOnMiss`), `Call to Heaven` (`feats.generated.ts:1616-1631`, brawling + melee follow-up).
- [x] **Classify `4` non-combat social/narrative feats in `NON_COMBAT_REASONS`:** `deceive_reality`, `suggestion`, `read_emotions`, `read_mind` (with `spatialExclusion: 'narrative_social'`).
- [x] Register `src/combat/ability_behaviors.ts` in `.agent/skills/rules-compiler/MODULE_MAP.md` (if listed under combat companion notes) and verify `skill_map.test.ts`; confirm `ability_behaviors.ts` is referenced in `combat_simulator_roadmap.md` status notes.
- [x] Run full `npm.cmd run verify`, `npm.cmd run audit:rules -- --coverage` (confirm `maneuver: 302/302`, `hatch: 1` [`spell:delayed fireball` only]), and negative `rg` gate `rg -n "two-weapon rend" typescript/src/compiler/escape_hatches.ts` → **0 matches**.
- [x] Mark `Status: Completed (<commit>)` in `ability_inspection_and_engine_gaps_reference.md`.
