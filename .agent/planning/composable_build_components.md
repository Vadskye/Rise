# Composable Character Build Components

> Companion evidence & risk ledger: [composable_build_components_reference.md](composable_build_components_reference.md) (do **not** attach to execution worker prompts unless debugging a contract).

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `257b54a86` (`update weapons lockfile`; dirty file: `M typescript/src/scripts/explain_monster.test.ts` — leave untouched).
- **Baseline gates (`typescript/`):** recorded on `23a102cae` prior to `28e11c462` (`remove change detector tests`) and `257b54a86` (`update weapons lockfile`): `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`:
  - `eol`: PASS (594 LF files)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=1cb92d09421b`)
  - `typecheck`: PASS (0 errors, `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: PASS (0 errors, 0 warnings)
- **Baseline measurements (`HEAD`):**
  - `typescript/src/builds/build_normalizer.ts`: `297` lines
  - `typescript/src/builds/build_spec_types.ts`: `313` lines
  - `typescript/src/builds/passive_mod_translator.ts`: `533` lines
  - `typescript/src/scripts/balance_diagnostics.ts`: `1141` lines (monolith — extract matrix expansion out into `src/builds/components/matrix.ts`)
  - `typescript/src/scripts/run_benchmark_combats.ts`: `145` lines
  - All `55` standard-class archetypes (`11 × 5`) compile with `0` unsupported, `0` excluded, `0` errors at rank `7`.
  - All `9` combat styles compile `100%` of maneuvers at odd ranks (`1, 3, 5, 7`) and have `0` maneuvers at even ranks (`2, 4, 6`).
  - `16/22` mystic spheres have `>= 3` compiled spells at every rank `1–7`; `6` spheres fall below `3` at specific ranks (`Enchantment` r1: `2`, `Prayer` r2: `2`, `Revelation` r6: `1`, `Thaumaturgy` r3: `2`, `Toxicology` r7: `2`, `Universal`: r1 `2`, r2 `0`, r3–r5 `1`, r6–r7 `0`).
- **Session protocol:**
  - Prefix every `vitest`, `prettier`, `tsx`, or `npm.cmd` Worker Gate with `Set-Location typescript;`.
  - Run `npx.cmd prettier --write <touched-files>` before targeted tests in every step.
  - Use `npm.cmd run plan:check -- --section "<heading>" ../.agent/planning/composable_build_components.md` (CWD `typescript/`) to flip checkboxes deterministically.
  - Never read or rewrite `typescript/src/character_sheet/creature.ts` or `sheet_worker.ts` whole.
  - Omit `composable_build_components_reference.md` from `plan-worker` briefs; pass only the step checklist, cited `§2` contract, exact file paths, and Worker Gate. Ban workers from re-reading the full plan or unrelated skills.
  - **Stop-and-flag:** Stop and report if `HEAD`, a `§2` contract, or a baseline test expectation diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/composable_build_components.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent`:** Dispatch via `invoke_subagent` with `TypeName: "plan-worker"`, passing only the step checklist, referenced `§2` contract section(s), small template snippets, and Worker Gate. Wait for completion, run the gate, then advance.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | prettier + `vitest run src/builds/components/compose.test.ts` + `typecheck` |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | prettier + `vitest run src/builds/components/compatibility.test.ts src/builds/build_loader.test.ts src/builds/caster_parity.test.ts` |
| 3 | Step 3 | `inline` | Wave 2 | — | `inherit` | prettier + `vitest run src/builds/build_validator.test.ts src/builds/build_loader.test.ts` |
| 4 | Step 4a | `subagent` | Wave 3 | — | `Gemini Helium (Medium)` | prettier + `typecheck` (no delete yet; migrates 6 of 11 class files) |
| 5 | Step 4b | `subagent` | Wave 4 | — | `Gemini Helium (Medium)` | prettier + stock/build/corpus tests + negative `rg` gate on `setCharacterAttributeScaling` in `stock_characters/` |
| 6 | Step 5 | `inline` | Wave 5 | — | `inherit` | prettier + `vitest run src/scripts/balance_diagnostics.test.ts src/builds/components/matrix.test.ts` + CLI smoke + full `verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Split Rise character builds into orthogonal, mix-and-match components so any class can be benchmarked apples-to-apples across identical attributes, archetype slots, armor/shield tiers, weapons, combat styles / mystic spheres, and optional feats — and refactor all `11` standard `stock_characters/*.ts` definitions to compose from those exact same components as a single source of truth.

