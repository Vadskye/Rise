# Build Import Resilience & Complete Weapon Support

Companion reference ledger: [build_import_resilience_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/build_import_resilience_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `Rise` `ee1b79331` (`build architecture cleanup`)
- **Pre-existing dirty files (leave untouched):** `typescript/data/builds/custom/loonette.json`, `typescript/data/builds/custom/sevrin.json`, `typescript/src/scripts/run_benchmark_combats.ts`
- **Pre-existing `verify` failures (do not block on or regress):**
  - `eol`: `typescript/src/combat/random_seed.ts` (CRLF)
  - `lint`: `src/combat/combat_scenario.ts:237`, `src/combat/random_seed.ts:2`, `src/scripts/run_benchmark_combats.ts:6`, `src/scripts/simulate_fight.ts:162`
- **Stop-and-flag:** Stop and report if `HEAD`, a `§2` contract, or a targeted test fails unexpectedly outside the pre-existing items above.

### Worker Context Rules
- Execute all waves `inline` in one cohesive session (3 coupled steps across 6 small files — below the subagent break-even bar).
- Run `Set-Location typescript;` before every `vitest`, `prettier`, or `tsx` command; format touched files before targeted tests.
- Flip completed checkboxes with `npm.cmd run plan:check -- <plan-file> ...` instead of manual edits.

### Execution Plan

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | `prettier` + `vitest run src/monsters/weapons.test.ts` + `typecheck` |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | `prettier` + `vitest run src/builds/build_validator.test.ts` |
| 3 | Step 3 | `inline` | Wave 2 | — | `inherit` | `prettier` + targeted vitest + negative `rg` + `verify` + custom benchmark smoke |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal
Make importing real player builds (Roll20 exports such as `custom/sevrin.json` and `custom/loonette.json`) resilient by:
1. Silently canonicalizing casing for feats, body armor, shields, weapons, `weaponMults`, maneuvers, and spells (removing `ABILITY_CASING_MISMATCH`).
2. Silently matching magic-item-decorated armor, shield, and weapon names (e.g. `"brigandine armor of transfusion"` → `"brigandine"`) using longest token-boundary match against each slot's canonical registry.
3. Supporting all non-ammunition, damage-dealing weapons from `comprehensive_codex/Equipment.tex` (`Weapons` and `Exotic Weapons` tables) in `STANDARD_WEAPONS` / `MONSTER_WEAPONS`, using `Dagger` `+1` accuracy (Simple weapons entry).
4. Lowercasing weapon names inside `resolveBaseWeapon` in `typescript/src/monsters/weapons.ts` and adding the spaced alias `'broad sword'` → `StandardWeapon.Broadsword`.

### Non-Goals
- Do **not** add pure ammunition rows (`Arrows`, `Bolts`, `Round bullets`, `Fire arrows`, `Lightning arrows`, `Longflight arrows`, `Blunted arrows`, `Blunted bolts`, `Heartseeker arrows`, `Greatarrows`, `Repeating bolts`) or special zero-damage tools (`Net`, `Claw sheath`).
- Do **not** modify `comprehensive_codex/Equipment.tex` or fix pre-existing `lint`/`eol` errors outside touched files.
- Do **not** parse magic-item mechanical effects from item names (magic properties belong in attuned/modifier entries).

### Why
`normalizeBuildSpec` is the single boundary every build passes through before validation and loading. Canonicalizing there ensures `CharacterBuildSpec` carries exact canonical names for downstream consumers (`loadBuildSpec`, `compiler_adapter`, `creature.addWeapon`, `validateAugments`) with zero casing or magic-affix warning noise.

### Acceptance Criteria
- `STANDARD_WEAPONS` includes every non-ammo, damage-dealing weapon from `Equipment.tex` (`Weapons`, `Exotic Weapons`, `Natural Weapons`), including `Dagger` (`+1`, `1d3`) and `Titanbow` (`-2`, `2d6`).
- `resolveBaseWeapon` accepts mixed-case names (`'Titanbow'`, `'Talons'`) and spaced `'broad sword'`.
- `parseBuildSpec` silently canonicalizes:
  - Feats (`'weapon focus'` → `'Weapon Focus'`, `'mystic archer'` → `'Mystic Archer'`, `'legacy item'` → `'Legacy Item'`)
  - Maneuvers & spells (`'wild swing'` → `'Wild Swing'`, `'feather fall'` → `'Feather Fall'`) with **zero** `ABILITY_CASING_MISMATCH` diagnostics
  - Body armor, shields, weapons, `weaponMults` via exact lowercase match then longest token-boundary match (`'brigandine armor of transfusion'` → `'brigandine'`, `'Titanbow'` → `'titanbow'`, `'broad sword'` → `'broadsword'`)
- Unknown or partial-word strings (`'cardboard'`, `'trash lid'`, `'lightsaber'`, `'phaser'`, `'scalemail'`) still fail validation with `UNKNOWN_ARMOR` / `UNKNOWN_SHIELD` / `UNKNOWN_WEAPON`.
- Zero references to `ABILITY_CASING_MISMATCH` remain in `typescript/src/`.

---

## §2 Concrete Contracts

### §2.1 Token-Boundary Canonical Matcher (in `typescript/src/builds/build_normalizer.ts`)

```ts
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSortedCandidates(names: Iterable<string>): Array<{ name: string; pattern: RegExp }> {
  return [...new Set([...names].map((n) => n.trim().toLowerCase()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((name) => ({
      name,
      pattern: new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(name)}(?:$|[^a-z0-9])`, 'i'),
    }));
}

