# Reference Ledger: Stock Monsters Implementation Plan

- **Status:** Completed (uncommitted on `9d27f127c`)
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `Rise` `051bee6f7` (`tweak custom builds so they parse`); clean working tree (`git status --short` empty). Baseline `verify --gates eol,feats-lock,typecheck,lint`: `eol` PASS (533 LF), `feats-lock` PASS (`sha256=4e5e899e7f5c`), `typecheck` PASS (0 errors), `lint` FAIL (3 pre-existing `no-misleading-character-class` errors in `src/builds/build_normalizer.ts:37`).
- **Summary:** Adds a standalone `StockMonsters` registry (21 levels × 5 roles × normal/elite = 210 monsters) isolated from `Grimoire` and LaTeX rulebook output, with exact `core_book/monsters.tex` attribute scaling, natural weapons (spell-based Sniper), `Monstrous Strike`, rank-scaled role maneuvers/spells, and distinct role-specific elite actions, then wires it into `balance_diagnostics.ts` and `run_benchmark_combats.ts` with `--monster-role <role|all>` (default `'all'`). Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| 5 monster roles (`brute`, `leader`, `skirmisher`, `sniper`, `warrior`) | `core_book/monsters.tex:12-62` | `typescript/src/character_sheet/rise_data.ts:59` (`RiseMonsterRole`) | Match |
| Level/rank table (`L1–L21`, `rank = ceil(level/3)`) | `core_book/monsters.tex:90-112` | `typescript/src/character_sheet/creature.ts` (`calculateRank()`), `monster_validation.ts:266` | Match |
| Non-Int attribute sum = `9 + level` (normal), `+6` = `15 + level` (elite) | `core_book/monsters.tex:79-81,121` | `typescript/src/monsters/monster_validation.ts:238-261` | Match (`pointsFromAttribute` halves negatives, treats `-10` as `0`; non-negative sums match exactly) |
| Individual attribute max = `5 + rank` (normal), `+1` = `6 + rank` (elite) | `core_book/monsters.tex:82,122` | `typescript/src/monsters/monster_validation.ts:266` | Match (note internal `.tex` drift: `core_book/monsters.tex:182` says `-9 to 4` / elite `6 at L1`) |
| Elite Cleanse (automatic on elites) | `core_book/monsters.tex:141-151` | `typescript/src/character_sheet/creature.ts:1059-1061` | Match (auto-added by `setRequiredProperties()`) |
| Elite action requirement | `core_book/monsters.tex:199-214` | `typescript/src/monsters/monster_validation.ts:196-202` | Match |
| `Monstrous Strike` scaling | `core_book/monsters.tex:236-246` | `typescript/src/abilities/combat_styles/nonstyle_maneuvers.ts:43-103` (`Weapon Mult 1`–`7`) | Minor `.tex` typo: line 245 repeats `\rank{6}` instead of `\rank{7}`; `Weapon Mult 6` also adds half power |
| Monster `magical_power` attribute | `core_book/monsters.tex` / sheet worker | `typescript/src/character_sheet/sheet_worker.ts:2285-2299` | Uses `willpower` (`floor(level/2) + willpower + calcMonsterPowerBonus(level) + (elite ? 2 : 0)`) |
| Humanoid armor / Beast Int & leg warnings | `.agent/rules/creatures.md:36-62` | `typescript/src/monsters/monster_validation.ts:138-163` | Match (`aberration` avoids all three; `int: 0` requires >= 1 trained skill) |

