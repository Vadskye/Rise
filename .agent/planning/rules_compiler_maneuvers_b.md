# Stage 5e-b: Maneuver Riders, Support & Corpus Ratchet

> **Type:** Grounded sub-plan (Part 2 of 2) for Stage `5e` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Follows [rules_compiler_maneuvers_a.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_maneuvers_a.md).
> **Companion Reference:** [rules_compiler_maneuvers_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_maneuvers_reference.md) _(permanently retained shared ledger for `5e-a` + `5e-b`; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Prerequisite:** [rules_compiler_maneuvers_a.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_maneuvers_a.md) completed (`src/compiler/` at **`32`** pure non-test `.ts` files, single combined `activeAbilityRegistry`, `pat()` template helper in `pattern_dsl.ts`, refactored `ability_parser.ts`, widened `lower/ir.ts` & `compiler_adapter.ts`, and `lower/action_support_lower.ts` initialized). Re-verify `HEAD` and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` before Step 1.
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep all `src/compiler/` modules strictly pure and acyclic (ESLint `typescript/eslint.config.mjs:75–148`).
  - Do **not** edit `typescript/src/abilities/combat_styles/*.ts` (handle prose typos like `"with that deals"`, `"targets against all creatures"`, and `"on an 7 or higher"` in parser/normalizer).
  - Do **not** touch `src/combat/ability_adapter.ts` or `parse_attack_effect.ts` (Stage `5h`).
  - Update `Rise/.agent/skills/rules-compiler/SKILL.md` and `src/compiler/skill_map.test.ts` in the same step whenever adding a file under `src/compiler/`.
  - Toggle checkboxes with `npm.cmd run plan:check`; workers return `<= 15` lines and never start Step `N+1`.
  - Omit `*_reference.md` from execution worker prompts; batch reads/edits before running gates.

### Execution Plan (`Coordinator` vs. `Worker`)

- **Mode:** Sequential **`subagent`** across Steps 1–5 (`Model: inherit`). Coordinator runs post-step gates and the final `npm.cmd run verify`.

| Wave | Step | Title                                                 | Mode       | Depends On | Model     | Gate                                    |
| ---- | ---- | ----------------------------------------------------- | ---------- | ---------- | --------- | --------------------------------------- |
| 1    | 1    | Constants, Effect Macros, Parries & Retaliate         | `subagent` | `5e-a`     | `inherit` | targeted + `typecheck,lint`             |
| 2    | 2    | Debuff, Execute, Generator & Shout Riders             | `subagent` | Wave 1     | `inherit` | targeted + `typecheck,lint`             |
| 3    | 3    | Charges, Movement Paths, Multi-Strike & Geometry      | `subagent` | Wave 2     | `inherit` | targeted + `typecheck,lint`             |
| 4    | 4    | Sustain Stances, Healing, Cleanse & Ally Boons        | `subagent` | Wave 3     | `inherit` | targeted + `typecheck,lint` + 302 sweep |
| 5    | 5    | All-302 Corpus Ratchet, Doc Sync & Final Verification | `subagent` | Wave 4     | `inherit` | full `npm.cmd run verify`               |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Complete parsing and lowering for all remaining maneuvers across `allCombatStyles` so **`302/302` maneuvers** parse cleanly with `0` `UNPARSED_CLAUSE`, every maneuver with a modeled combat payload compiles strictly `complete` (with typed `spatialRiders` where outside abstract simulator scope), `Elite Cleanse` classifies deterministically as `unsupported_engine_gap`, and `corpus.test.ts` locks the monotonic all-302 ratchet (`src/compiler/` pure file count `32 → 36`).

### Measurable Acceptance Criteria

1. All **`302/302`** maneuvers pass `extractAbilityUnit` → `parseActiveAbility` with `0` `UNPARSED_CLAUSE` (verified in Step 4 diagnostic sweep and locked in Step 5 `corpus.test.ts`).
2. All `4` focused pattern files added under `parser/patterns/` use terse `pat()` templates and register into the **single combined `activeAbilityRegistry`** (zero cross-file shadowing, each module `< ~400L`).
3. Every maneuver with a modeled combat payload compiles strictly `complete` in `compileActiveAbility` (including `Rapid Quaff`, which makes a strike + `drink_potion_free_hand` rider, and `Revitalizing Blow`/`+`, which lower as attacks with `heal` hooks).
4. `Elite Cleanse` (rolled 1d10 conditional cleanse-only trigger with zero modeled `CombatHookEffect`) sets `conditionalCleanseOnly: true` and lowers deterministically to `unsupported_engine_gap` (without adding escape hatches; `MAX_ESCAPE_HATCHES` stays `2`).
5. `skill_map.test.ts` matches **`36`** pure non-test `.ts` files under `src/compiler/` 1:1 (`32 → 33 → 34 → 35 → 36`).
6. `corpus.test.ts` enforces `MIN_MANEUVERS_PARSED = 302`, exact `MIN_MANEUVERS_COMPLETE`, exact `MAX_MANEUVERS_ENGINE_GAP`, raised `MIN_COMPILED`, and `MAX_ESCAPE_HATCHES = 2`.
7. `audit:rules -- --corpus maneuver --cluster-unparsed --min-count 2` reports `0` unmapped LaTeX macros, `0` missing bases, and `0` duplicate keys; full `npm.cmd run verify` passes; `rules_compiler_plan.md` and `rules_compiler_maneuvers_reference.md` are synced.

### Non-Goals

- Cutting over `src/combat/ability_adapter.ts` or deleting `parse_attack_effect.ts` (Stage `5h`).
- Editing `typescript/src/abilities/combat_styles/*.ts` or adding `src/combat/` spatial simulation mechanics.
- Adding new entries to `ESCAPE_HATCH_REGISTRY` (`MAX_ESCAPE_HATCHES` remains `2`).
- Modifying starter builds, materials, augments, spells (`5f`), or archetypes/feats (`5g`).

### Design Rationale ("Why")

- **Four focused mechanic slices instead of one giant riders file:** Splitting parries/effects, debuffs/shouts, movement/geometry, and support into separate `parser/patterns/*.ts` files keeps each worker turn lean, avoids 1,500–2,500L pattern files, and preserves strict load-time collision validation via the single `activeAbilityRegistry`.
- **Explicit `conditionalCleanseOnly` predicate:** Distinguishes `Elite Cleanse` (known rolled-cleanse engine gap) cleanly from any arbitrary unrecognized maneuver (which stays fail-closed as `unsupported` `UNPARSED_CLAUSE`).
- **Separate `attackHealHooks` from standalone `healSpec`:** Avoids conflating strikes that heal (`Revitalizing Blow`/`+`) with pure heal actions (`Encouraging Battlecry`/`+`, `Invigoration`/`Greater Invigoration`).

### Risks & Mitigations

- **Cross-file pattern collisions:** Every new array merges directly into `activeAbilityRegistry` (`createPatternRegistry([...])`), failing loudly on any duplicate, prefix-shadowing, or finite-enum overlap.
- **Unparsed leftovers surfacing in Step 4:** Steps 1–3 each end with a quick 302-maneuver dry-run count check tracking monotonic progress so Step 4 only absorbs its assigned support cluster (plus any minor stray glue).
- **Prose quirks in `combat_styles/*.ts`:** Tolerated explicitly in patterns (`"with that deals"` in `brute_force.ts:255`, `"targets against all creatures"`, `"on an 7 or higher"` in `Elite Cleanse`).

---

## §2 Concrete Contracts (`5e-b` Additions)

### §2.1 Pattern & Lowerer Additions

```text
parser/patterns/
  maneuver_parries_effects.ts      [new, Step 1] — MANEUVER_PARRY_EFFECT_PATTERNS (array only)
  maneuver_debuffs_shouts.ts       [new, Step 2] — MANEUVER_DEBUFF_SHOUT_PATTERNS (array only)
  maneuver_movement_geometry.ts    [new, Step 3] — MANEUVER_MOVEMENT_GEOMETRY_PATTERNS (array only)
  maneuver_support.ts              [new, Step 4] — MANEUVER_SUPPORT_PATTERNS (array only)
lower/
  action_support_lower.ts          [extended, Steps 1–4] — extractRetaliateHooks, extractHealHooks, lowerHealAbility, removeConditions, targetScope, spatial riders
```

### §2.2 `ParsedAbility` Support & Hook Contracts (`src/compiler/parser/ability_parser.ts`)

```ts
export interface ParsedRetaliateSpec {
  readonly trigger: 'onAttacked' | 'onBeingHit' | 'onMissAgainstSelf';
  readonly defenses?: readonly RiseDefense[];
  readonly damageFormula?: ParsedDamageFormula;
  readonly flat?: number;
  readonly isMagical: boolean;
}

export interface ParsedHealSpec {
  readonly trigger?: 'onHit' | 'onInjury' | 'onCrit';
  readonly dice?: DicePool;
  readonly flat?: number;
  readonly powerMultiplier?: 0 | 0.5 | 1;
  readonly self?: boolean;
}
```

- Add optional fields on `ParsedAbility` **only in the step that produces them**:
  - Step 1: `readonly retaliateSpecs?: readonly ParsedRetaliateSpec[];` (distinct from spell `reactiveAttack`, carrying explicit `isMagical`).
  - Step 4:
    - `readonly targetScope?: IrSupportTargetScope;`
    - `readonly healSpec?: ParsedHealSpec;` (standalone heal actions: `Encouraging Battlecry`/`+`, `Invigoration`/`Greater Invigoration`).
    - `readonly attackHealHooks?: readonly ParsedHealSpec[];` (attack-attached heal hooks: `Revitalizing Blow`/`+`).
    - `readonly removeConditions?: number;` (modeled unconditional cleanse count).
    - `readonly conditionalCleanseOnly?: boolean;` (solely for rolled/conditional cleanse-only effects like `Elite Cleanse`).
- `action_lower.ts` dispatch rule (Step 4):
  1. If `hasAttackClause(parsed)` → `lowerAttackAbility` (attaching `attackHealHooks`, `retaliateSpecs`, `removeConditions`, `spatialRiders`, `exertionConditions`).
  2. Else if `parsed.healSpec` → `lowerHealAbility` (`CompiledActionIR` `kind: 'heal'`, deriving `staminaCost` from `parsed.cost`).
  3. Else if `parsed.preEffects.length > 0 || parsed.speedBonus || parsed.reactiveAttack || parsed.retaliateSpecs?.length || parsed.selfHpLossFraction !== undefined || parsed.removeConditions !== undefined` → `lowerSelfBuffAbility` (deriving `staminaCost` from `parsed.cost`, attaching `targetScope`, `removeConditions`, `retaliate` hooks).
  4. Else if `parsed.conditionalCleanseOnly` → return `unsupported_engine_gap` (`reasonCode: 'UNPARSED_CLAUSE'`, clause summary explaining rolled conditional cleanse has no `CombatHookEffect` target).
  5. Else → return `unsupported` (`UNPARSED_CLAUSE`).

---

## §3 Ordered Implementation Steps

### Step 1: Constants, Effect Macros, Parries & Retaliate
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/compiler/parser/patterns/maneuver_parries_effects.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `typescript/src/compiler/lower/action_support_lower.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/parser/maneuver_parries_effects.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/maneuver_parries_effects.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/lower/action_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Build `MANEUVER_PARRY_EFFECT_PATTERNS` using `pat()` templates covering:
  - `abilities/constants.ts` riders (`CRIT_BECOMES_CONDITION`, `INJURY_CRIT`, `MULTIHIT_CRIT`, `BRIEF_PRONE`, `BRIEF_COOLDOWN`, `MINOR_STAMINA`, `BLEEDING_HALF`).
  - Brief/condition effect applications across all 27 maneuver effect macros in `ENGINE_EFFECT_IDS` (incl. `goaded`, `deafened`, `blinded`, `enraged`, `unsteady`, `exposed`, `panicked`, `resistant`), secondary defense checks, and size-based disclaimers.
  - Retaliate & parry maneuvers (`Counterstrike`, `Counter Sweep`, `Counter Flurry`, `Parry`, `Flamboyant/Redirecting/Reflective Parry` across `ebb_and_flow.ts`, `unbreakable_defense.ts`, `nonstyle_maneuvers.ts`).
- [ ] Merge into `activeAbilityRegistry` in `clause_patterns.ts`, add `retaliateSpecs` + `foldClauseItem` cases in `ability_parser.ts`, and wire `extractRetaliateHooks` + `redirect_attack` spatial rider in `action_support_lower.ts` / `action_lower.ts`.
- [ ] Add `maneuver_parries_effects.test.ts` covering non-magical maneuver retaliate, `onMissAgainstSelf`, `redirect_attack`, constant riders, and parameter-invariance checks; confirm monotonic dry-run count increase.
- [ ] Update `SKILL.md` module map and `skill_map.test.ts` (`haveLength(32)` → `haveLength(33)`).

### Step 2: Debuff, Execute, Generator & Shout Riders
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/maneuver_debuffs_shouts.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `typescript/src/compiler/lower/action_support_lower.ts`
  - `typescript/src/compiler/parser/maneuver_debuffs_shouts.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/maneuver_debuffs_shouts.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/lower/action_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Build `MANEUVER_DEBUFF_SHOUT_PATTERNS` using `pat()` templates covering debuff, execute, generator, shout, and utility-strike riders across `dirty_fighting.ts`, `herald_of_war.ts`, `ebb_and_flow.ts`, `flurry_of_blows.ts`, `rip_and_tear.ts`, `unbreakable_defense.ts`, and `brute_force.ts` (including `"with that deals"` typo tolerance in `brute_force.ts:255` and `Rapid Quaff` strike + `drink_potion_free_hand` rider).
- [ ] Merge into `activeAbilityRegistry` in `clause_patterns.ts`, add `foldClauseItem` cases in `ability_parser.ts`, and handle `drink_potion_free_hand` in `action_support_lower.ts`.
- [ ] Add `maneuver_debuffs_shouts.test.ts` with representative parses, `Rapid Quaff` `complete` check, typo tolerance test, and parameter-invariance checks; confirm monotonic dry-run count increase.
- [ ] Update `SKILL.md` module map and `skill_map.test.ts` (`haveLength(33)` → `haveLength(34)`).

### Step 3: Charges, Movement Paths, Multi-Strike & Special Geometry
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/maneuver_movement_geometry.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `typescript/src/compiler/lower/action_support_lower.ts`
  - `typescript/src/compiler/parser/maneuver_movement_geometry.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/maneuver_movement_geometry.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/lower/action_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Build `MANEUVER_MOVEMENT_GEOMETRY_PATTERNS` using `pat()` templates covering multi-strike flurries (incl. `"targets against all creatures"` typo tolerance in `Deathseeking Flurry`/`+`), charges/leaps/lunges, invisible movement paths (`Flash Sweep`/`Flurry`/`Charge`), wild/random target swings, ground slams/shrapnel surface blasts, ricochets, penetrating shots, and `Forceful Smash`/`Quivering Palm`/`Knockdown`/`Boneshatter` across `mobile_hunter.ts`, `rip_and_tear.ts`, `flurry_of_blows.ts`, `brute_force.ts`, and `perfect_precision.ts`.
- [ ] Merge into `activeAbilityRegistry` in `clause_patterns.ts`, add `foldClauseItem` cases in `ability_parser.ts`, and emit `movement_path`, `random_target`, and `surface_blast` riders in `action_support_lower.ts`.
- [ ] Add `maneuver_movement_geometry.test.ts` covering `Deathseeking Flurry` typo tolerance, `Shrapnel Blast` `surface_blast`, `Wild Swing` `random_target`, invisible movement paths, and parameter-invariance checks; confirm monotonic dry-run count increase.
- [ ] Update `SKILL.md` module map and `skill_map.test.ts` (`haveLength(34)` → `haveLength(35)`).

### Step 4: Sustain Stances, Healing, Cleanse & Ally Boons
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/compiler/parser/patterns/maneuver_support.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `typescript/src/compiler/lower/action_support_lower.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/parser/maneuver_support.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/maneuver_support.test.ts src/compiler/parser/ability_parser.test.ts src/compiler/lower/action_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Build `MANEUVER_SUPPORT_PATTERNS` using `pat()` templates covering:
  - All `22` `Sustain (standard)` maneuvers across `herald_of_war.ts`, `mobile_hunter.ts`, `rip_and_tear.ts`, `unbreakable_defense.ts`, `ebb_and_flow.ts`, `flurry_of_blows.ts`.
  - All `6` non-potion `healing` maneuvers: standalone `heal` actions (`Encouraging Battlecry`/`+`, `Invigoration`, `Greater Invigoration`) and attack-attached `heal` hooks (`Revitalizing Blow`/`+`), including `\hprankthree`/`\hprankseven`/`\hprankthreelow`/`\hpranksevenlow`.
  - All `4` `cleanse` maneuvers (`Rally the Troops`, `Cleanse`, `Cleansing Blow`, `Elite Cleanse` incl. `"on an 7 or higher"` typo setting `conditionalCleanseOnly: true`).
  - All `10` `boon` maneuvers (`Empowering Roar`/`+`, `Watch Out`/`+`, `Stand Firm`/`+`, `Brace Yourself`/`Yourselves`, `Directing Shout`, `Battle Command`).
- [ ] Merge into `activeAbilityRegistry` in `clause_patterns.ts`; add `targetScope`, `healSpec`, `attackHealHooks`, `removeConditions`, `conditionalCleanseOnly` in `ability_parser.ts`; implement `lowerHealAbility`, `extractHealHooks`, `removeConditions`, `targetScope` in `action_support_lower.ts`; wire the 5-branch dispatch in `action_lower.ts` (§2.2).
- [ ] Run a full **302-maneuver diagnostic sweep** confirming **`0` `UNPARSED_CLAUSE`** across all `302/302` maneuvers and exact `unsupported_engine_gap` count (`Elite Cleanse` = 1).
- [ ] Add `maneuver_support.test.ts` testing sustain stances, standalone + attack-attached `\hprank` heals, `cleanse`/`removeConditions`, `targetScope: 'self_and_allies'`, `Elite Cleanse` (`usageTime: 'triggered'`, `unsupported_engine_gap`), and parameter-invariance checks.
- [ ] Update `SKILL.md` module map and `skill_map.test.ts` (`haveLength(35)` → `haveLength(36)`).

### Step 5: All-302 Corpus Ratchet, Doc Sync & Exit Verification
- **Contracts:** `§1`
- **Files:**
  - `typescript/src/compiler/corpus.test.ts`
  - `Rise/.agent/planning/rules_compiler_plan.md`
  - `Rise/.agent/planning/rules_compiler_maneuvers_reference.md`
- **Worker Gate:** `npx.cmd vitest run src/compiler/corpus.test.ts src/compiler/skill_map.test.ts src/scripts/audit_rules.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify` + `npm.cmd run audit:rules -- --corpus maneuver --cluster-unparsed --min-count 2`
- **Model:** `inherit`

- [ ] Add all-`302` maneuver compilation sweep to `corpus.test.ts` locking `MIN_MANEUVERS_PARSED = 302`, exact `MIN_MANEUVERS_COMPLETE`, exact `MAX_MANEUVERS_ENGINE_GAP`, raised `MIN_COMPILED`, and `MAX_ESCAPE_HATCHES = 2` (failing on any regression, duplicate key, missing base, Rule-of-Two candidate, or unexpectedly `graduationReady` escape hatch).
- [ ] Run `audit:rules -- --corpus maneuver --cluster-unparsed --min-count 2` and confirm `0` unmapped LaTeX macros across maneuvers (`\longreminder` gone), `0` missing bases, and `0` duplicate keys.
- [ ] Sync `rules_compiler_plan.md` Stage `5e` status to **Done** with exact final counts and update `rules_compiler_maneuvers_reference.md` `Status:` to `Completed (<commit>)`.
- [ ] Run full `npm.cmd run verify` in `typescript/` and verify clean PASS across all default gates.
