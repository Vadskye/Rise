# Standard-Action Combat Abilities — Part 1 (Foundations, Core Embedded & Maneuver Drops)

> Companion ledger: [standard_action_combat_abilities_reference.md](standard_action_combat_abilities_reference.md) (permanent baseline inventory, Part 2 backlog, and legacy equivalence matrix).

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `2eb90bb5e81ae03427007167723ce20d3a26b760` (dirty working tree with concurrent equipment/compiler edits; do not revert unrelated files).
- **Verified baseline gates (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 564 files LF, `feats-lock` 89 feats / 428 features / 32 embedded, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Verified audit baseline:** `audit:rules -- --stats` reports `1228` checked (`302` maneuvers: `300` complete, `1` escapeHatch, `1` engineGap `Elite Cleanse`). Live audit of embedded standard-action blocks shows `archetype:standard = 58` (`0` compiled, `36` post-`5f-b`, `2` `Mage Armor`, `2` `gap_other`, `18` unparsed) and `feat_feature:standard = 28` (`1` compiled `Spectral Slice`, `1` `pending_choice` `Versatile Blow`, `12` post-`5f-b`, `14` unparsed).
- **Session stop-and-flag rules:**
  - Respect purity rules in `typescript/eslint.config.mjs` (no `combat/`, `builds/`, `fs`, `path`, `JSON.stringify`, `Math.random()` inside `src/compiler/`).
  - Do not read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Omit `*_reference.md` from execution worker briefs; pass targeted `rg -n` line ranges and step checklist inline.
  - Prefix every `vitest` / `prettier` / `tsx` Worker Gate with `Set-Location typescript;`.
  - Toggle checkboxes with `npm.cmd run plan:check -- [--section <heading>] standard_action_combat_abilities.md [match...]`.

### Committed Execution Plan

| Step | Scope | Mode | Model | Worker Gate |
| :--- | :--- | :--- | :--- | :--- |
| Step 1 | Shared AST / IR / Runtime Foundations (`cannotExplode`, unconditional `extraDamage`, `conditionalMultiplier`, rank scaling, variant fields) | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` targeted compiler/combat tests |
| Step 2 | Adapter Variant Expansion (`expandActionIrVariants`), `mergeCompiledActions` Parity & `weapon_selection.ts` Tag Preservation | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` adapter/weapon/build tests |
| Step 3 | 6 Archetype Standard-Action Embedded Abilities (`Adaptive Blow`, `Disciplined Blow`, `Sentinel's Challenge`, `Cleansing Discipline`, `Resilient Blow`, `Aggravated Violence`) | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` embedded/archetype/build tests |
| Step 4 | 4 Feat Standard-Action Embedded Abilities (`Versatile Blow`, `Battle Command`, `Regenerative Recovery`, `Healing Touch`) | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `prettier --write` + `vitest run` embedded/feat tests |
| Step 5 | 14 Silently-Dropped Maneuver Fixes + End-to-End `Stanky` Verification & Full Gate | `inline` (coordinator) | `inherit` | `npm.cmd run verify` + `npm.cmd run audit:rules -- --stats` |

Wave gate note: Steps 3 and 4 touch disjoint rule modules if split carefully, **but** both may touch `embedded_action_lower.ts` and `action_lower.ts`; execute Steps 1 → 2 → 3 → 4 → 5 sequentially to avoid merge conflicts.

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Ensure direct, non-grid combat mechanics of standard-action abilities compile faithfully **without silent clause drops** and resolve identically in both combat simulation and `action_ai.ts` EV scoring. Part 1 covers:
1. Shared compiler/IR/runtime foundations (explosions, unconditional & conditional extra damage/multipliers, rank 3–7 scaling, variant expansion).
2. **`10`** high-impact standard-action embedded abilities (`6` archetype + `4` feat).
3. **`14`** maneuvers flagged as `complete` in `audit:rules` that silently drop extra damage, conditional multipliers, or die-scaling.

### Measurable Acceptance Criteria

- Loading `stanky.json` with `useCompiler: true, actionMode: 'strict'` (or verifying compiler-emitted actions win over legacy fallback) produces:
  - `Adaptive Blow` (rank 4) expanded into labeled variants including `Adaptive Blow (Impact)` with `weaponMultiplier: 3`, `impactMissThreshold: 5`, and `critAccuracyBonus: 2` (non-double-counted when wielding `heavy pick`).
  - `Disciplined Blow` (rank 3) with `halfOnMiss: true`, `cannotExplode: true`, and `extraDamageFlat` = `floor(power / 2)` (`5` at power `10`).
  - `Sentinel's Challenge` (rank 3) with `goaded` hook (upgrades to longer duration if already briefly goaded).
- `routeEmbeddedAbility()` returns `status: 'compiled'` for all **`10`** Part 1 embedded abilities (up from `0` archetype + `1` feat `Spectral Slice`).
- All **`14`** Part 1 maneuvers emit their exact parsed `extraDamage`, `conditionalMultiplier`, `weaponMultiplier`, and power-die scaling in `CompiledActionIR` and runtime `AttackActionSpec`.
- `npm.cmd run verify` passes with 0 errors and `audit:rules -- --stats` does not regress any corpus bucket.

### Non-Goals (Part 1)

- Spells and cantrips (`339` `engineGap` + `2` parse failures) — out of scope.
- Grid/positioning effects (`Long`, push/pull, `Body Bludgeon+`, `Ricochet+`, `Rain of Arrows`/`+`) and `Sweeping (1)` tag variant on `Adaptive Blow` — explicitly deferred as spatial/non-grid exclusions.
- Remaining **`12`** unparsed archetype + **`11`** unparsed feat standard-action embedded abilities and **`48`** (`36` + `12`) post-`5f-b` deferred embedded abilities — tracked in `_reference.md` for Part 2.
- Deleting legacy `parseArchetypeActiveAbility` / `applyArchetypeActiveAbilities` — deferred to Stage `5h`; Part 1 enforces compiler-wins precedence for migrated abilities.
- Fixing `Lucky Brutish Heavy Pick` / `Fortifying Breastplate` stripped item modifiers on `stanky.json` (separate equipment-modifier work).

### Why This Design

- **Variant expansion in `compiler_adapter.ts` (zero AI branching):** Expanding finite in-turn choices (`Adaptive Blow`: `Keen` / `Impact` / `Subdual`; `Versatile Blow`: `Precision` / `Power`) into immutable `AttackActionSpec` entries lets `selectBestAction()` in `action_ai.ts` pick the highest-EV choice automatically with exact PMF math and zero special cases.
- **Closed unions over string heuristics:** Adding typed fields (`cannotExplode`, `conditionalMultiplier`, `extraDamagePowerFactor`, `extraDamagePowerPerDie`, `tagChoices`, `variantChoices`) closes silent-drop bugs at compile time rather than adding regexes in `combat_turn.ts`.
- **Single source of truth for explosions & multipliers:** Computing `explosionPredicate` in `deriveAttackContext()` (`attackerEffects.suppressExplosions || Boolean(action.cannotExplode)`) guarantees `action_ai.ts` and `combat_turn.ts` stay drift-free.

### Risks & Mitigations

- **Double-counting `Keen` / overwriting `Impact` or `Subdual` on weapon bind:** `weapon_selection.ts:81-83` currently overwrites `critAccuracyBonus`, `impactMissThreshold`, and `isSubdual` for `weaponBinding === 'auto'`. Step 2 updates it to preserve variant-granted tags without double-counting `Keen`.
- **Large files:** `action_ai.ts` (`1046` LOC), `compiler_adapter.ts` (`835` LOC), `action_lower.ts` (`657` LOC), `build_loader.ts` (`606` LOC), `combat_types.ts` (`573` LOC). Keep edits strictly scoped to touched helpers; do not rewrite unrelated sections.

---

## §2 Concrete Contracts (Defined Once)

### §2.1 AST & IR Extensions (`ast.ts`, `ir.ts`)

```ts
// ast.ts — closed extensions on AttackClauseOptions & AttackExtraDamageOptions
export type ExtraDamageRequirement = 'unaware_or_ally' | 'prone' | 'always';

export type ConditionalMultiplierRequirement =
  | 'injured'
  | 'prone'
  | 'damaged_you_since_last_turn'
  | 'hit_last_turn'
  | 'moved_straight_20ft'
  | 'no_attack_and_healed_last_turn'
  | 'vulnerable_or_injured';

export type AdaptiveTagChoice = 'keen' | 'impact' | 'subdual';

export interface PowerPerDieSpec {
  readonly dieSize: number;
  readonly powerDivisor: number;
}

export interface AttackExtraDamageOptions {
  readonly requires?: ExtraDamageRequirement; // omit or 'always' = unconditional
  readonly dice?: DicePool;
  readonly powerFactor?: 0.5 | 1;
  readonly powerPerDie?: PowerPerDieSpec;
  readonly doubleIfFullyUnaware?: boolean;
  readonly noIfCritImmune?: boolean;
}

export interface AttackConditionalMultiplier {
  readonly requires: ConditionalMultiplierRequirement;
  readonly multiplier: 2 | 3;
}

export interface ActionVariantChoiceIR {
  readonly label: string; // e.g. 'Impact', 'Keen', 'Subdual', 'Precision', 'Power'
  readonly addTag?: AdaptiveTagChoice;
  readonly accuracyModifierDelta?: number;
  readonly weaponMultiplierOverride?: number;
  readonly extraDamageDice?: DicePool;
  readonly extraDamagePowerFactor?: 0.5 | 1;
  readonly extraDamagePowerPerDie?: PowerPerDieSpec;
}

// Added optional fields on AttackClauseOptions:
// readonly cannotExplode?: boolean;
// readonly conditionalMultiplier?: AttackConditionalMultiplier;
// readonly variantChoices?: readonly ActionVariantChoiceIR[];
```

- **Rank scaling (`action_lower.ts`):** `ActionLowerMeta` already carries optional `rank` and `level` (`action_lower.ts:57-58`). Update `applyRankUpgrades(options, parsed, scale)` to receive `scale = meta.corpus === 'archetype' ? meta.rank : meta.level`. Supports rank-upgrade kinds: `weapon_multiplier` (`2 | 3 | 4 | 5 | 6 | 8`), `global_multiplier` (`2 | 3`), `accuracy_bonus` (`number`), `extra_damage_dice` (`DicePool`), `extra_damage_power_factor` (`0.5 | 1`), `extra_damage_power_per_die` (`PowerPerDieSpec`), and `conditional_multiplier_upgrade` (e.g., `double→triple`).
- **Variant expansion (`compiler_adapter.ts`):** Keep `translateActionIr(ir, ctx): CombatActionSpec` returning a **single** `CombatActionSpec` so existing callers (`materials_augments.test.ts`, `action_lower.test.ts`) stay unchanged. Add a separate pure helper `expandActionIrVariants(ir, ctx): CombatActionSpec[]` that returns one `AttackActionSpec` per `opts.variantChoices` entry named `` `${ir.name} (${variant.label})` `` (e.g., `Adaptive Blow (Impact)`), preserving shared hooks/defenses/stamina/weaponBinding, or `[translateActionIr(ir, ctx)]` when there are no variants. Call it via `.flatMap(...)` at `build_loader.ts:509` and `build_parity.ts:303`.

### §2.2 Runtime `AttackActionSpec` & Evaluation (`combat_types.ts`, `combat_context.ts`, `combat_turn.ts`, `action_ai.ts`)

```ts
// Added optional fields on AttackActionSpec:
readonly cannotExplode?: boolean;
readonly extraDamagePowerFactor?: 0.5 | 1;
readonly extraDamagePowerPerDie?: PowerPerDieSpec;
readonly conditionalMultiplier?: AttackConditionalMultiplier;
```

- **Explosion suppression (`combat_context.ts:229-233`):**
  ```ts
  const explosionPredicate = buildExplosionPredicate(
    action,
    attackerEffects.primed,
    attackerEffects.suppressExplosions || Boolean(action.cannotExplode),
  );
  ```
- **Tag preservation (`weapon_selection.ts:81-83`):**
  ```ts
  const hasKeen = action.critAccuracyBonus > 0 || hasAbilityTag(action, 'keen');
  const hasImpact = action.impactMissThreshold > 0 || hasAbilityTag(action, 'impact');
  const hasSubdual = action.isSubdual || hasAbilityTag(action, 'subdual');
  critAccuracyBonus: weapon.critAccuracyBonus + (!weapon.isKeen && hasKeen ? 2 : 0),
  impactMissThreshold: weapon.isImpact || hasImpact ? Math.max(5, action.impactMissThreshold) : 0,
  isSubdual: weapon.rawTags.includes('Subdual') || hasSubdual,
  ```
- **`extraDamageRequires` narrowing:** When translating `opts.extraDamage.requires === 'always'` (or `undefined`) into `AttackActionSpec`, **omit** `extraDamageRequires` so `combat_types.ts:473`'s existing `'unaware_or_ally' | 'prone'` union stays unchanged.
- **Shared evaluation helper (`combat_math.ts`):** Export pure helpers called by **both** `combat_turn.ts` and `action_ai.ts` (`evaluateTargetEv()`):
  1. Unconditional extra damage: `extraDamagePowerFactor` (`floorAwayFromZero(power * factor)`) and `extraDamagePowerPerDie` (`floor(power / powerDivisor)` dice of `d{dieSize}`) without mutating `powerMultiplier` (so weapon scaling and extra damage scaling never conflate).
  2. Secondary-defense conditional extra damage (`conditionalExtra`): evaluated in both paths and explicitly **excluded** from `globalMultiplier` scaling when marked non-doubled (e.g., `Fake Out+`).
  3. `conditionalMultiplier`: evaluates the closed requirement union below.
- **Committed per-flag turn-history contract (`CombatantRuntimeState`):**
  - **Tracked:** `lastDamagedByIds: string[]` (`Aggravated Violence`), `lastTurnHitTargetIds: string[]` (`Victorious Followup` / `+`), `lastTurnAttacked: boolean` and `lastTurnHealed: boolean` (`Back Into the Fray`), `gainedVitalWoundSinceLastTurn: boolean` (`Regenerative Recovery`).
  - **Defaulted `false` (non-grid exclusion, 1-line inline comment):** `moved_straight_20ft` (`Momentous Impact`).

---

## §3 Step 1 — Shared AST, IR & Runtime Foundations

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/compiler/ast.ts`, `typescript/src/compiler/lower/ir.ts`, `typescript/src/compiler/lower/action_lower.ts`, `typescript/src/combat/combat_types.ts`, `typescript/src/combat/combat_context.ts`, `typescript/src/combat/combat_turn.ts`, `typescript/src/combat/action_ai.ts`, targeted `*.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/ast.ts src/compiler/lower/ir.ts src/compiler/lower/action_lower.ts src/combat/combat_types.ts src/combat/combat_context.ts src/combat/combat_turn.ts src/combat/action_ai.ts; npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/combat/combat_context.test.ts src/combat/action_ai.test.ts`

Checklist:
- [x] Extend `ast.ts` (`ExtraDamageRequirement`, `ConditionalMultiplierRequirement`, `AdaptiveTagChoice`, `PowerPerDieSpec`, `AttackConditionalMultiplier`, `ActionVariantChoiceIR`, and optional fields on `AttackClauseOptions`) and confirm `ir.ts` re-exports/carries `AttackClauseOptions` unchanged.
- [x] Update `applyRankUpgrades()` in `action_lower.ts` to accept `scale = meta.corpus === 'archetype' ? meta.rank : meta.level` and handle `weapon_multiplier` (`2|3|4|5|6|8`), `global_multiplier` (`2|3`), `accuracy_bonus`, `extra_damage_dice`, `extra_damage_power_factor`, `extra_damage_power_per_die`, and `conditional_multiplier_upgrade`; update `action_lower.test.ts` for any rank-upgrade assertions.
- [x] Add `cannotExplode`, `extraDamagePowerFactor`, `extraDamagePowerPerDie`, and `conditionalMultiplier` to `AttackActionSpec` in `combat_types.ts` (keep `extraDamageRequires?: 'unaware_or_ally' | 'prone'` unchanged) and add the 5 committed turn-history fields on `CombatantRuntimeState` (reset cleanly at turn boundaries).
- [x] Update `deriveAttackContext()` in `combat_context.ts:229-233` to suppress explosions when `action.cannotExplode` is `true` (add 1-line invariant comment noting shared AI/resolution path).
- [x] Add shared pure helpers in `combat_math.ts` (called by both `combat_turn.ts` and `action_ai.ts` `evaluateTargetEv()`) for extra-damage evaluation, `conditionalMultiplier` (with `moved_straight_20ft` returning `false` + 1-line non-grid comment), and excluding non-doubled secondary-defense extra damage (`Fake Out+`) from `globalMultiplier` (1-line invariant comment).
- [x] Add unit tests covering `cannotExplode` PMF & roll suppression, unconditional `extraDamagePowerFactor` (half & full power), `powerPerDie`, `conditionalMultiplier` (`injured`, `prone`, `vulnerable_or_injured`, turn-history flags), and `Fake Out+` non-doubled extra damage parity between `combat_turn.ts` and `action_ai.ts`.

---

## §4 Step 2 — Adapter Variant Expansion, `mergeCompiledActions` & Weapon Tag Preservation

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/builds/compiler_adapter.ts`, `typescript/src/builds/compiler_adapter.test.ts` (`[new]`), `typescript/src/builds/build_loader.ts`, `typescript/src/builds/build_parity.ts`, `typescript/src/combat/weapon_selection.ts`, `typescript/src/combat/weapon_selection.test.ts`, `typescript/src/builds/build_loader.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/compiler_adapter.ts src/builds/compiler_adapter.test.ts src/builds/build_loader.ts src/builds/build_parity.ts src/combat/weapon_selection.ts; npx.cmd vitest run src/builds/compiler_adapter.test.ts src/combat/weapon_selection.test.ts src/builds/build_loader.test.ts`

Checklist:
- [x] Update `translateActionIr()` in `compiler_adapter.ts` (keeping its single `CombatActionSpec` return type intact so `materials_augments.test.ts` and `action_lower.test.ts` stay untouched) to map `cannotExplode`, `extraDamagePowerFactor`, `extraDamagePowerPerDie`, `conditionalMultiplier`, `extraDamageFlat` (when flat bonus present), and omit `extraDamageRequires` when `'always'`.
- [x] Add pure helper `expandActionIrVariants(ir, ctx): CombatActionSpec[]` in `compiler_adapter.ts` that expands `opts.variantChoices` into labeled `AttackActionSpec` variants (`` `${ir.name} (${variant.label})` ``), explicitly mapping `addTag === 'keen'` → `critAccuracyBonus: (opts.critAccuracyBonus ?? 0) + 2`, `addTag === 'impact'` → `impactMissThreshold: 5`, and `addTag === 'subdual'` → `isSubdual: true` (plus `extraDamageDice`, `extraDamagePowerFactor`, `extraDamagePowerPerDie`, `accuracyModifierDelta`, `weaponMultiplierOverride`).
- [x] Switch `build_loader.ts:509` and `build_parity.ts:303` to `.flatMap((ir) => expandActionIrVariants(ir, ctx))`.
- [x] Update `mergeCompiledActions()` (`compiler_adapter.ts:734-759`) to propagate `cannotExplode`, `impactMissThreshold`, `isSubdual`, `extraDamageDice`, `extraDamageFlat`, `extraDamagePowerFactor`, `extraDamagePowerPerDie`, `powerMultiplier`, and `conditionalMultiplier` — and remove any unexpanded parent duplicate name when variants are emitted.
- [x] Fix `rebindUnboundStrikeActions()` (`weapon_selection.ts:81-83`) so variant-granted `Keen` (no double-count when weapon is already `Keen`), `Impact` (`Math.max(5, action.impactMissThreshold)`), and `Subdual` persist after binding `weaponBinding: 'auto'`.
- [x] Create `src/builds/compiler_adapter.test.ts` (`[new]`) and add parity tests: `Adaptive Blow`-shaped variant action bound to a `Keen` `heavy pick` yields `critAccuracyBonus: 2` (not `4`) on `Keen`, `impactMissThreshold: 5` on `Impact`, and `isSubdual: true` on `Subdual`; `mergeCompiledActions` does not drop `cannotExplode` or `impactMissThreshold`; `'always'` is omitted from `extraDamageRequires`.

---

## §5 Step 3 — Archetype Standard-Action Embedded Abilities (6)

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/compiler/parser/ability_parser.ts`, `typescript/src/compiler/parser/patterns/` (new/existing focused pattern file), `typescript/src/compiler/lower/action_lower.ts`, `typescript/src/compiler/lower/embedded_action_lower.ts`, `typescript/src/compiler/lower/embedded_action_lower.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/embedded_action_lower.ts src/compiler/lower/embedded_action_lower.test.ts; npx.cmd vitest run src/compiler/lower/embedded_action_lower.test.ts src/compiler/corpus.test.ts`

Checklist:
- [x] **`Adaptive Blow`** (`EquipmentTraining:3`): parse tag choice (`Keen`, `Impact`, `Subdual`; leave `Long` and `Sweeping (1)` excluded/documented) into `variantChoices`, base `weaponMultiplier: 2`, and `\rank{4}` `3`, `\rank{5}` extra damage `0.5` power, `\rank{6}` `5`, `\rank{7}` `8`.
- [x] **`Disciplined Blow`** (`CombatDiscipline:3`): parse unconditional extra damage `0.5` power, `cannotExplode: true`, `halfOnMiss: true`, and `\rank{4}` `2x` weapon, `\rank{5}` `1` power, `\rank{6}` `4x` weapon, `\rank{7}` `1d6 per 2 power`.
- [x] **`Sentinel's Challenge`** (`Sentinel:3`, `fighter.ts:316-335`): parse `Tags: Emotion`, strike + `onHit` `goaded` (upgrading already-briefly-goaded to short-rest duration), and `\rank{4}` `+1` acc, `\rank{5}` `2x` dmg, `\rank{6}` `+2` acc, `\rank{7}` `3x` dmg.
- [x] **`Cleansing Discipline`** (`CombatDiscipline:4`, `fighter.ts:57-68`): parse `self_buff` removing all conditions + brief immunity (with optional 1 stamina as minor noted without blocking standard-action compile).
- [x] **`Resilient Blow`** (`BattleforgedResilience:3`, `barbarian.ts:43-60`): parse melee **strike** + brief effect halving HP loss below `injuryPoint` (min 1), and `\rank{4}` `+1` acc, `\rank{5}` `2x` dmg if not injured, `\rank{6}` always `2x` dmg, `\rank{7}` `3x` dmg.
- [x] **`Aggravated Violence`** (`Battlerager:3`, `barbarian.ts:132-151`): parse melee **strike** with `conditionalMultiplier` (`damaged_you_since_last_turn`, `2x`), and `\rank{4}` `+1` acc, `\rank{5}` `2x` weapon dmg, `\rank{6}` `3x` weapon dmg, `\rank{7}` `double→triple`.
- [x] Verify `routeEmbeddedAbility()` returns `status: 'compiled'` for all 6 abilities at ranks `3..7` with parameter-invariance checks (negative tests rejecting malformed rank/tag clauses).

---

## §6 Step 4 — Feat Standard-Action Embedded Abilities (4)

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/compiler/parser/ability_parser.ts`, `typescript/src/compiler/lower/action_lower.ts`, `typescript/src/compiler/lower/embedded_action_lower.ts`, `typescript/src/compiler/lower/embedded_action_lower.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/embedded_action_lower.ts src/compiler/lower/embedded_action_lower.test.ts; npx.cmd vitest run src/compiler/lower/embedded_action_lower.test.ts src/compiler/corpus.test.ts`

Checklist:
- [x] **`Versatile Blow`** (`feats.generated.ts:2026-2041`): remove `pending_choice` hardcode in `embedded_action_lower.ts`; emit `variantChoices` for `Precision` (`+3` acc at L6, `+5` L9, `+10` L12, `+15` L15, `+20` L18) and `Power` (`0.5` power L6, `1d4 + 0.5` power L9, `1d4 + 1` power L12, `2d8 + 1` power L15, `3d6 + 1d6 per 2 power` L18).
- [x] **`Battle Command`** (`feats.generated.ts:1862-1878`): parse `Tags: Auditory`, single ally within Medium range, applying `focused` + `+1` accuracy (`+2` L9, `+3` L18) until next turn (no granted action).
- [x] **`Regenerative Recovery`** (`feats.generated.ts:2716-2731`): parse `heal` (`targetScope: 'self'`, cost `1` stamina, `\hprankthreelow` scaling `\hprankfourlow`..`\hprankninelow` at L3/6/9/12/15/18), doubling healing when `gainedVitalWoundSinceLastTurn` is `true`, and deferring excess healing to end of next turn.
- [x] **`Healing Touch`** (`feats.generated.ts:2076-2091`): parse `heal` (`targetScope: 'ally'` — yourself or a living ally you touch, cost `1` stamina **from the target**, `\hprankfivelow` scaling `\hpranksixlow`..`\hprankninelow` at L9/12/15/18); document the Medicine-check poison removal (DV `10 + 2 * rank`) inline as an unmodeled skill-check rider.
- [x] Add focused unit tests verifying `status: 'compiled'` for all 4 feat abilities (including `Versatile Blow` producing both `Precision` and `Power` variants across L6–18).

---

## §7 Step 5 — 14 Silently-Dropped Maneuvers, `Stanky` Verification & Final Gate

- **Contracts:** §2.1, §2.2
- **Files:** `typescript/src/compiler/parser/patterns/` (maneuver patterns), `typescript/src/compiler/lower/action_lower.ts`, `typescript/src/builds/build_loader.test.ts`, targeted maneuver/combat tests
- **Model:** `inherit` (coordinator inline)
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run verify` and `npm.cmd run audit:rules -- --stats`

Checklist:
- [x] Fix **6** unconditional extra-damage maneuvers: `Desperate Smash+` (`+0.5` power), `Weapon Mult 5` (`3x` weapon + `0.5` power), `Weapon Mult 6` (`5x` weapon + `0.5` power), `Weapon Mult 7` (`6x` weapon + `1` power), `Full-Body Thrust` (`1d4 + 0.5` power + post-strike `-2` acc/def debuff), `Full-Body Thrust+` (`3d8 + 1d8 per 2 power` + post-strike `-2` acc/def debuff).
- [x] Fix **`Tear Exposed Flesh+`** (`+0.5` power unconditional + `injured` `3x` `conditionalMultiplier`).
- [x] Fix **6** conditional multiplier / extra-damage maneuvers: `Tear Exposed Flesh` (`injured` `2x`), `Crush the Fallen+` (`prone` `3x`), `Victorious Followup` (`hit_last_turn` `+1` power), `Victorious Followup+` (`4x` weapon + `hit_last_turn` `3d6 + 1d6 per 2 power`), `Back Into the Fray` (`no_attack_and_healed_last_turn` `2x`), `Momentous Impact` (`moved_straight_20ft` `+0.5` power).
- [x] Fix **`Fake Out+`** secondary-defense conditional extra damage (`1d6 per 2 power`, **not** doubled by base `globalMultiplier: 2`).
- [x] Add `Stanky` end-to-end test in `build_loader.test.ts` (asserting `Adaptive Blow (Impact)` has `weaponMultiplier: 3`, `impactMissThreshold: 5`, `critAccuracyBonus: 2`; `Disciplined Blow` has `halfOnMiss: true`, `cannotExplode: true`, `extraDamagePowerFactor: 0.5`; `action_ai.ts` selects `Adaptive Blow (Impact)` vs `Stock Elite Leader 10` without relying on legacy `parseArchetypeActiveAbility`).
- [x] Run `npm.cmd run verify` (full default gates) and `npm.cmd run audit:rules -- --stats` — verify 0 errors, 0 regressions, and update `Status:` in `standard_action_combat_abilities_reference.md`.
