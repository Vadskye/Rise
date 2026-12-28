# Stage 5g-2b: Remaining Combat-Relevant Feats (`37` Feats / `169` Rows)

> **Type:** Grounded sub-plan (Part 2b of Stage `5g`) of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md).
> **Companion Reference:** [rules_compiler_archetypes_feats_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_archetypes_feats_reference.md) _(shared ledger for `5g-1`/`5g-2a`/`5g-2b`/`5g-3`; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `a7fa48dbc` (baseline prior to `5g-2a`; re-verify `HEAD` after `5g-2a` merges before executing).
- **Verified baseline gate (`npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` in `typescript/`):** PASS (`eol` `518` LF files, `feats-lock` `89`/`428`/`32` `sha256=f68c42d9a830`, `typecheck` `0` errors, `lint` `0` errors / `0` warnings).
- **Live `5g-2b` corpus baseline (`a7fa48dbc`):**
  - `37` remaining feats with `5g`-owned rows = **`169`** `5g` rows (`60` ok, **`109`** fail):
    - **`21`** `Sphere Focus:*` feats (`94` rows; `Pyromancy*` already in `5c`).
    - **`3`** Ancestry feats (`14` rows: `Barbaric Ancestry` `5`, `Celestial Ancestry` `3`, `Draconic Ancestry` `6`).
    - **`13`** other caster/magical feats (`61` rows; `Mystic Synthesist*`, `Prepared Spellcasting*` already in `5c`; `Spellwarped` has repeated `Spell Rank` at lvls `3,6,9,12,15,18,21`).
  - **`13`** new embedded ability blocks (all explicitly deferred post-`5f-b` per user decision).
  - `COMPILED_FEATS`: currently **`43`** (`5g-1` + `3` `5c` overlap) → **`77`** (`+ 34` newly compiled feats; `12` excluded-only feats stay uncompiled).
  - `build_validator.test.ts:215,240,284` currently uses `'Blood Magic'` (compiles in `5g-2b`; `COMPILED_FEATS.size` asserted at `L237`) → swap to `'Awareness Specialization'` (`Skill`, `prerequisitesRaw: 'Awareness as a trained skill.'`, excluded-only).
- **Session & stop-and-flag rules:**
  - Depend on **`5g-2a`** landing first (shares `normalize.ts` `\trefnp`/`\lcol`/`\columncaption`/`\columnwidth` fix and `DEFERRED_POST_5FB_SLUGS` convention).
  - Keep all `src/compiler/` modules strictly pure and acyclic (`typescript/eslint.config.mjs:75–148`).
  - Do **not** split `passive_feat_rules.ts` (`613L`) — append declarative rule tables directly in place.
  - Do **not** edit `src/generated/feats.generated.ts`, `src/combat/`, or `SKILL.md`/`MODULE_MAP.md` (zero new compiler files added in `5g-2b`).
  - Preserve `STAGE_5C_FEATS`, `STAGE_5G1_FEATS`, `EXCLUDED_FEAT_FEATURE_KEYS`, and `EXCLUDED_STAGE_5G1_FEAT_KEYS` untouched (unified in `5h`).
  - Toggle checkboxes via `npm.cmd run plan:check`; omit `*_reference.md` from execution worker prompts; workers return `<= 15` lines and never start Step `N+1`.

### Execution Plan (`Coordinator` vs. `Worker`)

- **Mode:** Sequential **`subagent`** (`Model: inherit`) across Waves 1–4 (all steps share `passive_feat_rules.ts` / `feat_passive_lower.ts`). Step 4 owns the **single** full `npm.cmd run verify` run.

| Wave | Step | Title | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1 | `STAGE_5G2B_FEATS` & `13` Deferred Embedded Feat Slugs | `subagent` | `5g-2a` | — | `inherit` | targeted + `typecheck,lint,eol` |
| 2 | 2 | `21` `Sphere Focus:*` Feats (`94` Rows) | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | 3 | `3` Ancestry + `13` Other Caster/Magical Feats (`75` Rows) | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | 4 | `COMPILED_FEATS` (`43 → 77`), Fixture Swap, Ratchet & Exit Gate | `subagent` | Wave 3 | — | `inherit` | full `npm.cmd run verify` (once) |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Compile all **`169`** `5g`-owned feature rows across the remaining **`37` combat-relevant feats** (`0` `UNPARSED_CLAUSE`), defer all **`13`** new feat embedded blocks cleanly until post-`5f-b`, expand `COMPILED_FEATS` from **`43 → 77`** (updating `build_validator.test.ts` to `'Awareness Specialization'`), and ratchet `corpus.test.ts` to pin all **`337/337`** `5g`-owned feat rows (`168` `5g-1` + `169` `5g-2b`).

### Measurable Acceptance Criteria

1. `embedded_action_lower.ts` explicitly defers all **`13`** new `5g-2b` feat embedded slugs (`unsupported_engine_gap` / `UNPARSED_CLAUSE`, post-`5f-b` deferral message) while preserving surrounding passive prose via `CompiledFeatureBundle`.
2. All **`94/94`** `5g` rows across the **`21` `Sphere Focus:*` feats** compile strictly `complete` via shared parameterized rule patterns (no per-sphere copy-paste boilerplate).
3. All **`75/75`** `5g` rows across the **`3` Ancestry feats** (`14` rows) and **`13` other caster/magical feats** (`61` rows, incl. `Spellwarped`'s `7` repeated `Spell Rank` rows) compile strictly `complete`.
4. `COMPILED_FEATS` expands from **`43 → 77`**, `build_validator.test.ts` swaps `'Blood Magic'` → `'Awareness Specialization'`, and all `build_validator.test.ts` + `starter_builds.test.ts` checks pass.
5. `corpus.test.ts` pins `MIN_CASTER_FEAT_ROWS = 169` (total `337/337` `5g`-owned feat rows) and raises `MIN_COMPILED` to the live verified count; **one** full `npm.cmd run verify` passes.

### Non-Goals

- Compiling the **`13`** new feat embedded blocks (deferred post-`5f-b`).
- Compiling the **`12` excluded-only feats** (`Awareness Specialization`, etc.).
- `5g-3` (`10` uncommon species), `5f-b` (spells), or `5h` (unifying `STAGE_*` sets, removing `UNCOMPILED_FEAT` from `ALLOWED_OUTLIER_WARNING_CODES` at `src/builds/starter_builds.test.ts:29`).
- Adding new compiler `.ts` files (pure module count stays at `53` from `5g-2a`).

### Design Rationale ("Why")

- **Parameterized `Sphere Focus:*` rules:** All `21` feats share the same metamagic/rank-access/focus template (`94` rows = `56%` of `5g-2b`); declarative patterns keep `passive_feat_rules.ts` compact.
- **`'Awareness Specialization'` fixture swap:** Verified excluded-only `Skill` feat with non-empty `prerequisitesRaw`, keeping both `UNCOMPILED_FEAT` and `FEAT_PREREQUISITE_UNPARSED` test coverage alive after all `77` combat feats compile.
- **Explicit deferred embedded list:** Keeps surrounding passive prose on all `13` embedded-bearing feat rows strictly compiled with zero silent drops.

### Risks & Mitigations

- **`Spellwarped` repeated `Spell Rank` (`lvls 3,6,9,12,15,18,21`):** Key strictly by `unitKey` (`feat_feature:Spellwarped:<lvl>:0`), never by bare feature name.
- **`Celestial Ancestry` (`2` excl.) and `Telepath` (`5` excl.):** List only their excluded non-combat rows in `EXCLUDED_STAGE_5G2B_FEAT_KEYS` matching `audit_rules.ts` `owner === 'excluded_non_combat'` exactly.
- **`Draconic Ancestry:1:0` table macros:** Already resolved by `5g-2a` Step 1 (`normalize.ts`); verify cleanly without duplicating macro logic.

---

## §2 Concrete Contracts

### §2.1 `STAGE_5G2B_FEATS` & Excluded Keys (`src/compiler/lower/feat_passive_lower.ts`)

```ts
// Temporary until Stage 5h unifies 5c + 5g sets.
export const STAGE_5G2B_FEATS: readonly string[] = [
  'Barbaric Ancestry', 'Blood Magic', 'Boongiver', 'Celestial Ancestry', 'Draconic Ancestry',
  'Entropist', 'Fateweaver', 'Mental Magic', 'Mystic Archer', 'Mystic Synthesist',
  'Prepared Spellcasting', 'Spellsword', 'Spellwarped',
  'Sphere Focus: Aeromancy', 'Sphere Focus: Aquamancy', 'Sphere Focus: Astromancy',
  'Sphere Focus: Channel Divinity', 'Sphere Focus: Chronomancy', 'Sphere Focus: Cryomancy',
  'Sphere Focus: Electromancy', 'Sphere Focus: Enchantment', 'Sphere Focus: Fabrication',
  'Sphere Focus: Photomancy', 'Sphere Focus: Polymorph', 'Sphere Focus: Prayer',
  'Sphere Focus: Pyromancy', 'Sphere Focus: Revelation', 'Sphere Focus: Telekinesis',
  'Sphere Focus: Terramancy', 'Sphere Focus: Thaumaturgy', 'Sphere Focus: Toxicology',
  'Sphere Focus: Umbramancy', 'Sphere Focus: Verdamancy', 'Sphere Focus: Vivimancy',
  'Telepath', 'Twinhand Spellcaster', 'Wardweaver',
]; // 37 feats total (3 overlap 5c: Mystic Synthesist, Prepared Spellcasting, Sphere Focus: Pyromancy).

// Populate with exact `excluded_non_combat` keys from `audit_rules.ts` inside these 37 feats
// (2 Celestial Ancestry rows + 5 Telepath rows = 7 keys; verify exact keys against `audit_rules.ts`).
export const EXCLUDED_STAGE_5G2B_FEAT_KEYS: ReadonlySet<string> = new Set([ /* 7 exact keys */ ]);
```

### §2.2 Deferred `5g-2b` Embedded Slugs (`src/compiler/lower/embedded_action_lower.ts`)

Add these `13` slugs to `DEFERRED_POST_5FB_SLUGS` (exact same `unsupported_engine_gap` / `UNPARSED_CLAUSE` deferral shape as `5g-2a`):

`ancestral_battlecry`, `share_boon`, `celestial_benevolence`, `scouring_light`, `draconic_breath`, `sudden_entropy`, `fateseal`, `imbue_projectile`, `spellstrike`, `violent_hand`, `countermagic`, `mindbreak`, `twinspell`.

### §2.3 `COMPILED_FEATS` Expansion (`src/builds/build_validator.ts`)

Add the **`34`** new compiled feat names (`STAGE_5G2B_FEATS` minus the `3` already present from `5c`), bringing `COMPILED_FEATS.size` from **`43 → 77`**.

---

## §3 Ordered Steps

### Step 1: `STAGE_5G2B_FEATS` & `13` Deferred Embedded Feat Slugs

- **Contracts:** `§2.1`, `§2.2`
- **Files:** `src/compiler/lower/feat_passive_lower.ts`, `src/compiler/lower/embedded_action_lower.ts`, `src/compiler/lower/feat_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/feat_passive_lower.test.ts src/compiler/lower/embedded_action_lower.test.ts` + `npm.cmd run verify -- --gates typecheck,lint,eol`
- **Model:** `inherit`

- [ ] Verify the exact `7` `excluded_non_combat` `unitKey`s in `Celestial Ancestry` (`2`) and `Telepath` (`5`) via `runRulesAudit()` (zero guessing).
- [ ] Add `STAGE_5G2B_FEATS` (`37`) and `EXCLUDED_STAGE_5G2B_FEAT_KEYS` (`7`) to `feat_passive_lower.ts`, and update the `compileFeatFeature` excluded guard (`feat_passive_lower.ts:276–280`) to check `|| EXCLUDED_STAGE_5G2B_FEAT_KEYS.has(unit.unitKey)` without modifying `STAGE_5C_FEATS`, `STAGE_5G1_FEATS`, or existing excluded sets.
- [ ] Register all `13` `5g-2b` embedded slugs (`§2.2`) in `DEFERRED_POST_5FB_SLUGS` inside `embedded_action_lower.ts`, and assert in `embedded_action_lower.test.ts` that the deferred set grows cleanly (`28 → 41`) with zero overlap against `ARCHETYPE_EMBEDDED_ABILITIES` / `STAGE_5G1_EMBEDDED_ABILITIES`.
- [ ] Confirm in `feat_passive_lower.test.ts` that `STAGE_5G2B_FEATS` partitions cleanly with `STAGE_5G1_FEATS` (`40 + 37 = 77` combat-relevant feats; `12` excluded-only) and embedded blocks return deferred `embedded_action_ref` markers.

### Step 2: `21` `Sphere Focus:*` Feats (`94` Rows)

- **Contracts:** `§2.1`
- **Files:** `src/compiler/parser/passive_feat_rules.ts`, `src/compiler/lower/feat_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/feat_passive_lower.test.ts src/compiler/corpus.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] List the failing `Sphere Focus:*` rows by running `compileFeatFeature` across those `21` feats (or `npm.cmd run --silent audit:rules -- --corpus feat_feature --unparsed --filter "Sphere Focus"`).
- [ ] Append shared parameterized declarative rules in `passive_feat_rules.ts` matching the metamagic/rank-access/focus clauses across all `21` spheres (zero speculative optionals; every rule matches `>= 1` real row).
- [ ] Verify all **`94/94`** `5g` rows across all `21` `Sphere Focus:*` feats compile `complete` (`0` `UNPARSED_CLAUSE`), including deferred embedded refs on `Telekinesis` (`violent_hand`) and `Thaumaturgy` (`countermagic`).
- [ ] Add representative unit tests in `feat_passive_lower.test.ts` covering metamagic non-stacking, cross-rank spell access, and sphere-specific riders.

### Step 3: `3` Ancestry + `13` Other Caster/Magical Feats (`75` Rows)

- **Contracts:** `§2.1`
- **Files:** `src/compiler/parser/passive_feat_rules.ts`, `src/compiler/ast.ts` (only if required by a real corpus unit), `src/compiler/lower/feat_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/feat_passive_lower.test.ts src/compiler/corpus.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] List the failing rows for the `3` Ancestry feats (`Barbaric`, `Celestial`, `Draconic`) and `13` other caster/magical feats (`Blood Magic` .. `Wardweaver`) by running `compileFeatFeature` over those `16` feats.
- [ ] Append declarative rules in `passive_feat_rules.ts` covering `Blood Magic` (`12:0` HP = `2 × durability`), `Boongiver`, `Draconic Ancestry` (incl. `1:0` `\trefnp` dragon table ref), `Spellwarped` (all `7` repeated `Spell Rank` rows by `unitKey`), `Twinhand Spellcaster`, and `Wardweaver`.
- [ ] Verify all **`169/169`** `5g` rows across `STAGE_5G2B_FEATS` compile `complete` (`0` `UNPARSED_CLAUSE`) with `0` regressions on `STAGE_5G1_FEATS` (`168/168`) or `STAGE_5C_FEATS`.
- [ ] Add targeted unit tests in `feat_passive_lower.test.ts` for `Draconic Ancestry:1:0`, `Spellwarped` repeated `Spell Rank`, and `Blood Magic:12:0`.

### Step 4: `COMPILED_FEATS` (`43 → 77`), Fixture Swap, Ratchet & Exit Gate

- **Contracts:** `§2.3`, `§1`
- **Files:** `src/builds/build_validator.ts`, `src/builds/build_validator.test.ts`, `src/compiler/corpus.test.ts`, `.agent/planning/rules_compiler_archetypes_feats_reference.md`, `.agent/planning/rules_compiler_archetypes_feats_2b.md`
- **Wave / Final Gate:** Full `npm.cmd run verify` (single run)
- **Model:** `inherit`

- [ ] Add the **`34`** newly compiled feat names to `COMPILED_FEATS` in `src/builds/build_validator.ts` (`43 → 77`).
- [ ] Update `src/builds/build_validator.test.ts`: swap `'Blood Magic'` → `'Awareness Specialization'` at lines `215`, `240`, `284`, and update `COMPILED_FEATS.size` assertion at line `237` from `43 → 77` (assert `COMPILED_FEATS.has('Blood Magic') === true` and `COMPILED_FEATS.has('Awareness Specialization') === false`).
- [ ] Add `MIN_CASTER_FEAT_ROWS = 169` in `src/compiler/corpus.test.ts` (verifying `168 + 169 = 337` total `5g`-owned feat rows compile `complete`) and raise `MIN_COMPILED` to the exact live compiled unit count.
- [ ] Run full `npm.cmd run verify` once from `typescript/` (must pass all default gates cleanly, including `starter_builds.test.ts`).
- [ ] Update `rules_compiler_archetypes_feats_reference.md` status for `5g-2b` (`Completed (<commit>)`) and mark all checkboxes done via `npm.cmd run plan:check`.
