# Standardize Area Rank Calculation

## §0 Baseline, Session Protocol & Execution Plan

- **HEAD:** `39165738e7eb22446a6cad2b2d300dd381465d82` (`simplify cone targeting`), working tree clean.
- **Pre-existing baseline failures (all captured verbatim on `HEAD`):**
  - `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`):
    - `[PASS] eol` (581 files LF), `[PASS] feats-lock`, `[PASS] typecheck` (0 errors)
    - `[FAIL] lint`: `src/combat/action_ai.ts:1:15: 'AreaSizeCode' is defined but never used. Allowed unused vars must match /^_/u. (@typescript-eslint/no-unused-vars)`
  - `npx.cmd vitest run src/combat/action_ai.test.ts src/scripts/explain_character.test.ts --reporter=minimal`:
    - `src/combat/action_ai.test.ts`: `targets 2/4/6 enemies for small/med/large cones and allows dual strike on area strikes` — expected length `2`, received `1` (line 925).
    - `src/scripts/explain_character.test.ts`: `shows assumed simulator target counts for sweeping weapons and area spells, omitting single-target attacks` — expected `'aoe=cone, targets=2'`, received `[aoe=cone]` (line 403).
- **Companion Reference:** [standardize_area_rank_reference.md](./standardize_area_rank_reference.md) (one-way link; do not pass to execution workers).
- **Session Protocol:**
  - Execute inline (3 small cohesive steps; ~10 files total).
  - Use `npm.cmd run plan:check -- <plan-file> <substring>` (in `typescript/`) to check off completed items.
  - Prefix all `vitest`/`prettier`/`tsx` commands with `Set-Location typescript;` and keep LF line endings.

### Execution Plan

| Step | Mode | Model | Gate | Files |
| :--- | :--- | :--- | :--- | :--- |
| 1. Extract shared `area_rank.ts` leaf | `inline` | inherit | `prettier --write` + `vitest run src/core_mechanics/area_rank.test.ts src/abilities/validate_spells_damaging_guidelines.test.ts` | `core_mechanics/area_rank.ts` (new), `core_mechanics/area_rank.test.ts` (new), `abilities/expected_damage_rank.ts` |
| 2. Wire IR area metadata & translator | `inline` | inherit | `prettier --write` + `vitest run src/combat/action_ir_translator.test.ts src/compiler/lower/action_lower.test.ts` + negative `rg` gate | `compiler/lower/ir.ts`, `compiler/lower/action_lower.ts`, `combat/action_ir_translator.ts`, `combat/action_ir_translator.test.ts` |
| 3. Fix stale cone test expectations & full gate | `inline` | inherit | `prettier --write` + `verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test` + CLI smoke check | `combat/action_ai.ts`, `combat/action_ai.test.ts`, `scripts/explain_character.test.ts` |

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Eliminate the hardcoded `areaRank: ir.areaSize ? 1 : null` stub in `action_ir_translator.ts` so compiled combat actions compute `areaRank` using the exact same lookup tables and rules as `calculateAreaRank()` in `expected_damage_rank.ts` (matching `docs/standard_area_ranks.md`), and bring the baseline lint/cone-targeting tests back to green.

**Acceptance Criteria:**
1. A single pure leaf module `typescript/src/core_mechanics/area_rank.ts` owns all area-rank lookup tables and `computeAreaRank()`.
2. `expected_damage_rank.ts` delegates `calculateAreaRank(profile)` to `computeAreaRank()` with zero behavior change.
3. `CompiledActionIR` (`kind: 'attack'`) preserves `areaRange?: RangeBandCode` (from `parsed.areaSpec.range`, distinct from cast/attack `ir.range`) and `areaEnemiesOnly?: boolean` (when `parsed.areaSpec.selector === 'enemies'`).
4. `action_ir_translator.ts` computes `areaRank` via `computeAreaRank()` (treating `burst` as `radius` per agreed semantics) with no hardcoded `ir.areaSize ? 1 : null`.
5. `explain_character -- -c "Sorcerer 11"` reports `targets=3` for `Reflex Cone Rank 4` (medium cone → `areaRank = 2` → `1 + 2 = 3`).
6. Pre-existing unused import in `action_ai.ts` and stale 2/4/6 cone assertions in `action_ai.test.ts` and `explain_character.test.ts` are fixed so `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test` passes.

**Non-Goals:**
- Changing `resolveMaxTargets` formula (`1 + action.areaRank`) or `docs/standard_area_ranks.md`.
- Changing `sheet_worker.ts` monster area scaling or `MODULE_MAP.md` (`core_mechanics/` is outside `src/compiler/`).
- Changing `material_lower.ts` Dragonfang Breath (`enemiesOnly` is intentionally omitted because it targets everything in a cone/line).

