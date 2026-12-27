# Stage 5e-a: Maneuver Foundations, IR & Core Attacks

> **Type:** Grounded sub-plan (Part 1 of 2) for Stage `5e` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Followed by [rules_compiler_maneuvers_b.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_maneuvers_b.md).
> **Companion Reference:** [rules_compiler_maneuvers_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_maneuvers_reference.md) _(permanently retained shared ledger for `5e-a` + `5e-b`; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `20290f04b` (`implement support for special materials`).
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`):
  - `eol`: PASS (`457` checked files use LF)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: PASS (`0` errors, `0` warnings)
- **Live maneuver baseline (all 10 style files):** `302` maneuvers (`0` duplicates, `84` `+` upgrades, `38` `.attack`, `13` `functionsLike`, `22` `Sustain (standard)`, `22` `cost`, `1` `usageTime: 'triggered'`, `46` currently compile end-to-end, `256` `UNPARSED_CLAUSE`, `0` `lowerFail`, `0` `extractFail`).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep all `src/compiler/` modules strictly pure and acyclic (ESLint `typescript/eslint.config.mjs:75–148`).
  - Do **not** edit `typescript/src/abilities/combat_styles/*.ts` (handle `\longreminder`, `$name`, and minor prose typos inside normalizer/parser).
  - Do **not** touch `src/combat/ability_adapter.ts` or `parse_attack_effect.ts` (legacy runtime path stays intact until Stage `5h`).
  - Update `Rise/.agent/skills/rules-compiler/SKILL.md` and `src/compiler/skill_map.test.ts` in the same step whenever adding a file under `src/compiler/`.
  - Toggle checkboxes with `npm.cmd run plan:check`; workers return `<= 15` lines and never start Step `N+1`.
  - Stop and flag if `HEAD`, a `§2` contract, or a pre-tested baseline diverges unexpectedly.
  - Omit `*_reference.md` from execution worker prompts; batch reads/edits before running gates.

### Execution Plan (`Coordinator` vs. `Worker`)

- **Mode:** Sequential **`subagent`** across Steps 1–5 (`Model: inherit`). Coordinator runs post-step gates and final `5e-a` `npm.cmd run verify`.

| Wave | Step | Title                                                                | Mode       | Depends On | Model     | Gate                                  |
| ---- | ---- | -------------------------------------------------------------------- | ---------- | ---------- | --------- | ------------------------------------- |
| 1    | 1    | Terse Pattern DSL Helper, Normalizer Fixes & `sentence_segmenter.ts` | `subagent` | —          | `inherit` | targeted + `typecheck,lint,eol`       |
| 2    | 2    | Combined Registry Split & `ability_parser.ts` Accumulator Refactor   | `subagent` | Wave 1     | `inherit` | targeted + `typecheck,lint`           |
| 3    | 3    | Widen IR, `usageTime`, `compiler_adapter.ts` & Retaliate `isMagical` | `subagent` | Wave 2     | `inherit` | targeted + `typecheck,lint`           |
| 4    | 4    | Maneuver Core Attacks: Multipliers, Sneak, Areas, Lines & Exertion   | `subagent` | Wave 3     | `inherit` | targeted + `typecheck,lint`           |
| 5    | 5    | Maneuver Brawling, `functionsLike`, Followups, Throws & `action_support_lower.ts` | `subagent` | Wave 4 | `inherit` | full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Build the scalable parser/IR foundation for all active abilities — adding a terse load-time-validated pattern template helper, consolidating active-ability patterns into **one combined validated registry**, decomposing `clause_patterns.ts` (`1256L`) and `ability_parser.ts` (`920L`), widening pure IR + `compiler_adapter.ts` (including `usageTime` and fixing hardcoded `isMagical: true` on `retaliate`), and parsing/lowering the **maneuver core attack, area/line, exertion, brawling, `functionsLike`, followup, and throw** clusters (`src/compiler/` pure file count `24 → 32`).

### Measurable Acceptance Criteria

1. `pattern_dsl.ts` exports a terse template helper (`compilePatternTemplate` / `createPatternBuilder`) that compiles concise strings into standard `PatternDef<TOut>` (`PatternSlot[]`) so existing load-time collision validation applies unchanged.
2. `STRIP_FORMATTING_MACROS` in `normalize.ts` includes `'longreminder'`, and `normalizeUnitText` replaces literal `$name` with `creature` (verified via `rg -F '$name'` to hit only `nonstyle_maneuvers.ts:314` across `abilities/` and `classes/`).
3. `parser/sentence_segmenter.ts` handles `ft.`/`lb.`/`lbs.`/`e.g.`/`i.e.` abbreviations, strips `PAREN_SEE_RE` *before* `COST_STAMINA_RE`, recognizes `, unless you have a vital wound.`, and parses `Cost: You can't move for the rest of your turn.`.
4. `parser/clause_patterns.ts` becomes a thin barrel (~45L) exporting `parseDiceToken`, helpers, types, pattern arrays, and **one combined validated `activeAbilityRegistry = createPatternRegistry([...])`** (eliminating silent cross-registry shadowing).
5. `parser/ability_parser.ts` decomposes `parseActiveAbility` (~490L) into `AbilityAccumulator`, `foldClauseItem`, and `buildParsedAbility`, dropping file size to `< ~450L` with all `46/46` baseline maneuvers still compiling end-to-end.
6. `IntermediateUnit`, `extractAbilityUnit`, and `action_lower.ts` propagate `usageTime` (default `'standard'`); `action_lower.ts` derives `retaliate` `isMagical` from `meta.corpus` instead of hardcoding `true`; `lower/ir.ts` and `compiler_adapter.ts` support `heal` (`HealActionSpec`), `onMissAgainstSelf`, `flat`, `self`, `SpatialControlRider`, `ExertionCondition`, `IrSupportTargetScope`, `ctx.mundanePower` for maneuver heals/buffs, and forwarded `staminaCost`.
7. `parser/patterns/maneuver_attacks.ts`, `parser/patterns/maneuver_brawling_followups.ts`, and `lower/action_support_lower.ts` (`spatialRiders` / `exertionConditions`) parse and lower their assigned style-file + mechanic clusters with zero cross-registry collisions and `46/46` baseline maneuvers preserved.
8. `skill_map.test.ts` matches **`32`** pure non-test `.ts` files under `src/compiler/` 1:1 (`24 → 25 → 29 → 30 → 32`), and full `npm.cmd run verify` passes at Step 5 exit.

### Non-Goals

- Maneuver riders/parries/debuffs/shouts/charges/geometry/support/cleanse/boons and the all-`302` corpus ratchet (Stage `5e-b`).
- Cutting over `src/combat/ability_adapter.ts` or deleting `parse_attack_effect.ts` (Stage `5h`).
- Editing `typescript/src/abilities/combat_styles/*.ts` or adding `src/combat/` spatial simulation mechanics.
- Adding new entries to `ESCAPE_HATCH_REGISTRY` (`MAX_ESCAPE_HATCHES` remains `2`).

### Design Rationale ("Why")

- **Single combined `createPatternRegistry`:** `createPatternRegistry()` validates collisions *intra-registry* only; merging all pattern arrays from `parser/patterns/*.ts` into one validated registry eliminates silent first-match-wins shadowing across split files.
- **Terse `pat()` template helper before expanding:** Verbose `PatternSlot` object arrays take ~25–35 lines per sentence (`MANEUVER_MODIFIER_PATTERNS` is already ~425L). Compiling concise templates into `PatternSlot[]` shrinks new pattern modules ~3–5× so every file stays `< ~400L`.
- **Decompose `parseActiveAbility` early:** Refactoring into `AbilityAccumulator` + `foldClauseItem` + `buildParsedAbility` in Step 2 prevents `ability_parser.ts` from ballooning back past 1,000L during `5e-a`/`5e-b` additions.
- **No speculative lowerer helpers:** Step 3 widens IR/`types.ts`/`compiler_adapter.ts` and fixes `retaliate` `isMagical`; `action_support_lower.ts` is created in Step 5 alongside the first real patterns emitting `spatialRiders` and `exertionConditions`.

### Risks & Mitigations

- **Template parser ambiguity:** Restrict `compilePatternTemplate` to a tiny, strictly validated grammar (unknown `{...}` kind, unclosed `[flag: ...]`, or non-final `{name:...}` throws loudly at load time). Keep existing `PatternSlot[]` API untouched.
- **Regressing existing 46 maneuvers:** Run a fast 302-maneuver dry-run check at the end of Steps 2, 4, and 5 confirming `>= 46` baseline pass rate with zero regressions.
- **`SKILL.md` / `skill_map.test.ts` drift:** Step headers pin exact module counts (`24 → 25 → 29 → 30 → 32`).

---

## §2 Concrete Contracts

### §2.1 Terse Pattern Template Syntax (`src/compiler/pattern_dsl.ts`)

```ts
export interface PatternBuilder<TOut> {
  (
    id: string,
    template: string,
    build: (match: PatternMatch) => TOut,
    opts?: { readonly priority?: number; readonly priorityGroup?: string },
  ): PatternDef<TOut>;
}

export function compilePatternTemplate(
  patternId: string,
  template: string,
  enumSets: Readonly<Record<string, readonly string[]>>,
): readonly PatternSlot[];

export function createPatternBuilder<TOut>(
  enumSets: Readonly<Record<string, readonly string[]>>,
): PatternBuilder<TOut>;
```

- **Grammar (space-delimited tokens; compiles to standard `PatternSlot[]`):**
  - Plain word → `{ kind: 'literal', text: token }`
  - `{name:int}` → `{ kind: 'int', capture: 'name' }`
  - `{name:dice}` → `{ kind: 'dice', capture: 'name' }`
  - `{name:effect}` → `{ kind: 'effect', capture: 'name', values: enumSets.effect }`
  - `{name:defense}` → `{ kind: 'defense', capture: 'name', values: enumSets.defense }`
  - `{name:EnumKey}` → `{ kind: 'keyword', capture: 'name', values: enumSets[EnumKey] }` (throws if `EnumKey` is missing)
  - `{name:w1|w2|...}` → `{ kind: 'keyword', capture: 'name', values: ['w1', 'w2', ...] }`
  - `{name:...}` → `{ kind: 'rest', capture: 'name' }` (must be final top-level slot)
  - `[flag: inner tokens...]` → `{ kind: 'optional', capture: 'flag', slots: [...] }` (requires explicit `flag:`)
- **All validation runs inside `createPatternRegistry()`** — zero bypass of duplicate, literal-prefix, or finite-enum overlap checks.

### §2.2 Parser & Lowerer Module Layout (`5e-a` Additions)

```text
parser/
  sentence_segmenter.ts              [new, Step 1] — stripHeaderMetadata, sectionFromLabel, splitIntoSentences, segmentSentences
  clause_patterns.ts                 [barrel ~45L, Step 2] — exports parseDiceToken, types, pattern arrays & single activeAbilityRegistry
  ability_parser.ts                  [refactored, Step 1-2] — AbilityAccumulator, foldClauseItem, buildParsedAbility, parseActiveAbility
  patterns/
    shared.ts                        [new, Step 2] — enumSets, maps, capture helpers, pat(), ParsedDamageFormula, ParsedClauseItem
    core_attack_defense.ts           [new, Step 2] — CORE_ATTACK_DEFENSE_PATTERNS (array only)
    maneuver_modifiers.ts            [new, Step 2] — MANEUVER_MODIFIER_PATTERNS (array only)
    spell_buffs.ts                   [new, Step 2] — SPELL_BUFF_PATTERNS (array only)
    maneuver_attacks.ts              [new, Step 4] — MANEUVER_ATTACK_PATTERNS (array only)
    maneuver_brawling_followups.ts   [new, Step 5] — MANEUVER_BRAWLING_FOLLOWUP_PATTERNS (array only)
lower/
  action_lower.ts                    [updated, Step 3 & 5] — usageTime, retaliate isMagical fix, delegates metadata helpers
  action_support_lower.ts            [new, Step 5] — extractSpatialRiders, extractExertionConditions (extended in 5e-b)
```

- **Acyclicity:** `patterns/shared.ts` imports only `ast.ts`, `pattern_dsl.ts`, `core_mechanics/*`. Domain pattern files import `patterns/shared.ts`. `clause_patterns.ts` combines all pattern arrays into **one** `activeAbilityRegistry = createPatternRegistry([...])`. `ability_parser.ts` imports `sentence_segmenter.ts` and `clause_patterns.ts`. Zero cycles.
- **`splitIntoSentences` abbreviation set:** `ABBREVIATION_SUFFIXES = new Set(['vs', 'ft', 'lb', 'lbs', 'e.g', 'i.e'])`.
- **`stripHeaderMetadata` fixes (`sentence_segmenter.ts`):** Strip `PAREN_SEE_RE` *before* `COST_STAMINA_RE` (fixes `Desperate Smash` `brute_force.ts:265` stray `.`), recognize trailing `, unless you have a vital wound.` (`Adrenaline`/`+`), and parse `Cost: You can't move for the rest of your turn.` into `{ kind: 'no_move_rest_of_turn' }`.
- **Intermediate contracts:**
  - `types.ts` (`IntermediateUnit`): add `readonly usageTime?: string;`; `frontends.ts:171-185` copies `ability.usageTime`.
  - `ability_parser.ts` (`AbilityCostSpec`): add `{ readonly kind: 'no_move_rest_of_turn' }` and optional `readonly exertionCondition?: 'unless_vital_wound' | 'only_if_hits'` on `{ kind: 'stamina' }`. Keep `cost?: AbilityCostSpec` as the **single source of truth** for header stamina cost (do **not** duplicate a `staminaCost` field on `ParsedAbility`).
  - `ability_parser.ts` (`ParsedAbility`): add `exertionConditions?: readonly ExertionCondition[]` and `spatialRiders?: readonly SpatialControlRider[]` in Step 4/5 as clauses populate them.

### §2.3 Widened Pure IR & Adapter Contracts (`src/compiler/lower/ir.ts`, `compiler_adapter.ts`)

```ts
export type SpatialControlRider =
  | { readonly kind: 'fling_feet'; readonly feet: number; readonly trigger: 'hit' | 'injury' | 'crit' }
  | { readonly kind: 'grapple'; readonly controlsOnCrit?: boolean; readonly muzzles?: boolean }
  | { readonly kind: 'prone_size_based'; readonly maxSizeDelta: number }
  | { readonly kind: 'movement_path'; readonly mode: 'charge' | 'line' | 'move_and_strike' | 'backstep'; readonly invisibleDuringMove?: boolean }
  | { readonly kind: 'disarm'; readonly stealWeapon?: boolean }
  | { readonly kind: 'redirect_attack'; readonly scope: 'melee_strike' | 'targeted_attack' }
  | { readonly kind: 'random_target'; readonly candidateCount: number }
  | { readonly kind: 'surface_blast'; readonly feetPerDamage: number }
  | { readonly kind: 'drink_potion_free_hand' };

export type ExertionCondition =
  | 'unless_vital_wound'
  | 'no_move_rest_of_turn'
  | 'only_if_hits';

export type IrSupportTargetScope = 'self' | 'ally' | 'self_and_allies';

export interface CompiledHookIR {
  readonly trigger:
    | 'onHit'
    | 'onCrit'
    | 'onInjury'
    | 'onMiss'
    | 'onAttacked'
    | 'onBeingHit'
    | 'onMissAgainstSelf';
  readonly kind:
    | 'dot'
    | 'apply_effect'
    | 'retaliate'
    | 'delayed_damage'
    | 'multihit_crit'
    | 'heal';
  readonly effectId?: EngineEffectId;
  readonly dice?: DicePool;
  readonly flat?: number;
  readonly powerMultiplier?: 0 | 0.5 | 1;
  readonly isMagical?: boolean;
  readonly defenses?: readonly RiseDefense[];
  readonly delayTurns?: number;
  readonly areaShape?: 'cone' | 'radius' | 'line' | 'burst';
  readonly areaSize?: AreaSizeCode;
  readonly self?: boolean;
}
```

- On `CompiledActionIR` `attack`: add optional `spatialRiders`, `exertionConditions`, `removeConditions?: number`.
- On `CompiledActionIR` `self_buff`: add optional `targetScope`, `staminaCost?: number`, `exertionConditions`, `removeConditions?: number`, `spatialRiders`.
- Add `heal` variant on `CompiledActionIR`: `{ kind: 'heal', unitKey, name, sourceKind: 'maneuver' | 'spell' | 'cantrip', usageTime, durationType?, targetScope: IrSupportTargetScope, dice?, flat?, powerMultiplier?: 0 | 0.5 | 1, staminaCost?, exertionConditions?, removeConditions?, effects?, hooks?, spatialRiders? }`.
- `action_lower.ts`: derive `usageTime` from `unit.usageTime` (default `'standard'`) and replace hardcoded `isMagical: true` on `retaliate` (`L337`) with `meta.corpus === 'spell' || meta.corpus === 'cantrip'`.
- `compiler_adapter.ts`: import `HealActionSpec`, add `case 'heal'` in `translateHookIr`, select `ctx.mundanePower` when `ir.sourceKind === 'maneuver'` for `heal`/`self_buff`, forward `staminaCost: ir.staminaCost ?? 0` on `self_buff`, and emit `HealActionSpec` for `ir.kind === 'heal'` (mapping `targetScope: ir.targetScope === 'self' ? 'self' : 'ally'` until Stage `5h` widens `HealActionSpec`).
- `normalize.ts`: add `'longreminder'` to `STRIP_FORMATTING_MACROS`; replace literal `$name` with `creature` in `normalizeUnitText` (`L467`) after `expandMacros` and before `rewriteNumberWordsPreservingProperNouns`.

---

## §3 Ordered Implementation Steps

### Step 1: Terse Pattern DSL Helper, Normalizer Fixes & `sentence_segmenter.ts`
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/src/compiler/pattern_dsl.ts`
  - `typescript/src/compiler/pattern_dsl.test.ts`
  - `typescript/src/compiler/normalize.ts`
  - `typescript/src/compiler/normalize.test.ts`
  - `typescript/src/compiler/parser/sentence_segmenter.ts` [new]
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/pattern_dsl.test.ts src/compiler/normalize.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint,eol`
- **Model:** `inherit`

- [x] Implement `compilePatternTemplate` and `createPatternBuilder` in `pattern_dsl.ts` compiling to standard `PatternDef<TOut>` (`PatternSlot[]`); add unit tests in `pattern_dsl.test.ts` covering literals, `{name:int/dice/effect/defense/EnumKey/w1|w2/...}`, `[flag: ...]`, invalid syntax errors, and collision checks through `createPatternRegistry`.
- [x] Add `'longreminder'` to `STRIP_FORMATTING_MACROS` and replace literal `$name` with `creature` in `normalizeUnitText` (`normalize.ts:467`); add unit tests in `normalize.test.ts`.
- [x] Extract `stripHeaderMetadata`, `sectionFromLabel`, `splitIntoSentences`, and `segmentSentences` into `parser/sentence_segmenter.ts` with `ABBREVIATION_SUFFIXES`, `PAREN_SEE_RE` before `COST_STAMINA_RE`, `unless_vital_wound`, and `no_move_rest_of_turn`; update `ability_parser.ts` to import from it.
- [x] Add unit tests verifying `5 ft. wide line from you.` stays one sentence and all 5 maneuver `cost:` forms parse cleanly.
- [x] Update `SKILL.md` module map and `skill_map.test.ts` (`haveLength(24)` → `haveLength(25)`).

### Step 2: Combined Registry Split & `ability_parser.ts` Accumulator Refactor
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/compiler/parser/patterns/shared.ts` [new]
  - `typescript/src/compiler/parser/patterns/core_attack_defense.ts` [new]
  - `typescript/src/compiler/parser/patterns/maneuver_modifiers.ts` [new]
  - `typescript/src/compiler/parser/patterns/spell_buffs.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/ability_parser.test.ts src/compiler/lower/material_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Extract `patterns/shared.ts` (including `pat = createPatternBuilder(...)`), `core_attack_defense.ts`, `maneuver_modifiers.ts`, and `spell_buffs.ts` verbatim as **pattern arrays only** (no per-file `createPatternRegistry`).
- [x] Turn `clause_patterns.ts` into a thin barrel (~45L) exporting `parseDiceToken`, helpers, types, pattern arrays, and **one combined validated `activeAbilityRegistry`** built from all arrays (verifying zero cross-array collisions at load time).
- [x] Refactor `parseActiveAbility` in `ability_parser.ts` into `AbilityAccumulator`, `foldClauseItem`, and `buildParsedAbility` using `activeAbilityRegistry` (target `< ~450L`).
- [x] Verify all existing `ability_parser.test.ts` tests and all `46/46` baseline maneuvers continue to pass.
- [x] Update `SKILL.md` module map and `skill_map.test.ts` (`haveLength(25)` → `haveLength(29)`).

### Step 3: Widen IR, `usageTime`, `compiler_adapter.ts` & Fix Retaliate `isMagical`
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `typescript/src/compiler/types.ts`
  - `typescript/src/compiler/frontends.ts`
  - `typescript/src/compiler/lower/ir.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/lower/action_lower.test.ts`
  - `typescript/src/builds/compiler_adapter.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/compiler/visitor.test.ts src/compiler/frontends.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Add `readonly usageTime?: string` to `IntermediateUnit` (`types.ts`), copy `ability.usageTime` in `extractAbilityUnit` (`frontends.ts`), and propagate `usageTime` (default `'standard'`) in `action_lower.ts`.
- [x] Widen `lower/ir.ts` with `SpatialControlRider`, `ExertionCondition`, `IrSupportTargetScope`, widened `CompiledHookIR`, `heal` variant on `CompiledActionIR`, and optional metadata fields on `attack`/`self_buff`.
- [x] Fix hardcoded `isMagical: true` on `retaliate` in `action_lower.ts:337` to derive from `meta.corpus === 'spell' || meta.corpus === 'cantrip'`.
- [x] Update `compiler_adapter.ts`: import `HealActionSpec`, add `case 'heal'` in `translateHookIr`, select `ctx.mundanePower` for `ir.sourceKind === 'maneuver'` heals/buffs, forward `staminaCost: ir.staminaCost ?? 0` on `self_buff`, and emit `HealActionSpec` for `ir.kind === 'heal'`.
- [x] Add unit tests in `action_lower.test.ts` covering `usageTime: 'triggered'`, non-magical maneuver `retaliate`, `translateActionIr` mundane power selection, `staminaCost` forwarding, and `HealActionSpec` emission.

### Step 4: Maneuver Core Attacks — Multipliers, Sneak, Areas, Lines & Exertion
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/src/compiler/parser/patterns/maneuver_attacks.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `typescript/src/compiler/parser/maneuver_attacks.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/maneuver_attacks.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Build `MANEUVER_ATTACK_PATTERNS` using terse `pat()` templates covering these style-file & mechanic clusters:
  - Triple/double/N× weapon & global damage strikes (melee, ranged, projectile, natural weapon `punch`/`kick`, `Weapon Mult 4–7`, `Triple Damage`).
  - `Ranged Sneak Attack 1–7` (short range, unaware/ally extra damage, crit-immune clause).
  - Area, line & range clauses (`all enemies adjacent to you`, `adjacent during movement`, `ft. wide line` from you/corner, `grounded on same stable surface`, weapon max range / longshot / adjacent projectile penalties).
  - Exertion clauses (`can't move for the rest of your turn`, `unless you have a vital wound`, `only reduces your stamina if the strike hits`).
  - Primary style files: `nonstyle_maneuvers.ts`, `perfect_precision.ts`, `brute_force.ts`, `mobile_hunter.ts`.
- [x] Merge `MANEUVER_ATTACK_PATTERNS` into `activeAbilityRegistry` in `clause_patterns.ts` (load-time validated across all existing arrays) and add `foldClauseItem` cases + `exertionConditions` accumulator field in `ability_parser.ts`.
- [x] Add `maneuver_attacks.test.ts` with representative parses and parameter-invariance checks (varying dice, multipliers, accuracy penalties, and ranges); run a dry-run sweep confirming `>= 46` baseline maneuvers still pass.
- [x] Update `SKILL.md` module map and `skill_map.test.ts` (`haveLength(29)` → `haveLength(30)`).

### Step 5: Maneuver Brawling, `functionsLike`, Followups, Throws & `action_support_lower.ts`
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/src/compiler/parser/patterns/maneuver_brawling_followups.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `typescript/src/compiler/lower/action_support_lower.ts` [new]
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/parser/maneuver_brawling_followups.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/maneuver_brawling_followups.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/lower/action_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify`
- **Model:** `inherit`

- [x] Build `MANEUVER_BRAWLING_FOLLOWUP_PATTERNS` using terse `pat()` templates covering these style-file & mechanic clusters:
  - Brawling attacks & `functionsLike` bases (`Trip`/`Grapple` bases, grapple/pin/strangle/muzzle/body-bludgeon/chokeslam/piledriver/backbreaker/fling/disarm/steal-weapon across `dirty_fighting.ts`, `brute_force.ts`, `nonstyle_maneuvers.ts`).
  - Strike/attack followups, two-weapon rhythm, shield bashes, wide sweeps, rebounding throws, spinning steel, and called/pinning/distant/chargebreaker shots across `flurry_of_blows.ts`, `unbreakable_defense.ts`, `perfect_precision.ts`, `mobile_hunter.ts`.
- [x] Merge `MANEUVER_BRAWLING_FOLLOWUP_PATTERNS` into `activeAbilityRegistry` in `clause_patterns.ts`, add `foldClauseItem` cases + `spatialRiders` accumulator field in `ability_parser.ts`.
- [x] Create `lower/action_support_lower.ts` with pure `extractSpatialRiders` and `extractExertionConditions` helpers (extended in `5e-b`), and wire `action_lower.ts` to attach them on `attack` IR (deriving `staminaCost` from `parsed.cost` where applicable).
- [x] Add `maneuver_brawling_followups.test.ts` testing `functionsLike` bases, `fling_feet`/`grapple`/`disarm` riders, followups, throws, and parameter-invariance checks.
- [x] Update `SKILL.md` module map and `skill_map.test.ts` (`haveLength(30)` → `haveLength(32)`), then run full `npm.cmd run verify` + 302-maneuver dry-run sweep recording exact `5e-a` exit count in `rules_compiler_maneuvers_reference.md`.
