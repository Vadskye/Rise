# Phase 4: Declarative JSON Build Spec & Roll20 Exporter

> **Master roadmap:** [combat_simulator_roadmap.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/combat_simulator_roadmap.md) (Phase 4, §2.2).
> **Plan scope:** 6 cohesive steps across 5 waves (types/registry/normalizer/validator → parallel loader & Roll20 exporter → stock adapter & round-trip test → starter JSON builds & CLI → final gate & roadmap sync).

---

## §0 Baseline & Session Protocol

- **Verified `HEAD` (Rise):** `ebb097528` (`update roadmap based on work done`).
- **Pre-existing dirty state:** Clean working tree (`git status --short` empty).
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`) passed cleanly on `HEAD`:
  - `eol`: all 370 checked files use LF
  - `feats-lock`: OK (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: 0 errors (`tsconfig.json` & `tsconfig.test.json`)
  - `lint`: 0 errors, 0 warnings
- **Key `HEAD` facts verified during planning & review:**
  - `typescript/src/combat/combat_types.ts` (383L) already defines `CombatantSnapshot`, `SimHints`, `StaminaPolicy`, `DprAttribution`, and `AttackActionSpec`.
  - `typescript/src/combat/combat_scenario.ts` (500L) currently accepts only `CombatTeam[]` (`Creature[]`) and calls `snapshotCreature(member, team.name, actions)` without passing `simHints`.
  - `character_sheet/sheet_worker.py` (58L) `prune_irrelevant_lines()` strips lines `0:9` of `../typescript/dist/character_sheet/sheet_worker.js` with an exact-string assertion allowing **only** `./roll20_shim` and exact export lines `exports.handleEverything` / `exports.createDamagingMonsterAttack`.
  - `typescript/src/character_sheet/repeating_section/repeating_section.ts` (262L) lists `attunedmodifiers`, `legacymodifiers`, `temporarymodifiers`, and `permanentmodifiers`, plus ability/skill/vitalwound sections, **but omits `'feats'`** from `OTHER_SECTION_NAMES`.
  - Roll20 stores custom modifiers in four sections: `repeating_permanentmodifiers`, `repeating_attunedmodifiers`, `repeating_temporarymodifiers`, and `repeating_legacymodifiers` (`sheet_worker.ts:1454-1461` treats `permanent`/`legacy` as always active `'1'` and reads legacy names from `legacy_item_name`).
  - `character_sheet/active_abilities_page.py:78-105` uses `active_ability0_name` for `repeating_passiveabilities` (whereas `creature.ts:851-866` writes/reads `ability_name` for monster LaTeX output — exporter tests must populate Roll20 UI attributes directly, not `creature.addPassiveAbility()`).
  - `typescript/src/classes/archetypes/` exports both `RankAbility[]` functions and `*Modifiers(creature, rank)` functions for all **65** non-`Blank` `ClassArchetype` variants across 21 files (**export/display-name collisions:** `cleric.ts:444` & `paladin.ts:432` both export `divineMagicModifiers` / `'Divine Magic'`; `sorcerer.ts:464` & `wizard.ts:612` both export `arcaneMagicModifiers` / `'Arcane Magic'`).
  - **Archetype ability provenance:** 11 `*Modifiers()` functions (`barbarian`, `cleric`, `druid`, `fighter`, `monk`, `paladin`, `ranger`, `rogue`, `sorcerer`, `votive` ×2, `wizard`) inject hardcoded sample maneuvers/spells (e.g., `Heartpiercer`, `Armor Bolt Rank N`), and 54 call `applyArchetypeActiveAbilities()`. Calling `creature.resetActiveAbilities()` (`creature.ts:1042`) after `*Modifiers()` and re-applying `applyArchetypeActiveAbilities()` cleanly keeps passive numeric modifiers + canonical archetype `activeability` blocks without polluting custom builds with sample abilities (zero edits to `classes/archetypes/*.ts`).
  - `typescript/src/character_sheet/creature.ts:662-674` (`addWeaponMult`) names synthetic weapon-mult attacks `format.titleCase(weapon)` (e.g., `'Broadsword'`, `'Smallswords'`, `'Fists'`) — **not** `'Weapon Mult N'`. `creature.ts:1059` also auto-adds `'Elite Cleanse'` when `elite: true`.
  - `typescript/src/combat/ability_adapter.ts:441,494` currently emits `hooks: []`, and `parse_attack_effect.ts:12-35` drops non-attack active abilities (no defense target, `strike`, or `\hprank`). Self-buff `hooks` (including `prebuffAbilityNames` activation in `action_ai.ts:292`), feat embedded abilities (`32` in `FEATS_DATA`), and augments activate in Phase 5.
  - `typescript/src/character_sheet/current_character_sheet.ts:86-88` exposes `deleteCharacterSheet()` for cleanup of staging sheets; `creature.ts:178-187` requires all 7 keys in `setRequiredProperties()`.
  - `getManeuverByName()` is **case-sensitive** (`allManeuvers[maneuverName]`); `getSpellByName()` is **case-insensitive** (`spellName.toLowerCase()`).
- **Oversized file discipline:** Never read or rewrite `typescript/src/character_sheet/creature.ts` (1,864L) or `typescript/src/character_sheet/sheet_worker.ts` (3,459L) whole; use `rg -n` + line slices.
- **Stop-and-flag rules:** If `HEAD`, `sheet_worker.py`'s 9-line preamble assertion, or any `§2` contract drifts unexpectedly, stop and report before editing further.
- **Progress tracking:** Toggle completed checkboxes via `npm.cmd run plan:check -- <plan-file> <match-substring>...` (in `typescript/`).
- **Token-hygiene handoff rules:** Batch parallel reads/edits, finish all edits before running independent gates in parallel, keep worker summaries `<= 15` lines, and avoid echoing multi-line checklists just to flip `- [ ]` → `- [x]`.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement declarative_build_spec.md"`:
- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent` / `parallel`:** This session is the **Coordinator** — dispatch each step via `invoke_subagent` with only its checklist, listed `§2` contract section(s), and Worker Gate (do not implement those steps inline or make workers re-read the whole plan). Wait for the wave, run the Wave Gate, then start the next wave. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `subagent` | — | — | `inherit` | `vitest` (`build_validator`, `build_normalizer`) + `verify --gates eol,typecheck,lint,prettier-check` |
| 2 | Step 2, Step 3 | `parallel` | Wave 1 | Yes (0 overlap) | `inherit` | workers: targeted tests + `sheet.py` (Step 3); parent: `verify --gates eol,feats-lock,typecheck,lint,prettier-check` |
| 3 | Step 4 | `subagent` | Wave 2 | — | `inherit` | `vitest` (`creature_to_build_spec` + round-trip) |
| 4 | Step 5 | `subagent` | Wave 3 | — | `inherit` | `starter_builds` test + CLI smoke tests (`simulate_fight.ts`) |
| 5 | Step 6 | `inline` | Wave 4 | — | `inherit` | Full `npm.cmd run verify` (all default gates) + roadmap sync |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Deliver a versioned, strictly declarative `CharacterBuildSpec` (`schemaVersion: 1`) JSON schema, pure Roll20 draft normalizer, Node-side validator & loader into Phase 2 `CombatantSnapshot`, self-contained Roll20 character sheet exporter (with minimal Calculation-tab UI), `StockCharacters` adapter, and a starter library of 8 validated benchmark builds (4 stock baselines + 4 high-damage outlier builds) runnable through `simulate_fight.ts`.

### Phase 4 Active Ability & Passive Modifier Scope

- **Active in Phase 4 simulation:** Passive archetype numeric modifiers (`*Modifiers()`), canonical archetype `activeability` blocks (`applyArchetypeActiveAbilities()`), explicit weapon-mult attacks (`weaponMults`), and all attack maneuvers/spells (`abilities.maneuvers`, `abilities.spells`) supported by `adaptActiveAbilityToActionSpec()` — with **zero** hardcoded sample maneuver/spell pollution on custom builds.
- **Declaratively captured & validated in Phase 4, compiled in Phase 5:** Feat passives and `32` feat `embeddedAbilities` (validated against `FEATS_DATA`, emitting `UNCOMPILED_FEAT`), non-attack active abilities / self-buff `hooks` (including `prebuffAbilityNames`), and `abilities.augments` / `equipment.magicItems` (informational until Phase 5 adds an augment registry and rules-text compiler).

### Acceptance Criteria

1. `CharacterBuildSpec` (`schemaVersion: 1`) separates **declarative build choices** from optional **`sheetSnapshot`**; `sheetSnapshot` is used **only** for parity diffing and never summed onto compiled stats.
2. `normalizeBuildSpec()` resolves Roll20 draft `rawArchetypes` (including class-disambiguated `'Divine Magic'` / `'Arcane Magic'`) and matches known Roll20 `abilities.unmappedRaw` names into canonical `maneuvers`/`spells` before validation, so `validateBuildSpec(normalizeBuildSpec(raw))` and `loadBuildSpec(raw)` behave identically.
3. Validation hard-fails on schema errors, unknown class/archetype/weapon/armor/shield/maneuver/spell/feat IDs, illegal archetype ranks, and attunement-point overflow; warns cleanly on uncompiled feats, unparsed `prerequisitesRaw`, casing mismatches, unmapped Roll20 free text, and parity diffs (`--strict` promotes warnings to errors).
4. All **65** non-`Blank` `ClassArchetype` variants map exhaustively to `{ applyModifiers, getRankAbilities }`; custom builds receive passive archetype modifiers + canonical archetype active abilities without `*Modifiers()` sample maneuver/spell pollution.
5. `character_sheet/sheet_worker.ts` exports draft `CharacterBuildSpec` + `sheetSnapshot` JSON to `build_spec_json` on `clicked:export_build` using a flat section-collector helper and **zero** imports/exports beyond `roll20_shim`, passing `sheet_worker.py`'s `prune_irrelevant_lines()` assertion and regenerating `roll20.html`.
6. `CombatScenario.fromSnapshots()` runs loaded `CharacterBuildSpec` snapshots with `simHints` intact while keeping `new CombatScenario(CreatureTeams)` backward-compatible.
7. All 11 stock classes at levels 2, 11, and 20 round-trip cleanly with exact stat **and** action-list parity; all 4 starter stock builds (`stock_{fighter,rogue,cleric,wizard}_11.json`) pass `--strict` with 0 errors and 0 warnings; all 4 specialized outlier builds have 0 errors, 0 parity diffs, and 0 unknown/unmapped entries (emitting only `UNCOMPILED_FEAT` / `FEAT_PREREQUISITE_UNPARSED` warnings) and run end-to-end through `simulate_fight.ts --build1 ... --build2 ...`.

### Non-Goals

- No manual numeric `manualOverrides` block in `CharacterBuildSpec` (feat/clause compilation belongs to Phase 5).
- No edits to `typescript/src/classes/archetypes/*.ts` or `StockCharacters` callers (Phase 5b/5c).
- No Roll20 repeating-section HTML restructuring or standalone web build-creator UI.
- No rules-text compilation for feat passives/embedded abilities, non-attack self-buff `hooks`, `prerequisitesRaw`, or augments (deferred to Phase 5).
- No automated DPR matrix / outlier-flagging report (Phase 6).

### Why This Design

- **Modular `src/builds/` split (`types` → `registry` → `normalizer` → `validator` → `parity` → `loader`):** Keeps each file small, pure where possible, independently testable, and outside `src/combat/` pure-module ESLint guards.
- **Staging via isolated `Creature` + `resetActiveAbilities()`:** Reuses `sheet_worker.ts` recalculations identically for base class stats, attributes, armor, shields, weapons, and archetype passive modifiers with zero duplicated formulas and zero sample-ability leakage.
- **Roll20 self-containment:** Avoids changing `sheet_worker.py`'s exact-string preamble check or adding a bundler solely for Roll20.

---

## §2 Concrete Contracts

### §2.1 `CharacterBuildSpec` (`schemaVersion: 1`) & Diagnostics (`typescript/src/builds/build_spec_types.ts`)

```ts
import type {
  RiseAlignment,
  RiseAttribute,
  RiseBaseClass,
  RiseCreatureOrigin,
  RiseCreatureType,
  RiseSize,
} from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import type { SimHints } from '@src/combat/combat_types';
import type { BodyArmor, Shield } from '@src/monsters/equipment';

export interface BuildAttributes {
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  perception: number;
  willpower: number;
}

export interface BuildArchetypeChoice {
  archetype: ClassArchetype; // Known canonical enum value
  rank: number; // Integer 0..7
}

export interface BuildFeatChoice {
  name: string; // Matches FeatRecord.name in FEATS_DATA
  subChoice?: string; // Optional sphere / domain / weapon group note
}

export interface BuildAttunementChoice {
  name: string;
  deep: boolean; // true = 2 points, false = 1 point
  active: boolean;
}

export interface BuildEquipment {
  bodyArmor?: BodyArmor;
  shield?: Shield;
  weapons: string[]; // Canonical singular or legacy plural names in MONSTER_WEAPONS
  weaponMults?: string[]; // Weapons granted default Weapon Mult N attack (e.g. ['fists'])
  magicItems?: string[]; // Informational / Phase 5+ text items
  specialMaterials?: Record<string, string>; // e.g. { greatsword: 'diamondsteel' }
  attunements?: BuildAttunementChoice[];
}

export interface BuildAbilities {
  maneuvers: string[];
  spells: string[]; // Includes cantrips
  augments?: string[]; // Informational until Phase 5 adds an augment registry
  unmappedRaw?: string[]; // Draft free-text ability rows exported from Roll20
}

export interface RawArchetypeEntry {
  field: string; // e.g. 'archetype_name_0'
  rawValue: string;
  rank: number;
}

export interface RawModifierRow {
  section: 'permanent' | 'attuned' | 'temporary' | 'legacy';
  rowId: string;
  isActive: boolean;
  isDeep?: boolean;
  name: string;
  effect?: string;
  stats: Array<{ statistic: string; value: number }>; // Non-'none' statistic0..2 pairs
  immune?: string;
  resistant?: string;
  vulnerable?: string;
  attackHeader?: string;
}

export interface SheetSnapshot {
  derivedStats: Partial<{
    hit_points_max: number;
    injury_point: number;
    maximum_stamina: number;
    attunement_points: number;
    armor_defense: number;
    brawn: number;
    fortitude: number;
    reflex: number;
    mental: number;
    accuracy: number;
    brawling_accuracy: number;
    accuracy_with_strikes: number;
    mundane_power: number;
    magical_power: number;
    speed: number;
    vital_rolls: number;
    weapon_dice_increment: number;
    durability: number;
  }>;
  attackDie?: string;
  checkDie?: string;
  modifiers: RawModifierRow[]; // Strictly for parity diffing; NEVER summed onto compiled stats
}

export interface CharacterBuildSpec {
  schemaVersion: 1;
  name: string;
  source?: 'roll20' | 'stock' | 'authored';
  identity: {
    baseClass: RiseBaseClass;
    species?: string;
    level: number; // Integer 1..21
    size: RiseSize;
    alignment?: RiseAlignment;
    origin?: RiseCreatureOrigin;
    creatureTypes?: RiseCreatureType[];
    elite?: boolean;
  };
  baseAttributes: BuildAttributes;
  attributeScaling: Partial<Record<RiseAttribute, number>>; // Explicit level-scaling picks
  archetypes: BuildArchetypeChoice[];
  feats: BuildFeatChoice[];
  equipment: BuildEquipment;
  abilities: BuildAbilities;
  simHints?: SimHints;
  /** Roll20 draft archetype slots resolved by `normalizeBuildSpec()` before validation. */
  rawArchetypes?: RawArchetypeEntry[];
  /** Unmapped Roll20 draft strings that could not be resolved to canonical IDs. */
  unmappedEntries?: Array<{ field: string; rawValue: string }>;
  /** Optional Roll20 computed snapshot for parity diffing only. */
  sheetSnapshot?: SheetSnapshot;
}