**Acceptance criteria:**
- `composeBuildSpec(selection)` deterministically builds a valid `NormalizedBuildDraft` for any combination of the `11` standard classes and component inputs at levels `1–21`.
- `resolveMageArmorDelta` applies `armorBonus`/`durabilityBonus` only when no table body armor is worn, and applies `optionalShieldBonus` whenever no physical shield is equipped (regardless of body armor or weapon count).
- Optional `components` block in JSON build files resolves inside `build_normalizer.ts` before validation, with explicit inline fields overriding resolved component fields; all existing `custom/` and `outliers/` JSON builds stay unchanged and valid.
- All `11` `stock_characters/*.ts` files delegate to a single shared `applyStockPresetToCreature` helper backed by `STOCK_CLASS_PRESETS`; `generateStockBuildSpecs()` calls `composeBuildSpec` directly.
- `run_benchmark_combats.ts` supports `--classes`, `--focus`, `--archetypes`, `--body-armor`, `--shield`, `--weapons`, `--abilities`, `--feats`, `--list-components`, and `--max-cells`, emitting structured `components` metadata and compatibility warning counts. Existing default behavior is preserved: **no combinatorial component sweep runs unless a component matrix flag is explicitly passed**.

### Non-Goals

- Curating the ideal area / single-target / debuff spread per mystic sphere and combat style (deferred to a separate follow-up plan; this plan takes the first `3` fully compiled combat abilities per rank).
- Material and item-augment component slots (only archetype-level maneuver augments are modeled).
- Hard legality blocking or auto-filtering of cross-class component combinations (emit non-blocking `warning` diagnostics only).
- Removing `weaponMults` from existing `BuildEquipment` (required by `typescript/data/builds/outliers/*.json`); simply omit it from the new component schema.
- Changing combat AI scoring (`action_ai.ts`), `sheet_worker.ts`, or `stock_characters/misc.ts` (`Target Dummy`).

### Why This Design & Key Risks

- Using `[focus1, focus2]` (3/3/1/1/1/1), ordered `0..3` archetype overrides over per-class `standardArchetypes`, `'none' | ArmorUsageClass` tiers, direct weapon names, and existing sphere/style names eliminates hard-to-remember synthetic preset IDs.
- **Known trade-offs & risks:**
  - Stock character base attributes change from sum `8` (`[3,2,2,1,0,0]`) to sum `10` (`[3,3,1,1,1,1]`); parity/benchmark baselines shift intentionally.
  - "First `3` compiled abilities in file order" is sensitive to array reordering inside sphere/style files until the follow-up curation plan replaces it with explicit curated triples.
  - Matrix sweeps multiply fast; `--max-cells` (default `250`) prevents accidental multi-minute runs.
- **Reversibility:** Fully reversible via git; no persisted schema migration for existing JSON files.

---

## §2 Concrete Contracts

### §2.1 Core Types (`typescript/src/builds/components/types.ts`)

```ts
import type { RiseAlignment, RiseAttribute, RiseCreatureOrigin, RiseCreatureType, RiseSize } from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import type { ArmorUsageClass } from '@src/equipment/armor';
import type { BuildFeatChoice } from '@src/builds/build_spec_types';

export type StockClass =
  | 'barbarian' | 'cleric' | 'druid' | 'fighter' | 'monk' | 'paladin'
  | 'ranger' | 'rogue' | 'sorcerer' | 'votive' | 'wizard';

export type ArmorTier = 'none' | ArmorUsageClass; // 'none' | 'light' | 'medium' | 'heavy'

export interface BuildComponentSelection {
  readonly baseClass: StockClass;
  readonly level: number; // Integer 1..21
  readonly focus?: readonly [RiseAttribute, RiseAttribute]; // Two distinct attributes; defaults to class stock pair
  readonly archetypes?: readonly ClassArchetype[]; // Length 0..3; padded from standardArchetypes
  readonly bodyArmor?: ArmorTier; // Defaults to class stock tier
  readonly shield?: ArmorTier; // Defaults to class stock tier
  readonly weapons?: readonly CanonicalWeaponName[]; // Direct canonical weapon names (includes PLURAL_WEAPONS keys)
  readonly abilities?: string; // Mystic sphere name, combat style name, 'generic_spells', or 'none'
  readonly feats?: readonly BuildFeatChoice[]; // Optional 6th slot; defaults to []
  readonly name?: string;
}

export interface StockClassPreset {
  readonly baseClass: StockClass;
  readonly alignment: RiseAlignment;
  readonly size: RiseSize;
  readonly origin: RiseCreatureOrigin;
  readonly creatureTypes: readonly RiseCreatureType[];
  readonly standardArchetypes: readonly [
    ClassArchetype, ClassArchetype, ClassArchetype, ClassArchetype, ClassArchetype,
  ];
  readonly defaultFocus: readonly [RiseAttribute, RiseAttribute];
  readonly defaultBodyArmor: ArmorTier;
  readonly defaultShield: ArmorTier;
  readonly defaultWeapons: readonly CanonicalWeaponName[];
  readonly defaultAbilities: string; // Sphere/style name or 'generic_spells'
}
```

### §2.2 Registry, Standard Augments & Rules (`typescript/src/builds/components/registry.ts`)

- `STANDARD_ARCHETYPE_AUGMENTS: Partial<Record<Exclude<ClassArchetype, 'Blank'>, string>>` covering all `6` archetypes with `Augmented Maneuvers`:
  - `PrimalWarrior: 'Mighty Maneuver'`
  - `MartialMastery: 'Mighty Maneuver'`
  - `EsotericWarrior: 'Flurry Maneuver'`
  - `WildernessWarrior: 'Mighty Maneuver'`
  - `CombatTrickster: 'Finishing Maneuver'`
  - `PactboundWarrior: 'Mighty Maneuver'`
