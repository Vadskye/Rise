# Stage 5f-f: Movement/Polymorph, Chronomancy, Creation/Mental, Long-Tail & Final `5f` Closure (`235` Spells)

> **Type:** Grounded sub-plan (Part 3 of 3) to parse the remaining `618` unparsed Stage `5f` spells of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Preceded by [rules_compiler_spells_d.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_d.md) and [rules_compiler_spells_e.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_e.md).
> **Companion Reference:** [rules_compiler_spells_rem_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_rem_reference.md) _(permanently retained shared ledger; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Prerequisite:** Stage `5f-e` complete and verified (`src/compiler/` pure module count = **`57`**, `$env:TEMP/rise_5fe_remaining.txt` available, `<= ~235` failing spells remaining).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep `src/compiler/` strictly pure and acyclic (`typescript/eslint.config.mjs`). Do **not** edit `src/combat/` or `src/abilities/mystic_spheres/*.ts`.
  - Keep every `parser/patterns/spell_*.ts` file `<= ~750L`. Update `.agent/skills/rules-compiler/MODULE_MAP.md` and `src/compiler/skill_map.test.ts` in lockstep (`57 → 58 → 59 → 60`).
  - Never add duplicate-category `ESCAPE_HATCH_REGISTRY` entries (`MAX_ESCAPE_HATCHES = 2`).
  - Toggle checkboxes with `npm.cmd run plan:check`. Omit `*_reference.md` from execution worker prompts by default. Run `typecheck` before parallel `vitest` on schema/registry edits.
  - **Brief & dump hygiene:** Reuse the single Wave 0 dump (`$env:TEMP/rise_5fe_remaining.txt`) via `--names` / `--terms` instead of re-running full audits in Steps 1–3. Forward the previous step's `shared.ts`, `MODULE_MAP.md`, and `skill_map.test.ts` count delta directly into the next step's brief, and inline the `rules-compiler/SKILL.md` Pattern & Test Cheatsheet (`template syntax`, `activeAbilityRegistry.parse(createCursor(raw))`, `parseActiveAbility(text, key)`, `check:patterns`).
  - Workers return `<= 15` lines and never start Step `N+1`.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_spells_f.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent`:** Dispatch each step via `invoke_subagent` with only its checklist, listed `§2` contract section(s), and Worker Gate. Wait for completion, verify the gate, then start the next wave.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `subagent` | `5f-e` | — | `inherit` | targeted + `typecheck,lint` |
| 2 | Step 2 | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | Step 3 | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | Step 4 | `subagent` | Wave 3 | — | `inherit` | `audit:rules` + `typecheck,lint` |
| 5 | Step 5 | `inline` | Wave 4 | — | `inherit` | full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Parse the final `235`-spell `5f-f` cohort — **movement/flight/flicker/polymorph/natural-weapons**, **chronomancy/time/extra-actions/ice-crystal economy**, **item/shield creation, enhancement buffs & illusion/charm/fear/detection**, and the **remaining long-tail one-offs** — so that **`100%` of combat-relevant cantrips and spells parse cleanly (`0` `UNPARSED_CLAUSE`) and lower cleanly (`0` generic `unsupported:UNPARSED_CLAUSE`)**, lock the final exact disjoint partition in `corpus.test.ts`, and close out Stage `5f` (`src/compiler/` pure modules `57 → 60`).

### Measurable Acceptance Criteria

1. `spell_form_flicker.ts` (`57 → 58`) parses `air walk`, `skate`, `skyskate`, `phasestep`, `fluid motion`, `astral jaunt`/`banishment`/`flicker`/`astral refuge`/`hostile translocation`/`transposition`, `divine might` size changes, `aqueous tentacle`, `octopus tentacles`, `stonefist`, `earthbind`, `shadowstep`, and `flourishing grass` (unlocking each base's `functionsLike` variants).
2. `spell_chronomancy_resources.ts` (`58 → 59`) parses `time lock` (`mind`/`location`/`health`), `time stop`, `instant reversal -- decision`, `pour time sideways`, `greater haste`, `weapon haste`, `rewind damage`, `accelerated evasion`/`draw`/`dodge`, `hostile timeseal`, `temporal stasis`, and `ice crystal` gain/spend/scaling clauses.
3. `spell_creation_mental.ts` (`59 → 60`) parses item/gear/shield creation (`forge`, `mystic forge`, `instant shield`, `desperate shieldwall`, `icecraft`), attribute/defense/range/sense/skill enhancement buffs (`distant spells`, `blindsense`, `blindsight`, `unwavering faith`, `divine mantle`/`offering`/`power`/`endurance`), and illusion/charm/compulsion/amnesia/detection/fear clauses.
4. `audit:rules -- --corpus spell --unparsed` and `--corpus cantrip --unparsed` both report **`0` failed units**, `0` `\begin`/`\end` leaks, `0` missing bases, `0` duplicate keys, `0` unmapped macros, and `0` Rule-of-Two candidates.
5. `corpus.test.ts` asserts the exact `§2.1` disjoint partition across all combat-relevant cantrips and spells (`complete + unsupported_engine_gap + escape_hatch === combatRelevant`, `unparsed === 0`, `unsupported === 0`).
6. `rules_compiler_plan.md` marks Stage `5f` **Done** with verified counts, `rules_compiler_spells_c.md`, `rules_compiler_spells_reference.md`, and `rules_compiler_spells_rem_reference.md` are marked `Completed (<commit>)`, and full `npm.cmd run verify` passes.

### Non-Goals

- Stage `5h` legacy retirement (`parse_attack_effect.ts`, `*Modifiers()`, runtime cutover).
- Implementing new `src/combat/` simulation mechanics for `unsupported_engine_gap` spells.

---

## §2 Concrete Contracts

### §2.1 Final `5f` Disjoint Partition Contract (`corpus.test.ts`)

For every combat-relevant `cantrip` and `spell` unit (exact denominator = `926 - newlyExcludedOverrides`):
- `parseAbilityFromUnit(unit).ok === true` (**`0` `UNPARSED_CLAUSE`**)
- `lowerActiveAbility(...)` returns one of exactly 3 disjoint statuses:
  - `'complete'` (strict `CompiledActionIR` emitted)
  - `'unsupported_engine_gap'` (exact closed `CompileReasonCode` emitted)
  - `'escape_hatch'` (`spell:delayed fireball` only, unless graduated)
- Assert:
  - `unparsed === 0`
  - `unsupported === 0` (no generic `unsupported:UNPARSED_CLAUSE`)
  - `complete + unsupported_engine_gap + escape_hatch === combatRelevant`
  - `MIN_CANTRIPS_PARSED = 11`
  - `MIN_SPELLS_PARSED === combatRelevant` (spells + cantrips exact floor)
  - `MAX_ESCAPE_HATCHES = 2` (or `1` if `spell:delayed fireball` graduates)
  - `ruleOfTwoCandidates === []`, `duplicateUnitKeys === []`, `unclassifiedUnitKeys === []`, `missingFunctionsLikeBases === []`, `unmappedMacros === []`

---

## §3 Ordered Steps

### Step 1: Movement, Flicker/Banish, Size/Polymorph & Multi-Variant Bases (`57 → 58`)
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_form_flicker.ts` [new]
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_form_flicker.test.ts` [new]
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/spell_form_flicker.ts src/compiler/parser/patterns/shared.ts src/compiler/parser/clause_patterns.ts src/compiler/parser/spell_form_flicker.test.ts src/compiler/skill_map.test.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run check:patterns }; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/parser/spell_form_flicker.test.ts src/compiler/skill_map.test.ts }`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Create `spell_form_flicker.ts` covering: walking on air/water/ice-trails (`air walk`, `skate`, `skyskate`), moving through creatures (`phasestep`), liquid-form motion (`fluid motion`), Astral Expanse flicker/banishment/refuge/instability/translocation/transposition, size category increases/decreases (`divine might`), natural weapons/tentacles (`aqueous tentacle`, `octopus tentacles`, `stonefist`), gravity/ground-bind (`earthbind`), `shadowstep`, and `flourishing grass`.
- [x] Register `SPELL_FORM_FLICKER_PATTERNS` in `activeAbilityRegistry`, update `MODULE_MAP.md` and `skill_map.test.ts` (`57 → 58`), and verify each unlocked base cascades cleanly through its `functionsLike` variants.
- [x] Add unit tests covering representative movement, flicker, polymorph, and multi-variant base spells.

### Step 2: Chronomancy/Time Mechanics & `ice crystal` Resource Economy (`58 → 59`)
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_chronomancy_resources.ts` [new]
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_chronomancy_resources.test.ts` [new]
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/spell_chronomancy_resources.ts src/compiler/parser/patterns/shared.ts src/compiler/parser/clause_patterns.ts src/compiler/parser/spell_chronomancy_resources.test.ts src/compiler/skill_map.test.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run check:patterns }; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/parser/spell_chronomancy_resources.test.ts src/compiler/skill_map.test.ts }`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Create `spell_chronomancy_resources.ts` covering: `time lock` (`mind`/`location`/`health`), `time stop`, `instant reversal -- decision`, `pour time sideways`, `greater haste`, `weapon haste`, `rewind damage`, `accelerated evasion`/`draw`/`dodge`, `hostile timeseal`, `temporal stasis`, `stasis` end-triggers (`time ebbs and flows`, `time bends and twists`), and `ice crystal` gain/spend/accuracy-scaling clauses (`cone of cold`, `frostbite`, `freezing wind`, `frost breath`, `frostblade`, `bonechill`).
- [x] Register `SPELL_CHRONOMANCY_RESOURCE_PATTERNS` in `activeAbilityRegistry`, update `MODULE_MAP.md` and `skill_map.test.ts` (`58 → 59`), and add unit tests covering time and ice-crystal spells.

### Step 3: Item/Shield Creation, Enhancement Buffs & Illusion/Charm/Mental (`59 → 60`)
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_creation_mental.ts` [new]
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_creation_mental.test.ts` [new]
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/spell_creation_mental.ts src/compiler/parser/patterns/shared.ts src/compiler/parser/clause_patterns.ts src/compiler/parser/spell_creation_mental.test.ts src/compiler/skill_map.test.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run check:patterns }; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/parser/spell_creation_mental.test.ts src/compiler/skill_map.test.ts }`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Create `spell_creation_mental.ts` covering: item/weapon/armor/shield creation & dismissal (`forge`, `mystic forge`, `instant shield`, `desperate shieldwall`, `icecraft`), enhancement buffs (`distant spells`, `blindsense`/`blindsight`, `divine mantle`/`offering`/`power`/`endurance`, `unwavering faith`, `aquatic agility`, `wind shear`, `zephyr shield`, `windblade`), and illusion/charm/compulsion/amnesia/fear/detection/mind clauses.
- [x] Register `SPELL_CREATION_MENTAL_PATTERNS` in `activeAbilityRegistry`, update `MODULE_MAP.md` and `skill_map.test.ts` (`59 → 60`), and add unit tests covering creation, enhancement, and mental/social spells.

