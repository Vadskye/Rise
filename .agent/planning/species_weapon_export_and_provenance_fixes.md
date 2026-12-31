# Species Registry, Best-Weapon Selection, Build Export & Provenance Fixes Plan

- **Reference Ledger:** [species_weapon_export_and_provenance_fixes_reference.md](species_weapon_export_and_provenance_fixes_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `2eb90bb5e81ae03427007167723ce20d3a26b760` (Rise).
- **Dirty Working Tree (preserve; do not revert or clobber):**
  - Modified: `.agent/skills/project-plan/SKILL.md`, `bin/rtransfer.ps1`, `typescript/data/builds/custom/loonette.json`, `typescript/data/builds/custom/stanky.json`, `typescript/src/builds/build_domain_validators.ts`, `typescript/src/builds/build_io_and_index.test.ts`, `typescript/src/builds/build_loader.test.ts`, `typescript/src/builds/build_loader.ts`, `typescript/src/builds/build_spec_types.ts`, `typescript/src/builds/build_validator.test.ts`, `typescript/src/builds/build_validator.ts`, `typescript/src/builds/compiler_adapter.ts`, `typescript/src/builds/material_augment_adapter.ts`, `typescript/src/builds/materials_augments.test.ts`, `typescript/src/builds/static_passives.test.ts`, `typescript/src/character_sheet/build_exporter.test.ts`, `typescript/src/character_sheet/creature.ts`, `typescript/src/character_sheet/sheet_worker.ts`, `typescript/src/combat/ability_adapter.test.ts`, `typescript/src/combat/ability_adapter.ts`, `typescript/src/combat/action_economy.test.ts`, `typescript/src/combat/action_economy.ts`, `typescript/src/combat/combat_context.test.ts`, `typescript/src/combat/combat_context.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/combat/combat_types.ts`, `typescript/src/monsters/equipment.ts`, `typescript/src/scripts/balance_diagnostics.test.ts`, `typescript/src/scripts/balance_diagnostics.ts`, `typescript/src/scripts/explain_character.ts`, `typescript/src/scripts/run_benchmark_combats.ts`, `typescript/src/scripts/simulate_fight.ts`.
  - Untracked: `.agent/planning/compiler_augment_and_weapon_focus_fixes.md`, `.agent/planning/compiler_augment_and_weapon_focus_fixes_reference.md`, `.agent/planning/loonette_build_accuracy.md`, `.agent/planning/loonette_build_accuracy_reference.md`, `typescript/src/builds/loonette_features.test.ts`, `typescript/src/builds/species_registry.ts`, `typescript/src/scripts/explain_character.test.ts`.
- **Baseline Gate:** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` — `[PASS]` on all 4 gates (`eol`: 550 files LF, `feats-lock`: 89 feats / 428 features / 32 embedded abilities / `sha256=4e5e899e7f5c`, `typecheck`: 0 errors, `lint`: 0 errors, 0 warnings).
- **Session & Worker Protocol:**
  - Never read `typescript/src/character_sheet/creature.ts` or `sheet_worker.ts` whole; use `rg -n` + `StartLine`/`EndLine` slices.
  - Omit `species_weapon_export_and_provenance_fixes_reference.md` from execution worker briefs; attach only to Phase 5 reviewers or spike debugging.
  - Give `plan-worker` briefs only the step checklist, relevant `§2` contract section(s), listed file paths/line ranges, and Worker Gate; instruct workers **not** to re-read the full plan or unrelated skills/docs.
  - Finish all edits in a step before running `npx.cmd prettier --write <touched-files>` and targeted `vitest` tests; run `npm.cmd run plan:check -- ...` to toggle checkboxes instead of echoing multi-line checklists.
  - Pre-flight check: Step 1 edits `build_spec_types.ts` (shared schema); Wave 1 finishes and passes `typecheck` before Wave 2 spawns parallel workers.
  - Stop and flag if `HEAD`, a `§2` contract, or a baseline test suite diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/species_weapon_export_and_provenance_fixes.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`parallel`:** Dispatch each step via `invoke_subagent` with `TypeName: "plan-worker"` and `Model: "Gemini Helium (Medium)"`. Wait for both workers, run the Coordinator Wave Gate, then proceed to Wave 3.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | prettier + `build_loader.test.ts`, `build_validator.test.ts`, `species_parity.test.ts` + `typecheck` |
| 2 | Step 2, Step 3 | `parallel` | Wave 1 | Yes (0 overlap) | `Gemini Helium (Medium)` | workers: prettier + targeted vitest; Coordinator: `typecheck` + `lint` |
| 3 | Step 4 | `inline` | Wave 2 | — | `inherit` | prettier + `explain_character.test.ts`, `compiler_adapter.test.ts` + `explain_character` smoke + `typecheck` |
| 4 | Step 5 | `inline` | Wave 3 | — | `inherit` | `explain_character` on 3 custom builds + full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Resolve the five verified discrepancies surfaced by `stanky.json` across the species registry, compiler passive lowering, build normalization/export, default weapon selection, and explainer provenance output:
1. Populate all 7 common species (`human`, `dwarf`, `elf`, `halfling`, `kobold`, `mixed`, `orc`) alongside existing `harpy` in `SPECIES_REGISTRY`, add optional `identity.speciesAttributeChoices`, model `dwarf` `Slow and Steady` armor-speed-penalty cancellation, and emit `UNKNOWN_SPECIES` warnings for unregistered species.
2. Fix `passive_feat_rules.ts:736` so `Barbaric Ancestry:6:0` (`Blood of My Ancestors`) emits `derived_stat: vital_rolls` instead of a discarded `roll_rule`.
3. Stop `build_normalizer.ts` from silently discarding magic equipment prefixes/suffixes (emit `EQUIPMENT_MODIFIER_STRIPPED` warnings), extract trailing parenthetical feat `subChoice` in both `sheet_worker.ts` Roll20 exports and `build_normalizer.ts`, and infer `identity.speciesAttributeChoices` in `sheet_worker.ts` from species-named `repeating_permanentmodifiers` rows (excluding fixed species attribute deltas).
4. Keep shields in `snapshot.weapons` and replace fixed `weapons[0]` selection with a shared heuristic helper (`expectedDiceDamage + powerMultiplier * mundanePower + effectiveAccuracy * 1.5`) evaluated **after** `Weapon Focus`/material snapshot mods apply, rebinding auto-selected strikes in `build_loader.ts`.
5. Tag every `CombatActionSpec` with `provenance?: 'compiled' | 'legacy'`, render action provenance in `explain_character.ts`, and note when non-static archetype abilities used the legacy parser.

**Measurable Acceptance Criteria:**
1. `SPECIES_REGISTRY` holds 8 entries (`human`, `dwarf`, `elf`, `halfling`, `kobold`, `mixed`, `orc`, `harpy`). On `stanky.json`, Dwarf applies `+1` Con (`1 → 2`), `+1` Wil (`0 → 1`), `-1` Dex (`5 → 4`), and `Slow and Steady` (`speed` stays `20` via `-10` Dwarf + `+10` armor offset); `maximum_stamina` matches snapshot `7`, `magical_power` matches snapshot `6`, and `fortitude` moves from `11` to `12`.
2. `feat_feature:Barbaric Ancestry:6:0` lowers to both `{ kind: 'derived_stat', stat: 'vital_rolls', value: 1 }` and `{ kind: 'derived_stat', stat: 'durability', value: 2 }`. On `stanky.json`, `vital_rolls` becomes `3` (`+2` body armor `+1` Barbaric Ancestry).
3. Normalizing `"Fortifying Breastplate"`, `"brigandine armor of transfusion"`, or `"Lucky Brutish Heavy Pick"` emits `WARNING [EQUIPMENT_MODIFIER_STRIPPED]` while still resolving canonical base names; `"shield" → "standard shield"` and case/emoji-only differences emit zero warning. Exporting or normalizing `"Weapon Focus (heavy pick)"` yields `{ name: 'Weapon Focus', subChoice: 'heavy pick' }`. Exporting a Roll20 sheet with species-named permanent modifier rows (e.g., `"human"` with `dexterity +1, strength +1`, `"Elf"` with `constitution -1, perception +1`, `"Mixed Species"` with `strength +1, intelligence -1`) populates `identity.speciesAttributeChoices` with only the chosen deltas (omitting fixed deltas and omitting the field for `dwarf`).
4. On `stanky.json`, `standard shield` remains in `snapshot.weapons`, and all three auto-bound fighter strikes (`Disciplined Blow`, `Adaptive Blow`, `Sentinel's Challenge`) bind to `heavy pick[1]` (`2d8`, `weaponAccuracy=+0`, `powerMultiplier=1.0`) rather than `standard shield[0]` (`1d4`).
5. `explain_character` prints `[legacy]` / `[compiled]` provenance on every action under `--- Attack Accuracy & Damage ---` and emits a legacy-parser note when `compiled.actions.length === 0` while legacy archetype/feat actions are present.
6. Full `npm.cmd run verify` passes with zero errors or regressions across all gates.

**Non-Goals:**
- Do **not** model magic armor enchantments (e.g., `Fortifying Armor`'s `Con >= 3` gate) or active item effects inside `BuildEquipment` in this plan.
- Do **not** edit `character_sheet/creation_page.py` or add new Roll20 HTML sheet inputs for feat `subChoice` or `vital_wound_count`.
- Do **not** change `stanky.json`, `loonette.json`, or `sevrin.json` fixtures (verify against existing files read-only).
- Do **not** change `Creature.getEquipment()` return order (`latex/monsters/convert_monster_to_latex.ts` and `explain_monster.ts` depend on it).
- Do **not** alter `action_ai.ts:539` dual-strike pairing (only fires when `!hasShield`).
- Do **not** add uncommon species beyond existing `harpy`.

**Why:**
- Keeping `SpeciesDefinition` strictly declarative with optional `speciesAttributeChoices` prevents double-applying pick-one bonuses on older Roll20 exports that omitted the field while letting new exports infer choices automatically from species-named permanent modifier rows.
- Evaluating `selectBestWeaponIndex` **after** `applySnapshotPassives` / materials ensures `Weapon Focus` and material modifiers factor into weapon selection, while keeping `standard shield` in `snapshot.weapons` preserves shield-bash availability.
- Emitting `EQUIPMENT_MODIFIER_STRIPPED` warnings surfaces dropped enchantments immediately without breaking existing builds in non-strict mode.

**Risks / Invariants:**
- **Zero-regression `human` default:** When `identity.speciesAttributeChoices` is omitted on `human` or `mixed` (e.g., on older exports like existing `sevrin.json` before re-export), emit no warning and apply zero attribute deltas. New Roll20 exports infer `identity.speciesAttributeChoices` from matching `repeating_permanentmodifiers` rows.
- **Dual-wield & explicit weapon preservation:** `rebindUnboundStrikeActions()` must touch **only** actions with `weaponBinding === 'auto'`; explicitly bound weapons (e.g., `Hammer Blow` with `weapon: 'warhammer'`) and synthesized fallback strikes (`weaponIndex === undefined`) remain untouched.
- **No Roll20 bundle imports:** `sheet_worker.ts` must keep its 6-line `extractFeatSubChoice` helper and compact `inferSpeciesAttributeChoices` map inline rather than importing from `src/builds/` (sync covered by `build_exporter.test.ts`).
- **Reversibility:** All schema additions (`speciesAttributeChoices`, `weaponBinding`, `provenance`, two warning codes) are strictly optional/additive.

---

## §2 Concrete Contracts

### §2.1 `SpeciesDefinition` & `CharacterBuildSpec.identity` (`species_registry.ts`, `build_spec_types.ts`)

```ts
// src/builds/species_registry.ts
export interface SpeciesAttributeChoiceRule {
  /** Number of distinct attributes the player picks. */
  readonly count: number;
  /** Signed delta applied per picked attribute (+1 or -1). */
  readonly delta: 1 | -1;
  /** Allowed attributes for the choice; 'any' allows all 6 Rise attributes. */
  readonly options: readonly RiseAttribute[] | 'any';
  /** When true, omitting `speciesAttributeChoices` does not warn (e.g. baked into Roll20 baseAttributes). */
  readonly optionalWithoutWarning?: boolean;
}

export interface SpeciesDefinition {
  readonly id: string;
  readonly attributes: Partial<BuildAttributes>;
  readonly attributeChoices?: readonly SpeciesAttributeChoiceRule[];
  readonly usesBarding: boolean;
  /** When true (Dwarf Slow and Steady), neutralize negative `body_armor_speed` penalties. */
  readonly ignoresArmorSpeedPenalty?: boolean;
  readonly basePassives: readonly CreaturePassiveMod[];
}
```

Exact 7 common species entries (grounded in `comprehensive_codex/CommonSpecies.tex:6-159`):
- `human`: `attributes: {}`, `usesBarding: false`, `attributeChoices: [{ count: 2, delta: 1, options: 'any', optionalWithoutWarning: true }]`, `basePassives: []`.
- `dwarf`: `attributes: { constitution: 1, willpower: 1, dexterity: -1 }`, `usesBarding: false`, `ignoresArmorSpeedPenalty: true`, `basePassives: [{ kind: 'derived_stat', stat: 'speed', value: -10, sourceKey: 'species:dwarf:Slow and Steady' }]`.
- `elf`: `attributes: { constitution: -1 }`, `usesBarding: false`, `attributeChoices: [{ count: 1, delta: 1, options: ['dexterity', 'perception'] }]`, `basePassives: []`.
- `halfling`: `attributes: { strength: -1 }`, `usesBarding: false`, `attributeChoices: [{ count: 1, delta: 1, options: ['dexterity', 'willpower'] }]`, `basePassives: [{ kind: 'derived_stat', stat: 'reflex', value: 1, sourceKey: 'species:halfling:Nimble Combatant' }, { kind: 'derived_stat', stat: 'mental', value: 1, sourceKey: 'species:halfling:Stout-Hearted' }]`.
- `kobold`: `attributes: { strength: -1 }`, `usesBarding: false`, `attributeChoices: [{ count: 1, delta: 1, options: ['dexterity', 'intelligence'] }]`, `basePassives: [{ kind: 'derived_stat', stat: 'mundane_power', value: 1, sourceKey: 'species:kobold:Draconic Power' }, { kind: 'derived_stat', stat: 'magical_power', value: 1, sourceKey: 'species:kobold:Draconic Power' }, { kind: 'derived_stat', stat: 'durability', value: 1, sourceKey: 'species:kobold:Resilient Scales' }]`.
- `mixed`: `attributes: {}`, `usesBarding: false`, `attributeChoices: [{ count: 1, delta: 1, options: 'any', optionalWithoutWarning: true }, { count: 1, delta: -1, options: 'any', optionalWithoutWarning: true }]`, `basePassives: []`.
- `orc`: `attributes: { strength: 1 }`, `usesBarding: false`, `attributeChoices: [{ count: 1, delta: -1, options: ['dexterity', 'intelligence'] }]`, `basePassives: []`.
- `harpy`: unchanged existing entry.

Additions to `src/builds/build_spec_types.ts`:
- On `CharacterBuildSpec['identity']`: `speciesAttributeChoices?: Partial<BuildAttributes>;` (values must be `1`, `-1`, or omitted, validated directly against each `SpeciesAttributeChoiceRule` — cleanly disambiguates `mixed`'s one `+1` and one `-1` with zero positional ambiguity).
- On `BuildDiagnostic['code']`: add `'UNKNOWN_SPECIES' | 'EQUIPMENT_MODIFIER_STRIPPED'`.

### §2.2 Feat Sub-Choice & Normalization Helpers (`build_normalizer.ts`, `sheet_worker.ts`)

```ts
// Shared behavior (inline copy in sheet_worker.ts to avoid Roll20 bundle import from src/builds/):
// Matches trailing `(<non-empty text>)` e.g. "Weapon Focus (heavy pick)" -> { name: "Weapon Focus", subChoice: "heavy pick" }.
export function splitFeatSubChoice(rawName: string): { name: string; subChoice?: string };

// build_normalizer.ts: keep existing resolveEquipmentCanonicalName() string return unchanged;
// add internal helper returning stripped text so normalizeBuildSpec(raw, diagnostics?) emits
// warning code 'EQUIPMENT_MODIFIER_STRIPPED' when sanitized lowercase input !== matched canonical name
// (excluding exact aliases in SHIELD_EXACT_ALIASES such as "shield" -> "standard shield").
export function normalizeBuildSpec(raw: unknown, diagnostics?: BuildDiagnostic[]): unknown;

// Inline in sheet_worker.ts (no Roll20 bundle imports from src/builds/):
// Matches `repeating_permanentmodifiers` rows whose lowercase trimmed `name` equals `species`
// (or `mixed species` for `mixed`) or starts with it followed by a non-alphanumeric delimiter
// (e.g., `"human"`, `"Elf"`, `"Dwarf, cont"`, `"Mixed Species"`). Sums the 6 Rise attribute
// deltas, subtracts fixed species deltas (`elf`: -1 con, `halfling`/`kobold`: -1 str, `orc`: +1 str),
// and validates against the 6 choice-bearing common species rules (`human`, `elf`, `halfling`,
// `kobold`, `mixed`, `orc`). Returns `undefined` for fixed-only species (`dwarf`, `harpy`), when
// no matching rows exist, or when residual deltas don't match the species' choice rules.
function inferSpeciesAttributeChoices(
  species: string,
  permanentModifiers: ReadonlyArray<{
    name: string;
    stats: ReadonlyArray<{ statistic: string; value: number }>;
  }>,
): Partial<Record<RiseAttribute, 1 | -1>> | undefined;
```

### §2.3 Best-Weapon Selection Helper (`src/combat/weapon_selection.ts` [new])

```ts
import type { WeaponSnapshot } from '@src/combat/combat_types';

export interface SelectBestWeaponOptions {
  /** Attacker mundane power used to weight 0.5x vs 1.0x power-multiplier weapons. Defaults to 0. */
  readonly mundanePower?: number;
  /** Exclude projectile weapons (e.g., melee-only strikes). Defaults to false. */
  readonly excludeProjectile?: boolean;
}

/**
 * Computes weapon attack score under the simple heuristic:
 * expected dice damage + (powerMultiplier * mundanePower) + (weapon.accuracy * 1.5).
 */
export function scoreWeaponSnapshot(
  weapon: WeaponSnapshot,
  mundanePower = 0,
): number;

/**
 * Returns the 0-based index of the highest-scoring weapon in `weapons` (-1 when empty or all filtered).
 * Ties break by first non-shield weapon (`!isShieldName`), then lowest index.
 */
export function selectBestWeaponIndex(
  weapons: readonly WeaponSnapshot[],
  options?: SelectBestWeaponOptions,
): number;
```

- On `AttackActionSpec` (`src/combat/combat_types.ts`): add `weaponBinding?: 'explicit' | 'auto';`.
- `isShieldName` checks `SHIELDS.has(weapon.name.trim().toLowerCase() as Shield)` (reusing `@src/monsters/equipment` — zero duplicated shield lists).
- Note on `expectedDiceDamage`: call the existing `weapon.damageDice.averageDamage()` method (`src/core_mechanics/dice_pool.ts:135-147`), which handles `maximized`, `multiplier`, `flatModifier`, and `weak`.

### §2.4 Action Provenance (`combat_types.ts`, `combat_scenario.ts`, `compiler_adapter.ts`, `explain_character.ts`)

- On `BaseActionSpec` (`src/combat/combat_types.ts`): add `provenance?: 'compiled' | 'legacy';`.
- `buildSnapshotForCreature()` (`src/combat/combat_scenario.ts:62-68`): stamp `provenance: 'legacy'` on actions adapted from `creature.getActiveAbilities()`.
- `translateActionIr()` (`src/builds/compiler_adapter.ts`): stamp `provenance: 'compiled'` on every compiled `AttackActionSpec`, `HealActionSpec`, and `SelfBuffActionSpec`.
- `formatSnapshotActions()` (`src/scripts/explain_character.ts:52-189`): include `action.provenance` in the action header tag list (e.g., `(maneuver, rank 3, legacy, weapon=heavy pick[1])`), and in `formatCompilerSummary()` print a single explanatory note when `compiled.actions.length === 0` and any snapshot action has `provenance === 'legacy'`.

---

## §3 Steps

### Step 1: Common Species Registry, `speciesAttributeChoices` & Diagnostic Codes
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/species_registry.ts`
  - `typescript/src/builds/build_domain_validators.ts`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/build_loader.test.ts`
- **Checklist:**
  - [x] Add `speciesAttributeChoices?: Partial<BuildAttributes>` to `CharacterBuildSpec['identity']` and add `'UNKNOWN_SPECIES' | 'EQUIPMENT_MODIFIER_STRIPPED'` to `BuildDiagnostic['code']` in `build_spec_types.ts`.
  - [x] Expand `SpeciesDefinition` (`attributeChoices?`, `ignoresArmorSpeedPenalty?`) and populate all 7 common species (`human`, `dwarf`, `elf`, `halfling`, `kobold`, `mixed`, `orc`) verbatim from `§2.1` while keeping `harpy` unchanged in `species_registry.ts`.
  - [x] In `build_domain_validators.ts` (`validateBaseClass`), emit `WARNING [UNKNOWN_SPECIES]` when `identity.species` is a non-empty string not found via `getSpeciesDefinition()`; validate `identity.speciesAttributeChoices` entries against `speciesDef.attributeChoices` (reject invalid attribute/delta with `SCHEMA_ERROR`; warn `UNKNOWN_SPECIES` only if unknown).
  - [x] In `build_loader.ts:274-305` and post-recalc (`lines 354-370`): apply `speciesAttributeChoices` deltas pre-recalc alongside `speciesDef.attributes` and `speciesDef.basePassives`; when `speciesDef.ignoresArmorSpeedPenalty` is true and `(creature.body_armor_speed ?? 0) < 0`, add `{ kind: 'derived_stat', stat: 'speed', value: -(creature.body_armor_speed ?? 0), sourceKey: 'species:${speciesDef.id}:Slow and Steady:armor_offset' }`.
  - [x] Add concise JSDoc/inline invariant comment in `build_loader.ts` explaining why `Slow and Steady` cancels `body_armor_speed` via an explicit offset rather than modifying `sheet_worker.ts`'s shared `speed` formula.
  - [x] Add tests in `build_loader.test.ts` covering: Dwarf (`+1 Con, +1 Wil, -1 Dex`, breastplate speed stays `20`), Elf/Halfling/Kobold/Orc fixed + chosen attribute deltas, Halfling/Kobold base passives (`reflex`/`mental`, `mundane_power`/`magical_power`/`durability`), Human with omitted `speciesAttributeChoices` (zero warning, zero delta), Mixed (`+1`/`-1`), and unknown species (`WARNING [UNKNOWN_SPECIES]`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_spec_types.ts src/builds/species_registry.ts src/builds/build_domain_validators.ts src/builds/build_loader.ts src/builds/build_loader.test.ts; npx.cmd vitest run src/builds/build_loader.test.ts src/builds/build_validator.test.ts src/builds/species_parity.test.ts; npm.cmd run typecheck`
- **Wave / Final Gate:** Must pass `typecheck` before launching Wave 2.
- **Model:** `inherit`

### Step 2: `vital_rolls` Lowering Fix, Equipment-Modifier Warnings & Feat `subChoice` Export
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/compiler/parser/passive_feat_rules.ts`
  - `typescript/src/compiler/lower/feat_passive_lower.test.ts`
  - `typescript/src/builds/build_normalizer.ts`
  - `typescript/src/builds/build_validator.ts`
  - `typescript/src/builds/build_validator.test.ts`
  - `typescript/src/character_sheet/sheet_worker.ts`
  - `typescript/src/character_sheet/build_exporter.test.ts`
- **Checklist:**
  - [x] In `passive_feat_rules.ts:734-738`, replace `{ kind: 'roll_rule', rule: 'action_economy', value: n(m[1]), note: 'vital_roll_bonus' }` with `{ kind: 'derived_stat', stat: 'vital_rolls', value: n(m[1]) }`. Update/add test assertions in `feat_passive_lower.test.ts` verifying `feat_feature:Barbaric Ancestry:6:0` emits both `vital_rolls: 1` and `durability: 2`.
  - [x] In `build_normalizer.ts`: add `splitFeatSubChoice(rawName)` and apply it during feat canonicalization (only when `entry.subChoice` is not already set); add optional `diagnostics?: BuildDiagnostic[]` parameter to `normalizeBuildSpec(raw, diagnostics)` and emit `WARNING [EQUIPMENT_MODIFIER_STRIPPED]` when `bodyArmor`, `shield`, or `weapons` entries lose prefix/suffix text during token-boundary matching (skip exact aliases in `SHIELD_EXACT_ALIASES` and case/emoji-only differences). Keep `resolveEquipmentCanonicalName()` returning `string`.
  - [x] In `build_validator.ts:186-189`, collect normalization diagnostics into a local array passed to `normalizeBuildSpec(raw, normDiagnostics)` and prepend them to `validateNormalizedBuildSpec(normalized).diagnostics`.
  - [x] In `sheet_worker.ts:3763-3769` (`handleBuildExport`), inline the 6-line trailing-parenthetical `splitFeatSubChoice` helper (with a 1-line comment referencing `build_normalizer.ts` and Roll20 bundle isolation) and emit `{ name, subChoice }` when a feat name has a trailing `(...)` sub-choice. Also inline `inferSpeciesAttributeChoices(species, permanentModifiers)` right inside `handleBuildExport` (immediately after the `modifiers` loop around `line 4020`, with a 1-line comment noting `species_registry.ts` parity and Roll20 bundle isolation) and attach `identity.speciesAttributeChoices` when defined. Do not modify any other section of `sheet_worker.ts`.
  - [x] Add focused unit tests in `build_validator.test.ts` (`"Fortifying Breastplate"`, `"brigandine armor of transfusion"`, `"Lucky Brutish Heavy Pick"` emit `EQUIPMENT_MODIFIER_STRIPPED`; `"shield"` and `"Talons"` do not; `"Weapon Focus (heavy pick)"` extracts `subChoice`) and `build_exporter.test.ts` (`repeating_feats` with `"Weapon Focus (heavy pick)"` exports `name: 'Weapon Focus', subChoice: 'heavy pick'`, plain `"Toughness"` omits `subChoice`; `inferSpeciesAttributeChoices` cases for `human` `{ dexterity: 1, strength: 1 }`, `elf` `{ perception: 1 }` stripping fixed `constitution: -1`, `mixed` `"Mixed Species"` `{ strength: 1, intelligence: -1 }`, `dwarf` `"Dwarf"` + `"Dwarf, cont"` omitted, and malformed extra delta omitted).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/passive_feat_rules.ts src/compiler/lower/feat_passive_lower.test.ts src/builds/build_normalizer.ts src/builds/build_validator.ts src/builds/build_validator.test.ts src/character_sheet/sheet_worker.ts src/character_sheet/build_exporter.test.ts; npx.cmd vitest run src/compiler/lower/feat_passive_lower.test.ts src/builds/build_validator.test.ts src/character_sheet/build_exporter.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint` after Wave 2 completes.
- **Model:** `Gemini Helium (Medium)`

### Step 3: Heuristic Best-Weapon Selection & Post-Passive Strike Rebinding
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/combat/weapon_selection.ts` [new]
  - `typescript/src/combat/weapon_selection.test.ts` [new]
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/ability_adapter.ts`
  - `typescript/src/combat/ability_adapter.test.ts`
  - `typescript/src/combat/parse_attack_effect.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/build_loader.test.ts`
- **Checklist:**
  - [x] Create `src/combat/weapon_selection.ts` exporting `scoreWeaponSnapshot`, `selectBestWeaponIndex`, and `rebindUnboundStrikeActions(snapshot)` (for every action with `action.kind === 'attack' && action.isStrike && action.weaponBinding === 'auto'`, selects best weapon using `mundanePower: snapshot.mundanePower` and `excludeProjectile: false`, always re-syncing weapon-derived fields even when `bestIdx === action.weaponIndex` so post-passive mutations propagate: `weaponIndex`, `weaponAccuracy = weapon.accuracy`, `damageDice = weapon.damageDice`, `powerMultiplier = weapon.powerMultiplier`, `isProjectile = weapon.isProjectile`, `sweepingCount = weapon.sweepingCount`, `isRanged = weapon.isRanged || hasAbilityTag(action, 'ranged')`, `critAccuracyBonus = weapon.critAccuracyBonus + (!weapon.isKeen && hasAbilityTag(action, 'keen') ? 2 : 0)` (avoids double-counting Keen already included on `weapon.critAccuracyBonus` at `ability_adapter.ts:140`), `impactMissThreshold = weapon.isImpact || hasAbilityTag(action, 'impact') ? 5 : 0`, `isSubdual = weapon.rawTags.includes('Subdual') || hasAbilityTag(action, 'subdual')` — reusing `normalizeTagString` from `@src/core_mechanics/tag_utils` and `SHIELDS` from `@src/monsters/equipment`).
  - [x] Add `weaponBinding?: 'explicit' | 'auto'` on `AttackActionSpec` in `combat_types.ts`.
  - [x] In `ability_adapter.ts:365-374`: set `weaponBinding: 'explicit'` when `cloned.weapon` was specified; when unbound (`isStrike && weapons.length > 0`), call `selectBestWeaponIndex(weapons, { mundanePower: creature.mundane_power })` and set `weaponBinding: 'auto'`.
  - [x] In `parse_attack_effect.ts:37-44`: when `weapons.length > 1`, leave `ability.weapon` undefined so `adaptActiveAbilityToActionSpec` chooses the best weapon (existing `weapons.length === 1` behavior preserved; update inline comment to clarify).
  - [x] In `combat_turn.ts:663` (`Retaliate`): pick weapon via `selectBestWeaponIndex(actorSnapshot.weapons, { mundanePower: actorSnapshot.mundanePower, excludeProjectile: true })` (falling back to `weapons[0]` if all are projectile).
  - [x] In `build_loader.ts` (inside `withLoadedBuild`, immediately **after** `applySnapshotPassives` and `applyCompiledMaterialsToSnapshot`, **before** `applyCompiledAugmentsToSnapshot`): call `rebindUnboundStrikeActions(snapshot)` so `Weapon Focus` and material upgrades influence best-weapon selection and propagate to auto-bound strikes. Add a 2-line invariant comment explaining this ordering.
  - [x] Write `weapon_selection.test.ts` (Stanky shield vs heavy pick vs crossbow vs shorthammer, `Weapon Focus` flip case, accuracy-vs-damage `1.5` threshold, shield tie-breaker, `excludeProjectile`, empty array returns `-1`, explicit `weaponBinding` untouched). Update/add assertions in `ability_adapter.test.ts` and `build_loader.test.ts` verifying auto-bound strikes pick `heavy pick` over `standard shield` while `standard shield` stays in `snapshot.weapons`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/weapon_selection.ts src/combat/weapon_selection.test.ts src/combat/combat_types.ts src/combat/ability_adapter.ts src/combat/ability_adapter.test.ts src/combat/parse_attack_effect.ts src/combat/combat_turn.ts src/builds/build_loader.ts src/builds/build_loader.test.ts; npx.cmd vitest run src/combat/weapon_selection.test.ts src/combat/ability_adapter.test.ts src/builds/build_loader.test.ts src/builds/static_passives.test.ts src/builds/materials_augments.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint` after Wave 2 completes.
- **Model:** `Gemini Helium (Medium)`

### Step 4: Action Provenance Tagging & `explain_character` Rendering
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/combat_scenario.ts`
  - `typescript/src/builds/compiler_adapter.ts`
  - `typescript/src/scripts/explain_character.ts`
  - `typescript/src/scripts/explain_character.test.ts`
- **Checklist:**
  - [x] Add `provenance?: 'compiled' | 'legacy'` to `BaseActionSpec` in `combat_types.ts`.
  - [x] In `combat_scenario.ts:62-68`, stamp `provenance: 'legacy'` onto actions produced by `adaptActiveAbilityToActionSpec(...)` (leave `default` and `elite_default` un-stamped).
  - [x] In `compiler_adapter.ts` (`translateActionIr`), stamp `provenance: 'compiled'` on all three returned `CombatActionSpec` branches (`attack`, `heal`, `self_buff`).
  - [x] In `explain_character.ts`: append `action.provenance` inside `headerParts` in `formatSnapshotActions()` when defined, and in `formatCompilerSummary()` print one line noting legacy fallback when `compiled.actions.length === 0` and any non-default snapshot action has `provenance === 'legacy'`.
  - [x] Update/add tests in `explain_character.test.ts` verifying `[legacy]` / `legacy` and `compiled` labels render on actions and the compiler-summary note appears only when `compiled.actions` is empty while legacy actions exist.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/combat_types.ts src/combat/combat_scenario.ts src/builds/compiler_adapter.ts src/scripts/explain_character.ts src/scripts/explain_character.test.ts; npx.cmd vitest run src/scripts/explain_character.test.ts src/builds/build_loader.test.ts; npm.cmd run explain_character -- -b .\data\builds\custom\stanky.json --combat-state in_combat; npm.cmd run typecheck`
- **Wave / Final Gate:** None
- **Model:** `inherit`

### Step 5: End-to-End Verification & Reference Closure
- **Contracts:** `None`
- **Files:**
  - `.agent/planning/species_weapon_export_and_provenance_fixes_reference.md`
- **Checklist:**
  - [x] Run `explain_character` smoke checks on `stanky.json`, `loonette.json`, and `sevrin.json` (`--combat-state in_combat`) and verify every acceptance criterion in `§1`:
    - `stanky.json`: `Con 2`, `Wil 1`, `Dex 4`, `speed 20` (Slow and Steady + armor offset), `maximum_stamina 7`, `magical_power 6`, `vital_rolls 3`, `EQUIPMENT_MODIFIER_STRIPPED` warnings on `"Fortifying Breastplate"` and `"Lucky Brutish Heavy Pick"`, `standard shield` still in `snapshot.weapons`, all 3 fighter strikes bound to `heavy pick[1]` (`2d8`, `weaponAcc=+0`, `legacy`).
    - `loonette.json`: `harpy` unchanged, `Weapon Focus` on `talon` preserved, `"Sanctified Garb (barding, x4 attune)"` emits expected `WARNING [EQUIPMENT_MODIFIER_STRIPPED]`, zero new errors.
    - `sevrin.json`: `human` emits zero `UNKNOWN_SPECIES` warning and zero attribute delta; `"brigandine armor of transfusion"` emits `EQUIPMENT_MODIFIER_STRIPPED`.
  - [x] Run full `Set-Location typescript; npm.cmd run verify` and confirm every gate passes (`eol`, `feats-lock`, `typecheck`, `lint`, `prettier-check`, `test`, `validate:stamina`, `validate:monsters`, `lint:latex`).
  - [x] Mark completed checkboxes via `npm.cmd run plan:check` and update `Status:` in `species_weapon_export_and_provenance_fixes_reference.md` to `Completed (<commit>)` with verification summary.
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify`
- **Wave / Final Gate:** Full suite green.
- **Model:** `inherit`