- `STOCK_CLASS_PRESETS: Record<StockClass, StockClassPreset>` — all `11` classes:
  - `barbarian`: `['PrimalWarrior','BattleforgedResilience','OutlandSavage','Battlerager','Totemist']`, focus `['strength','constitution']`, bodyArmor `'medium'`, shield `'none'`, weapons `['greataxe']`, abilities `'Brute Force'`
  - `cleric`: `['ClericDivineMagic','DivineSpellMastery','DomainInfluence','Healer','Preacher']`, focus `['willpower','perception']`, bodyArmor `'medium'`, shield `'medium'`, weapons `['club']`, abilities `'generic_spells'`
  - `druid`: `['NatureMagic','NatureSpellMastery','Elementalist','Oakheart','Shifter']`, focus `['perception','willpower']`, bodyArmor `'light'`, shield `'medium'`, weapons `['sickle']`, abilities `'generic_spells'`
  - `fighter`: `['MartialMastery','EquipmentTraining','CombatDiscipline','Sentinel','Tactician']`, focus `['strength','constitution']`, bodyArmor `'heavy'`, shield `'medium'`, weapons `['broadsword']`, abilities `'Herald of War'`
  - `monk`: `['EsotericWarrior','PerfectedForm','Airdancer','Ki','TranscendentSage']`, focus `['dexterity','willpower']`, bodyArmor `'none'`, shield `'none'`, weapons `['punch/kick','punch/kick']`, abilities `'Flurry of Blows'`
  - `paladin`: `['PaladinDivineMagic','ZealousWarrior','StalwartGuardian','DivineSpellExpertise','DevotedParagon']`, focus `['strength','willpower']`, bodyArmor `'heavy'`, shield `'none'`, weapons `['greatsword']`, abilities `'generic_spells'`
  - `ranger`: `['WildernessWarrior','Huntmaster','BoundaryWarden','Beastmaster','Scout']`, focus `['perception','dexterity']`, bodyArmor `'medium'`, shield `'none'`, weapons `['smallswords']`, abilities `'Mobile Hunter'`
  - `rogue`: `['CombatTrickster','Assassin','JackOfAllTrades','Bard','SuaveScoundrel']`, focus `['dexterity','perception']`, bodyArmor `'light'`, shield `'none'`, weapons `['smallswords']`, abilities `'Dirty Fighting'`
  - `sorcerer`: `['SorcererArcaneMagic','ArcaneSpellIntuition','InnateArcanist','DraconicMagic','WildMagic']`, focus `['willpower','constitution']`, bodyArmor `'none'`, shield `'none'`, weapons `[]`, abilities `'generic_spells'`
  - `votive`: `['PactMagic','PactSpellMastery','CovenantKeeper','PactboundWarrior','Soulforged']`, focus `['willpower','dexterity']`, bodyArmor `'medium'`, shield `'medium'`, weapons `['broadsword']`, abilities `'generic_spells'`
  - `wizard`: `['WizardArcaneMagic','ArcaneScholar','SchoolSpecialist','ArcaneSpellMastery','Alchemist']`, focus `['intelligence','perception']`, bodyArmor `'none'`, shield `'none'`, weapons `[]`, abilities `'generic_spells'`

### §2.3 Resolution Rules (`typescript/src/builds/components/compose.ts`)

- **Attributes:** Both `focus[0]` and `focus[1]` get base `3` and scaling `Math.floor((level + 3) / 6)` (omitted from `attributeScaling` when `0`, matching `Creature.setCharacterAttributeScaling`); the other `4` attributes get base `1`. Throw if `focus[0] === focus[1]`.
- **Archetypes:** Start with caller tuple (length `0..3`, throwing if `> 3` or contains duplicates), append unused entries from `preset.standardArchetypes` until length `3`, and pair with `getArchetypeRanks(level)`.
- **Armor / Shield:** Character rank = `Math.ceil(level / 3)`. If tier is `'none'`, leave `bodyArmor`/`shield` undefined. Otherwise filter `ARMOR_DATA` by `category` (`'body_armor'` or `'shield'`), `usageClass === tier`, and `itemRank <= characterRank`; sort by `(itemRank DESC, defense DESC, durability DESC, vitalRolls DESC)` and take index `0`. (At Rank 1: `light` → `'rawhide'`, `medium` → `'scale'`, `heavy` → `'breastplate'`; at Rank 2+: `'mail shirt'`, `'brigandine'`, `'half plate'`; at Rank 3+: `'full plate'`.)
- **Abilities (cached per `(sourceKey, maxRank)`):**
  - `'none'` → `{ maneuvers: [], spells: [] }`.
  - `'generic_spells'` → `rank1 >= 1 ? ['Armor Bolt Rank R', 'Fortitude Bolt Rank R', 'Reflex Cone Rank R']` where `R = Math.min(rank1, 7)`.
  - Case-insensitive match against `allCombatStyles` (excluding `'Non-Style Maneuvers'`) or `allMysticSpheres` (excluding `'Non-Sphere Spells'`): for each rank `1..rank1`, take the first `3` entries where `compileActiveAbilityResult(unit, ESCAPE_HATCH_REGISTRY)` returns `{ ok: true, action }`. Sparse ranks (e.g., even ranks on combat styles, or `< 3` compiled spells) emit fewer than `3` entries without throwing.
