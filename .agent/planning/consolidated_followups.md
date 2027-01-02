# Consolidated Follow-Ups (Post-Compiler & Post-Refactor Cleanup)

> Reference ledger (permanently retained): [consolidated_followups_reference.md](file:///C:/Users/vadsk/.gemini/antigravity/worktrees/Rise/update_analysis_plans/.agent/planning/consolidated_followups_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `f48d03a76` (`add analysis script improvement plan`; clean working tree).
- **Worktree verification note:** `typescript/node_modules` is absent in this worktree (`Test-Path typescript\node_modules` → `False`); baseline `npm.cmd run verify` was **not** runnable here. Before executing Step 1, run `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`) in a checkout with installed dependencies and stop-and-flag any pre-existing failures.
- **Worker context & token-hygiene rules:**
  - Omit `consolidated_followups_reference.md` from execution worker prompts (Phase 5 reviewers or debugging a contract/spike only).
  - Inline exact helper signatures, target line ranges, and 1–2 line invariant comments into `plan-worker` briefs; ban re-reading the full plan, `MODULE_MAP.md`, or shared skills unless a needed symbol is missing.
  - Prefix every `vitest`, `prettier`, and `tsx` Worker Gate with `Set-Location typescript;` and run `npx.cmd prettier --write <touched-files>` before targeted tests.
  - Finish all edits in a step before running independent read-only gates; use `npm.cmd run plan:check` to flip checkboxes instead of echoing multi-line checklists.
  - **Stop-and-flag:** Stop and report if `HEAD`, a `§2` contract, or a pre-tested baseline diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement consolidated_followups.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent`:** Coordinator dispatches each step via `invoke_subagent` (`TypeName: "plan-worker"`, fallback `self` only if unavailable), passing only its checklist, listed `§2` contract section(s), and Worker Gate. Wait for completion, run the Wave Gate, then advance. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted `benchmark` + `cell_worker` tests + `prettier` |
| 2 | Step 2 | `subagent` | Wave 1 | — | `Gemini Helium (Medium)` | targeted compiler/spell/cooldown/`audit_rules` tests + `prettier` |
| 3 | Step 3 | `subagent` | Wave 2 | — | `Gemini Helium (Medium)` | targeted `compose` + `combat_turn` tests + `lint` + `prettier` |
| 4 | Step 4 | `subagent` | Wave 3 | — | `Gemini Helium (Medium)` | targeted `explain_monster` + `aberrations` tests + CLI smoke + `prettier` |
| 5 | Step 5 | `inline` | Wave 4 (recommended after `analysis_script_improvements.md` & `monster_explicit_augments.md`) | — | `inherit` | Phase `6b` matrix + `audit:rules -- --coverage` + report refresh |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Execute the remaining concrete, bounded Rise codebase follow-ups surfaced by the 12 completed plans removed from `.agent/planning/`, closing diagnostic gaps, minor compiler/clause omissions, `functionsLike` composition parity, script purity, parallel test isolation, and Phase `6b` balance auditing.

**Measurable Acceptance Criteria:**
1. `BenchmarkReport` and `buildMarkdownSummary` report `loadFailureCount` in the header when component loads fail and render a per-cell `warningCount` column when any cell has `warningCount > 0`; `rehydrateDicePools` is exported from `cell_worker.ts` and covered by `cell_worker.test.ts`.
2. All 5 sphere spells (`cryomancy.ts:489`, `electromancy.ts:429`, `pyromancy.ts:429`, `pyromancy.ts:467`, `toxicology.ts:438`) use `cost: BRIEF_COOLDOWN` instead of embedding `"You \\briefly can't use this ability again."` in `effect`; flat-damage clauses compile without `'100d1 damage.'` workarounds; `typescript/src/scripts/audit_rules.test.ts` exists and passes.
3. `selectCompiledAbilities` in `compose.ts` passes a cached `AbilityIndex` into `extractAbilityUnit`; `combat_turn.test.ts` covers `setsQuarry` end-to-end; `src/combat/action_ir_translator.ts` is enforced inside `PURE_COMBAT_MODULES` in `typescript/eslint.config.mjs`.
4. `explain_monster.ts` exports pure `string[]`-returning formatting helpers (no `console.log` inside helpers); `aberrations.test.ts` passes reliably alongside parallel suites without duplicate `'Aboleth'` sheet errors.
5. Phase `6b` seeded balance matrix (`--levels 2,5,8,11,14,17,20 --seed 42`) and `audit:rules -- --coverage` run cleanly, refreshing `Rise/.agent/reports/damage_balance_audit.md` and investigating the 4 previously flagged AI/loadout anomalies.

**Non-Goals (tracked elsewhere or deferred in `consolidated_followups_reference.md`):**
- Items already owned by active draft plans: `resolveFeatSubChoice` dedup & `--feats all` (`analysis_script_improvements.md`), and `defaultScaling` replacement (`monster_explicit_augments.md`).
- Large redesigns/backlog epics: curated sphere/style ability triples, material & item-augment component slots, magic items & consumables compilation, full IR-to-LaTeX regeneration, `14` deferred embedded feat abilities, `5` unmodeled cantrips, `59` monster compiler fallbacks, `LoadedBuild.snapshot` → `combatant` rename (151 matches), stock-caster placeholder spell replacement, `extract_weapons.ts` `LowercaseStandardWeaponName` generation, `areaRank` secondary audits, and `bin/rcompile --check`.
- Planning-skill or workflow-meta improvements (out of scope for Rise codebase plan).

**Why:** Consolidating only verified, open, bounded items avoids repeating already-fixed work (`getRelevantPower`, `ActionVariantChoiceIR.addTag`, `armor.test.ts`, `Frostweb Spider`, `component_solo` tests, `weapons.lock.json`, `Greater Fabricate Trinket`/`Mighty Distant Hand`, `Creature.addWeapon` 21-slot expansion, `audit_monster_abilities.ts` rewrite) while clearing real technical debt before Phase `6b`.

**Risks / Reversibility:**
- Low risk; Steps 1–4 are additive or narrowly scoped cleanups with direct unit tests.
- Moving `BRIEF_COOLDOWN` into `cost:` in Step 2 changes 5 spell definitions and should be checked with `validate_spells` and `corpus.test.ts`.
- Adding `action_ir_translator.ts` to `PURE_COMBAT_MODULES` may reveal a transitive impure import; stop-and-flag rather than suppressing ESLint.

---

## §2 Concrete Contracts

### §2.1 Benchmark Load Failure & Warning Diagnostics (`typescript/src/combat/benchmark/`)
- `BenchmarkReport` (`types.ts`): add `readonly loadFailureCount?: number;` (count of component-load failures pushed at `encounters.ts:480-481`).
- `buildMarkdownSummary` (`report.ts:116-132`):
  - Append `` ` | Load failures: \`${report.loadFailureCount}\`` `` to the summary bullet at line `132` when `(report.loadFailureCount ?? 0) > 0`.
  - Include a `Warnings` column in the summary Markdown table when any cell in `report.cells` has `(cell.warningCount ?? 0) > 0`.