### Step 4: Final Long-Tail Unparsed Closure (`N → 0` Failing)
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_creation_mental.ts`
  - `typescript/src/compiler/parser/patterns/spell_form_flicker.ts`
  - `typescript/src/compiler/parser/patterns/spell_chronomancy_resources.ts`
  - `typescript/src/compiler/parser/patterns/spell_dispel_breath.ts`
  - `typescript/src/compiler/parser/patterns/spell_zone_shapes.ts`
  - `typescript/src/compiler/parser/patterns/spell_attack_variants.ts`
  - `typescript/src/compiler/parser/patterns/spell_debuff_riders.ts`
  - `typescript/src/compiler/normalize.ts`
  - `typescript/src/compiler/normalize.test.ts`
  - `typescript/src/compiler/corpus.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/spell_creation_mental.ts src/compiler/parser/patterns/spell_form_flicker.ts src/compiler/parser/patterns/spell_chronomancy_resources.ts src/compiler/parser/patterns/spell_dispel_breath.ts src/compiler/parser/patterns/spell_zone_shapes.ts src/compiler/parser/patterns/spell_attack_variants.ts src/compiler/parser/patterns/spell_debuff_riders.ts src/compiler/normalize.ts src/compiler/normalize.test.ts src/compiler/corpus.test.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run check:patterns }; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/normalize.test.ts src/compiler/corpus.test.ts }; if ($LASTEXITCODE -eq 0) { npm.cmd run audit:rules -- --corpus spell --unparsed --limit 40 }; if ($LASTEXITCODE -eq 0) { npm.cmd run audit:rules -- --corpus cantrip --unparsed --limit 40 }`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Run `audit:rules -- --corpus spell --unparsed --limit 250` and close every remaining long-tail clause inside the `60`-module layout (handling verified minor prose typos such as `"to to"`, `"cannot by"`, `"a ice crystal"`, `"an different"` cleanly in `normalize.ts` or narrow optional pattern tokens without altering `.ts` source data).
- [x] Verify **`0` unparsed cantrips, `0` unparsed spells, `0` `unsupported:UNPARSED_CLAUSE` lowering fallthroughs, `0` missing bases, `0` duplicate keys, and `0` unmapped LaTeX macros**.
- [x] Verify `ESCAPE_HATCH_REGISTRY` stays `<= 2` with `0` Rule-of-Two candidates and inspect whether `spell:delayed fireball` is `graduationReady`.

### Step 5: Final `corpus.test.ts` Partition Ratchet, Stage `5f` Sync & Full Gate
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/corpus.test.ts`
  - `typescript/src/compiler/parser/spells_invariance.test.ts`
  - `.agent/planning/rules_compiler_plan.md`
  - `.agent/planning/rules_compiler_spells_c.md`
  - `.agent/planning/rules_compiler_spells_reference.md`
  - `.agent/planning/rules_compiler_spells_rem_reference.md`
  - `.agent/planning/rules_compiler_spells_f.md`