export type BuildDiagnosticSeverity = 'error' | 'warning';

export interface BuildDiagnostic {
  severity: BuildDiagnosticSeverity;
  code:
    | 'SCHEMA_ERROR'
    | 'UNKNOWN_CLASS'
    | 'UNKNOWN_ARCHETYPE'
    | 'ILLEGAL_ARCHETYPE_RANK'
    | 'UNKNOWN_FEAT'
    | 'UNCOMPILED_FEAT'
    | 'FEAT_PREREQUISITE_UNPARSED'
    | 'UNKNOWN_ARMOR'
    | 'UNKNOWN_SHIELD'
    | 'UNKNOWN_WEAPON'
    | 'UNKNOWN_ABILITY'
    | 'ABILITY_CASING_MISMATCH'
    | 'ATTUNEMENT_OVERFLOW'
    | 'UNMAPPED_ROLL20_ENTRY'
    | 'PARITY_MISMATCH';
  path: string;
  message: string;
}

export interface ParityDiffEntry {
  stat: keyof SheetSnapshot['derivedStats'];
  compiled: number;
  snapshot: number;
  delta: number; // compiled - snapshot
}

export interface LoadedBuild {
  spec: CharacterBuildSpec;
  snapshot: CombatantSnapshot;
  diagnostics: BuildDiagnostic[];
  parityDiffs: ParityDiffEntry[];
}
```

### §2.2 Normalization, Static Validation & Runtime Diagnostics (`build_normalizer.ts`, `build_validator.ts`, `build_parity.ts`)

- **Draft normalization (`build_normalizer.ts`):**
  - `export function normalizeBuildSpec(raw: unknown): unknown` (pure, non-mutating — returns a cloned object when `raw` is a plain object, otherwise returns `raw` unchanged so `validateBuildSpec()` reports `SCHEMA_ERROR`).
  - Resolves `rawArchetypes` entries via `resolveArchetypeKey(entry.rawValue, baseClass)`: matched entries append to `archetypes` (if not already present); unresolved entries move to `unmappedEntries` (`{ field: entry.field, rawValue: entry.rawValue }`); clears `rawArchetypes`.
  - Resolves `abilities.unmappedRaw` entries against the canonical maneuver index (`allCombatStyles`) and spell index (`allMysticSpheres`) case-insensitively: matched names move into `abilities.maneuvers` or `abilities.spells` (using canonical casing, deduplicated); unmatched strings remain in `abilities.unmappedRaw`.
- **Static validation (`build_validator.ts`):**
  - `export function validateBuildSpec(raw: unknown): { spec: CharacterBuildSpec | null; diagnostics: BuildDiagnostic[] }`
  - `export function assertValidBuildSpec(diagnostics: readonly BuildDiagnostic[], strict?: boolean): void`
  - **Static hard errors (`severity: 'error'`):**
    - `SCHEMA_ERROR`: non-object root, `schemaVersion !== 1`, missing required fields, non-integer/out-of-range `level` (`1..21`), non-finite numbers in `baseAttributes` / `attributeScaling`.
    - `UNKNOWN_CLASS`: `identity.baseClass` not in the known `RiseBaseClass` set.
    - `UNKNOWN_ARCHETYPE`: archetype not in `ARCHETYPE_REGISTRY` (excluding `'Blank'`, which is allowed and skipped cleanly).
    - `ILLEGAL_ARCHETYPE_RANK`: `rank` not integer in `0..7`, `rank > Math.ceil(level / 3)`, total sum of non-`'Blank'` archetype ranks exceeds `level`, or duplicate non-`'Blank'` archetypes.
    - `UNKNOWN_FEAT`: `feat.name` not an exact `FeatRecord.name` in `FEATS_DATA` (if a case-insensitive match exists, include the canonical name in the error message).
    - `UNKNOWN_ARMOR` / `UNKNOWN_SHIELD`: not in `BODY_ARMORS` / `SHIELDS`.
    - `UNKNOWN_WEAPON`: lowercased name not in `MONSTER_WEAPONS` (checked for both `equipment.weapons` and `equipment.weaponMults`).
    - `UNKNOWN_ABILITY`: maneuver not found in lazy case-insensitive `allCombatStyles` index or spell not found via `getSpellByName`.
  - **Static warnings (`severity: 'warning'` — promoted to failure under `--strict`):**
    - `UNCOMPILED_FEAT`: emitted once per validated feat (Phase 5 compiles `descriptionRaw` / `embeddedAbilities`).
    - `FEAT_PREREQUISITE_UNPARSED`: emitted when a validated feat has non-empty `prerequisitesRaw`.
    - `ABILITY_CASING_MISMATCH`: emitted when a maneuver/spell matches only case-insensitively.
    - `UNMAPPED_ROLL20_ENTRY`: emitted for each entry remaining in `spec.unmappedEntries` or `spec.abilities.unmappedRaw`.
  - **Informational (unvalidated in Phase 4):** `abilities.augments`, `equipment.magicItems`, `equipment.specialMaterials`.
- **Load-time / compiled diagnostics (`build_loader.ts` & `build_parity.ts`):**
  - `ATTUNEMENT_OVERFLOW` (`error`): active attunements total (`deep ? 2 : 1`) exceeds computed `creature.attunement_points` after `sheet.triggerRecalculation()`.
  - `PARITY_MISMATCH` (`warning`): emitted by pure `diffSheetSnapshot(compiled, sheetSnapshot)` in `build_parity.ts` when `compiled !== snapshot` for any defined key in `sheetSnapshot.derivedStats`.
- **`--strict` behavior:** `assertValidBuildSpec(diagnostics, strict)` throws on any `error`, and when `strict === true` also throws on any `warning`.

### §2.3 Roll20 Exporter Contract (`sheet_worker.ts` & `calculation_page.py`)

- **Zero extra imports & no new exports:** `handleBuildExport()` is a non-exported function inside `typescript/src/character_sheet/sheet_worker.ts` (never add `export`, keeping `sheet_worker.py:31-32` intact) calling only `on`, `getAttrs`, `setAttrs`, and `getSectionIDs` from `roll20_shim`.
- **Event registration & flat section collection:** Register `on('clicked:export_build', () => { ... })` inside `handleBuildExport()` and invoke `handleBuildExport()` from `handleEverything()`. Use a small local helper (e.g., `collectRepeatingSectionIds(sectionNames, callback)` with a pending-counter barrier) so reading all 10 repeating sections + single `getAttrs` stays flat and readable instead of deeply nested callbacks.
- **Exact Roll20 attributes read:**
  - Core: `character_name`, `base_class`, `species`, `alignment` (`creation_page.py:332`), `creature_origin` (`creation_page.py:629`), `level`, `size`, `monster_type` (`'elite'` → `identity.elite: true`), `*_at_creation`, `*_level_scaling`.
  - Archetypes: `archetype_name_0..3`, `archetype_rank_0..3` → emit non-empty slots into `rawArchetypes` as `{ field: 'archetype_name_i', rawValue, rank }`.
  - Equipment: `body_armor_name`, `shield_name`, `weapon_0_name..weapon_3_name`.
  - Repeating feats: `repeating_feats` (`feat_name`).
  - Repeating abilities: `repeating_strikeattacks` (`attack_name`), `repeating_otherdamagingattacks` (`attack_name`), `repeating_nondamagingattacks` (`attack_name`), `repeating_abilities` (`active_ability0_name`), `repeating_passiveabilities` (`active_ability0_name`) → emit non-empty names into `abilities.unmappedRaw` (Node's `normalizeBuildSpec()` auto-resolves known maneuver/spell names).
  - `sheetSnapshot.derivedStats`: `hit_points_max`, `injury_point`, `maximum_stamina`, `attunement_points`, `armor_defense`, `brawn`, `fortitude`, `reflex`, `mental`, `accuracy`, `brawling_accuracy`, `accuracy_with_strikes`, `mundane_power`, `magical_power`, `speed`, `vital_rolls`, `weapon_dice_increment`, `durability`.
  - `sheetSnapshot`: `attack_die`, `check_die`, plus all 4 modifier sections matching each section's UI (`sheet_worker.ts:1454-1461`):
    - `repeating_permanentmodifiers`: always `isActive: true`; `name`, `statistic0..2`, `value0..2`, `immune`, `resistant`, `vulnerable`, `attack_header`.
    - `repeating_legacymodifiers`: always `isActive: true`; `name` from top-level `legacy_item_name`, plus row `statistic0..2`, `value0..2`, `immune`, `resistant`, `vulnerable`, `attack_header`.
    - `repeating_temporarymodifiers`: `is_active`, `name`, `statistic0..2`, `value0..2`, `immune`, `resistant`, `vulnerable`, `attack_header`.
    - `repeating_attunedmodifiers`: `is_active`, `is_deep`, `name`, `effect`, `statistic0..2`, `value0..2`, `immune`, `resistant`, `vulnerable`, `attack_header`.
- **Output attribute:** `build_spec_json` (`JSON.stringify(spec, null, 2)`).
- **Roll20 `getSectionIDs` convention:** Pass `'repeating_<section>'` (including `'repeating_feats'`), matching existing `sheet_worker.ts` calls; Node's `CharacterSheet.getRepeatingSection()` strips `'repeating_'` automatically.
- **HTML addition (`character_sheet/calculation_page.py`):** Import `button` from `cgi_simple`, append `build_export_section()` at the bottom of `create_page` (`act_export_build` button + readonly `build_spec_json` textarea), and add minimal CSS in `character_sheet/calculation_page.less`.

### §2.4 `CombatScenario.fromSnapshots()` Contract (`typescript/src/combat/combat_scenario.ts`)

```ts
export interface SnapshotCombatTeam {
  name: string;
  members: CombatantSnapshot[];
}

