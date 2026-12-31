# Project Plan: Extract Equipment Stats from LaTeX & Standardize Ownership

## §0 Baseline, Session Protocol & Execution Plan

- **Companion reference ledger:** [equipment_latex_extraction_reference.md](file:///c:/kevin/github/Rise/.agent/planning/equipment_latex_extraction_reference.md) *(one-way link; do **not** attach to execution worker prompts unless debugging a contract or running Phase 5 review)*.
- **Baseline `HEAD`:** `2eb90bb5e` (2026-12-30).
- **Pre-existing dirty/untracked tree (preserve untouched):** modified `.agent/skills/project-plan/SKILL.md`, `bin/rtransfer.ps1`, `typescript/data/builds/custom/{loonette,stanky}.json`, `typescript/src/builds/{build_domain_validators,build_io_and_index.test,build_loader.test,build_loader,build_normalizer,build_spec_types,build_validator.test,build_validator,compiler_adapter,material_augment_adapter,materials_augments.test,static_passives.test}.ts`, `typescript/src/character_sheet/{build_exporter.test,creature,sheet_worker}.ts`, `typescript/src/combat/{ability_adapter.test,ability_adapter,action_economy.test,action_economy,combat_context.test,combat_context,combat_scenario,combat_turn,combat_types,parse_attack_effect}.ts`, `typescript/src/compiler/{lower/feat_passive_lower.test,parser/passive_feat_rules}.ts`, `typescript/src/monsters/equipment.ts`, `typescript/src/scripts/{balance_diagnostics.test,balance_diagnostics,explain_character,run_benchmark_combats,simulate_fight}.ts`; untracked `.agent/planning/{compiler_augment_and_weapon_focus_fixes,loonette_build_accuracy,species_weapon_export_and_provenance_fixes}{,_reference}.md`, `typescript/src/builds/{loonette_features.test,species_registry}.ts`, `typescript/src/combat/weapon_selection{.test,}.ts`, `typescript/src/scripts/explain_character.test.ts`.
  - **Note on dirty overlap:** `src/monsters/equipment.ts`, `src/builds/*`, `src/character_sheet/creature.ts`, `src/combat/{ability_adapter,parse_attack_effect,weapon_selection}.ts` have active local edits—apply targeted `edit_file` hunks only, never rewrite files whole.
- **Baseline gate (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → PASS (`eol`: 554 LF files; `feats-lock`: 89 feats, 428 features, `sha256=4e5e899e7f5c`; `typecheck`: 0 errors; `lint`: 0 errors, 0 warnings).
- **Pre-tested negative `rg` matches on `HEAD` (must drop to `0` at Step 8):**
  - `monsters/equipment` in `typescript/src`: 12 matches
  - `BODY_ARMOR_TO_KIND|bodyArmorToKind|SHIELD_TO_KIND|shieldToKind` in `typescript/src`: 8 matches
  - `generateShieldProperties|generateBodyArmorProperties` in `typescript/src`: 5 matches

### Session & Worker Handoff Rules

- Follow the **Mode** column strictly:
  - `inline`: execute directly in this session; run the listed gate before advancing.
  - `subagent` / `parallel`: dispatch each step via `invoke_subagent` (`TypeName: "plan-worker"`), passing **only** its checklist, referenced `§2` contract(s), exact line ranges/signatures, and Worker Gate. Do **not** attach `*_reference.md` and tell workers not to re-read the full plan or unrelated skills/docs. Workers return `<= 15` lines and never start the next step.
- Prefix every `vitest`/`prettier`/`tsx` command with `Set-Location c:\kevin\github\Rise\typescript;` and run `npx.cmd prettier --write <touched-files>` before targeted tests.
- Use `npm.cmd run plan:check -- <plan-file> ...` to flip `- [ ]` → `- [x]`.
- Never read `creature.ts` or `sheet_worker.ts` whole; use `rg -n` + targeted `StartLine`/`EndLine` slices.
- **Stop-and-flag:** stop and report if `HEAD`, a `§2` contract, or a pre-tested baseline diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | `lint:latex` |
| 2 | Step 2, Step 3 | `parallel` | Wave 1 | Yes (0 overlap) | `Gemini Helium (Medium)` | workers: prettier + targeted tests; parent: `typecheck,lint` |
| 3 | Step 4 | `inline` | Wave 2 | — | `inherit` | `verify --gates eol,feats-lock,materials-lock,armor-lock,weapons-lock,typecheck,lint` |
| 4 | Step 5 | `subagent` | Wave 3 | — | `Gemini Helium (Medium)` | worker: prettier + targeted tests; parent: `typecheck,lint` |
| 5 | Step 6, Step 7 | `parallel` | Wave 4 | Yes (0 overlap) | `Gemini Helium (Medium)` | workers: prettier + targeted tests; parent: `typecheck,lint` |
| 6 | Step 8 | `inline` | Wave 5 | — | `inherit` | delete `monsters/equipment.ts`, negative `rg` gates, full `verify`, reference status update |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Eliminate armor and weapon stat drift (e.g., Stanky's `breastplate` showing `+5` durability instead of `+4`) by extracting canonical armor and weapon tables from `comprehensive_codex/equipment/{armor,weapons}.tex` into lock-verified generated files, then consolidating ownership into `src/equipment/` and slimming `src/monsters/` to monster-specific overlays.

**Acceptance Criteria:**
1. `armor.generated.ts` + `armor.lock.json` and `weapons.generated.ts` + `weapons.lock.json` are generated by `extract_armor.ts` and `extract_weapons.ts` and enforced in `verify.ts` default gates (`armor-lock`, `weapons-lock`).
2. `weapons.tex` and `armor.tex` internal conflicts/typos are fixed (`Club`, `Longhammer`, `Knobkerrie`, `Tower shield`, stale durability comments).
3. Duplicate armor lookups (`bodyArmorToKind`, `BODY_ARMOR_TO_KIND`, `shieldToKind`, `SHIELD_TO_KIND`, `generateShieldProperties`) are removed; `src/monsters/equipment.ts` is deleted.
4. `src/monsters/weapons.ts` is strictly an overlay for monster-only entries (`Fist`, `Giant Boulder`, `Horns`), aliases (`spike`, `broad sword`), plural doubling (`claws`, `smallswords`, `talons`, `darts`, `fists`), monster tag filtering, and the mounted `Lance` `+2` accuracy assumption.
5. `explain_character -- -b .\data\builds\custom\stanky.json --combat-state in_combat` reports `+4 (body armor)` durability (`14` total, `66` HP — matching `sheetSnapshot`).

**Non-Goals:**
- Extracting `Armor Special Materials` from `armor.tex` (remains hand-maintained in `src/equipment/armor.ts`).
- Modifying existing `materials.generated.ts` / `materials.lock.json` / `extract_materials.ts`.
- Extracting prose-only weapon descriptions (`Individual Weapon Descriptions`) or `Takedown bow` dual-mode combat mechanics (primary + optional `alt*` fields are recorded in `weapons.generated.ts` only).
- Changing `stanky.json` `sheetSnapshot` values.
- Changing monster armor semantics (monsters remain flavor-only for body armor via `setEquippedArmorName`).

**Why:** Commit `ba2cb5ec2` reduced body armor durability by 1 in `.tex` without updating `src/equipment/armor.ts`, leaving 8 of 9 body armors off by +1 durability, `Brigandine` rank off, `Tower shield` defense off, `Lance` base accuracy inflated, and armor maps duplicated across 4 files. Lockfile-backed extraction mirrors the proven `feats.lock.json` / `materials.lock.json` pattern and makes future drift fail `verify`.

**Risks:** Changing `mail shirt` durability `2 → 1` and `breastplate` `5 → 4` shifts durability (`-1`) and max HP (`-4`) in any test fixture wearing those armors (handled in Step 8 after the full suite runs).

---

## §2 Concrete Contracts

### §2.1 Lockfile & Extractor Pattern (Reuse from `extract_feats.ts`)

Both `extract_armor.ts` and `extract_weapons.ts` reuse `computeNormalizedSha256`, `normalizeLineEndings`, and `stripLatexComments` from `src/scripts/extract_feats.ts`, and mirror `extract_materials.ts` CLI/API structure (`--check`, `--help`, `check<Kind>Lock(paths?)`, `writeExtracted<Kind>(paths?)`). Output files use LF endings and header:
`// AUTO-GENERATED by src/scripts/extract_<kind>.ts — DO NOT EDIT MANUALLY.`
`// Re-generate with: npm.cmd run extract:<kind>`

### §2.2 `armor.generated.ts` & `armor.lock.json`

```ts
export type ArmorUsageClass = 'light' | 'medium' | 'heavy';
export type ArmorCategory = 'body_armor' | 'shield' | 'extra';
export type ArmorKind =
  | 'BuffLeather' | 'MailShirt' | 'Rawhide' | 'Buckler'
  | 'LeatherLamellar' | 'Scale' | 'Brigandine' | 'StandardShield'
  | 'Breastplate' | 'HalfPlate' | 'FullPlate' | 'TowerShield';

export interface GeneratedArmorRecord {
  readonly id: string;           // lowercase, e.g. 'breastplate', 'mail shirt', 'shield spikes'
  readonly name: string;         // table text without \fn{}, e.g. 'Breastplate'
  readonly kind?: ArmorKind;     // undefined only for category === 'extra'
  readonly category: ArmorCategory;
  readonly usageClass?: ArmorUsageClass; // undefined only for category === 'extra'
  readonly defense: number;
  readonly durability: number;
  readonly vitalRolls: number;
  readonly speedModifier: number; // e.g. -10
  readonly dexMultiplier: 0.5 | 1;
  readonly dexSkillModifier: number;
  readonly material: 'Leather' | 'Metal' | 'Metal or wood';
  readonly itemRank: number;
  readonly costGp: number;
  readonly hasSpecialRules?: boolean;
}

export const ARMOR_DATA: readonly GeneratedArmorRecord[] = [...];
```

`armor.lock.json`: `{ sha256, extractorVersion: 1, armorCount: 9, shieldCount: 3, extraCount: 1 }`.

### §2.3 `weapons.generated.ts` & `weapons.lock.json`

```ts
export interface GeneratedDiceSpec {
  readonly count: number;
  readonly size: number;
}
export type GeneratedWeaponTag =
  | 'Ammunition' | 'Bow' | 'Clinch' | 'Compact' | 'Heavy' | 'Impact'
  | 'Keen' | 'Light' | 'Long' | 'Maneuverable' | 'Mounted' | 'Parrying'
  | { readonly kind: 'Projectile'; readonly close: number; readonly long: number }
  | 'Resonating'
  | { readonly kind: 'Sweeping'; readonly count: number }
  | 'Subdual'
  | { readonly kind: 'Thrown'; readonly close: number; readonly long: number }
  | 'Versatile Grip' | 'Versatile Stance';

export interface GeneratedWeaponRecord {
  readonly id: string;           // lowercase base name, qty stripped (e.g. 'arrows', "shepherd's axe")
  readonly name: string;         // base name preserving table casing (e.g. 'Heavy crossbow')
  readonly enumKey: string;      // PascalCase identifier (e.g. 'HeavyCrossbow', 'PunchKick')
  readonly isExotic: boolean;
  readonly isNatural: boolean;
  readonly groups: readonly string[]; // deduped across repeated rows
  readonly accuracy: number;     // 0 for \tdash / \plus0
  readonly damageDice: GeneratedDiceSpec | null; // null for \tdash; primary for 1d6/1d4
  readonly altDamageDice?: GeneratedDiceSpec;    // secondary for Takedown bow (1d4)
  readonly altProjectileRange?: { readonly close: number; readonly long: number };
  readonly itemRank: number | null;
  readonly costGp: number | null;
  readonly bundleQuantity?: number; // from (20), (10), (5)
  readonly tags: readonly GeneratedWeaponTag[];
  readonly elementTags?: readonly string[]; // e.g. ['Fire'] from \atFire
  readonly hasSpecialRules?: boolean;
}

export const WEAPONS_DATA: readonly GeneratedWeaponRecord[] = [...];
```

**Conflict guard:** When two rows in `weapons.tex` share the same `id`, `parseWeaponsTex` must assert deep equality on `accuracy`, `damageDice`, `altDamageDice`, `altProjectileRange`, `itemRank`, `costGp`, `bundleQuantity`, `tags`, `elementTags`, `isExotic`, and `isNatural` (throwing on mismatch), then merge unique `groups`.
`weapons.lock.json`: `{ sha256, extractorVersion: 1, weaponCount: 113, naturalWeaponCount: 10, exoticWeaponCount: 45 }` (counts are unique entries after merging duplicate group rows; `Three-section staff` and `Longhammer` each appear in 2 Exotic groups).

### §2.4 Consolidated Runtime Ownership (`src/equipment/` & `src/monsters/`)

- **`src/equipment/armor.ts`** (single source of truth for armor & shields; re-exports `ArmorKind`, `ArmorUsageClass`, `ArmorCategory`, `GeneratedArmorRecord`):
  - `export const NON_TABLE_BODY_ARMORS = ['mage armor', 'ki barrier', 'sanctified garb'] as const;`
  - `export type BodyArmor = 'buff leather' | 'mail shirt' | 'rawhide' | 'leather lamellar' | 'scale' | 'brigandine' | 'breastplate' | 'half plate' | 'full plate' | (typeof NON_TABLE_BODY_ARMORS)[number];` (closed union of all 9 table body armor `id`s + 3 non-table entries)
  - `export type Shield = 'buckler' | 'standard shield' | 'tower shield';`
  - `export const BODY_ARMORS: ReadonlySet<string>` (9 table + 3 non-table) and `export const SHIELDS: ReadonlySet<string>` (3 shields).
  - `isBodyArmor(item: string): item is BodyArmor` and `isShield(item: string): item is Shield`.
  - `lookupArmorKindByName(name: string | undefined): ArmorKind | undefined` (single replacement for `bodyArmorToKind`, `BODY_ARMOR_TO_KIND`, `shieldToKind`, `SHIELD_TO_KIND`).
  - `getArmorBaseDefinition(kind: ArmorKind, material?: ArmorMaterial): ArmorDefinition` — derives base stats from `ARMOR_DATA` (no hardcoded numeric table).
  - `getShieldDefense(shield: Shield): number` — derives from `ARMOR_DATA` (`tower shield` → `2`).
- **`src/equipment/weapons.ts`** (canonical `.tex` weapons only; zero monster-only entries):
  - Builds `STANDARD_WEAPONS` from `WEAPONS_DATA` (only records with `damageDice !== null`, converting `GeneratedDiceSpec` → `DicePool.xdy(count, size)`), keeping `StandardWeapon` enum derived/aligned to canonical entries (no `Fist`, `GiantBoulder`, `Horns`).
  - Keeps `formatWeaponTagLatex`, `isWeaponTagVisibleInMonster`, `getWeaponPowerScalings`, `WeaponMaterial`, `getWeaponMaterialName`, `SimpleDicePool`, `DICE_INCREMENT_ORDER`, `addDiceIncrement*`.
- **`src/monsters/weapons.ts`** (slim monster overlay adapter):
  - `MONSTER_ONLY_WEAPONS`: `'fist'` (`0`, `1d6`, `[]`, natural), `'giant boulder'` (`0`, `1d8`, `['Heavy', 'Impact', { kind: 'Thrown', close: 90, long: 180 }]`, manufactured), `'horns'` (`0`, `1d6`, `['Keen', 'Versatile Stance']`, natural).
  - Aliases: `'spike' → 'stinger'`, `'broad sword' → 'broadsword'`.
  - Plurals: `'claws'`, `'smallswords'`, `'talons'`, `'darts'`, `'fists'` (double dice count and accuracy).
  - `export function isWeapon(item: string): boolean` (checks `MONSTER_WEAPONS.has(item.toLowerCase())`).
  - `getWeaponAccuracy`: adds `+2` for `'lance'` (documents monster-layer mounted assumption; base `WEAPONS_DATA` stays `0`).
  - `getWeaponTags`: removes hardcoded `spear` and `giant boulder` special cases (both derive cleanly from tags + `formatMonsterTag`: `spear` still yields `['Thrown (30/60)']`, and `giant boulder` now yields `['Impact', 'Thrown (90/180)']` consistent with other `Impact` weapons).
- **`src/monsters/equipment.ts`:** deleted in Step 8.
- **`src/equipment/types.ts`:** keeps `Weapon`, `WeaponTag`, `ArmorUsageClass`, `ArmorMaterial`, plus `export type EquippedItem = string;` (prevents circular import between `armor.ts` and `monsters/weapons.ts`).

---

## §3 Ordered Steps

### Step 1: Fix Canonical `.tex` Conflicts & Stale Comments
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `comprehensive_codex/equipment/weapons.tex`
  - `comprehensive_codex/equipment/armor.tex`
- **Worker Gate:** `Set-Location c:\kevin\github\Rise\typescript; npm.cmd run lint:latex -- ..\comprehensive_codex\equipment\armor.tex ..\comprehensive_codex\equipment\weapons.tex`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] In `comprehensive_codex/equipment/weapons.tex`:
  - Simple weapons `Club` row: change tags `\tdash` → `\weapontag{Versatile Grip}` (matches Club-like weapons row).
  - Exotic Headed weapons `Longhammer` row: change rank `0 (1 gp)` → `1 (4 gp)` (matches Exotic Polearms row).
  - Exotic Club-like `Knobkerrie` row: change `Throwing (30/60)` → `\weapontag{Thrown} (30/60)`.
- [x] In `comprehensive_codex/equipment/armor.tex`:
  - `Tower shield` row: change `\plus2\fn{2}` → `\plus2` (remove dangling footnote marker).
  - Update the 8 stale `% ... + N dur ...` point-budget comments immediately above `Buff leather` (`1→0`), `Mail shirt` (`2→1`), `Leather lamellar` (`2→1`), `Scale` (`3→2`), `Brigandine` (`4→3`), `Breastplate` (`5→4`), `Half plate` (`7→6`), `Full plate` (`8→7`) to match table values.

### Step 2: Implement `extract_armor.ts` & Generate Armor Lockfiles
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/scripts/extract_armor.ts` [new]
  - `typescript/src/scripts/extract_armor.test.ts` [new]
  - `typescript/src/generated/armor.generated.ts` [new]
  - `typescript/src/generated/armor.lock.json` [new]
- **Worker Gate:** `Set-Location c:\kevin\github\Rise\typescript; npx.cmd prettier --write src/scripts/extract_armor.ts src/scripts/extract_armor.test.ts; npx.cmd tsx src/scripts/extract_armor.ts; npx.cmd vitest run src/scripts/extract_armor.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint` after Wave 2
- **Model:** `Gemini Helium (Medium)`

- [x] Create `src/scripts/extract_armor.ts` mirroring `src/scripts/extract_materials.ts` CLI (`--check`, `--help`), exporting `parseArmorTex`, `extractArmorFromContent`, `checkArmorLock`, `writeExtractedArmor`, and `DEFAULT_ARMOR_PATHS`. Reuse `computeNormalizedSha256`, `normalizeLineEndings`, `stripLatexComments` from `./extract_feats`.
- [x] Parse the `\lcaption{Armor}` table inside `comprehensive_codex/equipment/armor.tex` (track `Light armor`/`Medium armor`/`Heavy armor`/`Extras` headers; map `Shield` suffix + `Buckler` to `category: 'shield'`, `Extras` to `'extra'`, others to `'body_armor'`; throw on unknown rows/cells).
- [x] Guard `main()` behind `require.main === module`. Add 1-line invariant comment noting `Armor Special Materials` stays out of scope.
- [x] Add `src/scripts/extract_armor.test.ts` covering: all 13 rows parsed (`9` body armor, `3` shields, `1` extra), `Breastplate` durability `4`, `Tower shield` defense `2`, `Brigandine` rank `2`, `checkArmorLock` pass/mismatch/missing-file cases using a temp dir (mirroring `extract_feats.test.ts`).
- [x] Run extractor to write `armor.generated.ts` and `armor.lock.json`.

### Step 3: Implement `extract_weapons.ts` & Generate Weapons Lockfiles
- **Contracts:** `§2.1, §2.3`
- **Files:**
  - `typescript/src/scripts/extract_weapons.ts` [new]
  - `typescript/src/scripts/extract_weapons.test.ts` [new]
  - `typescript/src/generated/weapons.generated.ts` [new]
  - `typescript/src/generated/weapons.lock.json` [new]
- **Worker Gate:** `Set-Location c:\kevin\github\Rise\typescript; npx.cmd prettier --write src/scripts/extract_weapons.ts src/scripts/extract_weapons.test.ts; npx.cmd tsx src/scripts/extract_weapons.ts; npx.cmd vitest run src/scripts/extract_weapons.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint` after Wave 2
- **Model:** `Gemini Helium (Medium)`

- [x] Create `src/scripts/extract_weapons.ts` mirroring `extract_materials.ts`, exporting `parseWeaponsTex`, `extractWeaponsFromContent`, `checkWeaponsLock`, `writeExtractedWeapons`, and `DEFAULT_WEAPONS_PATHS`. Reuse `computeNormalizedSha256`, `normalizeLineEndings`, `stripLatexComments` from `./extract_feats`.
- [x] Parse all 3 tables (`\lcaption{Weapons}`, `\lcaption{Exotic Weapons}`, `\lcaption{Natural Weapons}`): strip **all** `\fn{\d+}` globally (`/\\fn\{\d+\}/g`, e.g., `Punch/kick\fn{1} \fn{2}`) while setting `hasSpecialRules: true` when present; sanitize `/`, `'`, `-`, and spaces to generate PascalCase `enumKey` (`Punch/kick` → `PunchKick`, `Shepherd's axe` → `ShepherdsAxe`, `Two-section staff` → `TwoSectionStaff`); extract trailing `(N)` as `bundleQuantity`, `\at([A-Za-z]+)` into `elementTags`, `\weapontag{...}` (including `(close/long)` and `(count)`) into `tags`, and `Takedown bow` dual damage (`1d6/1d4`) and dual range (`90/270 or 60/180`) into primary + `altDamageDice` / `altProjectileRange`.
- [x] Enforce the `§2.3` duplicate-row conflict guard (merge `groups` on identical stats; throw with clear diff on mismatch).
- [x] Guard `main()` behind `require.main === module`. Add `src/scripts/extract_weapons.test.ts` covering: 113 unique weapons, `Dagger` group merging (`['Blades', 'Simple weapons']`), `Club`/`Longhammer` clean merge, `Lance` accuracy `0`, `Torch` `elementTags: ['Fire']`, `Takedown bow` alt fields, conflict-guard throw on synthetic mismatch, and `checkWeaponsLock` temp-dir checks.
- [x] Run extractor to write `weapons.generated.ts` and `weapons.lock.json`.

### Step 4: Wire Lock Gates into `package.json` and `verify.ts`
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/package.json`
  - `typescript/src/scripts/verify.ts`
- **Worker Gate:** `Set-Location c:\kevin\github\Rise\typescript; npx.cmd prettier --write src/scripts/verify.ts; npm.cmd run verify -- --gates eol,feats-lock,materials-lock,armor-lock,weapons-lock,typecheck,lint`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Add `"extract:armor"`, `"extract:armor:check"`, `"extract:weapons"`, `"extract:weapons:check"` scripts to `typescript/package.json` beside `extract:materials*`.
- [x] In `typescript/src/scripts/verify.ts` (targeted edits around lines `5–45`, `887–900`, `1188–1205`): import `checkArmorLock` and `checkWeaponsLock`; add `'armor-lock'` and `'weapons-lock'` to `GateName`, `ALL_GATES`, `DEFAULT_GATES`, `runArmorLockGate`, `runWeaponsLockGate`, and `runGate` switch.

### Step 5: Refactor `src/equipment/` & Slim `src/monsters/weapons.ts`
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/equipment/armor.ts`
  - `typescript/src/equipment/armor.test.ts` [new]
  - `typescript/src/equipment/weapons.ts`
  - `typescript/src/equipment/weapons.test.ts`
  - `typescript/src/equipment/types.ts`
  - `typescript/src/monsters/weapons.ts`
  - `typescript/src/monsters/weapons.test.ts`
- **Worker Gate:** `Set-Location c:\kevin\github\Rise\typescript; npx.cmd prettier --write src/equipment/armor.ts src/equipment/armor.test.ts src/equipment/weapons.ts src/equipment/weapons.test.ts src/equipment/types.ts src/monsters/weapons.ts src/monsters/weapons.test.ts; npx.cmd vitest run src/equipment/armor.test.ts src/equipment/weapons.test.ts src/monsters/weapons.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint` after Wave 4
- **Model:** `Gemini Helium (Medium)`

- [x] Refactor `src/equipment/armor.ts` to derive `getArmorBaseDefinition` and `getShieldDefense` from `ARMOR_DATA`; export `NON_TABLE_BODY_ARMORS`, `BodyArmor`, `Shield`, `BODY_ARMORS`, `SHIELDS`, `isBodyArmor`, `isShield`, `lookupArmorKindByName`. Preserve `ArmorMaterial` and `getArmorMaterialDefinition` unchanged (add 1-line comment noting material defs are not yet `.tex`-extracted).
- [x] Add `src/equipment/armor.test.ts` verifying every `ARMOR_DATA` entry, `Breastplate` durability `4`, `Tower shield` defense `2`, `Brigandine` rank `2`, `NON_TABLE_BODY_ARMORS` membership, and `lookupArmorKindByName`.
- [x] Refactor `src/equipment/weapons.ts` (keep helper sections at lines `1–93` and `844–961`; replace only the hand-maintained enum/map at lines `94–843` without re-reading it line by line) to construct `STANDARD_WEAPONS` from `WEAPONS_DATA` (filtering `damageDice !== null`, converting via `DicePool.xdy(count, size)`) and keep `StandardWeapon` limited to canonical `.tex` weapon keys (removing `Fist`, `GiantBoulder`, `Horns`). Preserve all helper exports (`formatWeaponTagLatex`, `isWeaponTagVisibleInMonster`, `getWeaponPowerScalings`, `WeaponMaterial`, `getWeaponMaterialName`, `SimpleDicePool`, `DICE_INCREMENT_ORDER`, `addDiceIncrement*`).
- [x] Export `export type EquippedItem = string;` from `src/equipment/types.ts` (avoiding circular imports).
- [x] Slim `src/monsters/weapons.ts`: add `MONSTER_ONLY_WEAPONS` (`fist`, `giant boulder`, `horns`), keep aliases (`spike`, `broad sword`) and plurals (`claws`, `smallswords`, `talons`, `darts`, `fists`), export `isWeapon(item: string): boolean`, apply `+2` for `'lance'` in `getWeaponAccuracy` with a 1-line invariant comment (monster mounted assumption; `.tex` base stays `0`), and delete the hardcoded `if (weaponName === 'spear')` / `if (weaponName === 'giant boulder')` blocks from `getWeaponTags`.
- [x] Update `src/monsters/weapons.test.ts` to cover `isWeapon`, `Lance` monster accuracy (`+2`) vs `STANDARD_WEAPONS.Lance.accuracy` (`0`), `spear` tags derived from `WEAPONS_DATA`, `giant boulder` tags (`['Impact', 'Thrown (90/180)']`), and `Torch` `elementTags: ['Fire']`.

### Step 6: Migrate `src/builds/` Callers Off `monsters/equipment.ts` & Deduplicate Maps
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/build_normalizer.ts`
  - `typescript/src/builds/build_domain_validators.ts`
  - `typescript/src/builds/creature_to_build_spec.ts`
  - `typescript/src/builds/compiler_adapter.ts`
  - `typescript/src/builds/build_validator.test.ts`
  - `typescript/src/builds/caster_parity.test.ts`
  - `typescript/src/builds/martial_parity.test.ts`
- **Worker Gate:** `Set-Location c:\kevin\github\Rise\typescript; npx.cmd prettier --write src/builds/build_spec_types.ts src/builds/build_normalizer.ts src/builds/build_domain_validators.ts src/builds/creature_to_build_spec.ts src/builds/compiler_adapter.ts src/builds/build_validator.test.ts src/builds/caster_parity.test.ts src/builds/martial_parity.test.ts; npx.cmd vitest run src/builds/build_validator.test.ts src/builds/caster_parity.test.ts src/builds/martial_parity.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint` after Wave 5
- **Model:** `Gemini Helium (Medium)`

- [x] Replace `@src/monsters/equipment` imports of `BODY_ARMORS`, `SHIELDS`, `BodyArmor`, `Shield` with `@src/equipment/armor` in all 8 files.
- [x] In `src/builds/compiler_adapter.ts` (lines `56`, `76–93`, `138–163`): delete `BODY_ARMOR_TO_KIND`, `SHIELD_TO_KIND`, and `getArmorUsageClass`; call `lookupArmorKindByName` + `getArmorBaseDefinition(kind).usageClass` directly from `@src/equipment/armor`.

### Step 7: Migrate `creature.ts`, `src/combat/`, & `explain_monster.ts`
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/character_sheet/creature.ts`
  - `typescript/src/combat/ability_adapter.ts`
  - `typescript/src/combat/parse_attack_effect.ts`
  - `typescript/src/combat/weapon_selection.ts`
  - `typescript/src/scripts/explain_monster.ts`
- **Worker Gate:** `Set-Location c:\kevin\github\Rise\typescript; npx.cmd prettier --write src/character_sheet/creature.ts src/combat/ability_adapter.ts src/combat/parse_attack_effect.ts src/combat/weapon_selection.ts src/scripts/explain_monster.ts; npx.cmd vitest run src/character_sheet/creature.test.ts src/combat/ability_adapter.test.ts src/combat/weapon_selection.test.ts`
- **Wave / Final Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint` after Wave 5
- **Model:** `Gemini Helium (Medium)`

- [x] In `src/character_sheet/creature.ts` (targeted edits only at lines `36`, `48–57`, `259–281`, `404–470`):
  - Import `isBodyArmor`, `isShield`, `BodyArmor`, `Shield`, `getShieldDefense`, `getArmorBaseDefinition`, `lookupArmorKindByName` from `@src/equipment/armor`, `EquippedItem` from `@src/equipment/types`, and `isWeapon` alongside existing `@src/monsters/weapons` imports.
  - Delete local `bodyArmorToKind` and `shieldToKind` (lines `259–281`).
  - Replace `generateShieldProperties(item)?.shield_defense || 0` with `getShieldDefense(item)` in `setEquipment` and `setEquippedArmorName`.
  - Replace `bodyArmorToKind`/`shieldToKind` calls in `setEquippedArmorEffects` with `lookupArmorKindByName`.
- [x] In `src/combat/ability_adapter.ts` (line `26`), `src/combat/parse_attack_effect.ts` (line `7`), `src/scripts/explain_monster.ts` (line `15`): import `isWeapon` from `@src/monsters/weapons`.
- [x] In `src/combat/weapon_selection.ts` (line `3`): import `SHIELDS`, `type Shield` from `@src/equipment/armor`.

### Step 8: Delete `src/monsters/equipment.ts`, Align Stale Tests & Final Gate
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/monsters/equipment.ts` [delete]
  - `typescript/src/character_sheet/creature.test.ts`
  - *(plus any durability/HP test expectations surfaced by full `vitest` — expected: `mail shirt` / `breastplate` fixtures shifting `-1` durability / `-4` HP)*
- **Worker Gate:** `Set-Location c:\kevin\github\Rise\typescript; npx.cmd tsx src/scripts/verify.ts --negative-grep "typescript/src=monsters/equipment" --negative-grep "typescript/src=BODY_ARMOR_TO_KIND|bodyArmorToKind|SHIELD_TO_KIND|shieldToKind" --negative-grep "typescript/src=generateShieldProperties|generateBodyArmorProperties"`
- **Wave / Final Gate:** Full `npm.cmd run verify` + Stanky CLI smoke check (`npm.cmd run explain_character -- -b .\data\builds\custom\stanky.json --combat-state in_combat`)
- **Model:** `inherit`

- [x] Delete `typescript/src/monsters/equipment.ts`.
- [x] Update `src/character_sheet/creature.test.ts:149` (`expect(creature.body_armor_durability).toBe(4)`).
- [x] Run full `npm.cmd run verify` plus the 3 direct `npx.cmd tsx src/scripts/verify.ts --negative-grep ...` checks above. Update any test assertions whose fixtures wear `mail shirt` / `breastplate` / `buff leather` / `leather lamellar` / `scale` / `brigandine` / `half plate` / `full plate` / `tower shield` (do **not** alter `data/builds/custom/stanky.json`) and verify `validate:monsters` passes with `giant boulder` exposing `'Impact'`.
- [x] Run `npm.cmd run explain_character -- -b .\data\builds\custom\stanky.json --combat-state in_combat` and confirm `Durability : 14 = +6 (level scaling) +2 (Con) +4 (body armor) +2 (feat_feature:Barbaric Ancestry:6:0)` and `Hit Points : 66`.
- [x] Update `equipment_latex_extraction_reference.md` `Status:` to `Completed` and flip remaining checkboxes with `npm.cmd run plan:check`.
