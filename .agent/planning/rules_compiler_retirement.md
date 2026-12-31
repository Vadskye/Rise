# Stage `5h-b`: Legacy Retirement & Full Parity Cutover

> **Companion reference ledger (retain permanently):** [rules_compiler_retirement_reference.md](rules_compiler_retirement_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `cf0681493` (`remove more completed plans`).
- **Pre-existing dirty state:** `M .agent/planning/rules_compiler_plan.md` only.
- **Pre-existing baseline gate failures (`npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`):**
  - `eol`: PASS (`568` files LF)
  - `feats-lock`: **FAIL** — `Feats.tex checksum mismatch (lock 4e5e899e7f5c != current 1cb92d09421b). Run: npm.cmd run extract:feats` (fixed in Step 1)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: **FAIL** — `src/builds/build_loader.test.ts:18:10: 'StrictCompileError' is defined but never used.` (fixed in Step 1)
- **Live 6-corpus coverage (`npm.cmd run audit:rules -- --coverage`):** `2016 / 2046` combat-relevant complete (`98.5%`): `archetype` `456/456`, `augment` `59/59`, `maneuver` `302/302`, `spell` `866/866`, `material` `15/15`, `feat_feature` `312/337` (`25` `unsup`), `cantrip` `6/11` (`5` `gap`), `0` escape hatches, `0` `gradReady`.
- **Oversized file rule:** Never read or rewrite `creature.ts` (1,864L) or `sheet_worker.ts` (3,459L) whole. Use `rg -n` + bounded line slices.
- **Stop-and-flag rules:** Do not start Phase `6b` inside this session. Stop if a monster or `stock_characters` parity snapshot reveals an unexplained semantic mismatch against `.tex` that requires modifying compiler grammar outside the retirement scope.
- **Worker handoffs:** Omit `rules_compiler_retirement_reference.md` from execution worker prompts unless debugging a contract mismatch; pass exact file paths, line ranges, and checklist items inline.

### Execution Plan

| Step | Scope | Mode | Model | Gate |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Baseline fixes & golden parity snapshots | `inline` | inherit | `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` |
| 2 | Replace `parseAttackEffect` & `parseArchetypeActiveAbility` callers | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `Set-Location typescript; npx.cmd prettier --write <touched>; npx.cmd vitest run src/combat/ability_adapter.test.ts src/builds/creature_to_build_spec.test.ts src/monsters/stock_monsters.test.ts` |
| 3 | Decouple all 11 `stock_characters/*.ts` from `*Modifiers()` | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `Set-Location typescript; npx.cmd prettier --write src/character_sheet/stock_characters/*.ts; npx.cmd vitest run src/builds/creature_to_build_spec.test.ts src/builds/stock_character_parity.test.ts` |
| 4 | Remove `applyModifiers`, `useCompiler: false`, & `--legacy` / `--no-compiler` flags | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `Set-Location typescript; npx.cmd prettier --write <touched-files>; npm.cmd run typecheck; npx.cmd vitest run src/builds/build_loader.test.ts src/builds/martial_parity.test.ts src/builds/caster_parity.test.ts src/builds/species_parity.test.ts src/scripts/simulate_fight.test.ts src/scripts/balance_diagnostics.test.ts src/scripts/explain_character.test.ts` |
| 5 | Delete legacy parsers, `applyArchetypeActiveAbilities`, & 65 `*Modifiers()` | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `Set-Location typescript; npx.cmd prettier --write src/classes/archetypes/*.ts; npm.cmd run typecheck; npx.cmd vitest run src/classes/archetypes/apply_archetypes.test.ts src/combat/ability_adapter.test.ts` |
| 6 | Negative `rg` gates, final audit, docs sync & full `verify` | `inline` | inherit | `Set-Location typescript; npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Delete all retired rules-parsing and legacy modifier code — `parse_attack_effect.ts`, `parse_archetype_active_ability.ts`, `applyArchetypeActiveAbilities()`, all `65` `*Modifiers()` functions, `ArchetypeRegistryEntry.applyModifiers`, and the `--legacy` / `useCompiler: false` code paths — with verified parity across `stock_characters`, player builds, and monster combat snapshots.

### Measurable Acceptance Criteria

1. `parse_attack_effect.ts`, `parse_archetype_active_ability.ts`, `parse_attack_effect.test.ts`, `parse_cooldown_repro.test.ts`, and `parse_archetype_active_ability.test.ts` are deleted.
2. `applyArchetypeActiveAbilities()` is removed from `apply_archetypes.ts` and all `56` call sites (`55` in `src/classes/archetypes/*.ts` + `1` in `src/builds/build_loader.ts`); `getArchetypeRanks(level)` remains intact.
3. All `65` `export function *Modifiers` functions in `src/classes/archetypes/*.ts` and `applyModifiers` on `ArchetypeRegistryEntry` (`src/builds/archetype_registry.ts`) are removed.
4. All `33` `*Modifiers(` call sites across the `11` `src/character_sheet/stock_characters/*.ts` files are replaced with compiled archetype static passives + explicit maneuver/spell grant lists, passing golden parity snapshots against Step 1 baselines.
5. `useCompiler` and `--legacy` flags are removed from `build_loader.ts`, `build_parity.ts`, `simulate_fight.ts`, `run_benchmark_combats.ts`, `balance_diagnostics.ts`, and `explain_character.ts`.
6. Negative `rg` gates return **0 matches** across both runtime and `*.test.ts` files under `typescript/src/`.
7. Full `npm.cmd run verify` passes and `npm.cmd run audit:rules -- --coverage` maintains or improves `2016 / 2046` combat-relevant complete (`0` regressions, `0` escape hatches).

### Non-Goals

- Closing the remaining `25` `feat_feature` `UNPARSED_CLAUSE` items or `5` `cantrip` `gap` items (tracked separately; `actionMode: 'strict' | 'fallback'` remains on `compileBuildUnits` for those uncompiled feat active abilities).
- Rewriting `creature.ts`, `sheet_worker.ts`, or `apply_archetypes.ts`'s `getArchetypeRanks(level)`.
- Running Phase `6b` balance matrix regeneration or tuning game balance.

### Why This Cutover Order

1. **Snapshot before delete:** Capturing golden parity snapshots of `stock_characters` (including their `addManeuver`/`addSpell` grants, which `build_loader.ts` previously discarded via `resetActiveAbilities()`) and monster `adaptActiveAbilityToActionSpec` outputs before deleting legacy code guarantees zero silent drift.
2. **Compiler-first `ability_adapter.ts`:** Routing `adaptActiveAbilityToActionSpec` through the compiler (with minimal structured-monster extraction only where a monster `ActiveAbility` lacks compiler prose) eliminates `parse_attack_effect.ts` without breaking monster combat.
3. **Explicit grant lists in `stock_characters`:** Decoupling the 11 stock class files lets us delete all 65 `*Modifiers()` functions cleanly rather than keeping dead class-file sprawl alive.

### Risks & Rollback

- **Active-ability grant drift in `stock_characters`:** `*Modifiers()` mixes static stats, `applyArchetypeActiveAbilities()`, and `addManeuver()`/`addSpell()`. Step 1 snapshots both derived stats and granted ability names per class/level; Step 3 asserts exact equality.
- **Monster structured `.attack` edge cases:** If a monster `ActiveAbility` lacks parseable prose, Step 2 preserves a minimal structured-field path inside `ability_adapter.ts` (zero regex parsing of `Feats.tex`/spells/maneuvers).
- **Reversibility:** All deletions occur in Step 5 after Steps 1–4 pass tests. Reversion is a single `git revert` per step if any downstream script needs rollback.

---

## §2 Concrete Contracts

### §2.1 `src/combat/ability_adapter.ts`

- Remove `import { parseAttackEffect } from '@src/combat/parse_attack_effect';`.
- Replace `parseAttackEffect(cloned, creature)` inside `adaptActiveAbilityToActionSpec(ability, creature, weapons)` with:
  1. **Compiler-backed path:** Call `parseActiveAbility` / `lowerActiveAbility` (already pure under `src/compiler/`) when the ability text or `functionsLike` resolves through the compiler, translating to `AttackActionSpec` via the existing pure helpers (`translateActionIr` / shared field mappers — avoid duplicating math).
  2. **Minimal structured-monster fallback (only when `isMonsterRole(creature.base_class)` or structured `ability.attack` has no compiler match):** Read `ability.defense`, `ability.attack.hit`, `ability.attack.miss`, `ability.damage`, and `ability.weapon` directly without regex prose parsing. Return `null` if neither path produces a valid attack.
- Remove the stale shallow-clone comment referencing `parseAttackEffect` at `ability_adapter.ts:363` (keep shallow cloning so `cloned.weapon` does not mutate caller inputs).

### §2.2 `src/classes/archetypes/apply_archetypes.ts`

- Keep `export function getArchetypeRanks(level: number): [number, number, number]` unchanged.
- Delete `export function applyArchetypeActiveAbilities(...)` and its `parseArchetypeActiveAbility` import.

### §2.3 `src/builds/archetype_registry.ts`

```ts
export interface ArchetypeRegistryEntry {
  getRankAbilities: () => RankAbility[];
}
```

- Remove `applyModifiers` from `ArchetypeRegistryEntry` and all `65` registry entries in `ARCHETYPE_REGISTRY`.
- Remove unused `Creature` import and any `*Modifiers`-only imports in `archetype_registry.ts`.

### §2.4 `src/builds/stock_character_grants.ts` (New Small Helper for Step 3)

- Export a declarative helper `applyCompiledArchetypeToCreature(creature: Creature, archetypes: readonly { archetype: Exclude<ClassArchetype, 'Blank'>; rank: number }[], grants: readonly { maneuvers?: readonly string[]; spells?: readonly string[] }): void` (or equivalent typed signature in `src/builds/` or `src/character_sheet/stock_characters/`).
- Applies compiled static passives via `compileBuildUnits` / `applyStaticPassivesToCreature` (same path as `build_loader.ts`) **and** explicit maneuver/spell grants (e.g., `Ground Slam`, `Armor Bolt Rank ${spellRank}`).
- Zero imports from `src/classes/archetypes/*.ts` `*Modifiers` functions.

### §2.5 `src/builds/build_loader.ts` & CLI Flags

- Remove `useCompiler?: boolean` from `LoadBuildOptions` (compiler path is unconditional).
- Keep `actionMode?: 'strict' | 'fallback'` on `LoadBuildOptions` and `compileBuildUnits` (default `'fallback'` in `build_loader.ts`, `'strict'` in `compile_build.ts`) to support the `25` out-of-scope `feat_feature` `UNPARSED_CLAUSE` items.
- Remove `--legacy`, `--no-compiler`, and `useCompiler` parameters/branches from:
  - `src/scripts/simulate_fight.ts` (and `src/scripts/simulate_fight.test.ts` `L62,76,89,101,113,122` passing `legacy: true/false` to `resolveSideSnapshot`)
  - `src/scripts/run_benchmark_combats.ts`
  - `src/scripts/balance_diagnostics.ts`
  - `src/scripts/explain_character.ts` (`--no-compiler` / `Boolean(cli.compiler)` at `L790,810`)
- Update `src/builds/build_parity.ts` to keep `diffSheetSnapshot` and `diffCreatures` without running a `useCompiler: false` legacy arm.

### §2.6 Negative `rg` Gates (Step 6)

Every command below must return **0 matches** (exit code 1 in `rg`):

```powershell
# Runtime + test dirs (must all be 0 matches)
rg -n "parseAttackEffect|parse_attack_effect" typescript/src --glob "*.ts"
rg -n "parseArchetypeActiveAbility|parse_archetype_active_ability" typescript/src --glob "*.ts"
rg -n "applyArchetypeActiveAbilities" typescript/src --glob "*.ts"
rg -n "export function [a-zA-Z0-9_]+Modifiers\b" typescript/src/classes/archetypes --glob "*.ts"
rg -n "\bapplyModifiers\b" typescript/src --glob "*.ts"
rg -n "\buseCompiler\b|--legacy|--no-compiler|\bcli\.compiler\b" typescript/src --glob "*.ts"
```

---

## §3 Ordered Steps

### Step 1: Baseline Fixes & Golden Parity Snapshots

- **Contracts:** §0 baseline hygiene.
- **Files:** `typescript/src/generated/feats.generated.ts`, `typescript/src/generated/feats.lock.json`, `typescript/src/builds/build_loader.test.ts`, `typescript/src/builds/stock_character_parity.test.ts` (new).
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`
- **Model:** `inherit` (`inline`)

- [x] Run `npm.cmd run extract:feats` in `typescript/` to sync `feats.generated.ts` and `feats.lock.json` with `comprehensive_codex/Feats.tex` (`feats-lock` gate passes).
- [x] Remove unused `StrictCompileError` import at `typescript/src/builds/build_loader.test.ts:18` (`lint` gate passes).
- [x] Add `typescript/src/builds/stock_character_parity.test.ts` capturing current derived stats (`hit_points`, `armor_defense`, `brawn`, `fortitude`, `reflex`, `mental`, `accuracy`, `mundane_power`, `magical_power`, `speed`, `durability`, `maximum_stamina`) and sorted active ability names for all 11 stock classes at representative levels (`1, 5, 11, 20`) — serving as the golden parity oracle for Step 3.
- [x] Verify `stock_character_parity.test.ts` passes on current `HEAD` and `verify --gates eol,feats-lock,typecheck,lint` is green.

### Step 2: Replace `parseAttackEffect` & `parseArchetypeActiveAbility` Callers

- **Contracts:** §2.1.
- **Files:** `typescript/src/combat/ability_adapter.ts` (550L — targeted edits around L20, L363, L383), `typescript/src/scripts/debug_stock_combat.ts` (72L), `typescript/src/builds/creature_to_build_spec.ts` (268L — targeted edits around L6, L83), `typescript/src/combat/ability_adapter.test.ts`, `typescript/src/builds/creature_to_build_spec.test.ts`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/ability_adapter.ts src/scripts/debug_stock_combat.ts src/builds/creature_to_build_spec.ts src/combat/ability_adapter.test.ts src/builds/creature_to_build_spec.test.ts; npx.cmd vitest run src/combat/ability_adapter.test.ts src/builds/creature_to_build_spec.test.ts src/monsters/stock_monsters.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)

- [x] Replace `parseAttackEffect(cloned, creature)` in `src/combat/ability_adapter.ts` with compiler-backed parsing + minimal structured-monster extraction (preserve `\\briefly` / cooldown-in-`cost` and cooldown-in-`effect` parsing for synthetic abilities such as `cooldown_simulation.test.ts:21`, no general prose regex). Keep shallow cloning of `ability` and update the comment at `ability_adapter.test.ts:206`.
- [x] Update `src/scripts/debug_stock_combat.ts` to call `adaptActiveAbilityToActionSpec` (or `buildSnapshotForCreature`) instead of `parseAttackEffect`.
- [x] Update `src/builds/creature_to_build_spec.ts:83` to derive archetype active ability names via the compiler front-end (`extractArchetypeFeatureUnits` / compiled action names) instead of `parseArchetypeActiveAbility`.
- [x] Verify targeted tests pass plus CLI smoke: `npx.cmd tsx --tsconfig tsconfig.json src/scripts/debug_stock_combat.ts -c Fighter -l 11`.

### Step 3: Decouple All 11 `stock_characters/*.ts` from `*Modifiers()`

- **Contracts:** §2.4.
- **Files:** `typescript/src/character_sheet/stock_characters/*.ts` (11 files, `33` `*Modifiers(` calls), `typescript/src/builds/stock_character_grants.ts` (or equivalent pure helper), `typescript/src/builds/stock_character_parity.test.ts`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/character_sheet/stock_characters/*.ts src/builds/stock_character_grants.ts src/builds/stock_character_parity.test.ts; npx.cmd vitest run src/builds/stock_character_parity.test.ts src/builds/creature_to_build_spec.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)

- [x] Audit exact `addManeuver`/`addSpell` grants inside the `*Modifiers()` functions called by all 11 stock classes (`barbarian.ts:662–672`, `cleric.ts:448–450`, `druid.ts:671–673`, `fighter.ts:608–618`, `monk.ts:621–631`, `paladin.ts:436–438`, `ranger.ts:639–649`, `rogue.ts:527`, `sorcerer.ts:476–478`, `votive.ts:585–595,620–622`, `wizard.ts:624–626`).
- [x] Create the declarative helper (§2.4) that applies compiled archetype static passives and explicit maneuver/spell grants without calling `*Modifiers()` or `applyArchetypeActiveAbilities()`.
- [x] Migrate all 11 files in `src/character_sheet/stock_characters/` (`barbarians.ts`, `clerics.ts`, `druids.ts`, `fighters.ts`, `monks.ts`, `paladins.ts`, `rangers.ts`, `rogues.ts`, `sorcerers.ts`, `votives.ts`, `wizards.ts`) off `*Modifiers()`.
- [x] Run `stock_character_parity.test.ts` and resolve any genuine `.tex`-wins drift by updating the snapshot assertion with a 1-line rationale comment (matching existing `compiler_adapter.ts` style).

### Step 4: Remove `applyModifiers`, `useCompiler: false`, & `--legacy` Flags

- **Contracts:** §2.3, §2.5.
- **Files:** `typescript/src/builds/archetype_registry.ts`, `typescript/src/builds/build_loader.ts`, `typescript/src/builds/build_parity.ts`, `typescript/src/builds/compiler_adapter.ts` (doc comment only), `typescript/src/scripts/simulate_fight.ts`, `typescript/src/scripts/run_benchmark_combats.ts`, `typescript/src/scripts/balance_diagnostics.ts`, `typescript/src/scripts/explain_character.ts`, plus directly affected test files (`build_loader.test.ts`, `martial_parity.test.ts`, `caster_parity.test.ts`, `species_parity.test.ts`, `creature_to_build_spec.test.ts`, `outlier_builds.test.ts`, `materials_augments.test.ts`, `martial_sim_smoke.test.ts`, `simulate_fight.test.ts`, `balance_diagnostics.test.ts`, `profile_benchmark_combats.test.ts`, `explain_character.test.ts`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write <touched-files>; npm.cmd run typecheck; npx.cmd vitest run src/builds/build_loader.test.ts src/builds/martial_parity.test.ts src/builds/caster_parity.test.ts src/builds/species_parity.test.ts src/scripts/simulate_fight.test.ts src/scripts/balance_diagnostics.test.ts src/scripts/explain_character.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)

- [x] Remove `applyModifiers` from `ArchetypeRegistryEntry` and all 65 entries in `src/builds/archetype_registry.ts`.
- [x] Remove `useCompiler` option, legacy `!useCompiler` branch (`L328–333`), and `applyArchetypeActiveAbilities` call (`L338`) from `src/builds/build_loader.ts` (keep `actionMode` defaulting to `'fallback'`).
- [x] Remove `--legacy`, `--no-compiler` (`explain_character.ts:790,810`), and `useCompiler` parameters/branches from `simulate_fight.ts` (and `legacy` args in `simulate_fight.test.ts:62,76,89,101,113,122`), `run_benchmark_combats.ts`, `balance_diagnostics.ts`, and `explain_character.ts`.
- [x] Simplify `src/builds/build_parity.ts` (remove `useCompiler: false` dual arm; keep `diffSheetSnapshot` and `diffCreatures`) and update affected test files to drop `{ useCompiler: true/false }`.
- [x] Note: if `martial_parity.test.ts`, `caster_parity.test.ts`, or `species_parity.test.ts` exist solely to diff compiled vs. `*Modifiers()`, convert them to assert compiled snapshot invariants / remove their legacy arm cleanly (never leave dead calls).

### Step 5: Delete Legacy Parsers, `applyArchetypeActiveAbilities`, & 65 `*Modifiers()`

- **Contracts:** §2.2, §2.6.
- **Files:** Delete `src/combat/parse_attack_effect.ts`, `src/combat/parse_attack_effect.test.ts`, `src/combat/parse_cooldown_repro.test.ts`, `src/combat/parse_archetype_active_ability.ts`, `src/combat/parse_archetype_active_ability.test.ts`. Edit `src/classes/archetypes/apply_archetypes.ts` and the `11` class files in `src/classes/archetypes/*.ts` (plus any species archetype files containing `*Modifiers`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/classes/archetypes/*.ts; npm.cmd run typecheck; npx.cmd vitest run src/classes/archetypes/apply_archetypes.test.ts src/combat/ability_adapter.test.ts`
- **Model:** `Gemini Helium (Medium)` (`plan-worker`)

- [x] Delete the 5 legacy parser / test files listed above. (Re-home cooldown-in-`cost` cases from `parse_cooldown_repro.test.ts:14,32` into `ability_adapter.test.ts` or `cooldown_simulation.test.ts` — `cooldown_simulation.test.ts:21` currently only covers synthetic cooldown-in-`effect`.)
- [x] Remove `applyArchetypeActiveAbilities` and its `parseArchetypeActiveAbility` import from `src/classes/archetypes/apply_archetypes.ts` (keep `getArchetypeRanks`).
- [x] Remove all `55` `applyArchetypeActiveAbilities` calls + imports and all `65` `export function *Modifiers(...)` functions (and now-unused `Creature` / `applyArchetypeActiveAbilities` imports) across `src/classes/archetypes/*.ts`.

### Step 6: Negative `rg` Gates, Final Audit, Docs Sync & Full `verify`

- **Contracts:** §2.6, §1 acceptance criteria.
- **Files:** `.agent/planning/rules_compiler_retirement_reference.md`, `.agent/planning/rules_compiler_plan.md`, `.agent/planning/combat_simulator_roadmap.md`.
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify`
- **Model:** `inherit` (`inline`)

- [x] Run all 6 negative `rg` gates from §2.6 and confirm **0 matches** on every command.
- [x] Run `npm.cmd run audit:rules -- --coverage` in `typescript/` and record final 6-corpus counts (confirming `>= 2016/2046`, `0` escape hatches, `0` regressions).
- [x] Run full `npm.cmd run verify` in `typescript/` and confirm all default gates pass cleanly.
- [x] Mark `rules_compiler_retirement_reference.md` `Status: Completed (<commit>)`, sync `rules_compiler_plan.md` Stage `5h-b` and `combat_simulator_roadmap.md` Phase 5 status to Done, and use `npm.cmd run plan:check` to check off completed steps.

---

## §4 Retrospective

### What Went Well

- **Golden snapshot before delete paid off immediately:** Capturing `stock_character_parity.test.ts` (44 tests across all 11 classes at levels `1, 5, 11, 20`) before touching any `*Modifiers()` function turned Step 3's 29 diffs into a clean, line-by-line audit against the existing `.tex`-wins drift allowlists (`martial_parity_drift.ts` / `caster_parity_drift.ts`) with zero unexplained regressions.
- **Parallel worker execution for disjoint steps:** Running Step 2 (`ability_adapter.ts`, `debug_stock_combat.ts`, `creature_to_build_spec.ts`) and Step 3 (`stock_characters/*.ts` + `stock_character_grants.ts`) in parallel compressed the critical path and isolated context cleanly.
- **Clean negative `rg` gates & full `verify`:** All 6 negative `rg` checks hit `0` matches across runtime and test files, `audit:rules -- --coverage` held steady at `2016/2046` (`98.5%`, `0` escape hatches), and full `npm.cmd run verify` passed (`432/432` suites, `1,497/1,497` tests, `0` lint/typecheck/prettier/LaTeX errors).
- **Real bugs surfaced and fixed cleanly:** Retiring `applyArchetypeActiveAbilities()` immediately caught two latent dependencies on legacy behavior: unbound compiled strikes (`Aggravated Violence` in `loonette_features.test.ts`) lacking primary-weapon hydration in `mergeCompiledActions`, and `combat_scenario.test.ts` relying on legacy permanent Rage `+2 accuracy_with_strikes`.

### What Went Poorly

- **Temporary cross-step coupling (`parseArchetypeActiveAbility`):** Because Step 3 ran in parallel with Step 2, `stock_character_grants.ts` initially imported the soon-to-be-deleted `parseArchetypeActiveAbility`, requiring Step 4 to replace it with the compiler's `extractEmbeddedAbilities` helper before Step 5 could delete the file.
- **Unlisted caller & synthetic fallback gaps:** `ability_adapter.ts` still needed an explicit `isStrike` gate in `extractStructuredFallback` for synthetic test abilities like `Crushing Blow`, and `creature_to_build_spec.ts` could not reuse `extractArchetypeFeatureUnits` directly because that helper strips `{}` braces and drops text preceding `\rank{...}`.
- **Full-suite surprises caught only at Step 6:**
  - `loonette_features.test.ts` and `combat_scenario.test.ts` were not in the Steps 2–4 targeted worker gates, so both failures surfaced only during Step 6's full `verify`.
  - Removing `resolveCreature` in `simulate_fight.ts` also accidentally dropped `Creature` and `cloneMonster` imports still used on line 110, requiring an extra `verify` cycle.
- **Windows PowerShell 5.1 friction:** `>` redirection wrote UTF-16LE in scratch JSON output, and an accidental `npx.cmd tsx -e` invocation hung until killed (avoided cleanly once written as a `.ts` scratch file).

### Opportunities for Future Work

- **Close the remaining compiler tail:** Tackle the `25` `feat_feature` `UNPARSED_CLAUSE` embedded standard-action abilities (`312/337` combat-relevant complete) and the `5` `cantrip` `gap` items (`6/11` complete) to push total coverage toward 100% and retire `actionMode: 'fallback'`.
- **Phase `6b` balance audit:** Re-run the full seeded combat matrix and refresh `damage_balance_audit.md` now that all 11 stock classes and player builds run unconditionally on `.tex`-wins compiled stats (e.g., removing legacy permanent Rage `+2`, heavy-armor `Armor Expertise` speed penalty, and `Mage Armor` +2 durability bug).
- **Tighten `extractArchetypeFeatureUnits` for embedded ability names:** Preserve raw `{name}` metadata (and pre-`\rank{...}` blocks) in the compiler front-end so `creature_to_build_spec.ts` does not need a direct regex scan on `rankAbility.description`.
- **Explicit weapon binding for compiled strikes:** Instead of falling back to `primaryStrike` (`weaponIndex === 0`) inside `mergeCompiledActions`, consider resolving explicit weapon choice/slot binding during build compilation so dual-wield or ranged/secondary-weapon builds handle archetype strikes accurately.
- **Include key integration tests in Step 4 gates:** In future refactors touching `build_loader.ts` or `compiler_adapter.ts`, include `loonette_features.test.ts` and `combat_scenario.test.ts` in the worker gate to catch snapshot-wiring regressions before the final full `verify`.
