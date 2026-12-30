# Reference Ledger: Build Import Resilience & Complete Weapon Support

- **Status:** Draft
- **Plan Date:** 2026-12-29
- **Baseline `HEAD`:** `Rise` `ee1b79331` (`build architecture cleanup`); dirty files present at baseline:
  - `M typescript/data/builds/custom/loonette.json`
  - `M typescript/data/builds/custom/sevrin.json`
  - `M typescript/src/scripts/run_benchmark_combats.ts`
- **Baseline Verification (`npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` in `typescript/`):**
  - `[FAIL] eol` — 1 file with CRLF: `typescript/src/combat/random_seed.ts` (pre-existing, out of scope)
  - `[PASS] feats-lock` — 89 feats, 428 features, 32 embedded abilities, `sha256=f68c42d9a830`
  - `[PASS] typecheck` — 0 errors (`tsconfig` & `tsconfig.test`)
  - `[FAIL] lint` — 4 pre-existing errors (all outside this plan's scope):
    - `src/combat/combat_scenario.ts:237:11` (`seed` unused)
    - `src/combat/random_seed.ts:2:21` (`Math.random()` in `src/combat/`)
    - `src/scripts/run_benchmark_combats.ts:6:3` (`DEFAULT_LEVELS` unused)
    - `src/scripts/simulate_fight.ts:162:3` (`verbose` unused)
- **Summary:** Makes Roll20/custom build spec import resilient by (1) silently canonicalizing casing across feats, body armor, shields, weapons, maneuvers, and spells (removing `ABILITY_CASING_MISMATCH`), (2) silently resolving magic-item-decorated armor, shield, and weapon names (e.g. `"brigandine armor of transfusion"` → `"brigandine"`) via longest token-boundary match against canonical domain sets, and (3) adding all non-ammunition, damage-dealing weapons from `comprehensive_codex/Equipment.tex` (`Weapons` and `Exotic Weapons` tables) to `STANDARD_WEAPONS` so `MONSTER_WEAPONS` and the combat simulator cover them. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| `Dagger` duplicate entry | `comprehensive_codex/Equipment.tex:415` (Blades: `+0`, `1d3`) vs `:493` (Simple weapons: `+1`, `1d3`) | Missing in `typescript/src/equipment/weapons.ts` | Spec discrepancy — user selected `+1` accuracy (Simple weapons entry) |
| `Club` duplicate entry | `comprehensive_codex/Equipment.tex:433` (`Versatile Grip`) vs `:491` (`\tdash`) | `typescript/src/equipment/weapons.ts:171-176` (`Versatile Grip`) | Intentional — keep `Versatile Grip` |
| `Longhammer` duplicate entry | `comprehensive_codex/Equipment.tex:563` (Headed: `0 (1 gp)`, `Heavy, Impact, Long`) vs `:576` (Polearms: `1 (4 gp)`, `Heavy, Long, Impact`) | Missing in `typescript/src/equipment/weapons.ts` | Same combat stats (`+0`, `1d8`, `Heavy, Impact, Long`); rank not modeled on `Weapon` |
| `Titanbow` stats | `comprehensive_codex/Equipment.tex:537` (`-2`, `2d6`, `Bow`, `Projectile (60/180)`) | Missing in `typescript/src/equipment/weapons.ts` | Gap — to be added |
| `Knobkerrie` tag typo | `comprehensive_codex/Equipment.tex:545` (`Throwing (30/60)`) | Missing in `typescript/src/equipment/weapons.ts` | Typo in `.tex` for `{ kind: 'Thrown', close: 30, long: 60 }` |
| `Takedown bow` variable stats | `comprehensive_codex/Equipment.tex:536` (`1d6/1d4`, `Projectile (90/270 or 60/180)`) | Missing in `typescript/src/equipment/weapons.ts` | Model primary mode (`1d6`, `Projectile (90/270)`) since `Weapon` supports one dice pool and one range pair |
| `Shortbow` stats | `comprehensive_codex/Equipment.tex:422` (`+0`, `1d6`, `Bow`, `Projectile (60/180)`) | Missing in `typescript/src/equipment/weapons.ts` | Gap — to be added |
| `Net`, `Claw sheath` | `comprehensive_codex/Equipment.tex:555`, `:489` (`\tdash` damage) | Missing in `typescript/src/equipment/weapons.ts` | Excluded by user decision (special zero-damage tools) |
| Pure ammunition rows | `comprehensive_codex/Equipment.tex:423-427,444-446,454,534,538,550` | Missing in `typescript/src/equipment/weapons.ts` | Excluded by user decision (non-weapon ammo) |
| Roll20 `custom/sevrin.json` failures | User CLI output + `typescript/data/builds/custom/sevrin.json` | `build_domain_validators.ts:227-237,272-279,303-310` | Bug — exact casing required for feats/armor/shields; missing `dagger`/`Titanbow`; magic-item suffix breaks armor match |

---

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `comprehensive_codex/Equipment.tex` | 1,050 lines / 109,568 B | Canonical `Weapons` (lines 397–498), `Exotic Weapons` (lines 516–582), `Natural Weapons` (lines 594–608), `Armor` (lines 906–940) |
| `typescript/src/equipment/weapons.ts` | 497 lines / 12,974 B | `StandardWeapon` enum (40 entries), `STANDARD_WEAPONS` record (40 entries) |
| `typescript/src/monsters/weapons.ts` | 157 lines / 5,320 B | `LOWERCASE_STANDARD_WEAPONS`, `MONSTER_WEAPONS`, `resolveBaseWeapon` (does **not** lowercase `weaponName` before lookup; only `getRawWeaponTags` lowercases) |
| `typescript/src/monsters/equipment.ts` | 62 lines / 2,225 B | `BODY_ARMORS` (11 entries), `SHIELDS` (3 entries), `isBodyArmor`, `isShield`, `isWeapon` |
| `typescript/src/builds/build_normalizer.ts` | 88 lines / 3,350 B | `normalizeBuildSpec` — currently resolves `rawArchetypes` and `abilities.unmappedRaw` only |
| `typescript/src/builds/build_domain_validators.ts` | 462 lines / 14,168 B | `ensureFeatMaps`, `validateFeats` (exact-case lookup only), `validateEquipmentCore` (exact-case `BODY_ARMORS`/`SHIELDS`, lowercased `MONSTER_WEAPONS`), `validateAbilitiesCore` (emits `ABILITY_CASING_MISMATCH`) |
| `typescript/src/builds/build_spec_types.ts` | 221 lines / 7,241 B | `BuildDiagnostic['code']` union includes `'ABILITY_CASING_MISMATCH'` (line 213) |
| `typescript/src/builds/build_validator.test.ts` | 556 lines / 20,592 B | Line 183 asserts `UNKNOWN_FEAT` for `'arbalist'`; line 245 asserts `ABILITY_CASING_MISMATCH` for `'wild swing'`/`'feather fall'` |

### Symmetric Set Diffs: `Equipment.tex` playable weapons vs. `STANDARD_WEAPONS`

- **Set A (`Equipment.tex` unique non-ammo, damage-dealing weapons across `Weapons` + `Exotic Weapons` + `Natural Weapons`):**
  - **Standard `Weapons` (`A_std`):** 46 unique entries (excluding ammo rows `Arrows`, `Blunted arrows`, `Fire arrows`, `Lightning arrows`, `Longflight arrows`, `Bolts`, `Blunted bolts`, `Round bullets`, and zero-damage `Claw sheath`).
  - **Exotic `Exotic Weapons` (`A_exo`):** 38 unique entries (excluding ammo rows `Heartseeker arrows`, `Greatarrows`, `Repeating bolts`, and zero-damage `Net`).
  - **Natural `Natural Weapons` (`A_nat`):** 10 unique entries (`Beak`, `Bite`, `Claw`, `Horn`, `Punch/kick`, `Ram`, `Slam`, `Stinger`, `Talon`, `Tentacle`).
- **Set B (`STANDARD_WEAPONS` on `HEAD`):** 40 entries (26 manufactured + 11 natural including `Fist`/`Horns` + `Giant Boulder` + `Totokia` + `Lance` etc.).
- **Missing in `STANDARD_WEAPONS` (`A \ B`, 63 entries to add):**
  - **Armor weapons (4):** `Standard shield`, `Spiked standard shield`, `Tower shield`, `Spiked tower shield`
  - **Armor exotic (2):** `Armblade`, `Spiked knee`
  - **Axes (8):** `Handaxe`, `Poleaxe`, `Shepherd's axe`, `Throwing axe`, `Dwarven throwing axe`, `Dwarven waraxe`, `Head axe`, `Orcish greataxe`
  - **Blades (7):** `Dagger`, `Rapier`, `Boot dagger`, `Epee`, `Falchion`, `Katana`, `Kukri`
  - **Bows (5):** `Shortbow`, `Flatbow`, `Recurve bow`, `Takedown bow`, `Titanbow`
  - **Club-like (5):** `Cavalry mace`, `Torch`, `Culacula`, `Knobkerrie`, `Trick mace`
  - **Crossbows (5):** `Light crossbow`, `Pellet crossbow`, `Arbalest`, `Pistol crossbow`, `Repeating crossbow`
  - **Flexible (7):** `Nunchaku`, `Two-section staff`, `Whip`, `Bladed whip`, `Chain whip`, `Meteor hammer`, `Three-section staff`
  - **Headed (5):** `Light hammer`, `Dwarven shorthammer`, `Heavy pick`, `Longhammer`, `Obuch`
  - **Monk (6):** `Jitte`, `Kunai`, `Shuriken`, `Hook sword`, `Sai`, `War fan`
  - **Polearms (9):** `Bardiche`, `Halberd`, `Quarterstaff`, `Cavalry lance`, `Fauchard`, `Glaive`, `Pike`, `Twinspear`, `War scythe`
- **Extra in `STANDARD_WEAPONS` (`B \ A`, 3 entries — keep untouched):**
  - `Fist` (natural weapon used by monster/build fixtures), `Giant Boulder` (monster weapon), `Horns` (plural alias of `Horn`).

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Case-insensitive canonicalization of feats, armor, shields, weapons, maneuvers, spells | `Type` + runtime normalizer (`normalizeBuildSpec`) + unit tests | Ensures every caller receives canonical casing silently with zero warning spam |
| Token-boundary longest-match for decorated equipment names | Pure helper function in `build_normalizer.ts` + unit tests | Deterministic, zero regex ambiguity, handles prefixes/suffixes without false partial-word matches |
| Complete `Equipment.tex` weapon coverage | `STANDARD_WEAPONS` enum/record + unit test asserting `MONSTER_WEAPONS` resolution for added weapons | Compile-time exhaustiveness via `Record<StandardWeapon, Weapon>` |
| Removal of `ABILITY_CASING_MISMATCH` | Remove union variant from `BuildDiagnostic['code']` + negative `rg` gate | TypeScript prevents re-emitting the removed diagnostic code |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Verification Gate |
| --- | --- | --- | --- |
| `validateFeats` exact-case check emitting `UNKNOWN_FEAT` with `"Did you mean ..."` | `normalizeBuildSpec` silently canonicalizes `feats[i].name` to `FeatRecord.name`; `validateFeats` checks case-insensitively | `'arbalist'` now passes as `'Arbalist'` instead of erroring | Updated `build_validator.test.ts` |
| `validateAbilitiesCore` emitting `ABILITY_CASING_MISMATCH` warning | `normalizeBuildSpec` silently canonicalizes `abilities.maneuvers[i]` and `abilities.spells[i]` | `'wild swing'` / `'feather fall'` pass with zero diagnostics | Updated `build_validator.test.ts` + negative `rg` gate for `ABILITY_CASING_MISMATCH` |
| Exact `BODY_ARMORS.has` / `SHIELDS.has` / `MONSTER_WEAPONS.has` validation | `normalizeBuildSpec` runs case-insensitive exact match, then longest token-boundary match | `'brigandine armor of transfusion'` → `'brigandine'`; `'Titanbow'` → `'titanbow'`; `'cardboard'` / `'scalemail'` still fail | New `build_validator.test.ts` cases + `run_benchmark_combats --build-groups custom` |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `resolveBaseWeapon(weaponName)` in `typescript/src/monsters/weapons.ts:33-57`: does **not** call `.toLowerCase()` on `weaponName` (unlike `getRawWeaponTags:143`). Lowercasing inside `resolveBaseWeapon` fixes direct callers passing `'Talons'` or `'Titanbow'`.
- `build_validator.test.ts:183-194`: asserts `parseBuildSpec` returns `UNKNOWN_FEAT` with `'Arbalist'` suggestion for `{ name: 'arbalist' }` — must update.
- `build_validator.test.ts:245-260`: asserts `parseBuildSpec` returns `['ABILITY_CASING_MISMATCH', 'ABILITY_CASING_MISMATCH']` for `maneuvers: ['wild swing'], spells: ['feather fall']` — must update to expect canonicalized names and `[]` diagnostics.
- `build_normalizer.ts`: currently called only from `parseBuildSpec` (`build_validator.ts:188`), returns a shallow clone without mutating `raw`. Keep immutability when cloning `feats`, `equipment`, and `abilities`.
- `build_domain_validators.ts`: `validateFeats`, `validateEquipmentCore`, `validateAbilitiesCore` all have live consumers via `parseBuildSpec`. Keep `validateNormalizedBuildSpec` resilient even if a caller invokes it directly with un-normalized casing.
- `LOWERCASE_STANDARD_WEAPONS`: maps both `weaponData.name.toLowerCase()` and `enumValue.toLowerCase()`. Adding `'broad sword': StandardWeapon.Broadsword` handles Roll20's spaced spelling `'broad sword'` cleanly.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **Non-alphanumeric weapon names:** `Shepherd's axe` (apostrophe) and `Punch/kick` (slash) and `Two-section staff` / `Three-section staff` (hyphens) must be escaped properly in token-boundary regexes (do not assume `\w+` matches punctuation inside the weapon name).
- **Emoji sequences in Roll20 exports:** `loonette.json` uses emojis with variation selectors (`⚔️`, `🕊️`), multi-emoji prefixes (`😡💢`), and skin-tone/ZWJ sequences (`🏃🏿‍♀️`). Avoid `\p{Emoji_Component}` because it matches ASCII digits (`0-9`), `#`, and `*`; strip `\p{Extended_Pictographic}`, regional indicators (`\u{1F1E6}-\u{1F1FF}`), skin-tone modifiers (`\u{1F3FB}-\u{1F3FF}`), ZWJ (`\u200D`), and variation selectors (`\uFE0E`/`\uFE0F`) instead.
- **Pre-existing dirty files:** `typescript/data/builds/custom/loonette.json`, `sevrin.json`, and `typescript/src/scripts/run_benchmark_combats.ts` were already modified in the working tree. Do not overwrite or revert them during implementation.

---

## 7. Key Trade-Offs & Decisions

- **Silent canonicalization everywhere (A1):** User explicitly requested canonicalizing silently across feats, armor, shields, weapons, maneuvers, and spells (removing `ABILITY_CASING_MISMATCH`).
- **Longest token-boundary match silently (A2):** User explicitly chose longest canonical match on token boundaries with no warning for armor, shields, and weapons.
- **Dagger `+1` accuracy & ammo/zero-damage exclusion (A3):** User chose to add all non-ammunition, damage-dealing weapons from `Equipment.tex` (`Weapons` + `Exotic Weapons`), excluding pure ammo rows and `Net`/`Claw sheath`, and using `Dagger` `+1` accuracy (Simple weapons entry).
- **Why no new fuzzy-matching library:** Rise has ~100 weapons, 11 body armors, and 3 shields. A ~25-line deterministic longest-token-boundary matcher sorted by candidate length descending is exact, fast, and dependency-free.
- **LOC headroom:** All edited files are under 560 lines except `weapons.ts` (497 → ~880 lines, which is pure declarative data `STANDARD_WEAPONS`). No monolith splits needed.