**Why:** `src/abilities/expected_damage_rank.ts` imports `spell_profile.ts` (which imports `mystic_spheres`), so neither `src/compiler/` nor pure `src/combat/` modules can import it directly. Putting the pure tables and function in `src/core_mechanics/area_rank.ts` follows the existing pure-leaf sharing convention (`tag_utils.ts`, `effect_ids.ts`).

**Risks / Reversibility:** Low risk, fully reversible. Only `areaRank` values for compiled AoE actions change in combat simulations (from flat `1` to their true area rank). Note: existing combat simulator snapshots/tests that assumed `areaRank: 1` for compiled spells may shift if any exist — Step 3's full test gate catches them immediately.

## §2 Concrete Contracts

Defined once here in `typescript/src/core_mechanics/area_rank.ts` (zero imports from `abilities/`, `combat/`, `compiler/`, `builds/`, `character_sheet/`):

```ts
export type AreaRankShape =
  | 'single'
  | 'radius'
  | 'burst'
  | 'cone'
  | 'line'
  | 'wall'
  | 'vertical-line'
  | 'chain'
  | 'multi';

export type AreaRankSize =
  | 'none'
  | 'tiny'
  | 'small'
  | 'med'
  | 'medium'
  | 'large'
  | 'huge'
  | 'gargantuan';

export type AreaRankRange =
  | 'none'
  | 'self'
  | 'melee'
  | 'adjacent'
  | 'short'
  | 'medium'
  | 'long'
  | 'distant'
  | 'extreme';

export interface AreaRankInput {
  readonly shape: AreaRankShape;
  readonly size?: AreaRankSize;
  readonly range?: AreaRankRange;
  readonly enemiesOnly?: boolean;
  readonly maxTargets?: number;
}

/**
 * Pure implementation of docs/standard_area_ranks.md area rank calculation.
 * Normalizes 'med' -> 'medium' and treats 'burst' as 'radius'.
 */
export function computeAreaRank(input: AreaRankInput): number;
```

**IR additions (`typescript/src/compiler/lower/ir.ts`, `CompiledActionIR` `kind: 'attack'`):**

```ts
readonly areaRange?: RangeBandCode;
readonly areaEnemiesOnly?: boolean;
```

**Mapping rules in `action_ir_translator.ts`:**
- If `ir.areaSize` is undefined: `areaRank: null`.
- Else:
  ```ts
  areaRank: computeAreaRank({
    shape: ir.areaShape ?? 'radius',
    size: ir.areaSize,
    range: ir.areaRange ?? 'self',
    enemiesOnly: Boolean(ir.areaEnemiesOnly),
  }),
  ```

## §3 Step 1: Extract Pure `area_rank.ts` Leaf

- **Contracts:** `AreaRankShape`, `AreaRankSize`, `AreaRankRange`, `AreaRankInput`, `computeAreaRank` (`§2`).
- **Files:**
  - `typescript/src/core_mechanics/area_rank.ts` (create)
  - `typescript/src/core_mechanics/area_rank.test.ts` (create)
  - `typescript/src/abilities/expected_damage_rank.ts` (edit)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/core_mechanics/area_rank.ts src/core_mechanics/area_rank.test.ts src/abilities/expected_damage_rank.ts; npx.cmd vitest run src/core_mechanics/area_rank.test.ts src/abilities/validate_spells_damaging_guidelines.test.ts --reporter=minimal`
- **Model:** inherit

Checklist:
- [x] Create `typescript/src/core_mechanics/area_rank.ts` exporting `AreaRankShape`, `AreaRankSize`, `AreaRankRange`, `AreaRankInput`, and `computeAreaRank()`, moving `CONE_AREA_SIZE_RANK`, `RADIUS_AREA_SIZE_RANK`, `RADIUS_RANGE_RANK`, `LINE_AREA_SIZE_RANK`, `WALL_AREA_SIZE_RANK`, `WALL_RANGE_RANK`, `MULTI_RANGE_RANK`, `MULTI_TARGET_RANK`, `CHAIN_RANGE_RANK`, and `CHAIN_TARGET_RANK` verbatim from `expected_damage_rank.ts` (lines 16–93).
- [x] Normalize `size === 'med'` to `'medium'` and map `shape === 'burst'` to `'radius'` inside `computeAreaRank()`. Preserve existing `console.warn('Confusing chain max target count')` when `shape === 'chain'` and `(input.maxTargets ?? 0) < 2`.
- [x] Update `calculateAreaRank(profile: SpellProfile)` in `typescript/src/abilities/expected_damage_rank.ts` to delegate to `computeAreaRank({ shape: profile.area, size: profile.areaSize, range: profile.range, enemiesOnly: profile.enemiesOnly, maxTargets: profile.maxTargets })` and remove the duplicated lookup constants.
- [x] Add `typescript/src/core_mechanics/area_rank.test.ts` covering cones (`small`/`med`/`medium`/`large`/`huge`/`gargantuan`), self vs. ranged radius (including `enemiesOnly` +2 self-radius rule), `burst` alias matching `radius`, lines, walls, multi, chain, and `'med'`/`'medium'` equivalence.

## §4 Step 2: Preserve IR Area Metadata & Wire `action_ir_translator.ts`

- **Contracts:** `CompiledActionIR` `areaRange` / `areaEnemiesOnly` and translator mapping (`§2`).
- **Files:**
  - `typescript/src/compiler/lower/ir.ts` (edit, around line 297)
  - `typescript/src/compiler/lower/action_lower.ts` (edit, attack producer at lines 462–464 and delayed attack producer at lines 951–953)
  - `typescript/src/combat/action_ir_translator.ts` (edit, lines 1–25 and line 568)
  - `typescript/src/combat/action_ir_translator.test.ts` (edit)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/ir.ts src/compiler/lower/action_lower.ts src/combat/action_ir_translator.ts src/combat/action_ir_translator.test.ts; npx.cmd vitest run src/combat/action_ir_translator.test.ts src/compiler/lower/action_lower.test.ts --reporter=minimal`