export class CombatScenario {
  constructor(public teams: CombatTeam[]);
  public static fromSnapshots(teams: SnapshotCombatTeam[]): CombatScenario;
}
```

- Normalize teams internally to `{ name: string; memberIds: string[] }` when created via `fromSnapshots()` and update all 4 `this.teams` consumers (`logSimulationResults`, `initializeFightStateWithSnapshots`, `getTeamHpPercents`, `determineTeamInitiative`).
- Reuse supplied `Readonly<Record<string, CombatantSnapshot>>` directly in `simulate()` and `initializeFightState()`; keep `buildSnapshots()` for `Creature[]` callers 100% unchanged.
- Export `buildSnapshotForCreature(creature: Creature, teamName: string, simHints?: SimHints): CombatantSnapshot` for reuse by `build_loader.ts` and `simulate_fight.ts`.

### §2.5 CLI Contract (`typescript/src/scripts/simulate_fight.ts`)

- Existing flags (`--team1`, `--team2`, `--iterations`, `--verbose`) stay unchanged.
- New flags: `--build1 <path>` (mutually exclusive with `--team1`), `--build2 <path>` (mutually exclusive with `--team2`), `--seed <number>`, `--strict` (exit code 1 on warnings).
- When either `--build1` or `--build2` is supplied, construct snapshots via `loadBuildSpec()` and `buildSnapshotForCreature()` (for any `--teamN` opponent), run via `CombatScenario.fromSnapshots()`, print diagnostics/parity diffs clearly, and print average Vital Wounds + DPR totals when present.

---

## §3 Ordered Implementation Steps

### Step 1: Build Spec Types, Archetype Registry, Normalizer & Validator

- **Contracts:** `§2.1`, `§2.2`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts` (new)
  - `typescript/src/builds/archetype_registry.ts` (new)
  - `typescript/src/builds/build_normalizer.ts` (new)
  - `typescript/src/builds/build_validator.ts` (new)
  - `typescript/src/builds/build_validator.test.ts` (new)