- **Standard Augments:** All `6` `Augmented Maneuvers` archetypes unlock augments uniformly at archetype ranks `2 / 4 / 6` for maneuvers of rank `1 / 3 / 5`. For every active archetype in `STANDARD_ARCHETYPE_AUGMENTS` with `rank >= 2`, attach its standard augment to each selected maneuver satisfying `(archRank >= 2 && r === 1) || (archRank >= 4 && r === 3) || (archRank >= 6 && r === 5)` **and** passing the augment's eligibility check (ineligible maneuvers are skipped with a `COMPONENT_COMPATIBILITY_WARNING`).
- **Weapon Type Safety:** In `typescript/src/core_mechanics/weapon_names.ts`, narrow `PLURAL_WEAPONS` with `as const` (preserving `Readonly<Record<string, string>>` assignability). In `typescript/src/monsters/weapons.ts`, export `CanonicalWeaponName` literal union derived from `StandardWeapon` enum values + lowercase `STANDARD_WEAPONS` names + `MONSTER_ONLY_WEAPONS` keys + `keyof typeof PLURAL_WEAPONS` (keep `MONSTER_WEAPONS: Set<string>` intact for runtime validation). Type `BuildComponentSelection.weapons` and `StockClassPreset.defaultWeapons` as `readonly CanonicalWeaponName[]`.

### §2.4 `resolveMageArmorDelta` Split (`typescript/src/builds/passive_mod_translator.ts`)

- Body-armor grant (`mod.armorBonus`, `mod.durabilityBonus`): emit **only** when `!spec.equipment.bodyArmor || NON_TABLE_BODY_ARMORS.includes(bodyArmor.toLowerCase())`.
- Magical buckler grant (`mod.optionalShieldBonus`): emit whenever `!spec.equipment.shield` (regardless of `bodyArmor` or `weapons.length`). Add concise JSDoc noting the intentional simplification vs. `.tex` "free hand" wording.

### §2.5 JSON Composition (`build_spec_types.ts`, `build_normalizer.ts` & `build_validator.ts`)

- Add optional `components?: Omit<BuildComponentSelection, 'baseClass' | 'level' | 'name'>` on `RawBuildDraft` (plus diagnostic code `'COMPONENT_COMPATIBILITY_WARNING'` in `BuildDiagnostic['code']`).
- Inside `normalizeBuildSpec`, when `raw.components` is a plain object and `identity.baseClass` / `identity.level` are valid, call `composeBuildSpec(...)` and merge resolved fields as defaults beneath any explicit inline fields (`baseAttributes`, `attributeScaling`, `archetypes`, `equipment`, `abilities`, `feats`). Attach any compatibility warnings into `diagnostics`.
- Inside `validateNormalizedBuildSpec` (`build_validator.ts:171-174`), `delete cleanSpec.components;` alongside `rawArchetypes` and `unmappedEntries` so draft-only keys never leak onto `CharacterBuildSpec`.

---

## §3 Ordered Implementation Steps