- **Negative `rg` Gate:** `rg -n "areaRank:\s*ir\.areaSize\s*\?\s*1\s*:\s*null" typescript/src/combat/action_ir_translator.ts` must return 0 matches.
- **Model:** inherit

Checklist:
- [x] Add `readonly areaRange?: RangeBandCode;` and `readonly areaEnemiesOnly?: boolean;` to the `kind: 'attack'` branch of `CompiledActionIR` in `typescript/src/compiler/lower/ir.ts` (right after `areaSize?: AreaSizeCode`).
- [x] In `typescript/src/compiler/lower/action_lower.ts`, forward `...(parsed.areaSpec?.range ? { areaRange: parsed.areaSpec.range } : {})` and `...(parsed.areaSpec?.selector === 'enemies' ? { areaEnemiesOnly: true } : {})` wherever `areaShape`/`areaSize` are emitted onto `CompiledActionIR` (`kind: 'attack'`, lines 462–464 and 951–953). Add a 1-line inline comment noting `areaRange` is the area origin range (distinct from cast/attack `range`).
- [x] In `typescript/src/combat/action_ir_translator.ts`, import `computeAreaRank` from `@src/core_mechanics/area_rank` and replace `areaRank: ir.areaSize ? 1 : null` (line 568) with the `§2` `computeAreaRank(...)` call.
- [x] Add unit tests in `typescript/src/combat/action_ir_translator.test.ts` for:
  - no `areaSize` → `areaRank: null`
  - `med` cone from self (`Reflex Cone Rank 4` shape) → `areaRank: 2`
  - `small` cone from self → `areaRank: 0`
  - `large` cone, `enemiesOnly: true` → `areaRank: 5`
  - `small` radius at `short` range → `areaRank: 3`
  - `med` radius from self, `enemiesOnly: true` → `areaRank: 4`
  - `med` burst from self → `areaRank: 2`
  - `large` line from self → `areaRank: 3`

## §5 Step 3: Clean Up Stale Cone Assertions & Run Final Gate