- **Model:** `inherit`
- **Worker Gate:** `npx.cmd vitest run src/builds/build_validator.test.ts` + `npm.cmd run verify -- --gates eol,typecheck,lint,prettier-check`

Checklist:
- [x] Create `build_spec_types.ts` with all `§2.1` types (LF line endings, strict TS, zero runtime imports).
- [x] Create `archetype_registry.ts` exporting `ARCHETYPE_REGISTRY: Record<Exclude<ClassArchetype, 'Blank'>, { applyModifiers: (creature: Creature, rank: number) => void; getRankAbilities: () => RankAbility[] }>` covering all **65** non-`Blank` archetypes (aliasing `cleric`/`paladin` `divineMagic*` and `sorcerer`/`wizard` `arcaneMagic*`), plus `resolveArchetypeKey(raw: string, baseClass?: RiseBaseClass): ClassArchetype | null` (disambiguating `'Divine Magic'` / `'Arcane Magic'` via `baseClass`, returning `null` if ambiguous without `baseClass`).
- [x] Create `build_normalizer.ts` exporting `normalizeBuildSpec(raw: unknown): unknown` and shared lazy case-insensitive maneuver/spell lookup helpers (reused by `build_validator.ts`), resolving `rawArchetypes` → `archetypes` / `unmappedEntries` and known `abilities.unmappedRaw` names → `abilities.maneuvers` / `abilities.spells`.
- [x] Create `build_validator.ts` implementing `validateBuildSpec()` and `assertValidBuildSpec()` per `§2.2`.
- [x] Add `build_validator.test.ts` covering: valid minimal spec, schema errors, unknown class/archetype/armor/shield/weapon/feat (with canonical casing suggestion)/ability, illegal archetype rank (`> Math.ceil(level / 3)`, total sum `> level`, duplicate non-`Blank`), `resolveArchetypeKey` disambiguation, `normalizeBuildSpec` resolving `rawArchetypes` + known Roll20 `unmappedRaw` maneuvers/spells while leaving unknown text unmapped, `ABILITY_CASING_MISMATCH`, `UNCOMPILED_FEAT` + `FEAT_PREREQUISITE_UNPARSED`, and `assertValidBuildSpec` strict vs. non-strict behavior.