- `cell_worker.ts:16`: export `rehydrateDicePools<T>(value: T): T` (signature unchanged).

### §2.2 Brief Cooldown Normalization & Flat Damage Clause
- Replace inline `"You \\briefly can't use this ability again."` inside `effect` with `cost: BRIEF_COOLDOWN` (importing from `@src/abilities/constants`) on the 5 sphere spells at:
  - `typescript/src/abilities/mystic_spheres/cryomancy.ts:489`
  - `typescript/src/abilities/mystic_spheres/electromancy.ts:429`
  - `typescript/src/abilities/mystic_spheres/pyromancy.ts:429`
  - `typescript/src/abilities/mystic_spheres/pyromancy.ts:467`
  - `typescript/src/abilities/mystic_spheres/toxicology.ts:438`
- Compiler flat-damage clause (`typescript/src/compiler/parser/patterns/spell_attacks_debuffs.ts`, alongside `spell_standalone_damage_dice` at line `91`): add flat-damage `damage_formula` patterns matching `'{n:int} damage'`, `'deal {n:int} damage'`, and `'the target takes {n:int} damage'` (setting `flat` on `formula` rather than a synthetic `1d1` die; verify `DamageFormula` type before editing), and switch `cooldown_simulation.test.ts:25` from `'100d1 damage.'` to `'100 damage.'`.

### §2.3 `compose.ts` `AbilityIndex` & `PURE_COMBAT_MODULES`
- `compose.ts:146`: construct/cache one `AbilityIndex` via `buildAbilityIndex` and pass it as the 3rd arg to `extractAbilityUnit(kind, ability, index)`.
- `typescript/eslint.config.mjs:16-27`: append `'src/combat/action_ir_translator.ts'` to `PURE_COMBAT_MODULES`.