- **Contracts:** Existing `resolveMaxTargets(action)` returns `1 + action.areaRank` for area attacks (`src/combat/action_ai.ts:688-692`).
- **Files:**
  - `typescript/src/combat/action_ai.ts` (edit, remove unused line 1 `AreaSizeCode` import)
  - `typescript/src/combat/action_ai.test.ts` (edit, lines 915–944)
  - `typescript/src/scripts/explain_character.test.ts` (edit, lines 369–413)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/action_ai.ts src/combat/action_ai.test.ts src/scripts/explain_character.test.ts; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test`
- **CLI Smoke Check:** `Set-Location typescript; npm.cmd run explain_character -- -c "Sorcerer 11" | Select-String -Context 1,1 "Reflex Cone Rank 4"` (confirm `aoe=cone, targets=3`).
- **Model:** inherit

Checklist:
- [x] Remove unused `import type { AreaSizeCode } from '@src/compiler/ast';` from `typescript/src/combat/action_ai.ts:1`.
- [x] Update `typescript/src/combat/action_ai.test.ts` (`targets 2/4/6 enemies for small/med/large cones...`, lines 915–944) so expectations match `1 + areaRank` (`1` for `areaRank: 0`, `3` for `areaRank: 2`, `5` for `areaRank: 4`) and rename the test description accordingly.
- [x] Update `typescript/src/scripts/explain_character.test.ts` (lines 403–404 and 410–411) so `Small Cone` (`areaRank: 0`) omits `targets=` (since `maxTargets === 1`) and `Med Cone` (`areaRank: 2`) contains `aoe=cone, targets=3`.
- [ ] Run full verify gate (`eol,feats-lock,typecheck,lint,prettier-check,test`) and the `explain_character -- -c "Sorcerer 11"` smoke check. If any other test fails because compiled spells now have their true `areaRank` instead of `1`, update only genuinely stale assertions (or stop and flag if a gameplay balance/AI bug surfaces). — *Gate run complete: 5/6 gates pass, `explain_character` shows `targets=3`, 428/429 suites pass; `combat_scenario.test.ts` Frostweb Spider avg turns drifted to `5.50` vs `4 ± 1.00` (flagged for review).*

## §6 Retrospective

### What Went Well
- **Fast, exact root-cause isolation:** One parallel discovery turn traced the bug end-to-end (`nonsphere_spells.ts` → `action_lower.ts` → hardcoded `areaRank: ir.areaSize ? 1 : null` at `action_ir_translator.ts:568` → `action_ai.ts` `resolveMaxTargets`).
- **Clean architectural boundary:** Extracting `src/core_mechanics/area_rank.ts` reused the existing pure-leaf convention (`tag_utils.ts`, `effect_ids.ts`), avoided importing `mystic_spheres` into compiler/combat modules, and avoided touching `MODULE_MAP.md`.
- **Strong Phase 1 baseline grounding:** Running `verify -- --gates eol,feats-lock,typecheck,lint` and the cone tests upfront caught the pre-existing unused `AreaSizeCode` import and stale `2`/`4`/`6` cone expectations from `39165738e`, letting us scope them cleanly via `ask_question`.
- **First-pass step execution:** Steps 1 and 2 passed their Worker Gates on the first run (`11/11` and `51/51`), the negative `rg` gate hit `0` matches, `explain_character -- -c "Sorcerer 11"` immediately reported `aoe=cone, targets=3`, and `428/429` suites (`1372/1373` tests) passed.

### What Went Poorly
- **Late discovery of scenario balance drift:** The single failure (`src/combat/combat_scenario.test.ts`, Frostweb Spider average turns `5.50` vs `4 ± 1.00`) only surfaced during the final full test gate. Because Frostweb Spider casts compiled spells (`Frozen Lattice` and `Mighty Creeping Frost`), changing hardcoded `areaRank: 1` to real area ranks naturally changed its fight length.
- **Turn/context budget pressure:** The session hit the 25-turn soft budget guard (~96K context tokens) on a small 3-step refactor because investigation, loading both planning skills (`create-project-plan` + `project-plan`), authoring the plan, and executing all 3 steps ran in one continuous conversation.
- **Minor redundant read:** Read `action_ai.test.ts` lines 890–910 solely to confirm the `it(...)` title string that had already been printed verbatim in the baseline vitest failure output.

### Opportunities for Future Work

**Rise codebase:**
- **Resolve Frostweb Spider scenario drift:** Decide whether `combat_scenario.test.ts` (`avg turns: 5.50` vs `4 ± 1.00`) should simply be re-baselined or whether `Frozen Lattice` / `Mighty Creeping Frost` reveal an unintended AI or area-scaling behavior.
- **Audit remaining `areaRank` producers:** Check `src/combat/zones.ts:268` and `src/combat/combat_turn.ts:2172` (currently `det.isArea ? sourceRank : null` / `ra.isArea ? sourceSnapshot.rank : null`) and `src/compiler/lower/material_lower.ts` (`Dragonfang Breath`) to confirm whether they should also share `computeAreaRank()` or intentionally remain separate.
- **Preserve additional `ParsedAreaSpec` metadata if needed:** `maxTargets`, `widthFt`, `lengthFt`, and `from` are still dropped when lowering `ParsedAreaSpec` to `CompiledActionIR` — forward them when `multi`/`chain` or line-width differentiation needs exact `computeAreaRank()` parity.
- **Check monster area math parity:** Compare `sheet_worker.ts` `calcAttackArea` against `core_mechanics/area_rank.ts` and `docs/standard_area_ranks.md` to ensure monster attacks don't drift from spell/maneuver area ranks.

**Token efficiency & project planning:**
- **Split planning from execution across sessions:** When both `create-project-plan` and `project-plan` are loaded for a task, handing off execution to a fresh session keeps the planning overhead out of implementation turns and avoids hitting soft context/turn guards on small refactors.
- **Call out balance/simulation tests in Step 1/Risk notes:** Whenever a change modifies a combat formula consumed by `action_ai.ts` or `action_ir_translator.ts` (like `areaRank`, accuracy, or multipliers), explicitly note `src/combat/combat_scenario.test.ts` as an expected drift check in the plan.
- **Reuse exact strings from test/lint logs:** Avoid extra `read_file` peeks just to confirm test titles or target snippets that already appeared verbatim in vitest or ESLint output.