### Step 1: Build Component Types, Registry, Typed Weapons & Composer
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/src/core_mechanics/weapon_names.ts` (narrow `PLURAL_WEAPONS` with `as const`)
  - `typescript/src/monsters/weapons.ts` (export `CanonicalWeaponName` union including `keyof typeof PLURAL_WEAPONS`)
  - `typescript/src/builds/components/types.ts` [new]
  - `typescript/src/builds/components/registry.ts` [new]
  - `typescript/src/builds/components/compose.ts` [new]
  - `typescript/src/builds/components/compose.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/core_mechanics/weapon_names.ts src/monsters/weapons.ts src/builds/components/types.ts src/builds/components/registry.ts src/builds/components/compose.ts src/builds/components/compose.test.ts; npx.cmd vitest run src/builds/components/compose.test.ts; npm.cmd run typecheck`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Narrow `PLURAL_WEAPONS` with `as const` in `typescript/src/core_mechanics/weapon_names.ts` and export `CanonicalWeaponName` (plus `MONSTER_ONLY_WEAPON_NAMES` const tuple) in `typescript/src/monsters/weapons.ts` without duplicating `WEAPONS_DATA`.
- [x] Populate `STANDARD_ARCHETYPE_AUGMENTS` for all `6` uniform `rank 2/4/6` `Augmented Maneuvers` archetypes in `registry.ts` (matching `barbarian.ts`, `fighter.ts`, `monk.ts`, `ranger.ts`, `rogue.ts`, and `votive.ts`).
- [x] Create `types.ts`, `registry.ts` (all `11` `STOCK_CLASS_PRESETS` + `6` `STANDARD_ARCHETYPE_AUGMENTS`), and `compose.ts` (`composeBuildSpec`, `resolveArchetypeTuple`, `resolveArmorByTier`, `selectCompiledAbilities`, `listComponentOptions`).
- [x] Enforce type exhaustiveness: add a compile-time check/test asserting every archetype containing `Augmented Maneuvers` is present in `STANDARD_ARCHETYPE_AUGMENTS`.
- [x] Cache `(abilitySource, maxRank)` ability selection in module scope and check eligibility before attaching standard augments (skipping ineligible maneuvers with a warning diagnostic).
- [x] Add `compose.test.ts` covering: duplicate focus rejection, `0/1/2/3` archetype padding & dedup, armor/shield Rank 1 ties (`rawhide`/`scale`/`breastplate`/`tower shield`) & Rank 2/3 upgrades, sparse combat style/sphere ranks (`Enchantment` r1, `Universal`, odd-only combat styles), `EsotericWarrior` `Flurry Maneuver` across a non-Flurry style, and malformed inputs.

### Step 2: Compatibility Warnings & Mage Armor / Ki Barrier Split
- **Contracts:** `§2.4, §2.5`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts` (add `'COMPONENT_COMPATIBILITY_WARNING'` diagnostic code + optional `RawBuildDraft.components`)
  - `typescript/src/builds/ability_index.ts` (add optional `sourceName` to `AbilityIndexEntry`)
  - `typescript/src/builds/passive_mod_translator.ts` (update `resolveMageArmorDelta` + JSDoc)
  - `typescript/src/builds/components/compatibility.ts` [new]
  - `typescript/src/builds/components/compatibility.test.ts` [new]
  - `typescript/src/builds/build_loader.test.ts` (update/add Mage Armor + heavy armor + shield tests)
  - `typescript/src/builds/caster_parity_drift.ts` (update Mage Armor note if affected)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_spec_types.ts src/builds/ability_index.ts src/builds/passive_mod_translator.ts src/builds/components/compatibility.ts src/builds/components/compatibility.test.ts src/builds/build_loader.test.ts src/builds/caster_parity_drift.ts; npx.cmd vitest run src/builds/components/compatibility.test.ts src/builds/build_loader.test.ts src/builds/caster_parity.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Add `'COMPONENT_COMPATIBILITY_WARNING'` to `BuildDiagnostic['code']` and optional `components` field to `RawBuildDraft` in `build_spec_types.ts`.
- [x] Populate `sourceName` (combat style / mystic sphere name) on `AbilityIndexEntry` in `ability_index.ts`.
- [x] Split `resolveMageArmorDelta` in `passive_mod_translator.ts`: `armorBonus`/`durabilityBonus` gated on no table body armor; `optionalShieldBonus` gated on `!spec.equipment.shield`. Add 2-line invariant comment noting intentional simplification vs. `.tex` "free hand".
- [x] Create `compatibility.ts` exporting `checkBuildComponentCompatibility(spec, selection)` returning non-blocking `warning` diagnostics for: archetype class mismatch (`getArchetypeClass`), shield + two-handed/heavy-incompatible weapon, spell loadout without casting archetype, and skipped ineligible augments.
- [x] Write `compatibility.test.ts` and add focused `build_loader.test.ts` tests verifying: Wizard in `full plate` + no shield gets `+0` Mage Armor body bonus and `+1` magical buckler; Wizard in `full plate` + `standard shield` gets `+0` Mage Armor total; Monk with `punch/kick` ×2 + no shield gets Ki Barrier body armor + buckler.

