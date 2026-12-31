# Expand Stock Combat Benchmark to All 11 Classes

> Companion evidence & design rationale ledger: [stock_builds_all_classes_reference.md](stock_builds_all_classes_reference.md) (do **not** attach to execution worker prompts unless debugging a contract).

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `255ceb546` (`git status --short` pre-existing untracked files: `.agent/planning/spell_coverage_part1.md`, `.agent/planning/spell_coverage_part1_reference.md`, `.agent/planning/spell_coverage_roadmap.md`).
- **Baseline gates (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` passed cleanly (`eol`: 576 LF files, `feats-lock`: 89 feats / 428 features, `typecheck`: 0 errors, `lint`: 0 errors, 0 warnings).
- **Baseline benchmark smoke run (`typescript/`):** `npm.cmd run benchmark_combats -- --build-groups stock --iterations 5 --seed 42` produced `15` cells (5 classes × 3 encounters) in `0.42s` with `0` flagged outliers.
- **Session protocol:**
  - Prefix every `vitest`, `prettier`, `tsx`, or `npm.cmd` gate with `Set-Location typescript;`.
  - Run `npx.cmd prettier --write <touched-ts-files>` before targeted tests in every step.
  - Use `npm.cmd run plan:check -- --section "<heading>" ../.agent/planning/stock_builds_all_classes.md` (when CWD is `typescript/`) to toggle checkboxes deterministically instead of echoing checklists.
  - Do not touch `typescript/src/character_sheet/creature.ts`, `sheet_worker.ts`, or `classes/archetypes/*.ts` (legacy manual `*Modifiers()` drift is out of scope — see §1).
  - Do not attach `stock_builds_all_classes_reference.md` to worker prompts; inline only the step checklist, relevant `§2` contract, and Worker Gate.
  - **Stop-and-flag:** Stop and report if `HEAD`, a `§2` contract, a curated ability name, or a baseline test expectation diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/stock_builds_all_classes.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.

| Wave | Step(s) | Mode     | Depends On | Disjoint? | Model     | Gate                                                                                                                            |
| ---- | ------- | -------- | ---------- | --------- | --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Step 1  | `inline` | —          | —         | `inherit` | prettier + `vitest run src/scripts/create_stock_character.test.ts` + CLI smoke                                                  |
| 2    | Step 2  | `inline` | Wave 1     | —         | `inherit` | `create_stock_character.ts --write-all` + `verify -- --gates eol` + JSON parse/load smoke                                       |
| 3    | Step 3  | `inline` | Wave 2     | —         | `inherit` | prettier + targeted vitest (5 test files)                                                                                       |
| 4    | Step 4  | `inline` | Wave 3     | —         | `inherit` | full `npm.cmd run verify` + `benchmark_combats -- --build-groups stock --iterations 10 --seed 42` + sync reference & checkboxes |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Expand `npm.cmd run benchmark_combats -- --build-groups stock` from **5** classes (`barbarian`, `cleric`, `fighter`, `rogue`, `wizard`) to **all 11 standard character classes** (adding `druid`, `monk`, `paladin`, `ranger`, `sorcerer`, `votive`) at level `11`, producing **33 cells** (`11 × 3` default encounters: `evil_twins`, `std_monsters`, `solo_elite`) with:

- **0 parse errors**, **0 load errors**, **0 `PARITY_MISMATCH` warnings**, **0 fallback actions**, and **0 dropped actions** across all 11 builds.
- Uniform 2-space-indented LF JSON formatting with **no `sheetSnapshot`** across all 11 files in `typescript/data/builds/stock/`.
- A deterministic generator script (`create_stock_character.ts`) and unit/coverage tests preventing future stock-class drift.
- Expanded `STARTER_BUILD_PATHS` in `corpus.test.ts` and `feat_passive_lower.test.ts` from `8` → `15` builds (all 11 stock builds + the 4 existing starter outliers).

### Non-Goals

- No uncommon species classes (`automaton`, `dragon`, etc.) or `hybrid` in `data/builds/stock/`.
- No multi-level stock JSON files (keep level `11` to match `outliers/` and existing `*_11.json` naming).
- No edits to legacy manual `*Modifiers()` in `typescript/src/classes/archetypes/*.ts` or `stock_characters/*.ts` (retiring manual modifiers belongs to Phase `5h`).
- No changes to combat AI scoring (`action_ai.ts`), `balance_diagnostics.ts`, or `run_benchmark_combats.ts` runtime logic (`readBuildGroup('stock')` already discovers all `*.json` files dynamically).
- No edits to `typescript/data/builds/custom/` or `typescript/data/builds/outliers/`.

### Why This Design?

- Reusing `STOCK_CLASS_ARCHETYPES` (`creature_to_build_spec.ts:20-39`) keeps a single source of truth for the 11 standard classes.
- Stripping stale `sheetSnapshot` objects eliminates `14` pre-existing `PARITY_MISMATCH` warnings on the 4 older files and prevents adding `10` more on the new classes while letting the compiler pipeline remain authoritative (matching `barbarian_11.json`).
- Curating rank `1–3` maneuvers/spells matches the existing 5 stock builds so every class exercises real class abilities instead of basic strikes or unequipped defaults.
- **Risk / reversibility:** Purely additive/formatting changes to data JSONs, one standalone generator script, and test expectations; fully reversible via `git checkout`. Note that `stock/fighter_11.json` and the other 4 existing files retain identical attributes, scaling, archetypes, equipment, and abilities (only formatting and `sheetSnapshot` removal change).

---

## §2 Concrete Contracts

### §2.1 Curated Stock Class Roster (`11` Standard Classes, Level `11`)

Single key source: `Object.keys(STOCK_CLASS_ARCHETYPES)` sorted alphabetically (`typescript/src/builds/creature_to_build_spec.ts:20-39`).

| File (`typescript/data/builds/stock/`) | Class       | Status                           | Archetypes (`rank1=4, rank2=4, rank3=3`)                        | `equipment.weapons` / `bodyArmor` / `shield` / `weaponMults`                | `abilities.maneuvers`                                                   | `abilities.spells`                                                     |
| -------------------------------------- | ----------- | -------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `barbarian_11.json`                    | `barbarian` | normalize (pretty-print)         | `PrimalWarrior`, `BattleforgedResilience`, `OutlandSavage`      | `["greataxe"]` / `"scale"` / — / `["greataxe"]`                             | `["Ground Slam", "Steady Slam", "Desperate Smash"]`                     | `[]`                                                                   |
| `cleric_11.json`                       | `cleric`    | normalize (drop `sheetSnapshot`) | `ClericDivineMagic`, `DivineSpellMastery`, `DomainInfluence`    | `["battleaxe"]` / `"scale"` / `"standard shield"` / `["battleaxe"]`         | `[]`                                                                    | `["Armor Bolt Rank 4", "Fortitude Bolt Rank 4", "Reflex Cone Rank 4"]` |
| `druid_11.json`                        | `druid`     | **new**                          | `NatureMagic`, `NatureSpellMastery`, `Elementalist`             | `["sickle"]` / `"buff leather"` / `"standard shield"` / `["sickle"]`        | `[]`                                                                    | `["Armor Bolt Rank 4", "Fortitude Bolt Rank 4", "Reflex Cone Rank 4"]` |
| `fighter_11.json`                      | `fighter`   | normalize (drop `sheetSnapshot`) | `MartialMastery`, `EquipmentTraining`, `CombatDiscipline`       | `["broadsword"]` / `"breastplate"` / `"standard shield"` / `["broadsword"]` | `["Steady Slam", "Heartpiercer", "Desperate Pierce", "Pure Precision"]` | `[]`                                                                   |
| `monk_11.json`                         | `monk`      | **new**                          | `EsotericWarrior`, `Ki`, `Airdancer`                            | `[]` / `"ki barrier"` / — / `["fists"]`                                     | `["Desperate Double Flurry", "Whirlwind", "Pure Precision"]`            | `[]`                                                                   |
| `paladin_11.json`                      | `paladin`   | **new**                          | `PaladinDivineMagic`, `StalwartGuardian`, `DevotedParagon`      | `["greatsword"]` / `"breastplate"` / — / `["greatsword"]`                   | `["Steady Slam", "Revitalizing Blow", "Cleansing Blow"]`                | `["Armor Bolt Rank 4", "Fortitude Bolt Rank 4", "Reflex Cone Rank 4"]` |
| `ranger_11.json`                       | `ranger`    | **new**                          | `WildernessWarrior`, `Huntmaster`, `BoundaryWarden`             | `["smallswords"]` / `"scale"` / — / `["smallswords"]`                       | `["Two-Weapon Rend", "Bloodletter", "Whirlwind"]`                       | `[]`                                                                   |
| `rogue_11.json`                        | `rogue`     | normalize (drop `sheetSnapshot`) | `CombatTrickster`, `Assassin`, `JackOfAllTrades`                | `["smallswords"]` / `"buff leather"` / — / `["smallswords"]`                | `["Crush the Fallen", "Eye Poke", "Fake Out"]`                          | `[]`                                                                   |
| `sorcerer_11.json`                     | `sorcerer`  | **new**                          | `SorcererArcaneMagic`, `ArcaneSpellIntuition`, `InnateArcanist` | `[]` / `"mage armor"` / — / —                                               | `[]`                                                                    | `["Armor Bolt Rank 4", "Fortitude Bolt Rank 4", "Reflex Cone Rank 4"]` |
| `votive_11.json`                       | `votive`    | **new**                          | `PactMagic`, `PactSpellMastery`, `CovenantKeeper`               | `["broadsword"]` / `"scale"` / `"standard shield"` / `["broadsword"]`       | `[]`                                                                    | `["Armor Bolt Rank 4", "Fortitude Bolt Rank 4", "Reflex Cone Rank 4"]` |
| `wizard_11.json`                       | `wizard`    | normalize (drop `sheetSnapshot`) | `WizardArcaneMagic`, `ArcaneScholar`, `SchoolSpecialist`        | `[]` / `"mage armor"` / — / —                                               | `[]`                                                                    | `["Armor Bolt Rank 4", "Fortitude Bolt Rank 4", "Reflex Cone Rank 4"]` |

_(Note on `rogue_11` / `ranger_11`: keep literal `"smallswords"` matching `stock_characters/rogues.ts`, `stock_characters/rangers.ts`, and existing `rogue_11.json`. Note on `paladin_11`: `PaladinDivineMagic(4)` grants the 3 divine spells in `classes/archetypes/paladin.ts`, so keeping both those 3 spells and 3 martial maneuvers preserves faithful hybrid class representation.)_

### §2.2 Generator Script API (`typescript/src/scripts/create_stock_character.ts`)

```ts
export interface StockAbilityLoadout {
  readonly maneuvers: readonly string[];
  readonly spells: readonly string[];
}

export const DEFAULT_STOCK_LEVEL = 11;

export const STOCK_CLASS_CURATED_ABILITIES: Readonly<
  Record<string, StockAbilityLoadout>
>;

export function buildStockSpecForClass(
  stock: StockCharacters,
  baseClass: string,
  level?: number, // defaults to DEFAULT_STOCK_LEVEL (11)
): NormalizedBuildDraft;

export function formatStockBuildJson(spec: NormalizedBuildDraft): string;
// Returns `${JSON.stringify(spec, null, 2)}\n` (LF, 2-space indent, trailing newline).
```

- **Invariants:**
  - `buildStockSpecForClass` validates `baseClass in STOCK_CLASS_ARCHETYPES` (throws descriptive error otherwise).
  - Looks up `${format.titleCase(baseClass)} ${level}` via `stockCharacterToBuildSpec(stock, name, { includeSheetSnapshot: false, source: 'stock' })`.
  - Applies `STOCK_CLASS_CURATED_ABILITIES[baseClass]` as fresh copied arrays (`maneuvers: [...loadout.maneuvers]`, `spells: [...loadout.spells]`) and omits `unmappedRaw` and `sheetSnapshot`.
  - Keeps `baseAttributes`, `attributeScaling`, `identity`, `archetypes`, and `equipment` directly from `stockCharacterToBuildSpec` so generated files stay synced with `stock_characters/*.ts` (never hand-diverged).
  - CLI (`if (require.main === module)`) supports:
    - `--class <name>` (writes JSON to stdout via `formatStockBuildJson`)
    - `--level <n>` (defaults to `11`)
    - `--write-all` (writes all 11 `<baseClass>_<level>.json` files into `DEFAULT_BUILDS_DIR/stock/`)
    - Omitting `--class` and `--write-all` prints an error and exits non-zero.

### §2.3 Test Roster Constants

- `typescript/src/compiler/corpus.test.ts` and `typescript/src/compiler/lower/feat_passive_lower.test.ts` both expand `STARTER_BUILD_PATHS` from `8` → `15` entries (sorted order):
  - `outliers/buff_stacking_caster.json`
  - `outliers/crit_explosion_striker.json`
  - `outliers/dual_strike_stacker.json`
  - `outliers/stamina_burst.json`
  - `stock/barbarian_11.json` _(added)_
  - `stock/cleric_11.json`
  - `stock/druid_11.json` _(added)_
  - `stock/fighter_11.json`
  - `stock/monk_11.json` _(added)_
  - `stock/paladin_11.json` _(added)_
  - `stock/ranger_11.json` _(added)_
  - `stock/rogue_11.json`
  - `stock/sorcerer_11.json` _(added)_
  - `stock/votive_11.json` _(added)_
  - `stock/wizard_11.json`
- `typescript/src/scripts/balance_diagnostics.test.ts` (L353–362): `1 stock_party + 11 stock_solo + 7 outlier_solo = 19` (was `13`).

---

## §3 Ordered Implementation Steps

### Step 1: Parameterize `create_stock_character.ts` and Add Unit Tests

- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/scripts/create_stock_character.ts`
  - `typescript/src/scripts/create_stock_character.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/create_stock_character.ts src/scripts/create_stock_character.test.ts; npx.cmd vitest run src/scripts/create_stock_character.test.ts; npx.cmd tsx --tsconfig tsconfig.json src/scripts/create_stock_character.ts --class druid`
- **Wave / Final Gate:** None (Wave 1 runs inline)
- **Model:** `inherit`

- [ ] Replace the hardcoded `Barbarian 11` body in `typescript/src/scripts/create_stock_character.ts` with exported `DEFAULT_STOCK_LEVEL`, `StockAbilityLoadout`, `STOCK_CLASS_CURATED_ABILITIES` (exact values from §2.1 for all 11 keys of `STOCK_CLASS_ARCHETYPES`), `buildStockSpecForClass`, and `formatStockBuildJson`.
- [ ] Add a 1–2 line JSDoc invariant comment on `buildStockSpecForClass` noting that `sheetSnapshot` is intentionally omitted so the compiler remains the single source of truth without stale `PARITY_MISMATCH` warnings from legacy manual `*Modifiers()`.
- [ ] Wire `commander` CLI flags (`--class`, `--level`, `--write-all`) inside `main()` guarded by `if (require.main === module)`. Use `fs.mkdirSync(..., { recursive: true })` and write UTF-8 LF output.
- [ ] Write `typescript/src/scripts/create_stock_character.test.ts` (calling `clearAllCharacterSheets()` in `afterEach` per `test-design` isolation rules) verifying:
  - `Object.keys(STOCK_CLASS_CURATED_ABILITIES).sort()` equals `Object.keys(STOCK_CLASS_ARCHETYPES).sort()` (11 classes).
  - For every class in `STOCK_CLASS_ARCHETYPES`, `buildStockSpecForClass(stock, cls, 11)` has `sheetSnapshot === undefined`, passes `parseBuildSpec` with 0 errors and 0 warnings, and passes `loadRawBuild(..., { useCompiler: true, actionMode: 'fallback', combatState: 'in_combat' })` with 0 errors, 0 warnings, `fallbackActions === 0`, and `droppedActions === 0`.
  - Unknown class throws a clear error.
  - `formatStockBuildJson` emits 2-space-indented LF JSON ending with `\n`.

---

### Step 2: Generate All 11 Uniform Stock Build JSON Files

- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/data/builds/stock/barbarian_11.json` _(normalized: pretty-printed)_
  - `typescript/data/builds/stock/cleric_11.json` _(normalized: `sheetSnapshot` removed)_
  - `typescript/data/builds/stock/druid_11.json` [new]
  - `typescript/data/builds/stock/fighter_11.json` _(normalized: `sheetSnapshot` removed)_
  - `typescript/data/builds/stock/monk_11.json` [new]
  - `typescript/data/builds/stock/paladin_11.json` [new]
  - `typescript/data/builds/stock/ranger_11.json` [new]
  - `typescript/data/builds/stock/rogue_11.json` _(normalized: `sheetSnapshot` removed)_
  - `typescript/data/builds/stock/sorcerer_11.json` [new]
  - `typescript/data/builds/stock/votive_11.json` [new]
  - `typescript/data/builds/stock/wizard_11.json` _(normalized: `sheetSnapshot` removed)_
- **Worker Gate:** `Set-Location typescript; npx.cmd tsx --tsconfig tsconfig.json src/scripts/create_stock_character.ts --write-all; npm.cmd run verify -- --gates eol`
- **Wave / Final Gate:** None (Wave 2 runs inline)
- **Model:** `inherit`

- [ ] Run `npx.cmd tsx --tsconfig tsconfig.json src/scripts/create_stock_character.ts --write-all` from `typescript/` to generate all 6 new files and normalize the 5 existing files identically.
- [ ] Run `git diff --stat -- typescript/data/builds/stock/` and inspect `git diff -- typescript/data/builds/stock/cleric_11.json typescript/data/builds/stock/fighter_11.json typescript/data/builds/stock/rogue_11.json typescript/data/builds/stock/wizard_11.json typescript/data/builds/stock/barbarian_11.json` to confirm the 5 existing files changed **only** in formatting and `sheetSnapshot` removal (zero unintended changes to attributes, scaling, archetypes, equipment, or abilities).
- [ ] Confirm `npm.cmd run verify -- --gates eol` passes across all 11 LF files.

---

### Step 3: Update Stock Build Assertions & Compiler Corpus Ratchets

- **Contracts:** `§2.1, §2.3`
- **Files:**
  - `typescript/src/builds/build_io_and_index.test.ts`
  - `typescript/src/scripts/balance_diagnostics.test.ts`
  - `typescript/src/compiler/corpus.test.ts`
  - `typescript/src/compiler/lower/feat_passive_lower.test.ts`
  - `typescript/src/compiler/lower/archetype_passive_lower.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_io_and_index.test.ts src/scripts/balance_diagnostics.test.ts src/compiler/corpus.test.ts src/compiler/lower/feat_passive_lower.test.ts src/compiler/lower/archetype_passive_lower.test.ts; npx.cmd vitest run src/builds/build_io_and_index.test.ts src/scripts/balance_diagnostics.test.ts src/compiler/corpus.test.ts src/compiler/lower/feat_passive_lower.test.ts src/compiler/lower/archetype_passive_lower.test.ts`
- **Wave / Final Gate:** None (Wave 3 runs inline)
- **Model:** `inherit`

- [ ] In `typescript/src/builds/build_io_and_index.test.ts` (L59–97):
  - Update `listBuildGroupFiles('stock')` expected array to all 11 sorted `stock/<class>_11.json` paths from §2.1.
  - Update `readBuildGroup('stock')` test title and `expect(entries).toHaveLength(11)`.
  - Add an invariant assertion confirming the sorted `baseClass` values across `readBuildGroup('stock')` equal `Object.keys(STOCK_CLASS_ARCHETYPES).sort()`, every file omits `sheetSnapshot`, and every entry passes `loadBuildSpec(entry.spec!, { useCompiler: true, actionMode: 'fallback', combatState: 'in_combat', initialDiagnostics: entry.diagnostics })` with 0 errors and 0 warnings (`PARITY_MISMATCH` is emitted by `build_parity.ts` during `loadBuildSpec`, not by `readBuildGroup`).
- [ ] In `typescript/src/scripts/balance_diagnostics.test.ts` (L353–362):
  - Update comment `5 stock_solo` → `11 stock_solo` and total `13` → `19` in `expect(first.cells.length).toBeGreaterThanOrEqual(19)`, `expect(evilTwinCells).toHaveLength(19)`, and `expect(squadCells).toHaveLength(19)`.
- [ ] In `typescript/src/compiler/corpus.test.ts` (L182–203):
  - Expand `STARTER_BUILD_PATHS` to the 15-entry sorted list in §2.3 and update `expect(builds).toHaveLength(8)` → `expect(builds).toHaveLength(15)`.
  - If any ratchet assertion fails due to new units from the 7 newly included stock builds, do **not** weaken the ceiling; investigate and report via stop-and-flag.
- [ ] In `typescript/src/compiler/lower/feat_passive_lower.test.ts` (L44–53):
  - Expand `STARTER_BUILD_PATHS` to the exact same 15-entry sorted list in §2.3.
- [ ] In `typescript/src/compiler/lower/archetype_passive_lower.test.ts` (L32–51):
  - Filter `loadActiveArchetypeUnits()` to a frozen `STAGE_5C_BUILD_FILES` list (`['barbarian_11.json', 'cleric_11.json', 'fighter_11.json', 'rogue_11.json', 'wizard_11.json']`) instead of `fs.readdirSync(BUILDS_DIR)` so Stage `5c`'s 15-archetype / 52-unit contract stays intact (Stages `5g-1` / `5g-3` cover the remaining archetypes separately). Add a brief comment explaining why `readdirSync` is replaced.

---

### Step 4: Full Verification, Benchmark Smoke Run & Plan Completion

- **Contracts:** `§1, §2.1`
- **Files:**
  - `.agent/planning/stock_builds_all_classes.md` _(checkboxes toggled via `plan:check`)_
  - `.agent/planning/stock_builds_all_classes_reference.md` _(Status line updated to `Completed (<commit>)`)_
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify; npm.cmd run benchmark_combats -- --build-groups stock --iterations 10 --seed 42`
- **Wave / Final Gate:** Full `npm.cmd run verify` must pass with 0 errors and 0 warnings; benchmark must emit `33` cells (`11 × 3`) with `0` warnings.
- **Model:** `inherit`

- [ ] Run `npm.cmd run verify` in `typescript/` (default gates: `eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters`).
- [ ] Run `npm.cmd run benchmark_combats -- --build-groups stock --iterations 10 --seed 42` in `typescript/` and verify output header reports `Cells: \`33\``, zero `## Warnings` section, and all 11 classes appear in the Markdown table.
- [ ] Confirm `git status --short` shows only intended files.
- [ ] Update checkboxes via `npm.cmd run plan:check -- --all ../.agent/planning/stock_builds_all_classes.md` (from `typescript/`) and update `Status:` in `.agent/planning/stock_builds_all_classes_reference.md`.