export function sanitizeRawName(raw: string): string {
  return raw
    .replace(
      /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0E\uFE0F]/gu,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolves a raw equipment string against a canonical candidate list:
 * 1. Sanitize emoji/nonstandard characters, collapse whitespace, and trim.
 * 2. Exact case-insensitive match on sanitized input.
 * 3. Longest canonical candidate appearing on non-alphanumeric token boundaries.
 * Returns the original raw string if no candidate matches (so validation reports UNKNOWN_*).
 */
export function resolveEquipmentCanonicalName(
  raw: string,
  candidates: ReadonlySet<string>,
  compiled: ReadonlyArray<{ name: string; pattern: RegExp }>,
): string {
  const sanitized = sanitizeRawName(raw);
  const lower = sanitized.toLowerCase();
  if (candidates.has(lower)) {
    return lower;
  }
  for (const entry of compiled) {
    if (entry.pattern.test(sanitized)) {
      return entry.name;
    }
  }
  return raw;
}
```

### §2.2 Diagnostic Union Change (in `typescript/src/builds/build_spec_types.ts`)
- Remove `'ABILITY_CASING_MISMATCH'` from `BuildDiagnostic['code']`.

### §2.3 Normalization Scope (in `normalizeBuildSpec`)
Clone nested containers before mutating (preserve `raw` immutability):
- `feats`: if `Array.isArray(raw.feats)`, map object entries with string `name` to `{ ...entry, name: featLower.get(sanitizeRawName(entry.name).toLowerCase())?.name ?? entry.name }`.
- `equipment`: if `isPlainObject(raw.equipment)`:
  - `bodyArmor`: string → `resolveEquipmentCanonicalName(bodyArmor, BODY_ARMORS, BODY_ARMOR_CANDIDATES)`
  - `shield`: string → `resolveEquipmentCanonicalName(shield, SHIELDS, SHIELD_CANDIDATES)`
  - `weapons`: array → map strings with `resolveEquipmentCanonicalName(w, MONSTER_WEAPONS, WEAPON_CANDIDATES)`
  - `weaponMults`: array → map strings with `resolveEquipmentCanonicalName(w, MONSTER_WEAPONS, WEAPON_CANDIDATES)`
- `abilities`: if `isPlainObject(raw.abilities)`:
  - For `unmappedRaw`, pass `sanitizeRawName(entry)` to `lookupManeuverCanonicalName` / `lookupSpellCanonicalName`; if still unmapped, keep the original `entry` string in `unmappedRaw`.
  - Map string entries in `maneuvers` through `lookupManeuverCanonicalName(sanitizeRawName(m)) ?? m` and in `spells` through `lookupSpellCanonicalName(sanitizeRawName(s)) ?? s`.

---

## §3 Ordered Steps

### Step 1: Add All `Equipment.tex` Weapons & Fix Case-Insensitive Resolution
- **Contracts:** None
- **Files:**
  - `typescript/src/equipment/weapons.ts`
  - `typescript/src/monsters/weapons.ts`
  - `typescript/src/monsters/weapons.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/equipment/weapons.ts src/monsters/weapons.ts src/monsters/weapons.test.ts; npx.cmd vitest run src/monsters/weapons.test.ts; npm.cmd run typecheck`
- **Wave / Final Gate:** None
- **Model:** `inherit`

Checklist:
- [ ] Add missing `StandardWeapon` enum values and `STANDARD_WEAPONS` entries from `comprehensive_codex/Equipment.tex`:
  - Armor weapons: `StandardShield` (`+0`, `1d4`, `[]`), `SpikedStandardShield` (`+0`, `1d6`, `[]`), `TowerShield` (`+0`, `1d6`, `['Heavy', 'Impact']`), `SpikedTowerShield` (`+0`, `1d8`, `['Heavy', 'Impact']`), `Armblade` (`+0`, `1d4`, `['Clinch', 'Keen', 'Light']`), `SpikedKnee` (`-1`, `1d4`, `['Clinch', 'Impact', 'Light']`)
  - Axes: `Handaxe` (`+0`, `1d4`, `['Light', Thrown 30/60]`), `Poleaxe` (`+0`, `1d8`, `['Heavy', 'Maneuverable']`), `ShepherdsAxe` (`name: "Shepherd's axe"`, `+0`, `1d6`, `['Long', 'Versatile Grip']`), `ThrowingAxe` (`+0`, `1d6`, `[Thrown 30/60]`), `DwarvenThrowingAxe` (`+0`, `1d6`, `[Thrown 60/120]`), `DwarvenWaraxe` (`+0`, `1d8`, `[Thrown 30/60, 'Versatile Grip']`), `HeadAxe` (`+0`, `1d8`, `['Keen', 'Versatile Grip']`), `OrcishGreataxe` (`-1`, `1d10`, `['Heavy', 'Keen', Sweeping 1]`)
  - Blades: `Dagger` (`+1`, `1d3`, `['Compact', 'Light', Thrown 30/60]`), `Rapier` (`+0`, `1d6`, `['Keen']`), `BootDagger` (`+0`, `1d4`, `['Compact', 'Light']`), `Epee` (`+1`, `1d6`, `['Parrying']`), `Falchion` (`+0`, `1d6`, `[Sweeping 2, 'Versatile Grip']`), `Katana` (`+0`, `1d8`, `['Heavy', 'Keen', Sweeping 1]`), `Kukri` (`+1`, `1d4`, `['Light', Sweeping 1]`)
  - Bows: `Shortbow` (`+0`, `1d6`, `['Bow', Projectile 60/180]`), `Flatbow` (`+1`, `1d6`, `['Bow', Projectile 90/270]`), `RecurveBow` (`+0`, `1d8`, `['Bow', Projectile 90/270]`), `TakedownBow` (`+0`, `1d6`, `['Bow', Projectile 90/270]`), `Titanbow` (`-2`, `2d6`, `['Bow', Projectile 60/180]`)
  - Club-like: `CavalryMace` (`+0`, `1d6`, `['Mounted', 'Versatile Grip']`), `Torch` (`+0`, `1d4`, `[]`), `Culacula` (`+0`, `1d8`, `['Heavy', 'Impact', 'Parrying']`), `Knobkerrie` (`+0`, `1d6`, `['Impact', Thrown 30/60]`), `TrickMace` (`+1`, `1d4`, `['Light', 'Maneuverable']`)
  - Crossbows: `LightCrossbow` (`+0`, `1d8`, `[Projectile 60/180]`), `PelletCrossbow` (`+1`, `1d4`, `[Projectile 60/180, 'Subdual']`), `Arbalest` (`+1`, `1d10`, `['Heavy', 'Impact', Projectile 90/270]`), `PistolCrossbow` (`+1`, `1d4`, `['Light', Projectile 30/90]`), `RepeatingCrossbow` (`+0`, `1d8`, `[Projectile 90/270]`)
  - Flexible: `Nunchaku` (`+0`, `1d4`, `['Light', 'Maneuverable']`), `TwoSectionStaff` (`name: 'Two-section staff'`, `+1`, `1d6`, `['Heavy', 'Long']`), `Whip` (`+0`, `1d4`, `['Long']`), `BladedWhip` (`+0`, `1d4`, `['Long', Sweeping 1]`), `ChainWhip` (`+0`, `1d6`, `['Long', 'Maneuverable']`), `MeteorHammer` (`-1`, `2d6`, `['Heavy', 'Long']`), `ThreeSectionStaff` (`name: 'Three-section staff'`, `+1`, `1d6`, `['Heavy', 'Long', 'Parrying']`)
  - Headed: `LightHammer` (`+0`, `1d4`, `['Impact', 'Light']`), `DwarvenShorthammer` (`+0`, `1d4`, `['Light', Thrown 60/120]`), `HeavyPick` (`-1`, `2d6`, `['Heavy', 'Keen']`), `Longhammer` (`+0`, `1d8`, `['Heavy', 'Impact', 'Long']`), `Obuch` (`+0`, `1d6`, `['Long', 'Mounted', 'Versatile Grip']`)
  - Monk: `Jitte` (`+1`, `1d3`, `['Light', 'Subdual']`), `Kunai` (`+0`, `1d3`, `['Light', Thrown 60/120]`), `Shuriken` (`+1`, `1d3`, `['Ammunition', 'Compact', 'Light', Thrown 30/60]`), `HookSword` (`+0`, `1d6`, `['Light', 'Maneuverable']`), `Sai` (`+1`, `1d4`, `['Light', 'Maneuverable']`), `WarFan` (`+1`, `1d4`, `['Light', 'Parrying']`)
  - Polearms: `Bardiche` (`-1`, `1d10`, `['Heavy', Sweeping 1]`), `Halberd` (`+0`, `1d8`, `['Heavy', 'Long']`), `Quarterstaff` (`+0`, `1d8`, `['Heavy']`), `CavalryLance` (`+0`, `1d8`, `['Ammunition', 'Long', 'Mounted']`), `Fauchard` (`-1`, `1d10`, `['Heavy', 'Long', Sweeping 1]`), `Glaive` (`+1`, `1d8`, `['Heavy', 'Long']`), `Pike` (`+0`, `1d8`, `['Heavy', 'Long']`), `Twinspear` (`+1`, `1d4`, `['Light', 'Long']`), `WarScythe` (`+0`, `1d8`, `['Heavy', Sweeping 2]`)
- [ ] In `typescript/src/monsters/weapons.ts`, lowercase `weaponName` at the top of `resolveBaseWeapon` and add alias `LOWERCASE_STANDARD_WEAPONS['broad sword'] = StandardWeapon.Broadsword;`.
- [ ] Add unit tests in `typescript/src/monsters/weapons.test.ts` verifying `Dagger` (`+1`, `1d3`, tags), `Titanbow` (`-2`, `2d6`, tags), `Shepherd's axe`, `Two-section staff`, `Spiked standard shield` (beats `standard shield`), case-insensitive `resolveBaseWeapon` (`'Titanbow'`, `'Talons'`), and `'broad sword'` alias.

### Step 2: Silent Case-Insensitive & Token-Boundary Equipment Normalization
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/src/builds/build_normalizer.ts`
  - `typescript/src/builds/build_domain_validators.ts`
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/build_validator.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_normalizer.ts src/builds/build_domain_validators.ts src/builds/build_spec_types.ts src/builds/build_validator.test.ts; npx.cmd vitest run src/builds/build_validator.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

Checklist:
- [ ] Implement `sanitizeRawName`, `resolveEquipmentCanonicalName`, and precompiled candidate lists (`BODY_ARMOR_CANDIDATES`, `SHIELD_CANDIDATES`, `WEAPON_CANDIDATES`) in `typescript/src/builds/build_normalizer.ts` per `§2.1`.
- [ ] Canonicalize `feats`, `equipment` (`bodyArmor`, `shield`, `weapons`, `weaponMults`), and `abilities` (`unmappedRaw`, `maneuvers`, `spells`) silently in `normalizeBuildSpec` without mutating `raw` per `§2.3`.
- [ ] In `typescript/src/builds/build_domain_validators.ts`, remove `ABILITY_CASING_MISMATCH` warnings from `validateAbilitiesCore`, and use case-insensitive lookup in `validateFeats` (keeping `UNKNOWN_FEAT` for truly unknown feats) and lowercase checks for `BODY_ARMORS`/`SHIELDS` in `validateEquipmentCore`.
- [ ] Remove `'ABILITY_CASING_MISMATCH'` from `BuildDiagnostic['code']` in `typescript/src/builds/build_spec_types.ts`.
- [ ] Update `typescript/src/builds/build_validator.test.ts`:
  - Replace `suggests canonical casing on UNKNOWN_FEAT` with test asserting `'arbalist'` silently canonicalizes to `'Arbalist'` with no `UNKNOWN_FEAT` error.
  - Replace `emits ABILITY_CASING_MISMATCH warnings...` with test asserting `'wild swing'` and `'feather fall'` silently canonicalize to `'Wild Swing'` and `'Feather Fall'` with `diagnostics: []`.
  - Add tests for: emoji/ZWJ/variation-selector stripping + whitespace trimming (`'💥 Ground Slam'`, `'⚔️ Cascading Crush'`, `'🏃🏿‍♀️ Savage Rush'`, `'😡💢 Aggravated Violence'`, preserving `Shepherd's axe`, `Whirlwind+`, `Punch/kick`), `'brigandine armor of transfusion'` → `'brigandine'`, `'keen greatsword of speed'` → `'greatsword'`, `'spiked standard shield of warding'` → `'spiked standard shield'`, `'Titanbow'` → `'titanbow'`, `'broad sword'` → `'broadsword'`, `'dagger'` → `'dagger'`, `'scalemail'` → `UNKNOWN_ARMOR`, `'cardboard'` → `UNKNOWN_ARMOR`, and immutability of input `raw`.

### Step 3: Verification, Negative Gate & Custom Build Benchmark Smoke Check
- **Contracts:** None
- **Files:**
  - `.agent/planning/build_import_resilience_reference.md` (update `Status` to `Completed (<commit>)` at exit)
- **Worker Gate:** None
- **Wave / Final Gate:**
  - `Set-Location typescript; npm.cmd run verify -- --gates typecheck,prettier-check,feats-lock`
  - `Set-Location typescript; npx.cmd vitest run src/monsters/weapons.test.ts src/builds/build_validator.test.ts src/builds/build_loader.test.ts`
  - Negative `rg` gate (must return 0 matches): `Select-String -Path typescript/src/**/*.ts -Pattern "ABILITY_CASING_MISMATCH"`
  - Real Roll20 build smoke check: `Set-Location typescript; npm.cmd run benchmark_combats -- --build-groups custom` (confirm zero `UNKNOWN_FEAT`, `UNKNOWN_ARMOR`, or `UNKNOWN_WEAPON` errors)
- **Model:** `inherit`

Checklist:
- [ ] Run `typecheck`, `prettier-check`, `feats-lock`, and targeted `vitest` suite.
- [ ] Confirm negative `rg` gate returns 0 matches for `ABILITY_CASING_MISMATCH`.
- [ ] Run `npm.cmd run benchmark_combats -- --build-groups custom` and confirm the previous feat/armor/weapon validation errors are gone.
- [ ] Update `Status:` in `build_import_resilience_reference.md` and mark all checkboxes complete via `npm.cmd run plan:check`.