### Step 3: Optional JSON `components` Composition in Normalizer
- **Contracts:** `§2.5`
- **Files:**
  - `typescript/src/builds/build_normalizer.ts`
  - `typescript/src/builds/build_validator.ts` (strip `cleanSpec.components` at lines `171-174`)
  - `typescript/src/builds/build_validator.test.ts`
  - `typescript/src/builds/build_loader.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_normalizer.ts src/builds/build_validator.ts src/builds/build_validator.test.ts src/builds/build_loader.test.ts; npx.cmd vitest run src/builds/build_validator.test.ts src/builds/build_loader.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Add a thin `components` resolution call at the start of `normalizeBuildSpec` in `build_normalizer.ts` delegating to `composeBuildSpec` and merging resolved fields as defaults beneath explicit inline overrides (`baseAttributes`, `attributeScaling`, `archetypes`, `equipment`, `abilities`, `feats`).
- [x] Delete `cleanSpec.components` in `validateNormalizedBuildSpec` (`build_validator.ts:171-174`) alongside `rawArchetypes` and `unmappedEntries`.
- [x] Forward compatibility warnings from `checkBuildComponentCompatibility` into the `diagnostics` array without blocking validation.
- [x] Add tests covering: minimal JSON build with `components` only (asserting `'components' in spec === false` on the returned `CharacterBuildSpec`), inline override precedence (e.g., overriding `weapons` or `baseAttributes`), unknown component values producing diagnostics, and existing `custom/`/`outliers/` JSON builds unchanged.

### Step 4a: Preset Applier, `generateStockBuildSpecs` & First 6 Stock Classes
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `typescript/src/builds/components/apply_preset.ts` [new] (`applyStockPresetToCreature`)
  - `typescript/src/builds/creature_to_build_spec.ts`
  - `typescript/src/character_sheet/stock_characters/barbarians.ts`
  - `typescript/src/character_sheet/stock_characters/clerics.ts`
  - `typescript/src/character_sheet/stock_characters/druids.ts`
  - `typescript/src/character_sheet/stock_characters/fighters.ts`
  - `typescript/src/character_sheet/stock_characters/monks.ts`
  - `typescript/src/character_sheet/stock_characters/paladins.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/components/apply_preset.ts src/builds/creature_to_build_spec.ts src/character_sheet/stock_characters/barbarians.ts src/character_sheet/stock_characters/clerics.ts src/character_sheet/stock_characters/druids.ts src/character_sheet/stock_characters/fighters.ts src/character_sheet/stock_characters/monks.ts src/character_sheet/stock_characters/paladins.ts; npm.cmd run typecheck`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

- [x] Create `apply_preset.ts` exporting `applyStockPresetToCreature(creature, baseClass, level)` that composes via `composeBuildSpec`, writes required properties, base attributes, scaling, resolved armor/shield/weapons, and calls `applyCompiledArchetypeToCreature` with resolved archetypes, maneuvers, spells, and augments.
- [x] Update `generateStockBuildSpecs()` in `creature_to_build_spec.ts` to call `composeBuildSpec({ baseClass, level })` directly (so `feats` and exact component metadata are preserved).
- [x] Refactor `barbarians.ts`, `clerics.ts`, `druids.ts`, `fighters.ts`, `monks.ts`, and `paladins.ts` to call `applyStockPresetToCreature(c, '<class>', level)`.

### Step 4b: Remaining 5 Stock Classes & Test Baseline Updates
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `typescript/src/character_sheet/stock_characters/rangers.ts`
  - `typescript/src/character_sheet/stock_characters/rogues.ts`
  - `typescript/src/character_sheet/stock_characters/sorcerers.ts`
  - `typescript/src/character_sheet/stock_characters/votives.ts`
  - `typescript/src/character_sheet/stock_characters/wizards.ts`
  - `typescript/src/builds/creature_to_build_spec.test.ts`
  - `typescript/src/character_sheet/stock_characters.test.ts`
  - `typescript/src/scripts/determine_damage_scaling.test.ts` (update only if assertions fail from `[3,3,1,1,1,1]` / ability changes)
  - `typescript/src/scripts/determine_power_scaling.test.ts` (same)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/character_sheet/stock_characters/rangers.ts src/character_sheet/stock_characters/rogues.ts src/character_sheet/stock_characters/sorcerers.ts src/character_sheet/stock_characters/votives.ts src/character_sheet/stock_characters/wizards.ts src/builds/creature_to_build_spec.test.ts src/character_sheet/stock_characters.test.ts; npx.cmd vitest run src/builds/creature_to_build_spec.test.ts src/character_sheet/stock_characters.test.ts src/builds/outlier_builds.test.ts src/builds/build_io_and_index.test.ts src/compiler/corpus.test.ts src/scripts/balance_diagnostics.test.ts src/scripts/determine_damage_scaling.test.ts src/scripts/determine_power_scaling.test.ts src/scripts/explain_monster.test.ts src/combat/combat_scenario.test.ts`
- **Wave / Final Gate:** Coordinator negative `rg` gate: `rg -n "setCharacterAttributeScaling" typescript/src/character_sheet/stock_characters/` returns `0` matches.
- **Model:** `Gemini Helium (Medium)`

- [x] Refactor `rangers.ts`, `rogues.ts`, `sorcerers.ts`, `votives.ts`, and `wizards.ts` (leaving `misc.ts` untouched) to call `applyStockPresetToCreature(c, '<class>', level)`.
- [x] Update affected test expectations for the intentional `[3,3,1,1,1,1]` attribute shift and combat-style ability selection; verify `0` parse/load errors across all `11` classes at levels `1, 5, 11, 15, 21`.