---

### Step 2: Parity Helper, Build Loader & `CombatScenario.fromSnapshots`

- **Contracts:** `§2.1`, `§2.2`, `§2.4`
- **Files:**
  - `typescript/src/builds/build_parity.ts` (new)
  - `typescript/src/builds/build_loader.ts` (new)
  - `typescript/src/builds/build_loader.test.ts` (new)
  - `typescript/src/combat/combat_scenario.ts` (edit)
  - `typescript/src/combat/combat_scenario.test.ts` (edit)
- **Model:** `inherit`
- **Worker Gate:** `npx.cmd vitest run src/builds/build_loader.test.ts src/combat/combat_scenario.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check` after Steps 2 & 3 finish.

Checklist:
- [x] In `combat_scenario.ts`, add `SnapshotCombatTeam`, `CombatScenario.fromSnapshots()`, and export `buildSnapshotForCreature(creature, teamName, simHints?)`. Keep existing `constructor(teams: CombatTeam[])` and `simulate()` behavior untouched.
- [x] In `build_parity.ts`, implement pure `diffSheetSnapshot(creature: Creature, sheetSnapshot?: SheetSnapshot): { parityDiffs: ParityDiffEntry[]; diagnostics: BuildDiagnostic[] }` comparing every defined `derivedStats` key (`compiled - snapshot`) and emitting `PARITY_MISMATCH` warnings — **never** reading or summing `sheetSnapshot.modifiers`.
- [x] In `build_loader.ts`, implement `loadBuildSpec(raw, options?)`:
  - Run `normalizeBuildSpec(raw)` → `validateBuildSpec(normalized)`; throw on `severity: 'error'` unless `{ throwOnError: false }`.
  - Stage an isolated `CharacterSheet` (`__build_loader_<counter>`) inside `try { ... } finally { deleteCharacterSheet(stagingId); }`.
  - Apply `identity` (`setRequiredProperties`), `baseAttributes`, `attributeScaling`, armor/shield (`setEquippedArmorName` + `setEquippedArmorEffects`), and weapons (`addWeapon`; when `equipment.weapons` is non-empty, ensure any `equipment.weaponMults` weapon not in `equipment.weapons` is also passed to `addWeapon()` so `ability_adapter.ts:164-187` never drops it).
  - Apply archetypes cleanly without sample-ability pollution:
    1. Call `ARCHETYPE_REGISTRY[choice.archetype].applyModifiers(creature, choice.rank)` for each non-`'Blank'` rank `>= 1` (applies passive numeric modifiers).
    2. Call `creature.resetActiveAbilities()` (clears hardcoded sample maneuvers/spells injected by `*Modifiers()`).
    3. Re-apply `applyArchetypeActiveAbilities(creature, ARCHETYPE_REGISTRY[choice.archetype].getRankAbilities(), choice.rank)` for each archetype (restores canonical archetype `activeability` blocks), plus `creature.addManeuver('Elite Cleanse')` if `identity.elite === true`.
  - Apply explicit build active abilities: `addWeaponMult` for `equipment.weaponMults`, `addManeuver` for `abilities.maneuvers`, and `addSpell` for `abilities.spells` (using canonical casing).
  - Call `sheet.triggerRecalculation()`, validate active attunement budget (`deep ? 2 : 1`) against `creature.attunement_points` (`ATTUNEMENT_OVERFLOW` error if exceeded), build `CombatantSnapshot` via `buildSnapshotForCreature(creature, teamName, spec.simHints)`, and run `diffSheetSnapshot()`.
