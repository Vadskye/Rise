# Stage 5g-3: Uncommon Species Archetypes (`10` / `90` Rows) & Stage `5g` Exit

> **Type:** Grounded sub-plan (Part 3 of Stage `5g`) of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md).
> **Companion Reference:** [rules_compiler_archetypes_feats_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_archetypes_feats_reference.md) _(shared ledger for `5g-1`/`5g-2a`/`5g-2b`/`5g-3`; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `a7fa48dbc` (baseline prior to `5g-2a`/`5g-2b`; re-verify `HEAD` after `5g-2b` merges before executing).
- **Verified baseline gate (`npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` in `typescript/`):** PASS (`eol` `518` LF files, `feats-lock` `89`/`428`/`32` `sha256=f68c42d9a830`, `typecheck` `0` errors, `lint` `0` errors / `0` warnings).
- **Live `5g-3` corpus baseline (`a7fa48dbc`):**
  - `10` uncommon species archetypes = **`90`** `RankAbility` rows (`28` ok, **`62`** fail): `Automaton` (`7`), `Dragon` (`10`), `Dryad` (`8`), `Harpy` (`9`), `Incarnation` (`7`), `Naiad` (`9`), `Oozeborn` (`12`), `Treant` (`8`), `Troll` (`10`), `Vampire` (`10`).
  - **`12`** new embedded ability blocks (all explicitly deferred post-`5f-b` per user decision).
  - Unmapped macros in `5g-3`: `0` (verified in `a7fa48dbc` diagnostic).
- **Session & stop-and-flag rules:**
  - Depend on **`5g-2a`** and **`5g-2b`** landing first.
  - Keep all `src/compiler/` modules strictly pure and acyclic (`typescript/eslint.config.mjs:75–148`).
  - Do **not** split `passive_stat_rules.ts` — append declarative rule tables directly in place.
  - Do **not** edit `src/classes/archetypes/*.ts`, `martial_parity.test.ts`, `caster_parity.test.ts`, `src/combat/`, or `SKILL.md`/`MODULE_MAP.md` (zero new compiler files added in `5g-3`).
  - Do **not** delete `*Modifiers()`, `parse_attack_effect.ts`, or `parse_archetype_active_ability.ts` (Stage `5h`).
  - Toggle checkboxes via `npm.cmd run plan:check`; omit `*_reference.md` from execution worker prompts; workers return `<= 15` lines and never start Step `N+1`.

### Execution Plan (`Coordinator` vs. `Worker`)

- **Mode:** Sequential **`subagent`** (`Model: inherit`) across Waves 1–3. Step 3 owns the **single** full `npm.cmd run verify` run and Stage `5g` roadmap sync.

| Wave | Step | Title | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1 | `STAGE_5G3_ARCHETYPES`, `12` Deferred Embedded Slugs & Species Rules (`90` Rows) | `subagent` | `5g-2a`, `5g-2b` | — | `inherit` | targeted + `typecheck,lint,eol` |
| 2 | 2 | Rank `1–7` Dual-Staging-`Creature` Species Parity Suite (`10 × 7 = 70`) | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | 3 | Full Stage `5g` Ratchet, Roadmap Sync & Exit Gate | `subagent` | Wave 2 | — | `inherit` | full `npm.cmd run verify` (once) |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Compile all **`90`** `RankAbility` rows across the **`10` uncommon species archetypes** (`0` `UNPARSED_CLAUSE`), defer all **`12`** new embedded species ability blocks cleanly until post-`5f-b`, verify static stat parity across **`10 × 7 = 70`** dual-staging-`Creature` comparisons against `*Modifiers()` with an explicit `.tex`-wins drift allowlist, and close out **Stage `5g`** across all **`65` archetypes (`459` rows)**, **`8` `\parhead` sub-choices**, and **`77` combat-relevant feats (`337` `5g` rows)** (with the `53` new embedded instances explicitly tracked as deferred post-`5f-b`).

### Measurable Acceptance Criteria

1. `embedded_action_lower.ts` explicitly defers all **`12`** new `5g-3` embedded species slugs (`unsupported_engine_gap` / `UNPARSED_CLAUSE`, post-`5f-b` deferral message) without dropping surrounding passive prose.
2. All **`90/90`** `RankAbility` rows across `STAGE_5G3_ARCHETYPES` (`10` archetypes) compile strictly `complete` (`0` `UNPARSED_CLAUSE`).
3. `src/builds/species_parity.test.ts` executes **`10 × 7 = 70`** dual-staging-`Creature` comparisons (plus explicit `initiative` checks outside `diffCreatures()`), matching `species_parity_drift.ts` with `0` unlisted diffs and `0` stale rows.
4. Combined Stage `5g` totals hold in `corpus.test.ts`: `25 + 30 + 10 = 65` archetypes (`172 + 197 + 90 = 459` rows), `8/8` `\parhead` sub-choices, `40 + 37 = 77` combat-relevant feats (`168 + 169 = 337` `5g` rows), `MIN_COMPILED` raised to the exact live count; **one** full `npm.cmd run verify` passes.
5. `rules_compiler_plan.md` Stage `5g` status and `rules_compiler_archetypes_feats_reference.md` `Status` are synced to `Completed (<commit>)` (explicitly noting the `53` deferred post-`5f-b` embedded blocks).

### Non-Goals

- Compiling the **`12`** new species embedded blocks (deferred post-`5f-b`).
- Stage `5f-b` (spells) or Stage `5h` (unifying `STAGE_*` sets, retiring `*Modifiers()`, legacy parsers, `stock_characters` active-ability grant parity).
- Adding new compiler `.ts` files (pure module count stays at `53` from `5g-2a`).

### Design Rationale ("Why")

- **Single focused species slice (`90` rows, `62` fail):** Small enough for 1 clean rule wave + 1 parity wave + 1 exit gate without inflating `5g-2a`/`5g-2b`.
- **Separate `species_parity.test.ts`:** Leaves `martial_parity.test.ts` (`175`) and `caster_parity.test.ts` (`210`) untouched while completing `65 × 7 = 455` total rank-parity checks across Stage `5g`.
- **Explicit roadmap sync:** Closes the parent Stage `5g` tracker honestly, flagging the `53` deferred post-`5f-b` embedded instances so `5h` knows exactly what remains.

### Risks & Mitigations

- **Size/speed/power-override mechanics (`Dragon:3:Draconic Bulk`, `Dragon:2:Draconic Power`, `Automaton:5:Reassembly`):** Reuse existing `RollRuleKind` (`power_attr_override`, `ignore_vital_wounds`) and `derived_stat` payloads before introducing any new union variant.
- **Archetype base class for `species_parity.test.ts`:** Verify the valid base class passed to `withBuiltCreature()` for each uncommon species (check `archetype_registry.ts` / `creature_to_build_spec.ts` if any species has restrictions).
- **`Oozeborn` (`12` rows) and `Vampire` (`10` rows, `0` currently passing):** Expect legacy `*Modifiers()` simplifications or trait/immunity omissions; log exact `.tex`-wins drift entries rather than copying legacy bugs.

---

## §2 Concrete Contracts

### §2.1 `STAGE_5G3_ARCHETYPES` & Deferred Slugs (`archetype_passive_lower.ts`, `embedded_action_lower.ts`)

```ts
// src/compiler/lower/archetype_passive_lower.ts
// Temporary until Stage 5h unifies 5c + 5g sets.
export const STAGE_5G3_ARCHETYPES: readonly string[] = [
  'Automaton', 'Dragon', 'Dryad', 'Harpy', 'Incarnation',
  'Naiad', 'Oozeborn', 'Treant', 'Troll', 'Vampire',
];

// Temporary until Stage 5h unifies 5c + 5g sets (and post-5f-b embedded pass compiles them).
export const STAGE_5G3_EMBEDDED_ABILITIES: ReadonlySet<string> = new Set([
  'sharpening_slash', 'dragon_breath', 'consume_wealth', 'fey_charm',
  'luring_song', 'siren_song', 'essence_spike', 'ingest_object',
  'animate_plants', 'charming_gaze', 'creature_of_the_night', 'dominating_gaze',
]);
// Update lowerArchetypePassive guard to accept ARCHETYPE_EMBEDDED_ABILITIES,
// STAGE_5G1_EMBEDDED_ABILITIES, STAGE_5G2A_EMBEDDED_ABILITIES, or STAGE_5G3_EMBEDDED_ABILITIES.
```

Add all `12` slugs to `DEFERRED_POST_5FB_SLUGS` in `embedded_action_lower.ts` with the same `unsupported_engine_gap` / `UNPARSED_CLAUSE` deferral shape used in `5g-2a`/`5g-2b`.

---

## §3 Ordered Steps

### Step 1: `STAGE_5G3_ARCHETYPES`, `12` Deferred Embedded Slugs & Species Rules (`90` Rows)

- **Contracts:** `§2.1`
- **Files:** `src/compiler/lower/archetype_passive_lower.ts`, `src/compiler/lower/embedded_action_lower.ts`, `src/compiler/parser/passive_stat_rules.ts`, `src/compiler/ast.ts` (only if required by a real corpus unit), `src/compiler/lower/archetype_passive_lower.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/archetype_passive_lower.test.ts src/compiler/lower/embedded_action_lower.test.ts src/compiler/corpus.test.ts` + `npm.cmd run verify -- --gates typecheck,lint,eol`
- **Model:** `inherit`

- [x] Add `STAGE_5G3_ARCHETYPES` (`10`) and `STAGE_5G3_EMBEDDED_ABILITIES` (`12`) to `archetype_passive_lower.ts`, add all `12` slugs to `DEFERRED_POST_5FB_SLUGS` in `embedded_action_lower.ts`, and assert in `embedded_action_lower.test.ts` that the deferred set totals `53` (`28 + 13 + 12`) with zero overlap against `ARCHETYPE_EMBEDDED_ABILITIES` / `STAGE_5G1_EMBEDDED_ABILITIES`.
- [x] List the `62` failing species rows by running `compileArchetypePassive` across `STAGE_5G3_ARCHETYPES`.
- [x] Append declarative rule-table entries in `passive_stat_rules.ts` covering all `10` species (`Automaton`, `Dragon`, `Dryad`, `Harpy`, `Incarnation`, `Naiad`, `Oozeborn`, `Treant`, `Troll`, `Vampire`).
- [x] Verify all **`90/90`** `STAGE_5G3_ARCHETYPES` rows compile `complete` (`0` `UNPARSED_CLAUSE`) with `0` regressions on `5g-1` (`172/172`) or `5g-2a` (`197/197`).
- [x] Add focused unit tests in `archetype_passive_lower.test.ts` covering `Dragon:2:Draconic Power`, `Automaton:6:Artificial Mind`, `Vampire` core passives, and deferred `embedded_action_ref` markers.

### Step 2: Rank `1–7` Dual-Staging-`Creature` Species Parity Suite (`10 × 7 = 70`)

- **Contracts:** `§2.1`
- **Files:** `src/builds/species_parity_drift.ts` (new), `src/builds/species_parity.test.ts` (new), `src/builds/compiler_adapter.ts` (only if a new `ast.ts` stat/modifier payload needs wiring)
- **Worker Gate:** `npx.cmd vitest run src/builds/species_parity.test.ts src/builds/martial_parity.test.ts src/builds/caster_parity.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Mirror `martial_parity.test.ts` to run isolated dual-staging-`Creature` comparisons across all `10` `STAGE_5G3_ARCHETYPES` × ranks `1–7` (`70` checks), plus explicit `compiled.initiative` vs. `legacy.initiative` assertions.
- [x] Record every discrepancy in `src/builds/species_parity_drift.ts` as `.tex`-wins legacy bug/approximation/hardcoded-choice.
- [x] Assert `0` unlisted diffs and `0` stale drift rows across `species_parity.test.ts`, with `0` regressions in `martial_parity.test.ts` (`175`) and `caster_parity.test.ts` (`210`).

### Step 3: Full Stage `5g` Ratchet, Roadmap Sync & Exit Gate

- **Contracts:** `§1`
- **Files:** `src/compiler/corpus.test.ts`, `.agent/planning/rules_compiler_plan.md`, `.agent/planning/rules_compiler_archetypes_feats_reference.md`, `.agent/planning/rules_compiler_archetypes_feats_3.md`
- **Wave / Final Gate:** Full `npm.cmd run verify` (single run)
- **Model:** `inherit`

- [x] Add `MIN_SPECIES_ARCHETYPE_ROWS = 90` to `src/compiler/corpus.test.ts` (verifying total `65` archetypes / `459` rows, `8` `\parhead` sub-choices, and `77` feats / `337` `5g` rows compile `complete`) and raise `MIN_COMPILED` to the exact live compiled unit count.
- [x] Run `audit:rules` to verify final Stage `5g` coverage metrics (`0` duplicates, `0` unmapped LaTeX macros in `5g`, `MAX_ESCAPE_HATCHES = 2` unchanged).
- [x] Run full `npm.cmd run verify` once from `typescript/` (must pass all default gates cleanly).
- [x] Sync `.agent/planning/rules_compiler_plan.md` §0 Stage `5g` row + exit summary (noting `65/65` archetypes / `459` rows, `8/8` `\parhead` sub-choices, `77/77` combat-relevant feats / `337` rows, `65 × 7 = 455` parity checks, and `53` embedded blocks deferred until post-`5f-b`).
- [x] Update `rules_compiler_archetypes_feats_reference.md` `Status` to `Completed (<commit>)` and mark all checkboxes done via `npm.cmd run plan:check`.