- **Worker Gate:** `Set-Location typescript; npm.cmd run audit:rules -- --stats; if ($LASTEXITCODE -eq 0) { npm.cmd run audit:rules -- --cluster-unparsed --min-count 3 }; if ($LASTEXITCODE -eq 0) { npm.cmd run verify }`
- **Wave / Final Gate:** Full `npm.cmd run verify` (once)
- **Model:** `inherit`

- [x] Update `corpus.test.ts` to assert the exact `§2.1` disjoint partition (`unparsed === 0`, `unsupported === 0`, `complete + unsupported_engine_gap + escape_hatch === combatRelevant`, raised `MIN_COMPILED` and `MIN_SPELLS_PARSED`) and update the stale comment at `corpus.test.ts:461`.
- [x] Extend `spells_invariance.test.ts` with regression assertions for `\begin`/`\end` list stripping, `functionsLike` multi-sentence deltas, and `0` lowering fallthroughs.
- [x] Update `rules_compiler_plan.md` §0 Stage Tracker (`5f` → **Done** with exact verified counts) and Stage `5f` section.
- [x] Update `Status:` to `Completed (<commit>)` in `rules_compiler_spells_reference.md` and `rules_compiler_spells_rem_reference.md`, flip remaining checkboxes via `npm.cmd run plan:check` across `5f-c` and `5f-f`, and run full `npm.cmd run verify`.
