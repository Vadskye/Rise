# Compiler Augment, Weapon Focus & Explainer Fixes Plan

- **Reference Ledger:** [compiler_augment_and_weapon_focus_fixes_reference.md](compiler_augment_and_weapon_focus_fixes_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `2eb90bb5e81ae03427007167723ce20d3a26b760` (Rise).
- **Dirty Working Tree (do not revert or clobber):**
  - Modified: `bin/rtransfer.ps1`, `typescript/data/builds/custom/loonette.json` (`MM`), `typescript/src/builds/build_domain_validators.ts`, `typescript/src/builds/build_io_and_index.test.ts`, `typescript/src/builds/build_loader.test.ts`, `typescript/src/builds/build_loader.ts`, `typescript/src/builds/build_spec_types.ts`, `typescript/src/builds/build_validator.test.ts`, `typescript/src/builds/build_validator.ts`, `typescript/src/builds/compiler_adapter.ts`, `typescript/src/character_sheet/build_exporter.test.ts`, `typescript/src/character_sheet/sheet_worker.ts`, `typescript/src/combat/ability_adapter.ts`, `typescript/src/combat/action_economy.test.ts`, `typescript/src/combat/action_economy.ts`, `typescript/src/combat/combat_context.test.ts`, `typescript/src/combat/combat_context.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/combat/combat_types.ts`, `typescript/src/monsters/equipment.ts`, `typescript/src/scripts/balance_diagnostics.test.ts`, `typescript/src/scripts/balance_diagnostics.ts`, `typescript/src/scripts/explain_character.ts`, `typescript/src/scripts/run_benchmark_combats.ts`, `typescript/src/scripts/simulate_fight.ts`.
  - Untracked: `.agent/planning/loonette_build_accuracy.md`, `.agent/planning/loonette_build_accuracy_reference.md`, `typescript/src/builds/loonette_features.test.ts`, `typescript/src/builds/species_registry.ts`.
- **Baseline Gate:** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` — `[PASS]` on all 4 gates (`eol`, `feats-lock`, `typecheck`, `lint`).
- **Session Protocol:**
  - Never read `typescript/src/character_sheet/creature.ts` (1,864 lines) or `sheet_worker.ts` whole; use targeted `rg -n` + `StartLine`/`EndLine` slices.
  - Run `prettier --write` on touched files before targeted tests in each step.
  - Flip checkboxes with `Set-Location typescript; npm.cmd run plan:check -- ...` rather than manual edits.
  - Keep edits scoped to the files listed per step; do not touch `src/compiler/` (all compiler IR, parser, and lowerer code already supports `Weapon Focus` and `Overpowering Maneuver`).
  - Stop and flag if `HEAD`, a `§2` contract, or a baseline test suite diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/compiler_augment_and_weapon_focus_fixes.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | prettier + targeted combat/builds vitest + `typecheck` |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | prettier + targeted augment vitest + `typecheck` |
| 3 | Step 3 | `inline` | Wave 2 | — | `inherit` | prettier + `explain_character.test.ts` + `explain_character` smoke + `typecheck` |
| 4 | Step 4 | `inline` | Wave 3 | — | `inherit` | prettier + `explain_character` on `loonette.json` + full `verify` |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Eliminate three silent build/explainer discrepancies surfaced by `loonette.json`:
1. Stop `build_loader.ts` from injecting implicit Mighty Maneuver `scaling: 'damage'` (`+2 * excessRank`) into player build maneuvers.
2. Bind `weaponIndex` onto strike actions in `ability_adapter.ts` so `Weapon Focus` applies once (never doubled, never dropped) to strike maneuvers on `CombatantSnapshot.actions`.
3. Defer purely target-gated maneuver augment conditions (`lower_strength_target`, `lower_dexterity_target`, `injured_target`) as metadata instead of applying them unconditionally, expose `augmentMetadata` on `LoadedBuild`, render post-snapshot actions in `explain_character.ts`, and manually populate `abilities.maneuvers` + `abilities.augments` in `loonette.json`.

**Measurable Acceptance Criteria:**
1. **No phantom maneuver rank scaling on builds:** In `loonette.json`, `Ground Slam`, `Forceful Smash`, `Wild Swing`, and `Cascading Crush` have `extraDamageFlat = 0` (no `+2 * excessRank` scaling); monster `addManeuver` calls continue to default to `defaultScaling = true`.
2. **`Weapon Focus` hits strike maneuvers exactly once:** For `loonette.json`, all 6 strike maneuvers in `snapshot.actions` (`Aggravated Violence`, `Savage Rush`, `Ground Slam`, `Forceful Smash`, `Wild Swing`, `Cascading Crush`) have `weaponIndex: 0`, `weaponAccuracy: 2` (`+1` base talon + `+1` `Weapon Focus`), and `damageDice: '1d8'` (`1d4` + `Sharp Talons` + `Weapon Focus`).
3. **Target-gated augments deferred, not unconditionally applied:** `Overpowering Maneuver` (`lower_strength_target`), `Slick Maneuver` (`lower_dexterity_target`), and `Finishing Maneuver` (`injured_target`) emit `AugmentRuntimeMetadata` with `deferred: true` and add `0` to `action.accuracyModifier`. `Superior Maneuver` (`lower_rank_target`) stays active at 1× base bonus.
4. **Post-snapshot `explain_character` output:** For builds, `--- Attack Accuracy & Damage ---` renders `snapshot.actions` (showing `weaponAccuracy`, `accuracyModifier`, resolved `damageDice`, multipliers, `extraDamageFlat`, augment hooks, and deferred augments from `augmentMetadata`). Monster runs keep `explainCreatureAttacks(creature)`.
5. **`loonette.json` updated cleanly:** The 5 mapped maneuvers (`Ground Slam`, `Forceful Smash`, `Wild Swing`, `Cascading Crush`, `Ostentatious Flex`) live in `abilities.maneuvers`; `Ground Slam`, `Forceful Smash`, and `Wild Swing` carry `Overpowering Maneuver` in `abilities.augments` (derived `excessRank: 2`). Zero `UNKNOWN_ABILITY` or `UNKNOWN_AUGMENT` errors on load.
6. **Zero regressions:** Full `npm.cmd run verify` passes (all gates green).

**Non-Goals:**
- Do **not** alter `src/monsters/weapons.ts` or collapse plural `'talons'` in `CombatantSnapshot.weapons` (keep two singular `'talon'` entries: `1d8`, `+2` each).
- Do **not** implement live runtime evaluation of `lower_strength_target`, `lower_dexterity_target`, or `injured_target` in `combat_context.ts`.
- Do **not** modify `src/compiler/` (`augment_parser.ts`, `augment_lower.ts`, `ir.ts`, `feat_passive_lower.ts`).
- Do **not** change `sheet_worker.ts` or add structured Roll20 augment export fields.
- Do **not** modify monster LaTeX generation (`src/latex/monsters/player_abilities.ts`) or `explain_monster.ts`.
- Do **not** touch `loonette_build_accuracy.md` or revert existing dirty edits.

**Why:**
- Keeping `defaultScaling: true` as the default on `Creature.addManeuver` preserves monster/book generation while giving `build_loader.ts` exact opt-out semantics for player builds that use explicit `abilities.augments`.
- Setting `weaponIndex = weapons.indexOf(resolvedWeapon)` directly in `adaptActiveAbilityToActionSpec` binds each strike maneuver to the single `WeaponSnapshot` it copied stats from, avoiding double-application when plural weapons (`talons`) expand to two identical entries and `Weapon Focus` emits one mod per index.
- Deferring purely target-gated augment conditions prevents unconditional `+4` accuracy leaks in simulations while surfacing them clearly via `LoadedBuild.augmentMetadata` and `explain_character.ts`.

**Risks / Invariants:**
- **Double-application risk on plural weapons:** Do **not** relax `matchesWeaponAction` in `static_passives.ts` to match `weaponIndex === undefined` strikes; binding `weaponIndex: 0` in `ability_adapter.ts` guarantees each strike matches exactly one `WeaponSnapshot` mod.
- **Type-cycle avoidance:** Move `AugmentRuntimeMetadata` definition into `build_spec_types.ts` and re-export from `material_augment_adapter.ts`.
- **Reversibility:** All changes are localized, additive optional parameters/fields or fixture updates; zero irreversible data migrations.

---

## §2 Concrete Contracts

### §2.1 `AddManeuverOptions.defaultScaling` (`src/character_sheet/creature.ts`)

```ts
export type AddManeuverOptions = MonsterAbilityOptions & {
  /** When false, omit implicit Mighty Maneuver `scaling: 'damage'` inference. Defaults to true. */
  defaultScaling?: boolean;
};
```

Keeping `defaultScaling` on a dedicated `AddManeuverOptions` (rather than `MonsterNonweaponAbilityOptions` or `MonsterAbilityOptions`) avoids exposing a no-op flag on `addSpell`, `addGrapplingStrike`, `addThrowItem`, and other unrelated methods.

In `Creature.addManeuver` (`creature.ts:547-579`):
- Change the options parameter type to `AddManeuverOptions = {}` and destructure `defaultScaling = true`.
- Guard inference with `if (defaultScaling && !scaling)` (preserving `baseManeuver.scaling ?? null` when a maneuver explicitly defines scaling).
- In `build_loader.ts:338`: `creature.addManeuver(lookupManeuverCanonicalName(maneuver) ?? maneuver, { defaultScaling: false });` with a brief inline comment explaining why player builds opt out while monster/book generation keeps the default.
- `build_loader.ts:331` (`Elite Cleanse`) retains default behavior.

### §2.2 Strike `weaponIndex` Binding (`src/combat/ability_adapter.ts`)

In `adaptActiveAbilityToActionSpec` (`ability_adapter.ts:360-445`):
- Compute `const resolvedWeaponIndex = resolvedWeapon ? weapons.indexOf(resolvedWeapon) : -1;`
- On the strike branch only (`if (isStrike && !isDamageRankAbility && resolvedWeapon)`, `ability_adapter.ts:416-445`), include:
  ```ts
  ...(resolvedWeaponIndex >= 0 ? { weaponIndex: resolvedWeaponIndex } : {}),
  ```
- Add a brief inline comment noting that `weapons.indexOf(resolvedWeapon)` binds unbound strikes to `weapons[0]` (main-hand) to avoid double-applying plural-weapon mods, and cleanly yields `-1` when `findWeaponSnapshot` (`ability_adapter.ts:285-296`) synthesizes a fallback snapshot.
- Non-strike and `isDamageRankAbility` branches remain intentionally unbound.
- `bindWeaponIndicesOnSnapshot` (`material_augment_adapter.ts:151-194`, called at `build_loader.ts:433`) remains in place for `sourceKind === 'weapon'` actions and skips strikes that already have `weaponIndex !== undefined`.
- Existing `mergeCompiledActions` (`compiler_adapter.ts:774`) already preserves `existing.weaponIndex` when `compiled.weaponIndex === undefined`.
- Existing `static_passives.ts:129-147` (`matchesWeaponAction`) already checks `action.weaponIndex === weaponIndex` strictly when both are defined—no edit to `static_passives.ts` is required.

### §2.3 Deferred Target-Gated Conditions & `AugmentRuntimeMetadata` (`src/builds/build_spec_types.ts`, `src/builds/material_augment_adapter.ts`, `src/builds/build_loader.ts`)

Move `AugmentRuntimeMetadata` to `src/builds/build_spec_types.ts` (and re-export it from `src/builds/material_augment_adapter.ts`), adding optional `conditionKind`:

```ts
export interface AugmentRuntimeMetadata {
  readonly augment: string;
  readonly targetAbility: string;
  readonly targetKind: 'maneuver' | 'spell';
  readonly deferred: boolean;
  readonly conditionKind?: string;
  readonly briefAllDefensesDelta?: number;
  readonly excessRank?: number;
  readonly archetypeRank?: number;
}
```

Add optional field on `LoadedBuild` (`src/builds/build_spec_types.ts:283-289`):

```ts
export interface LoadedBuild {
  compileSummary?: BuildCompileSummary;
  augmentMetadata?: readonly AugmentRuntimeMetadata[];
  diagnostics: BuildDiagnostic[];
  parityDiffs: ParityDiffEntry[];
  snapshot: CombatantSnapshot;
  spec: CharacterBuildSpec;
}
```

In `src/builds/material_augment_adapter.ts:56-60`:
- Type `DEFERRED_CONDITIONS` against the closed union `AugmentCondition['kind']` (`src/compiler/lower/ir.ts:232-239`) with a short inline comment explaining why `'lower_rank_target'` is intentionally excluded:
  ```ts
  // Keep 'lower_rank_target' out so Superior Maneuver retains its unconditional 1x base bonus.
  const DEFERRED_CONDITIONS: ReadonlySet<AugmentCondition['kind']> = new Set([
    'attacked_self_since_last_turn',
    'not_attacked_since_start_of_last_turn',
    'grounded_caster',
    'lower_strength_target',
    'lower_dexterity_target',
    'injured_target',
  ]);
  ```
- Include `...(ir.condition ? { conditionKind: ir.condition.kind } : {})` when pushing entries to `metadata` in `applyCompiledAugmentsToSnapshot`.

In `src/builds/build_loader.ts`:
- Declare `let augmentMetadata: AugmentRuntimeMetadata[] = [];` **outside** the `if (compiled)` block (before `L485`).
- At `L504-506`, capture both fields:
  ```ts
  const augmentResult = applyCompiledAugmentsToSnapshot(snapshot, spec, compiled.augments);
  snapshot = augmentResult.snapshot;
  augmentMetadata = augmentResult.metadata;
  ```
- When building `loaded` at `L533-539`, include `...(augmentMetadata.length > 0 ? { augmentMetadata } : {})`.

### §2.4 Post-Snapshot Build Action Output (`src/scripts/explain_character.ts`)

- Thread `readonly augmentMetadata?: readonly AugmentRuntimeMetadata[]` onto `BuildExplainContext` (`L27-35`), passed from `loaded.augmentMetadata` in `explainBuildFile` (`L586-594`).
- Export a pure, module-level helper `formatSnapshotActions(snapshot: CombatantSnapshot, augmentMetadata?: readonly AugmentRuntimeMetadata[]): string[]` (with a JSDoc comment; `explain_character.ts:654` already guards `main()` behind `if (require.main === module)` so vitest imports are safe):
  - Iterate `snapshot.actions` (skipping `sourceKind === 'default'`, `'elite_default'`, and `'weapon'`).
  - Compute `effectiveAccuracy` by reusing `computeTotalAccuracy` from `@src/combat/combat_math` (`combat_math.ts:139-148`) rather than re-deriving the sum inline (matching `computeContextAccuracy` in `combat_context.ts:293-319`: `baseAccuracy` = `(action.isBrawling ? snapshot.brawlingAccuracy : snapshot.baseAccuracy) + (!action.isMagical && !action.isProjectile ? (snapshot.mundaneNonProjectileAccuracy ?? 0) : 0)`, `strikeAccuracyBonus` = `action.isStrike ? snapshot.strikeAccuracyBonus : 0`, `modifiers: []`).
  - Compute and display the resolved power bonus using `floorAwayFromZero` from `@src/combat/combat_math` (`combat_math.ts:19`), matching `getRelevantPower` (`combat_turn.ts:93-101`):
    - If `action.useHigherPower`, pick the higher of `snapshot.mundanePower` and `snapshot.magicalPower` (label which source won, e.g., `power=0.5x mundane (+5)`).
    - Otherwise use `action.isMagical ? snapshot.magicalPower : snapshot.mundanePower`.
    - Compute `floorAwayFromZero(rawPower * action.powerMultiplier)` when `action.powerMultiplier > 0`.
  - Include `name`, `sourceKind`, optional `rank`, resolved weapon label (from `snapshot.weapons[action.weaponIndex]` when defined), `weaponAccuracy`, `accuracyModifier`, `scalingAccuracyBonus`, `effectiveAccuracy`, `damageDice`, `weaponMultiplier`, `globalMultiplier`, resolved power bonus/multiplier, `extraDamageFlat`, and any `hooks` with `source === 'augment'`.
  - Append any matching `augmentMetadata` entries (`deferred: true` rendered with `[deferred: <conditionKind>, excessRank=<n>]`).
  - For non-attack actions (`kind !== 'attack'`), print `name`, `kind`, and `sourceKind`.
- In `explainCharacter` at `L457`, print `formatSnapshotActions(options.buildContext.snapshot, options.buildContext.augmentMetadata)` line-by-line when `options.buildContext?.snapshot` is present; keep `explainCreatureAttacks(creature)` for non-build (monster) invocations.
- **Keep** the existing `--- Snapshot Weapons & Strikes ---` section (`formatSnapshotWeapons`, `L528-546`, called at `L550`) unchanged as a compact weapon-baseline summary alongside `--- Attack Accuracy & Damage ---`.

### §2.5 `loonette.json` Manual Augments (`typescript/data/builds/custom/loonette.json`)

- Move these 5 emoji-prefixed entries from `abilities.unmappedRaw` (`L80-91`) into `abilities.maneuvers` as canonical names (noting `build_normalizer.ts:183-210` already sanitizes and deduplicates `unmappedRaw` entries via `pushUniqueString`, so moving them avoids confusion and satisfies pre-normalization validation):
  - `"💥 Ground Slam"` → `"Ground Slam"`
  - `"👊 Forceful Smash"` → `"Forceful Smash"`
  - `"💫 Wild Swing"` → `"Wild Swing"`
  - `"⚔️ Cascading Crush"` → `"Cascading Crush"`
  - `"💪 Ostentatious Flex"` → `"Ostentatious Flex"`
- Retain the remaining 5 entries in `abilities.unmappedRaw`:
  - `"😡💢 Aggravated Violence"`, `"🏃🏿‍♀️ Savage Rush"`, `"💞 Luring Song"`, `"🕊️ Soaring Flight"`, `"😡 Rage"`.
- Add `abilities.augments`:
  ```json
  "augments": [
    { "augment": "Overpowering Maneuver", "targetAbility": "Ground Slam" },
    { "augment": "Overpowering Maneuver", "targetAbility": "Forceful Smash" },
    { "augment": "Overpowering Maneuver", "targetAbility": "Wild Swing" }
  ]
  ```
  (All 3 are rank 1 maneuvers under `PrimalWarrior` rank 3 → derived `excessRank: 2`.)

---

## §3 Ordered Steps

### Step 1: Opt-Out Maneuver Default Scaling & Bind Strike `weaponIndex`
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/character_sheet/creature.ts` (lines 223–228 and 547–579 only)
  - `typescript/src/builds/build_loader.ts` (line 338)
  - `typescript/src/combat/ability_adapter.ts` (lines 360–445)
  - `typescript/src/combat/ability_adapter.test.ts`
  - `typescript/src/builds/static_passives.test.ts`
- **Checklist:**
  - [x] Add dedicated `AddManeuverOptions = MonsterAbilityOptions & { defaultScaling?: boolean }` in `creature.ts:219-229` (leaving `MonsterNonweaponAbilityOptions` and `MonsterAbilityOptions` untouched), use it on `addManeuver` (`creature.ts:547-579`), and guard implicit `scaling = 'damage'` with `if (defaultScaling && !scaling)` (default `true`).
  - [x] Pass `{ defaultScaling: false }` in `build_loader.ts:338` for `spec.abilities.maneuvers` (leave `Elite Cleanse` at `L331` at default) with a brief inline comment explaining why builds opt out.
  - [x] Compute `resolvedWeaponIndex = resolvedWeapon ? weapons.indexOf(resolvedWeapon) : -1` in `ability_adapter.ts:360-445`, attach `weaponIndex: resolvedWeaponIndex` on the strike branch (`if (isStrike && !isDamageRankAbility && resolvedWeapon)`) when `>= 0`, and add a short comment documenting main-hand binding and `-1` fallback when `findWeaponSnapshot` synthesizes a weapon (non-strike/`isDamageRankAbility` branches stay unbound; `bindWeaponIndicesOnSnapshot` remains for `sourceKind === 'weapon'`).
  - [x] Add unit test in `ability_adapter.test.ts` verifying: (a) strike actions get `weaponIndex: 0` when matching `weapons[0]` (and `>= 0` for named weapons), (b) `addManeuver(..., { defaultScaling: false })` omits implicit `scaling: 'damage'` while default `addManeuver` retains it.
  - [x] Add unit test in `static_passives.test.ts` verifying plural `'talons'` + `Weapon Focus (talons)` updates strike maneuvers **exactly once** (`weaponAccuracy: 2`, `damageDice: '1d8'`, not doubled to `+3`/`1d10`), while preserving dual-wield identical-weapon isolation (`static_passives.test.ts:211-265`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/character_sheet/creature.ts src/builds/build_loader.ts src/combat/ability_adapter.ts src/combat/ability_adapter.test.ts src/builds/static_passives.test.ts; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/combat/ability_adapter.test.ts src/builds/static_passives.test.ts } ; if ($LASTEXITCODE -eq 0) { npm.cmd run typecheck }`
- **Wave / Final Gate:** None (inline wave)
- **Model:** `inherit`

### Step 2: Defer Target-Gated Augment Conditions & Expose `augmentMetadata`
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/material_augment_adapter.ts`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/materials_augments.test.ts`
- **Checklist:**
  - [x] Move `AugmentRuntimeMetadata` (with optional `conditionKind?: string`) into `build_spec_types.ts`, add `augmentMetadata?: readonly AugmentRuntimeMetadata[]` to `LoadedBuild` (`L283-289`), and re-export `AugmentRuntimeMetadata` from `material_augment_adapter.ts`.
  - [x] Type `DEFERRED_CONDITIONS` as `ReadonlySet<AugmentCondition['kind']>` in `material_augment_adapter.ts:56-60`, add `'lower_strength_target'`, `'lower_dexterity_target'`, and `'injured_target'`, and add a short comment explaining why `'lower_rank_target'` stays excluded (`Superior Maneuver` base 1× bonus).
  - [x] Attach `...(ir.condition ? { conditionKind: ir.condition.kind } : {})` in `metadata.push(...)` inside `applyCompiledAugmentsToSnapshot`.
  - [x] Declare `let augmentMetadata: AugmentRuntimeMetadata[] = [];` before `if (compiled)` in `build_loader.ts`, assign `augmentMetadata = augmentResult.metadata` at `L504-506`, and spread `...(augmentMetadata.length > 0 ? { augmentMetadata } : {})` onto `loaded` at `L533-539`.
  - [x] Add tests in `materials_augments.test.ts` asserting `Overpowering Maneuver`, `Slick Maneuver`, and `Finishing Maneuver` produce `deferred: true` with matching `conditionKind` and `0` accuracy delta on `snapshot.actions`, while `Superior Maneuver` still applies its 1× base accuracy and extra-damage bonus.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_spec_types.ts src/builds/material_augment_adapter.ts src/builds/build_loader.ts src/builds/materials_augments.test.ts; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/builds/materials_augments.test.ts src/builds/build_loader.test.ts } ; if ($LASTEXITCODE -eq 0) { npm.cmd run typecheck }`
- **Wave / Final Gate:** None (inline wave)
- **Model:** `inherit`

### Step 3: Render Post-Snapshot Actions & Augment Metadata in `explain_character`
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/scripts/explain_character.ts` (`L27-35`, `L457`, `L586-594`, plus new module-level helper)
  - `typescript/src/scripts/explain_character.test.ts` (new focused unit test)
- **Checklist:**
  - [x] Add `readonly augmentMetadata?: readonly AugmentRuntimeMetadata[]` to `BuildExplainContext` (`L27-35`) and pass `loaded.augmentMetadata` in `explainBuildFile` (`L586-594`).
  - [x] Export pure, module-level `formatSnapshotActions(snapshot, augmentMetadata): string[]` (with JSDoc) in `explain_character.ts`, reusing `computeTotalAccuracy` and `floorAwayFromZero` from `@src/combat/combat_math` (`L19, L139-148`) to display post-snapshot non-default actions with resolved `weaponIndex`/weapon name, `weaponAccuracy`, `accuracyModifier`, `scalingAccuracyBonus`, `effectiveAccuracy`, `damageDice`, `weaponMultiplier`, `globalMultiplier`, resolved power bonus/source (respecting `isMagical` and `useHigherPower`), `extraDamageFlat`, `source: 'augment'` hooks, and matching `augmentMetadata` (`[deferred: <conditionKind>, excessRank=<n>]`).
  - [x] In `explainCharacter` at `L457`, print `formatSnapshotActions(...)` when `options.buildContext?.snapshot` is present; keep `explainCreatureAttacks(creature)` for non-build (monster) invocations and keep `formatSnapshotWeapons` (`L528-546`, called at `L550`) unchanged as a compact weapon baseline.
  - [x] Add `explain_character.test.ts` verifying `formatSnapshotActions` output for: (a) strike with bound `weaponIndex` + `mundaneNonProjectileAccuracy` + `computeTotalAccuracy` sum, (b) `useHigherPower` and `isMagical` resolved power bonus via `floorAwayFromZero`, (c) active `source: 'augment'` hook vs. deferred `augmentMetadata` annotation, and (d) non-attack actions.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/explain_character.ts src/scripts/explain_character.test.ts; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/scripts/explain_character.test.ts } ; if ($LASTEXITCODE -eq 0) { npm.cmd run explain_character -- -b .\data\builds\custom\loonette.json --combat-state=in_combat } ; if ($LASTEXITCODE -eq 0) { npm.cmd run typecheck }`
- **Wave / Final Gate:** None (inline wave)
- **Model:** `inherit`

### Step 4: Populate `loonette.json` Augments, Update Tests & Run Full Verification
- **Contracts:** `§2.5`
- **Files:**
  - `typescript/data/builds/custom/loonette.json`
  - `typescript/src/builds/loonette_features.test.ts`
- **Checklist:**
  - [x] Move the 5 emoji-prefixed entries (`"💥 Ground Slam"`, `"👊 Forceful Smash"`, `"💫 Wild Swing"`, `"⚔️ Cascading Crush"`, `"💪 Ostentatious Flex"`) from `abilities.unmappedRaw` (`L80-91`) to canonical names in `abilities.maneuvers` in `loonette.json` (no duplicates post-`build_normalizer.ts:183-210`).
  - [x] Add `abilities.augments` with `Overpowering Maneuver` targeting `"Ground Slam"`, `"Forceful Smash"`, and `"Wild Swing"` (omitting `excessRank` so validator derives `2`).
  - [x] Extend `loonette_features.test.ts` (`loonette.json integration` test) to assert:
    - Zero `UNKNOWN_ABILITY` / `UNKNOWN_AUGMENT` diagnostics.
    - All 6 strike maneuvers in `snapshot.actions` have `weaponIndex: 0`, `weaponAccuracy: 2`, and `damageDice.toString() === '1d8'`.
    - `Ground Slam`, `Forceful Smash`, `Wild Swing`, and `Cascading Crush` have `extraDamageFlat === 0` (no implicit `+2 * excessRank` scaling) and `accuracyModifier` excludes `Overpowering Maneuver` (`Ground Slam: -1`, `Forceful Smash: 0`, `Wild Swing: 0`).
    - `loaded.augmentMetadata` contains 3 `Overpowering Maneuver` entries with `deferred: true`, `conditionKind: 'lower_strength_target'`, and `excessRank: 2`.
  - [x] Run `explain_character -- -b .\data\builds\custom\loonette.json --combat-state=in_combat` and confirm output matches §1 acceptance criteria.
  - [x] Update `compiler_augment_and_weapon_focus_fixes_reference.md` `Status:` to `Completed (<commit>)` (or note uncommitted state if not committed) and flip plan checkboxes with `npm.cmd run plan:check`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/loonette_features.test.ts; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/builds/loonette_features.test.ts src/builds/build_io_and_index.test.ts src/builds/build_validator.test.ts } ; if ($LASTEXITCODE -eq 0) { npm.cmd run explain_character -- -b .\data\builds\custom\loonette.json --combat-state=in_combat }`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run verify`
- **Model:** `inherit`