- [x] Add `build_loader.test.ts` testing:
  - **Double-counting guard:** huge fake rows in `sheetSnapshot.modifiers` (`+50` accuracy, `+20` mundane power) produce the **exact** same compiled stats as without `sheetSnapshot`, while flagging `PARITY_MISMATCH` if `derivedStats` disagrees.
  - **No sample-ability pollution:** a Fighter build with `martialMastery` rank 4 and `abilities.maneuvers: ['Steady Slam']` includes archetype active abilities + `'Steady Slam'`, and does **not** include unchosen `'Heartpiercer'` / `'Pure Precision'`.
  - Attunement overflow (`5 > 4`) throws `ATTUNEMENT_OVERFLOW`; `simHints` propagate cleanly; invalid build rejects with no staging sheet leak.
- [x] Add `CombatScenario.fromSnapshots()` tests in `combat_scenario.test.ts` verifying deterministic seeded fights and preserved `simHints`.

---

### Step 3: Self-Contained Roll20 Exporter & Minimal Calculation-Tab UI

- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/character_sheet/repeating_section/repeating_section.ts` (edit — add `'feats'` to `OTHER_SECTION_NAMES`)
  - `typescript/src/character_sheet/sheet_worker.ts` (edit — add `handleBuildExport()` using `rg -n` slices only; **zero new imports/exports**)
  - `typescript/src/character_sheet/build_exporter.test.ts` (new)
  - `character_sheet/calculation_page.py` (edit)
  - `character_sheet/calculation_page.less` (edit)
  - `character_sheet/roll20.html` / `roll20.css` / `roll20.less` (regenerated by `sheet.py -d roll20`)
- **Model:** `inherit`
- **Worker Gate:** `npx.cmd vitest run src/character_sheet/build_exporter.test.ts` + `npx.cmd tsc -p tsconfig.json` + (in `character_sheet/`) `python sheet.py -d roll20`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check` after Steps 2 & 3 finish.