### §2.4 Pure `explain_monster.ts` Formatters
- Refactor `explainMonsterAttacks(monster: Creature): string[]` (keep `export const explainCreatureAttacks = explainMonsterAttacks;` alias), `explainAbilityDamage`, and `explainMonster(monster: Creature): string[]` to return `string[]` lines with zero internal `console.log` calls.
- `main(monsterNameInput: string)` (already guarded by `if (require.main === module)` at line `420`) prints `explainMonster(monster).join('\n')`.

---

## §3 Steps

### Step 1: Benchmark Header Diagnostics, `warningCount` Column & `cell_worker` Tests
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/combat/benchmark/types.ts`
  - `typescript/src/combat/benchmark/encounters.ts`
  - `typescript/src/combat/benchmark/report.ts`
  - `typescript/src/combat/benchmark/runner.ts`
  - `typescript/src/combat/benchmark/cell_worker.ts`
  - `typescript/src/combat/benchmark/cell_worker.test.ts` [new]
  - `typescript/src/combat/benchmark/benchmark.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/benchmark/types.ts src/combat/benchmark/encounters.ts src/combat/benchmark/report.ts src/combat/benchmark/runner.ts src/combat/benchmark/cell_worker.ts src/combat/benchmark/cell_worker.test.ts src/combat/benchmark/benchmark.test.ts; npx.cmd vitest run src/combat/benchmark/benchmark.test.ts src/combat/benchmark/cell_worker.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [ ] Count component load failures where `encounters.ts:480-481` pushes `Failed to load component build ...` and propagate `loadFailureCount` through `runner.ts` into `BenchmarkReport`.
- [ ] In `report.ts:116-132`, render `Load failures: <n>` in the header when `loadFailureCount > 0` and add a `Warnings` table column when any cell has `warningCount > 0`.
- [ ] Export `rehydrateDicePools` from `cell_worker.ts:16` (1-line invariant comment noting `worker_threads` structured-clone strips `DicePool` prototypes).
- [ ] Add `cell_worker.test.ts` verifying nested arrays, plain objects, and `DicePool` instances rehydrate with working methods while primitives/nulls pass through unchanged.
- [ ] Extend `benchmark.test.ts` asserting `Load failures` header rendering and conditional `Warnings` column (keeping existing `component_solo` tests at line `811` passing).
- [ ] Run Worker Gate.

---

### Step 2: Compiler Clause Gaps & `audit_rules.test.ts`
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/abilities/mystic_spheres/cryomancy.ts`
  - `typescript/src/abilities/mystic_spheres/electromancy.ts`
  - `typescript/src/abilities/mystic_spheres/pyromancy.ts`
  - `typescript/src/abilities/mystic_spheres/toxicology.ts`
  - `typescript/src/compiler/parser/patterns/` (targeted flat-damage pattern module)
  - `typescript/src/combat/cooldown_simulation.test.ts`
  - `typescript/src/scripts/audit_rules.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/abilities/mystic_spheres/cryomancy.ts src/abilities/mystic_spheres/electromancy.ts src/abilities/mystic_spheres/pyromancy.ts src/abilities/mystic_spheres/toxicology.ts src/combat/cooldown_simulation.test.ts src/scripts/audit_rules.test.ts; npx.cmd vitest run src/compiler/corpus.test.ts src/combat/cooldown_simulation.test.ts src/scripts/audit_rules.test.ts; npm.cmd run validate_spells -- --all`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

- [ ] Move `"You \\briefly can't use this ability again."` out of `effect` into `cost: BRIEF_COOLDOWN` in all 5 spell locations listed in `§2.2` (confirming `COST_BRIEF_COOLDOWN_RE` emits `brief_cooldown`).
- [ ] Inspect existing damage-pattern AST nodes in `src/compiler/parser/patterns/` and add flat-damage clause support for `'N damage.'`, `'Deal N damage.'`, and `'The target takes N damage.'` with unit coverage.
- [ ] Update `cooldown_simulation.test.ts:25` from `'100d1 damage.'` to `'100 damage.'` (or `'Deal 100 damage.'`) and confirm the simulation assertion stays green.
- [ ] Create `typescript/src/scripts/audit_rules.test.ts` testing exported helpers `parseAuditCliArgs`, `filterUnits`, `formatCompactAuditSummary`, and `formatAuditReport` (deterministic totals and `--terms` / `--coverage` behavior).
- [ ] Run Worker Gate (plus `npx.cmd prettier --write` on whichever pattern file was touched).

---

### Step 3: `compose.ts` `AbilityIndex`, Quarry Integration Test & Translator Purity
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/builds/components/compose.ts`
  - `typescript/src/builds/components/compose.test.ts`
  - `typescript/src/combat/combat_turn.test.ts`
  - `typescript/eslint.config.mjs`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/components/compose.ts src/builds/components/compose.test.ts src/combat/combat_turn.test.ts; npx.cmd vitest run src/builds/components/compose.test.ts src/combat/combat_turn.test.ts; npm.cmd run verify -- --gates lint,typecheck`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

- [ ] In `compose.ts:146`, pass a cached `AbilityIndex` (built once per module/call via `buildAbilityIndex`) into `extractAbilityUnit(kind, ability, index)`.
- [ ] Add a test in `compose.test.ts` verifying a `functionsLike` ability resolves identically via `selectCompiledAbilities` and `build_loader.ts`.
- [ ] Add an integration test in `combat_turn.test.ts` covering `setsQuarry: 1 | 2` (`combat_turn.ts:791-795`): sets `attackerState.quarry`, grants accuracy bonus on subsequent attacks against the marked target, and does not apply against unmarked targets.
- [ ] Add `'src/combat/action_ir_translator.ts'` to `PURE_COMBAT_MODULES` in `typescript/eslint.config.mjs:16-27` (stop-and-flag if lint reports an impure transitive import).
- [ ] Run Worker Gate.

---

### Step 4: Pure `explain_monster.ts` Formatters & Parallel Sheet Isolation
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/scripts/explain_monster.ts`
  - `typescript/src/scripts/explain_monster.test.ts`
  - `typescript/src/monsters/individual_monsters/aberrations.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/explain_monster.ts src/scripts/explain_monster.test.ts src/monsters/individual_monsters/aberrations.test.ts; npx.cmd vitest run src/scripts/explain_monster.test.ts src/monsters/individual_monsters/aberrations.test.ts; npm.cmd run explain_monster -- "Aboleth"`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