### Step 5: Matrix Expansion Helper, CLI Flags & Final Verification
- **Contracts:** `§2.1, §2.3`
- **Files:**
  - `typescript/src/builds/components/matrix.ts` [new] (`expandComponentMatrix`, `parseMatrixCliOptions`, `formatComponentList`)
  - `typescript/src/builds/components/matrix.test.ts` [new]
  - `typescript/src/scripts/balance_diagnostics.ts` (minimal wiring for `matrixSpecs`, optional `components` & `warningCount` on `BalanceCellResult`, warning summary output)
  - `typescript/src/scripts/run_benchmark_combats.ts` (CLI flags + `--list-components` + `--max-cells`)
  - `typescript/src/scripts/balance_diagnostics.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/components/matrix.ts src/builds/components/matrix.test.ts src/scripts/balance_diagnostics.ts src/scripts/run_benchmark_combats.ts src/scripts/balance_diagnostics.test.ts; npx.cmd vitest run src/builds/components/matrix.test.ts src/scripts/balance_diagnostics.test.ts; npx.cmd tsx src/scripts/run_benchmark_combats.ts --list-components`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run verify` + CLI matrix smoke (`--classes fighter,wizard --focus strength,constitution --body-armor heavy --shield none --weapons greataxe --abilities "Brute Force" --levels 11 --iterations 10 --seed 42`) + update reference `Status:` to `Completed (<sha>)`.
- **Model:** `inherit`

- [x] Create `matrix.ts` exporting pure helpers: `expandComponentMatrix(options)` (Cartesian product over requested axes with `--max-cells` default `250`), `parseArchetypeTuple(raw)` (`default` → `[]`, `A` → `[A]`, `A+B` → `[A, B]`), `parseComponentMatrixFlags`, and `formatComponentList()`.
- [x] Wire optional `matrix` input into `balance_diagnostics.ts` (keeping matrix logic out of the `1,141`-line file), recording `components` metadata and `warningCount` on `BalanceCellResult` and adding `kind: 'matrix_solo'` so matrix cells do not spuriously trigger `outlier_solo` flags.
- [x] Add CLI flags to `run_benchmark_combats.ts`: `--classes`, `--focus`, `--archetypes`, `--body-armor`, `--shield`, `--weapons`, `--abilities`, `--feats`, `--list-components`, `--max-cells`. Preserve existing default CLI behavior whenever none of the component matrix flags are passed (never run combinatorial sweeps by default).
- [x] Add focused unit tests in `matrix.test.ts` and `balance_diagnostics.test.ts` covering Cartesian expansion, `--max-cells` rejection, `default` / `1`-arg / `2`-arg archetype syntax, and Markdown/JSON report metadata.
- [x] Run final `npm.cmd run verify`, CLI matrix smoke test, mark checkboxes via `plan:check`, and update `composable_build_components_reference.md` `Status:` line.

---

## §4 Retrospective

### What Went Well

- **Clean vertical decomposition & low blast radius:** Extracting `src/builds/components/{types,registry,compose,compatibility,apply_preset,matrix}.ts` kept edits to monoliths minimal — `balance_diagnostics.ts` only needed thin wiring (`matrixSpecs`, `kind: 'matrix_solo'`, `components`, `warningCount`), and all existing `custom/` and `outliers/` JSON builds stayed unchanged and green.
- **Deterministic gates caught regressions immediately:** Full `npm.cmd run verify` passed `eol`, all 5 lockfiles, `lint` (0/0), `prettier-check`, **438/438 test suites (1415/1415 tests)**, `validate:stamina`, `validate:monsters`, and `lint:latex`. The negative `rg` gate cleanly proved `0` remaining `setCharacterAttributeScaling` calls in `stock_characters/`.
- **Subagent split for mechanical stock migrations:** Delegating Step 4a (first 6 classes + `apply_preset.ts` + `generateStockBuildSpecs`) and Step 4b (remaining 5 classes + 10-suite test gate) to `plan-worker` subagents kept coordinator context clean and converged quickly.
- **Fast end-to-end apples-to-apples benchmark:** The Fighter vs. Wizard CLI matrix smoke test ran 6 cells in `0.35s` with identical focus, armor, shield, weapon, and combat style (`Brute Force`).
- **Contract-driven design paid off:** Keeping the `§2` contracts concrete (tier tie-breaking, `resolveMageArmorDelta` split, `components` stripping in `build_validator.ts`, `default`/`A+B` archetype syntax) eliminated mid-execution redesigns.

### What Went Poorly (Friction & Misses)

- **Stale symbol signatures in plan prose (`§2.3`):** The plan wrote `compileActiveAbilityResult(unit, ESCAPE_HATCH_REGISTRY)` instead of the actual options-object signature `compileActiveAbilityResult(unit, { escapeHatches: ESCAPE_HATCH_REGISTRY, rank })`, and `compose.ts` initially read `compiled.result.ir` instead of `compiled.action`. The test sketch also assumed `CLASS_ARCHETYPES` (not iterable) and `getArchetypeFeatures` (actual export: `getArchetypeRankAbilities`).
- **Case mismatch on `Rise` enum-like string unions:** `registry.ts` was drafted with capitalized values (`'ChaoticNeutral'`, `'Natural'`, `'Humanoid'`, `'Medium'`) while `rise_data.ts` uses lowercase strings (`'chaotic neutral'`, `'natural'`, `'humanoid'`, `'medium'`).
- **Baseline `HEAD` drifted before execution:** The plan cited `257b54a86` with a dirty `explain_monster.test.ts`, whereas execution started on `cc92b24d8` (`fix explain monster test`). Harmless here, but a stricter baseline check wasn't needed.
- **Subagent brief omissions on `apply_preset.ts`:** The Step 4a brief omitted `{ allowDuplicate: true }` on `creature.addWeapon(...)` (needed for Monk's dual `punch/kick`) and omitted forwarding `draft.abilities.augments` to `applyCompiledArchetypeToCreature(...)`. Both were caught right after Step 4a returned and patched in `apply_preset.ts`.
- **Minor Step 4b `generateStockBuildSpecs` name regression:** Replacing `StockCharacters` construction with `composeBuildSpec({ baseClass, level })` dropped the expected `${format.titleCase(baseClass)} ${level}` naming convention until Step 4b's tests caught it (`3` assertions in `creature_to_build_spec.test.ts`).
- **Single TS error on `CommanderStatic`:** Passing `cli` directly to `hasComponentMatrixFlag(cli)` triggered TS2559 during `npm.cmd run verify` (fixed by extracting a typed `matrixFlagValues` object).
- **Repeated small `read_file` slices on `balance_diagnostics.ts`:** Triggered the Budget Guard because multiple slices were read across separate turns instead of one `rg -n` lookup followed by a batched parallel read.

### Opportunities for Future Work

#### Rise Combat Simulation & Build System
1. **Curated ability triples per sphere/style (planned follow-up):** Replace "first `3` compiled abilities in file order" with curated `(area, single-target, debuff/control)` triples per mystic sphere and combat style so benchmarks aren't sensitive to array reordering and sparse ranks are handled intentionally.
2. **`functionsLike` resolution in `selectCompiledAbilities`:** Pass a cached `AbilityIndex` (from `buildAbilityIndex`) into `extractAbilityUnit(kind, ability, index)` inside `compose.ts` so maneuvers/spells defined via `functionsLike` compile identically to `build_loader.ts`.
3. **Structured augment eligibility metadata:** Today `isManeuverEligibleForStandardAugment` checks `action.kind === 'attack'` and a `/\bstrikes?\b/i` regex on raw text for `Flurry Maneuver`. Exposing an explicit boolean (e.g., `causesStrike` / `targetKind`) on `CompiledActionIR` or `CompiledAugmentIR` would make eligibility checking exact across all future augments (`Mobile Maneuver`, `Debilitating Maneuver`, `Defensive Maneuver`, etc.).
4. **Auto-generated `LowercaseStandardWeaponName` union:** Currently `LowercaseStandardWeaponName` in `monsters/weapons.ts` is manually enumerated because `weapons.generated.ts` emits `string` fields. Having `extract_weapons.ts` emit `as const` or a generated literal union would keep `CanonicalWeaponName` automatically in sync when weapons are added/renamed.
5. **Re-baseline & inspect stock parity shifts:** Now that all 11 stock classes share `[3,3,1,1,1,1]` base attributes and `Brute Force` / style abilities (e.g., Barbarian vs. Target Dummy dropped from `14.12` to `8.54` turns), run a broader multi-level balance matrix (`--levels 2,5,8,11,14,17,20`) to establish fresh baselines and inspect cross-class gaps (e.g., why Wizard with `Brute Force` spammed `Ground Stomp` 96%–100% of the time vs. Fighter's `Adaptive Blow`).
6. **Material & item-augment component slots:** Extend `BuildComponentSelection` once weapon/armor material tiers and magic-item augments are ready to be benchmarked orthogonally.
7. **Component compatibility warnings in JSON/Markdown:** Surface per-cell `warningCount` directly as a table column (when `> 0`) in `buildMarkdownSummary` rather than only in the header summary line.

#### Rules, Skills & Planning Workflow
1. **Verify exact TypeScript export names & signatures during plan creation:** In `create-project-plan` / `project-plan`, require a quick `rg` signature verification for every non-trivial helper named in `§2` contracts (e.g., `compileActiveAbilityResult`, `getArchetypeRankAbilities`, `RiseAlignment`/`RiseSize` literal casing) — eliminating almost all Step 1 type/test churn.
2. **Checklist parity check for subagent briefs:** When delegating a helper that replaces legacy callers (like `applyStockPresetToCreature` replacing `monks.ts`), include a 1-line "legacy edge-case flags" check (`allowDuplicate`, `augments`, custom `name`) in the brief template so workers don't silently drop existing call options.
3. **Batch `balance_diagnostics.ts` / large-file reads in one turn:** When inspecting a `>1,000`-line file, issue one `rg -n` to collect all anchor line numbers first, then read all needed slices in a single parallel batch.
4. **Keep `run_benchmark_combats.ts` CLI flags typed with `opts()`:** Consider wrapping `commander` options with a typed helper (e.g., `cli.opts()`) so new CLI flags don't run into `CommanderStatic` structural-typing errors.
5. **Pre-existing dirty file / `HEAD` note:** Update `project-plan` guidance to treat `HEAD` mismatches on unrelated commits as informational rather than stop-and-flag unless a `§2` contract file actually changed.