Checklist:
- [x] Add `'feats'` to `OTHER_SECTION_NAMES` in `repeating_section.ts`.
- [x] Implement non-exported `handleBuildExport()` in `sheet_worker.ts` (invoked from `handleEverything()`, zero new imports/exports) using a flat `collectRepeatingSectionIds()` helper and `on('clicked:export_build', ...)` listener. Read all `§2.3` attributes (`alignment`, `creature_origin`, `monster_type` → `elite`, `archetype_name_0..3`/`archetype_rank_0..3` → `rawArchetypes`, `repeating_feats`, 5 ability sections → `abilities.unmappedRaw`, and all 4 modifier sections respecting each section's fields), writing formatted JSON (`schemaVersion: 1`, `source: 'roll20'`) to `build_spec_json`.
- [x] Import `button` from `cgi_simple` in `character_sheet/calculation_page.py`, add `build_export_section()` (`act_export_build` + readonly `build_spec_json` textarea) at the bottom of `create_page`, and add minimal styling in `calculation_page.less`.
- [x] Add `build_exporter.test.ts` (calling `clearAllCharacterSheets()` for isolation; populating Roll20 UI fields directly such as `repeating_passiveabilities_<id>_active_ability0_name` rather than `creature.addPassiveAbility()`) covering: attributes/scaling/weapons/armor/`rawArchetypes`/feats/abilities, all 4 modifier sections (`permanent`/`legacy` always active, `legacy_item_name`, `temporary` `is_active`, `attuned` `is_deep`/`effect`, skipping `'none'`), `attack_die`/`check_die`, valid `JSON.parse` output, and empty-sheet edge case.
- [x] Run `npx.cmd tsc -p tsconfig.json` in `typescript/`, then `python sheet.py -d roll20` in `character_sheet/` (confirming `prune_irrelevant_lines` passes and `act_export_build` / `build_spec_json` appear in `roll20.html`).

---

### Step 4: `StockCharacters` Adapter & Round-Trip Parity Tests

- **Contracts:** `§2.1`, `§2.2`, `§2.3`
- **Files:**
  - `typescript/src/builds/creature_to_build_spec.ts` (new)
  - `typescript/src/builds/creature_to_build_spec.test.ts` (new)
- **Model:** `inherit`
- **Worker Gate:** `npx.cmd vitest run src/builds/creature_to_build_spec.test.ts`

Checklist:
- [x] Implement `creatureToBuildSpec(creature, options?)` and `stockCharacterToBuildSpec(stock, name, options?)` in `creature_to_build_spec.ts`:
  - Map all **11** base stock classes (`barbarian`, `cleric`, `druid`, `fighter`, `monk`, `paladin`, `ranger`, `rogue`, `sorcerer`, `votive`, `wizard`) to their exact 3 `ClassArchetype` keys and `getArchetypeRanks(level)` (verified from `stock_characters/*.ts`).
  - Capture `attributeScaling` (`*_level_scaling`), `body_armor_name`, `shield_name`, `weapon_0..3_name`, and `weaponMults` (detecting synthetic weapon-mult active abilities by matching `ability.weapon` and `ability.name === format.titleCase(ability.weapon)` — **not** `'Weapon Mult N'`).
  - Partition remaining `creature.getActiveAbilities()` cleanly: exclude archetype `activeability` blocks (names derived from `ARCHETYPE_REGISTRY[arch].getRankAbilities()` via `parseArchetypeActiveAbility`) and `'Elite Cleanse'`; emit remaining canonical maneuvers (including stock sample maneuvers like `'Heartpiercer'` and `'Steady Slam'`) into `abilities.maneuvers` and spells (including `'Armor Bolt Rank N'`) into `abilities.spells`.
  - Support optional `includeSheetSnapshot: boolean` reading derived stats from `creature`.
- [x] Add `creature_to_build_spec.test.ts` verifying:
  - **All 11 stock classes at levels 2, 11, and 20** convert to valid `CharacterBuildSpec`s, pass `validateBuildSpec()` with **0 errors and 0 warnings**, and round-trip through `loadBuildSpec()` with **exact parity** against the original `Creature` snapshot across all derived stats **and** sorted `actions` names.
  - **Roll20-export → Node-loader round-trip:** Trigger `clicked:export_build` on a populated `CharacterSheet` (display-name archetypes `'Martial Mastery'` / `'Divine Magic'`, feat `'Arbalist'`, known Roll20 ability `'Steady Slam'` + unknown free-text `'Custom House Rule'`, and custom modifiers in `repeating_permanentmodifiers` / `repeating_attunedmodifiers`), parse `build_spec_json`, load via `loadBuildSpec()` (verifying `rawArchetypes` resolution, `'Steady Slam'` auto-resolved into `abilities.maneuvers`, `UNMAPPED_ROLL20_ENTRY` only on `'Custom House Rule'`), and assert `repeating_*modifiers` are **never** double-counted.

---

### Step 5: Starter Benchmark Library (8 Builds) & `simulate_fight.ts` CLI

- **Contracts:** `§2.1`, `§2.2`, `§2.5`
- **Files:**
  - `typescript/data/builds/stock_{fighter,rogue,cleric,wizard}_11.json` (4 new)
  - `typescript/data/builds/outlier_{crit_explosion_striker,dual_strike_stacker,buff_stacking_caster,stamina_burst}.json` (4 new)
  - `typescript/src/builds/starter_builds.test.ts` (new)
  - `typescript/src/scripts/simulate_fight.ts` (edit)
- **Model:** `inherit`
- **Worker Gate:** `npx.cmd vitest run src/builds/starter_builds.test.ts` + CLI smoke tests (see checklist)

Checklist:
- [x] Generate the 4 stock baseline JSONs (`stock_{fighter,rogue,cleric,wizard}_11.json`) via `stockCharacterToBuildSpec(stock, '<Class> 11', { includeSheetSnapshot: true })` (LF line endings, 2-space indent).
- [x] Author the 4 specialized level-11 outlier JSONs using **only** verified real IDs from `FEATS_DATA`, `ARCHETYPE_REGISTRY`, `MONSTER_WEAPONS`, `BODY_ARMORS`, `SHIELDS`, `allCombatStyles`, and `allMysticSpheres` (no invented IDs or fake modifiers):
  1. `outlier_crit_explosion_striker.json` (Rogue/Assassin-style Keen striker with crit/explosion feats and `simHints: { staminaPolicy: 'burnNegative', allowDesperateExertion: true }`).
  2. `outlier_dual_strike_stacker.json` (two-weapon Light/Impact Dual Strike build with stacked extra-damage maneuvers/feats and `simHints: { preferDualStrike: true, staminaPolicy: 'spendToZero' }`).
  3. `outlier_buff_stacking_caster.json` (Wizard arcane caster with offensive spells, buff-stacking feats, and `prebuffAbilityNames` in `simHints` — noting self-buff `hooks` activate in Phase 5b).
  4. `outlier_stamina_burst.json` (Fighter/Barbarian stamina-burn burst striker with high stamina, multi-strike maneuvers, and `simHints: { staminaPolicy: 'burnNegative', allowDesperateExertion: true }`).
- [x] Add `starter_builds.test.ts` verifying every JSON in `typescript/data/builds/` loads cleanly via `loadBuildSpec()`:
  - All 4 stock builds: **0 errors, 0 warnings, 0 parity diffs** against `StockCharacters`.
  - All 4 outlier builds: **0 errors, 0 parity diffs, 0 unknown/unmapped entries** (only `UNCOMPILED_FEAT` / `FEAT_PREREQUISITE_UNPARSED` warnings), and each has at least one compiled active attack action beyond default fallback attacks.
- [x] Extend `typescript/src/scripts/simulate_fight.ts` per `§2.5` (`--build1`, `--build2`, `--seed`, `--strict`), printing diagnostics, parity diffs, average Vital Wounds, and DPR totals when available.
- [x] Smoke-test CLI (in `typescript/`):
  - `npm.cmd run simulate_fight -- --build1 data/builds/stock_fighter_11.json --build2 data/builds/stock_rogue_11.json --iterations 100 --seed 42 --strict`
  - `npm.cmd run simulate_fight -- --build1 data/builds/outlier_dual_strike_stacker.json --team2 "Fighter 11" --iterations 100 --seed 42`
  Confirm identical output across two `--seed 42` runs.

---

### Step 6: Full Verification Gate & Master Roadmap Sync

- **Contracts:** None
- **Files:**
  - `.agent/planning/combat_simulator_roadmap.md` (edit — mark Phase 4 Done & point next session to Phase 5a)
  - `.agent/planning/declarative_build_spec.md` (toggle final checkboxes via `plan:check`)
- **Model:** `inherit`
- **Final Gate:** Full `npm.cmd run verify` (in `typescript/`) covering `eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters`.

Checklist:
- [x] Run full `npm.cmd run verify` in `typescript/` and confirm all 8 default gates pass (if Vitest hangs past ~60s, cancel and bisect by directory).
- [x] Verify `git status --short` shows only intended Phase 4 files (no stray `dist/` or scratch artifacts).
- [x] Verify Roll20 `sheet_worker.py` integrity and confirm zero `manualOverrides` fields exist anywhere in `typescript/src/builds/`.
- [x] Update Phase 4 status to Done in `.agent/planning/combat_simulator_roadmap.md` and toggle plan checkboxes via `npm.cmd run plan:check`.