---

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/scripts/run_benchmark_combats.ts` | 107 | CLI wrapper around `runBalanceMatrix`; no `--monster-role` flag on `HEAD` |
| `typescript/src/scripts/balance_diagnostics.ts` | 734 | `DEFAULT_LEVELS = [2,5,8,11,14,17,20]`; `Grimoire` / `findLevelMonsters()` matches lines `14,79,89,220,474,578`; `baselineKey()` omits role at line `144` |
| `typescript/src/scripts/balance_diagnostics.test.ts` | 320 | Determinism test at line `231` (`15_000` ms timeout, `levels: [11]`, `buildGroups: ['stock','outliers']`) |
| `typescript/src/monsters/grimoire.ts` | 174 | Feeds LaTeX generation + authored monster scripts; 111 loadable monsters + 3 broken groups |
| `typescript/src/monsters/monster_validation.ts` | 272 | `checkValidMonster()` enforces title case, required fields, standard + elite actions, nonzero attr, and attribute sum/cap guidelines |
| `typescript/src/monsters/weapons.ts` | 177 | Natural weapons: `beak`, `bite`, `claw`, `claws`, `fist`, `fists`, `horn`, `horns`, `punch/kick`, `ram`, `slam`, `spike`, `stinger`, `talon`, `talons`, `tentacle` (0 ranged natural weapons) |
| `typescript/src/abilities/mystic_spheres/nonsphere_spells.ts` | 95 | Generates `Armor`/`Brawn`/`Fortitude`/`Mental Bolt Rank 1..9`, `Reflex Cone Rank 1..9`, plus `True Strike` (R1) & `Empowered True Strike` (R7) |
| `typescript/src/character_sheet/stock_characters.ts` | 111 | Reference lazy-registry pattern (`pending`, `getCharacterReadOnly`, `autoClone()`) |
| `typescript/src/character_sheet/stock_characters.test.ts` | 102 | Reference test pattern (clone check, load all, smoke tests at `[1, 5, 10, 15, 21]`) |
| `typescript/src/latex/monsters/generate_monster_descriptions.ts` | 146 | Uses `Grimoire` only (0 matches for `StockMonsters|stock_monsters` on `HEAD`) |

### `Grimoire` Level Inventory & Rules Compiler Audit on `HEAD`

- **Authored `Grimoire` inventory:** 111 loaded monsters (20 individual + 26 groups; **3 broken groups** threw on load: `Ogres` missing `'Stutterstop'`, `Angels` missing `'Stoke the Fires'`, `Demonspawn` missing `'Split Fireball'`).
- **Levels missing monsters in `Grimoire`:**
  - L2 (`DEFAULT_LEVELS`): 12 normal, **0 elite**
  - L13: 1 normal, **0 elite**
  - L14 (`DEFAULT_LEVELS`): **0 normal**, 1 elite
  - L15: **0 normal**, 2 elite
  - L17 (`DEFAULT_LEVELS`): **0 normal**, 1 elite
  - L19: **0 normal**, **0 elite**
  - L21: **0 normal**, **0 elite**
- **Rules compiler audit (`audit:rules`):**
  - Maneuvers: **302/302 parsed** (0 unparsed).
  - Spells: **913/915 parsed** (`Armor Bolt`, `Fortitude Bolt`, `Reflex Cone`, `True Strike`, `Empowered True Strike` all parse cleanly with 0 failures).

### Symmetric Set Diff (Existing `DEFAULT_LEVELS` Coverage)

| Set A (`DEFAULT_LEVELS × {normal, elite}`) | Set B (`Grimoire` covered) | `A ∩ B` | `A \ B` (missing on `HEAD`) | `B \ A` |
| --- | --- | --- | --- | --- |
| 14 cells (`[2,5,8,11,14,17,20] × 2`) | 11 cells | 11 | `L2 elite`, `L14 normal`, `L17 normal` | All other levels (still missing `L13 elite`, `L15 normal`, `L19 both`, `L21 both`) |

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| All 210 stock monsters pass `checkValidMonster()` (0 reqs, 0 guidelines) | Script/Test (`stock_monsters.test.ts`) | Runs in `vitest` / `verify --gates test` without adding stock monsters to `Grimoire` or LaTeX |
| Exact attribute sum (`9+level` / `15+level`) and cap (`5+rank` / `6+rank`) | Test (`stock_monsters.test.ts`) | Tighter than `monster_validation.ts`'s `minAttributes = floor(max/2)` |
| `balance_diagnostics.ts` free of `Grimoire` / `findLevelMonsters` | Negative `rg` gate in plan Step 2 | Prevents silent regression back to authored-monster fallback |
| `generate_monster_descriptions.ts` free of `StockMonsters` | Negative `rg` gate in plan Step 2 | Protects published rulebook output |
| Multi-role `classifyOutliers()` baseline isolation | Unit test (`balance_diagnostics.test.ts`) | Catches silent `baselineByKey` overwrites across roles |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Verification Gate |
| --- | --- | --- | --- |
| `findLevelMonsters(grimoire, level)` (first authored normal/elite at level) | `StockMonsters` lookup across `monsterRoles` (default: all 5 roles) | Eliminates skipped levels (`L2`, `L14`, `L17`, `L19`, `L21`) and replaces arbitrary authored monsters with standardized role baselines | `balance_diagnostics.test.ts` + Step 2 CLI smoke run |
| `baselineKey(baseClass, level, encounter)` | `baselineKey(baseClass, level, encounter, monsterRole)` | Prevents multi-role `stock_solo` baselines from colliding in `classifyOutliers()`; `evil_twins` uses empty role suffix | Multi-role `classifyOutliers()` unit test |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `Creature.setBaseAttributes(attributes)` (`creature.ts:1086-1098`): order is `[strength, dexterity, constitution, intelligence, perception, willpower]` — **not** `[str, con, dex, ...]`.
- `Creature.addActiveAbility()` (`creature.ts:532-543`): warns on overwriting duplicate `ability.name`; strips single-stamina cost (`One \glossterm{stamina}`). All stock elite actions therefore use distinct maneuver/spell names from standard abilities (zero collisions).
- `Creature.addWeaponMult(weapon, { displayName, isMagical })` (`creature.ts:662-675`): wraps `getWeaponMultByRank(this.calculateRank())`, matching `core_book/monsters.tex`'s `Monstrous Strike`.
- `Creature.addSpell()` (`creature.ts:719-733`): defaults `isMagical` to `true`; `addManeuver()` (`creature.ts:547-579`) defaults `isMagical` to `false`.
- `balance_diagnostics.ts:144`: `baselineKey()` previously excluded monster identity; fixed by adding `monsterRole`.
- `balance_diagnostics.test.ts:245`: comment notes monster cells may be skipped when `Grimoire` lacks L11 monsters; test asserts `first.cells.length >= 13` and `evilTwinCells.length === 13`, both remain true with `monsterRoles: ['brute']`.
- `stock_characters/fighters.ts:43` & `classes/archetypes/wizard.ts:624-626`: confirmed stock classes use `Armor Bolt Rank N`, `Fortitude Bolt Rank N`, `Reflex Cone Rank N` for spellcasters (`spellRank = Math.min(rank, 7)`) and 2 R1 + 1 R3/R5/R7 maneuvers for martials.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- `monsters_from_ui.ts` contains duplicate-trait warnings (`Seraph`, `Justicar`, `Rageborn Demon`, `Painborn Demon`, `Flamefist Imp`) and 3 broken spell references (`Ogres`, `Angels`, `Demonspawn`). Keeping `StockMonsters` separate avoids triggering or coupling to those pre-existing errors.
- `monster_validation.ts:148` flags unarmored natural `humanoid` creatures, and `:159` flags `beast` without `quadrupedal` / `multipedal` / `legless`. Using `creature_types: ['aberration']` avoids both cleanly.
- `equipment/weapons.ts` has zero `isNatural: true` ranged weapons; Sniper uses spell attacks (`Armor`/`Fortitude`/`Mental Bolt` + elite `Reflex Cone`) rather than a manufactured bow or modifying core weapon tables.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  - Separate `StockMonsters` registry over `Grimoire` flag (cleanly prevents LaTeX/audit leakage).
  - Default `--monster-role all` over single role (full 5-role coverage out of the box; single-role flag available for fast iteration).
  - Role-specific `usageTime: 'elite'` multi-target/AoE abilities over elite copy of `Monstrous Strike` (matches `core_book/monsters.tex` §Elite Actions).
  - Natural weapons only + spell-based Sniper over `longbow` exception or adding a new natural ranged weapon (zero edits to `equipment/weapons.ts`).
  - `aberration` + `awareness` trained skill + `int: 0` over `beast` (`int: -5`) so Leader/Sniper thematic stats stay clean and all 210 monsters emit 0 guideline warnings.
- **Multi-Part LOC Headroom & Cross-Doc Sync:**
  - New files: `stock_monsters.ts` (~85 LOC), `shared.ts` (~100 LOC), 5 role files (~35–55 LOC each), `stock_monsters.test.ts` (~140 LOC).
  - Touched files: `balance_diagnostics.ts` (734 → ~755 LOC), `run_benchmark_combats.ts` (107 → ~130 LOC), `balance_diagnostics.test.ts` (320 → ~375 LOC).
  - No parent roadmap doc governs stock monsters.
