# Loonette Build Accuracy & Combat-State Plan

- **Reference Ledger:** [loonette_build_accuracy_reference.md](loonette_build_accuracy_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `2eb90bb5e` (Rise); dirty working tree contains user edits to `bin/rtransfer.ps1`, `typescript/data/builds/custom/loonette.json`, `typescript/src/builds/build_loader.test.ts`, `typescript/src/builds/build_spec_types.ts`, `typescript/src/character_sheet/build_exporter.test.ts`, `typescript/src/character_sheet/sheet_worker.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/monsters/equipment.ts`, `typescript/src/scripts/balance_diagnostics.test.ts`, `typescript/src/scripts/balance_diagnostics.ts`, `typescript/src/scripts/explain_character.ts`, `typescript/src/scripts/run_benchmark_combats.ts`. **Do not revert or clobber unrelated dirty edits.**
- **Already Completed Before Plan Execution:** `typescript/src/scripts/explain_character.ts` was trimmed and upgraded to display durability/resources, active `sheetSnapshot.modifiers`, `sheetSnapshot.abilityRows`, side-by-side parity explanations, deduplicated diagnostics, and dropped-`subChoice` passive reporting (`eol`, `typecheck`, `lint` green).
- **Baseline Gate:** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` — `[PASS]` on all 4 gates (`prettier-check` has 1 pre-existing unformatted file: `src/builds/build_normalizer.ts`; do not reformat unless editing it).
- **Worker Context, Doc-Comments & Token-Hygiene Rules:**
  - Omit `loonette_build_accuracy_reference.md` from execution worker prompts (only final-phase reviewers or contract debugging).
  - Never read `typescript/src/character_sheet/sheet_worker.ts` or `creature.ts` whole; use targeted `rg -n` + `StartLine`/`EndLine` slices.
  - Edit all files in a step before running independent read-only gates in parallel.
  - Match the JSDoc style of `compiler_adapter.ts:150-205` (`resolveArmorExpertiseDelta`, `resolveMageArmorDelta`) — document *why* and exact rule math/invariants on new exports and subtle hooks:
    - `SpeciesDefinition` / `usesBarding`: species-owned per codex rules, not an equipment flag.
    - `Winged Agility+`: replaces Harpy's base `+2` Armor bonus with `+3` rather than stacking.
    - `resolveSanctifiedGarbDelta`: barding-adjusted `max()` semantics (attunements inside `max()`, L12/L18 scaling, zero double-penalty with ordinary body armor).
    - `mundaneNonProjectileAccuracy`: why `baseAccuracy` / `brawlingAccuracy` remain at baseline so Rage never leaks into magical or projectile attacks.
    - `withBuiltCreature` / `loadBuildSpec`: `sheetSnapshot.modifiers` is strictly parity-only and never read during build math.
  - Use `npm.cmd run plan:check` from `typescript/` to flip checkboxes deterministically.
  - Stop and flag if `HEAD`, a `§2` contract, or a parity test allowlist diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/loonette_build_accuracy.md"`:

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted vitest + `typecheck` |
| 2 | Step 2, Step 3 | `parallel` | Wave 1 | Yes (0 overlap) | `Gemini Helium (Medium)` | workers: prettier + targeted vitest; parent: `eol,typecheck,lint` |
| 3 | Step 4a | `inline` | Wave 2 | — | `inherit` | targeted combat vitest + `typecheck` |
| 4 | Step 4b | `inline` | Wave 3 | — | `inherit` | targeted builds/scripts vitest + `typecheck` |
| 5 | Step 5 | `inline` | Wave 4 | — | `inherit` | `explain_character` check + full `verify` |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Accurately compute Loonette's (Level 10 Harpy, `Harpy 3` / `Battlerager 3` / `PrimalWarrior 3` / `OutlandSavage 3`, feats `Ascetic` / `Weapon Focus` / `Blindfighter`, `Sanctified Garb` + `talons`) baseline and in-combat statistics without reading `sheetSnapshot.modifiers` during build loading.

**Measurable Acceptance Criteria (Loonette, `loonette.json`):**
1. **Baseline (`--combat-state=baseline`):** `dexterity = 2`, `intelligence = 1`, `mundane_power = 11`, `durability = 14`, `hit_points_max = 66`, `armor_defense = 11`, `reflex = 10`, `brawn = 14`, `fortitude = 9`, `mental = 8`, `accuracy = 7`, `brawling_accuracy = 8`, `weapon_dice_increment = 1` (creature) / `+2` effective on `talons` (`2d8` snapshot damage), `+1` strike accuracy on `talons`.
2. **In-Combat (`--combat-state=in_combat`):** `armor_defense = 9`, `reflex = 8`, `mundaneNonProjectileAccuracy = 2` (effective strike accuracy `7 + 2 (talons) + 1 (Weapon Focus) + 2 (Rage) = +12`; magical `Luring Song` stays unaffected by Rage at `7 + 2 (rank) = +9`).
3. **Exporter & Clean Separation:** `sheet_worker.ts` `clicked:export_build` emits `equipment.attunements` from `repeating_attunedmodifiers`; `loadBuildSpec()` strictly ignores `sheetSnapshot.modifiers` (`build_loader.test.ts:61` unchanged and passing).
4. **Zero regressions:** Existing `martial_parity`, `caster_parity`, `species_parity`, `build_loader`, `build_validator`, `build_exporter`, and `combat/` tests remain green.

**Non-Goals:**
- Do **not** alias `'Rage'` -> `'Battlerager'` in `archetype_registry.ts` (fix `loonette.json` directly).
- Do **not** apply `barding` as an equipment flag or item string suffix (species owns `usesBarding`).
- Do **not** reconcile non-bug Roll20 sheet quirks: `vital_rolls: -2` (transient wounds), `weapon_dice_increment: 0` (player baked increment into Talons row), manual `attackAccuracy` row overrides (`Ground Slam +4`, `Forceful Smash +4`, `Wild Swing +2`), Roll20 mistakenly adding Rage `+2` to magical `Luring Song`, or `Soaring Flight` movement text.
- Do **not** auto-fix Loonette's `Willpower 0` vs `Ascetic` prerequisite (`Willpower 1`) — keep diagnostic warning visible.
- Do **not** model conditional situational toggles (`Mid-air 1/2`, `Mid-air 2/2`, `Empowered`).

**Why:**
- Separating `combatState: 'baseline' | 'in_combat'` makes `Rage` accurate without polluting static character parity tests or lying to the combat simulator.
- Scoping `Rage`'s `+2` accuracy via `CombatantSnapshot.mundaneNonProjectileAccuracy` prevents magical attacks (`Luring Song`) and projectile strikes from wrongly gaining the bonus.
- Exporting `equipment.attunements` directly in `sheet_worker.ts` keeps `sheetSnapshot.modifiers` strictly read-only for parity diffing.
- Placing `usesBarding`, species attribute mods, and base species passives in `species_registry.ts` matches `comprehensive_codex/UncommonSpecies.tex` and avoids polluting item definitions.

---

## §2 Concrete Contracts

### §2.1 `BuildCombatState` (`src/builds/build_spec_types.ts`)

```ts
export type BuildCombatState = 'baseline' | 'in_combat';
```

Added as optional `combatState?: BuildCombatState;` on `LoadBuildOptions` (`src/builds/build_loader.ts`), defaulting to `'baseline'` (preserving existing parity test suites). Combat simulator entrypoints explicitly pass `combatState: 'in_combat'`. `explain_character.ts` exposes `--combat-state <state>` (`'baseline' | 'in_combat'`), defaulting to `'baseline'`.

### §2.2 `SpeciesDefinition` (`src/builds/species_registry.ts` [new])

```ts
export interface SpeciesDefinition {
  readonly id: string; // lowercase canonical key matching `identity.species`
  readonly attributes: Partial<BuildAttributes>; // permanent creation deltas
  readonly usesBarding: boolean; // -1 armor_defense penalty on any worn body armor
  readonly basePassives: readonly CreaturePassiveMod[]; // static species passives
}

export function getSpeciesDefinition(species?: string): SpeciesDefinition | undefined;
```

Initial entry:
- `harpy`: `{ id: 'harpy', attributes: { dexterity: 1, intelligence: -1 }, usesBarding: true, basePassives: [{ kind: 'derived_stat', stat: 'armor_defense', value: 2, sourceKey: 'species:harpy:Winged Agility' }] }`.

**Rule:** `withBuiltCreature` looks up `getSpeciesDefinition(spec.identity.species)` (not `baseClass`, so `species_parity.test.ts`, which omits `identity.species`, is untouched).
- **Exact `Winged Agility+` check:** Directly inspect `spec.archetypes` in `withBuiltCreature` (do not depend on `compiler_adapter.ts`'s no-op `rank_upgrade` case). When `speciesDef.id === 'harpy'` and `activeArchetypes` contains `{ archetype: 'Harpy', rank }` with `rank >= 3`, replace the `sourceKey: 'species:harpy:Winged Agility'` passive's `value` from `2` to `3` (total `+3`, not `+5`).

### §2.3 `Sanctified Garb` & Barding Resolution (`src/builds/compiler_adapter.ts`)

- **No `bodyArmorToKind` edit needed:** `'sanctified garb'` is already absent from both `creature.ts:254` (`bodyArmorToKind`) and `compiler_adapter.ts:75` (`BODY_ARMOR_TO_KIND`). Keep `'sanctified garb'` in `src/monsters/equipment.ts` (`BODY_ARMORS`) so `build_normalizer.ts` continues accepting it cleanly.
- **Single-penalty barding invariant (zero double-counting):**
  - Read `equippedArmorDef = creature.body_armor_defense` (or the creature's actual applied body-armor defense field) and `equippedArmorDur` (actual applied body-armor durability field).
  - **Without `Ascetic:1:3` (`Sanctified Garb`):** If `speciesDef?.usesBarding` is true and `equippedArmorDef > 0`, emit `{ kind: 'derived_stat', stat: 'armor_defense', value: -1, sourceKey: 'species:<id>:barding' }` (clamped so body-armor contribution stays `>= 0`).
  - **With `Ascetic:1:3` (`Sanctified Garb`):** Skip the standalone `species:<id>:barding` penalty and let `resolveSanctifiedGarbDelta(...)` compute the **net delta** against what `Creature` already applied, applying barding *inside* the comparison so it fires at most once:
    - `effectiveEquippedDef = Math.max(0, equippedArmorDef - (speciesDef?.usesBarding && equippedArmorDef > 0 ? 1 : 0))`
    - `attunementCount`: count of entries in `spec.equipment.attunements` with `entry.active === true` and `entry.name.trim().toLowerCase() === 'sanctified garb'`.
    - `garbRawDef = level >= 12 ? 3 : 2`
    - `effectiveGarbDef = Math.max(0, garbRawDef - (speciesDef?.usesBarding ? 1 : 0))`
    - `garbDur = 1 + attunementCount * (level >= 18 ? 3 : 2)` (attunements increase the durability Sanctified Garb provides, so they belong **inside** `max(...)` per `feats.generated.ts:137`)
    - `targetDef = Math.max(effectiveEquippedDef, effectiveGarbDef)`, `targetDur = Math.max(equippedArmorDur, garbDur)`
    - Emit `{ stat: 'armor_defense', value: targetDef - equippedArmorDef }` (if non-zero) and `{ stat: 'durability', value: targetDur - equippedArmorDur }` (if non-zero).

### §2.4 Scoped `Rage` In-Combat Modifiers (`src/combat/combat_types.ts`, `src/builds/compiler_adapter.ts`)

```ts
// CombatantSnapshot addition (optional, treated as 0 when omitted):
readonly mundaneNonProjectileAccuracy?: number;
```

In `combat_context.ts:299` (`computeContextAccuracy`) and `action_economy.ts:849` (where `action.isMagical` and `action.isProjectile` are known; `action_ai.ts` and `combat_turn.ts` delegate to `computeContextAccuracy`):
- When `!action.isMagical && !action.isProjectile`, add `attackerSnapshot.mundaneNonProjectileAccuracy ?? 0` to `baseAccuracy` (`action.isBrawling` uses `brawlingAccuracy` plus `mundaneNonProjectileAccuracy ?? 0` because Rage applies to all non-projectile mundane abilities).
- **Important:** Do **not** add `Rage`'s `+2` to `creature.accuracy` when computing `baseAccuracy` for magical abilities (`Luring Song`).
- When `combatState === 'in_combat'` and build has `Battlerager` rank >= 1 (`Rage`):
  - Creature passives applied post-recalc: `armor_defense: -2`, `reflex: -2` (sourceKey `'combat_state:Battlerager:Rage'`).
  - Snapshot field: `mundaneNonProjectileAccuracy = (snapshot.mundaneNonProjectileAccuracy ?? 0) + 2`.
  - **Double-count guard:** Keep `snapshot.baseAccuracy` and `snapshot.brawlingAccuracy` at baseline values; `combat_context.ts` and `action_economy.ts` add `mundaneNonProjectileAccuracy ?? 0` exactly once to both standard and brawling mundane non-projectile attacks.

### §2.5 Single-Weapon `subChoice` Inference (`src/builds/build_loader.ts`)

In `collectCompiledSnapshotPassives` (`build_loader.ts:138-154`), move `resolveFeatSubChoice` **inside** the `for (const mod of passive.mods)` loop and pass `mod` (or `requiresSubChoice: boolean`):
- Signature: `resolveFeatSubChoice(spec: CharacterBuildSpec, unitKey: string, mod?: PassiveModPayload): string | undefined`
- If the matching feat has explicit `subChoice`, return it.
- Otherwise, if `mod?.requiresSubChoice === true` and `spec.equipment.weapons.length === 1` and the feat is `Weapon Focus` (`unitKey.startsWith('feat_feature:Weapon Focus:')`), infer `spec.equipment.weapons[0]`.

### §2.6 Roll20 Exporter Attunements (`src/character_sheet/sheet_worker.ts`)

`BuildAttunementChoice` and `equipment.attunements` already exist in `build_spec_types.ts:33-37,86` — no type edits needed.
- `equipment` is constructed around `sheet_worker.ts:3780`.
- `idsBySection.attunedmodifiers` is iterated at `sheet_worker.ts:3955-3980`, which already parses `is_active` and `is_deep` via `boolifySheetValue(...)`.
- Build an `attunements` array of `{ name: string, deep: boolean, active: boolean }` inside that same loop (or from the same `idsBySection.attunedmodifiers` rows) using `boolifySheetValue` — **not** `=== '1'` — for every row with a non-empty trimmed `name`. Attach `equipment.attunements = attunements` only when `attunements.length > 0`.

---

## §3 Ordered Steps

### Step 1: Add Species Registry, Barding, and `Winged Agility+` Rank Upgrade
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/builds/species_registry.ts` [new]
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/build_loader.test.ts`
- **Checklist:**
  - [x] Create `src/builds/species_registry.ts` with `SpeciesDefinition`, `SPECIES_REGISTRY` (`harpy`), and `getSpeciesDefinition()`, with concise JSDoc explaining why `usesBarding` and creation deltas are species-owned.
  - [x] In `withBuiltCreature()` (`build_loader.ts`), apply `speciesDef.attributes` and `speciesDef.basePassives` pre-recalc when `spec.identity.species` matches (leave `sheetSnapshot.modifiers` unread; add brief invariant comment if not already present).
  - [x] Detect `Winged Agility+` directly from `activeArchetypes` (`archetype === 'Harpy' && rank >= 3`) in `withBuiltCreature()`, replacing `species:harpy:Winged Agility` `armor_defense` bonus `+2` with `+3` (do not stack to `+5`; document why with an inline comment).
  - [x] Apply barding `-1 armor_defense` penalty post-recalc when `speciesDef.usesBarding` is true, equipped body armor provides `body_armor_defense > 0`, **and** the build does not have `Ascetic:1:3` (Step 2 handles the combined delta when `Sanctified Garb` is present so barding never double-penalizes).
  - [x] Add unit tests in `build_loader.test.ts` covering Harpy species `+1 Dex / -1 Int`, `Winged Agility` `+2` (R1–2) vs `+3` (R3+), and barding `-1` penalty (and verify `species_parity.test.ts` remains unchanged because it omits `identity.species`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/species_registry.ts src/builds/build_loader.ts src/builds/build_loader.test.ts; npx.cmd vitest run src/builds/build_loader.test.ts src/builds/species_parity.test.ts; npm.cmd run typecheck`
- **Wave / Final Gate:** None
- **Model:** `inherit`

### Step 2: Implement `Sanctified Garb` + Attuned Durability & Single-Weapon `Weapon Focus` Inference
- **Contracts:** `§2.3, §2.5`
- **Files:**
  - `typescript/src/builds/compiler_adapter.ts`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/loonette_features.test.ts` [new]
- **Checklist:**
  - [x] Add `resolveSanctifiedGarbDelta(spec, speciesDef, creature, level, sourceKey)` in `compiler_adapter.ts` (with JSDoc matching `resolveArmorExpertiseDelta`/`resolveMageArmorDelta`) computing the **net delta** over what `Creature` already applied: barding-adjusted `effectiveEquippedDef` vs `effectiveGarbDef` (`+2`, `+3` at L12+, `-1` if `usesBarding`, min `0`) and `equippedArmorDur` vs `garbDur` (`1 + activeSanctifiedGarbAttunements * (level >= 18 ? 3 : 2)` inside `max()`).
  - [x] Wire `Ascetic:1:3` (`Sanctified Garb`) in `collectPostRecalcCompiledPassives` (`build_loader.ts`), skipping Step 1's standalone `species:<id>:barding` penalty when `Ascetic:1:3` is present. Verify actual `Creature` body-armor defense/durability property names before editing.
  - [x] Update `resolveFeatSubChoice(spec, unitKey, mod)` in `build_loader.ts` and call it inside the `for (const mod of passive.mods)` loop of `collectCompiledSnapshotPassives` (`build_loader.ts:138-154`) to infer `spec.equipment.weapons[0]` for `Weapon Focus` when `subChoice` is omitted, `mod.requiresSubChoice === true`, and exactly 1 weapon is equipped.
  - [x] Add focused unit tests in `src/builds/loonette_features.test.ts` [new] covering: Sanctified Garb with/without barding, with **both** ordinary body armor and `Ascetic` (confirming single `-1` barding penalty), 0/3 attunements (plus inactive attunement ignored), L12/L18 scaling, max-with-body-armor comparison (attunement durability inside `max()`), and `Weapon Focus` single-weapon inference vs multi-weapon non-inference.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/compiler_adapter.ts src/builds/build_loader.ts src/builds/loonette_features.test.ts; npx.cmd vitest run src/builds/loonette_features.test.ts src/builds/build_loader.test.ts src/builds/static_passives.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates eol,typecheck,lint` after Wave 2.
- **Model:** `Gemini Helium (Medium)`

### Step 3: Export `equipment.attunements` from Roll20 `sheet_worker.ts`
- **Contracts:** `§2.6`
- **Files:**
  - `typescript/src/character_sheet/sheet_worker.ts`
  - `typescript/src/character_sheet/build_exporter.test.ts`
- **Checklist:**
  - [x] Using targeted line-range reads (`3770–3805` where `equipment` is constructed, and `3950–4015` where `idsBySection.attunedmodifiers` is iterated), populate `equipment.attunements` in `clicked:export_build` using `boolifySheetValue(...)` (matching lines `3960`/`3980`, **not** `=== '1'`): `{ name, deep: boolifySheetValue(...), active: boolifySheetValue(...) }`, attached only when non-empty.
  - [x] Update `typescript/src/character_sheet/build_exporter.test.ts` to assert exported `equipment.attunements` matches mocked `repeating_attunedmodifiers` rows (deep/active/inactive cases).
  - [x] Do not touch `sheetSnapshot.modifiers` format or `build_spec_types.ts`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/character_sheet/sheet_worker.ts src/character_sheet/build_exporter.test.ts; npx.cmd vitest run src/character_sheet/build_exporter.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates eol,typecheck,lint` after Wave 2.
- **Model:** `Gemini Helium (Medium)`

### Step 4a: Add Scoped `mundaneNonProjectileAccuracy` to Combat Engine
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/ability_adapter.ts`
  - `typescript/src/combat/combat_context.ts`
  - `typescript/src/combat/action_economy.ts`
  - `typescript/src/combat/combat_context.test.ts`
  - `typescript/src/combat/action_economy.test.ts`
- **Checklist:**
  - [x] Add `readonly mundaneNonProjectileAccuracy?: number;` to `CombatantSnapshot` in `combat_types.ts` with a brief JSDoc explaining why `baseAccuracy` / `brawlingAccuracy` stay baseline.
  - [x] Initialize `mundaneNonProjectileAccuracy: 0` in `ability_adapter.ts:snapshotCreature` (no churn in unrelated test fixtures).
  - [x] In `combat_context.ts:299` (`computeContextAccuracy`) and `action_economy.ts:849`, add `attackerSnapshot.mundaneNonProjectileAccuracy ?? 0` to `baseAccuracy` when `!action.isMagical && !action.isProjectile` (covers both standard and brawling mundane non-projectile attacks; leaves magical attacks and projectile strikes untouched; never double-count).
  - [x] Add focused unit tests in `combat_context.test.ts` and `action_economy.test.ts` verifying mundane strike & brawling attacks receive `mundaneNonProjectileAccuracy`, while magical and projectile attacks get `+0`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/combat_types.ts src/combat/ability_adapter.ts src/combat/combat_context.ts src/combat/action_economy.ts src/combat/combat_context.test.ts src/combat/action_economy.test.ts; npx.cmd vitest run src/combat/combat_context.test.ts src/combat/action_economy.test.ts; npm.cmd run typecheck`
- **Wave / Final Gate:** None
- **Model:** `inherit`

### Step 4b: Add `combatState: 'baseline' | 'in_combat'`, Scoped `Rage`, & Simulator Entrypoints
- **Contracts:** `§2.1, §2.4`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/scripts/simulate_fight.ts`
  - `typescript/src/scripts/balance_diagnostics.ts`
  - `typescript/src/builds/loonette_features.test.ts`
- **Checklist:**
  - [x] Add `BuildCombatState = 'baseline' | 'in_combat'` to `build_spec_types.ts` (with brief JSDoc) and `combatState?: BuildCombatState` (default `'baseline'`) to `LoadBuildOptions` in `build_loader.ts`.
  - [x] In `build_loader.ts`, when `combatState === 'in_combat'` and `activeArchetypes` contains `Battlerager` rank >= 1 (`Rage`), apply `-2 armor_defense`, `-2 reflex` post-recalc on the staging creature (`sourceKey: 'combat_state:Battlerager:Rage'`) and add `+2` to `snapshot.mundaneNonProjectileAccuracy` (leaving `snapshot.baseAccuracy` and `snapshot.brawlingAccuracy` at baseline).
  - [x] Pass `combatState: 'in_combat'` in `simulate_fight.ts` and in `balance_diagnostics.ts` (`loadRawBuild` at line `643` and `loadBuildsFromBuildGroup` / `loadBuildSpec` at line `703`). (`run_benchmark_combats.ts` has no direct `loadBuild*` calls.)
  - [x] Add tests in `loonette_features.test.ts` verifying: baseline ignores Rage, `in_combat` applies `-2 armor_defense`, `-2 reflex`, `+2 mundaneNonProjectileAccuracy`, mundane strike gets `+2`, magical attack (`Luring Song`) and projectile strike get `+0`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_spec_types.ts src/builds/build_loader.ts src/scripts/simulate_fight.ts src/scripts/balance_diagnostics.ts src/builds/loonette_features.test.ts; npx.cmd vitest run src/builds/loonette_features.test.ts src/builds/build_loader.test.ts src/scripts/balance_diagnostics.test.ts; npm.cmd run typecheck`
- **Wave / Final Gate:** None
- **Model:** `inherit`

### Step 5: Update `loonette.json`, Enhance `explain_character.ts` with `--combat-state` & Snapshot Weapons, and Run Final Gate
- **Contracts:** `§2.1, §2.4, §2.5`
- **Files:**
  - `typescript/data/builds/custom/loonette.json`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/scripts/explain_character.ts`
  - `typescript/src/builds/loonette_features.test.ts`
- **Checklist:**
  - [x] Update `loonette.json`: change `rawArchetypes[1].rawValue` from `"Rage"` to `"Battlerager"`, add `subChoice: "talons"` to `Weapon Focus`, and add `equipment.attunements` with the 3 active `{ "name": "sanctified garb", "deep": false, "active": true }` entries.
  - [x] In `build_loader.ts`, factor `loadBuildSpec` over an exported `withLoadedBuild(spec, options, ({ creature, loaded }) => ...)` helper (or return `snapshot` cleanly in one staging pass without duplicating snapshot/compiler assembly) so callers that need both `creature` and post-`applySnapshotPassives` `snapshot` don't duplicate logic.
  - [x] Update `explain_character.ts`: add `--combat-state <state>` (`baseline` | `in_combat`, default `baseline`), switch `explainBuildFile` (`explain_character.ts:537-570`) to use `withLoadedBuild` (forwarding `combatState`), add `snapshot` to `BuildExplainContext`, and print a concise **`--- Snapshot Weapons & Strikes ---`** section showing post-`applySnapshotPassives` weapon dice, accuracy, and `mundaneNonProjectileAccuracy` (so `Weapon Focus` and `Rage` bonuses are explicitly visible).
  - [x] Add an integration test in `loonette_features.test.ts` loading `data/builds/custom/loonette.json` and asserting every numeric target in `§1` Acceptance Criteria for both `baseline` and `in_combat`.
  - [x] Run `npm.cmd run explain_character -- -b .\data\builds\custom\loonette.json --combat-state baseline` and `--combat-state in_combat` and confirm output matches `§1`.
  - [x] Run `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,test` from `typescript/` (confirming zero regressions across full test suite, including any Battlerager updates in `balance_diagnostics`).
  - [x] Run `npm.cmd run plan:check -- --all .agent/planning/loonette_build_accuracy.md` and update `loonette_build_accuracy_reference.md` `Status:` to `Completed (<commit>)`.
- **Worker Gate:** `Set-Location typescript; npm.cmd run explain_character -- -b .\data\builds\custom\loonette.json --combat-state baseline; npm.cmd run explain_character -- -b .\data\builds\custom\loonette.json --combat-state in_combat`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,test`
- **Model:** `inherit`

> **Step Disjointness Check:** Wave 2 runs Step 2 (`compiler_adapter.ts`, `build_loader.ts`, `loonette_features.test.ts`) and Step 3 (`sheet_worker.ts`, `build_exporter.test.ts`) in parallel — 0 shared files! Step 1 runs inline before Wave 2 because it shares `build_loader.ts` with Step 2. Step 4a (combat engine only) and Step 4b (`builds/` + scripts) run sequentially for smaller diffs and isolated verification.