- [ ] Refactor `explainMonsterAttacks`, `explainAbilityDamage`, and `explainMonster` in `explain_monster.ts` to return `string[]` without calling `console.log` inside helper functions; print in `main()`.
- [ ] Update `explain_monster.test.ts` to assert directly on the returned `string[]` output (remove any `console.log` spies if present).
- [ ] Isolate `aberrations.test.ts` from shared global character-sheet state (e.g., `clearAllCharacterSheets()` in `beforeEach`/`beforeAll` or non-colliding `Grimoire` setup — inspect `grimoire.addAllMonsters()` before editing).
- [ ] Run negative `rg` gate: verify `rg -n "console\.log" typescript/src/scripts/explain_monster.ts` matches only inside `main()` (lines >= 384).
- [ ] Run Worker Gate (including CLI smoke check).

---

### Step 5: Phase `6b` Full Balance Matrix & Investigation Report
- **Contracts:** None
- **Files:**
  - `Rise/.agent/reports/damage_balance_audit.md` (refresh)
  - `.agent/planning/combat_simulator_roadmap.md` (mark Phase `6b` complete when done)
- **Worker Gate:** `Set-Location typescript; npm.cmd run build; npm.cmd run audit:rules -- --coverage; npm.cmd run benchmark_combats -- --build-groups stock,custom,outliers --levels 2,5,8,11,14,17,20 --seed 42 --iterations 200 --out-json ../.agent/reports/balance_matrix_6b.json --out-md ../.agent/reports/balance_matrix_6b.md`
- **Wave / Final Gate:** Coordinator final gate: `Set-Location typescript; npm.cmd run verify`
- **Model:** `inherit`

- [ ] Verify whether `analysis_script_improvements.md` and `monster_explicit_augments.md` should land first; run Phase `6b` matrix on the chosen baseline.
- [ ] Refresh `Rise/.agent/reports/damage_balance_audit.md` with updated coverage totals and multi-level balance matrix across all 11 stock classes, imported builds, and outliers.
- [ ] Investigate and document root causes for the 4 previously observed anomalies:
  - `Monk 11`: `0%` maneuver usage in `evil_twins`/`solo_elite`.
  - `Ranger 11`: `Smallswords` `100%` usage instead of curated maneuvers.
  - `Cleric 11` / `Druid 11` / `Sorcerer 11` / `Votive 11`: `Default attack` `94%–100%` vs `solo_elite`.
  - Wizard `Brute Force`: `Ground Stomp` `96%–100%` usage vs Fighter's `Adaptive Blow`.
- [ ] Update `consolidated_followups_reference.md` `Status:` to `Completed (<commit>)`, mark Phase `6b` Done in `combat_simulator_roadmap.md`, and run `npm.cmd run plan:check -- --all .agent/planning/consolidated_followups.md`.
