# Stage 5f-c: Movement/Polymorph, Summons/Niche Spheres & Full `927` Spell Ratchet

> **Type:** Grounded sub-plan (Part 3 of 3) for Stage `5f` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Preceded by [rules_compiler_spells_a.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_a.md) and [rules_compiler_spells_b.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_b.md).
> **Companion Reference:** [rules_compiler_spells_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_reference.md) _(permanently retained shared ledger; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Prerequisite:** Stage `5f-b` complete and verified (`src/compiler/` pure module count = **`50`**, `$env:TEMP/rise_5fb_remaining.json` available).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep `src/compiler/` strictly pure and acyclic (`typescript/eslint.config.mjs:75-148`). Do **not** edit `src/combat/` or `src/abilities/mystic_spheres/*.ts`.
  - Add entries to `src/compiler/data/combat_relevance_overrides.ts` **only** for genuinely non-combat spells verified against rules text (e.g., `revelation.ts:242` `Universal Insight` if confirmed zero combat interaction).
  - Never suppress errors or add duplicate-category `ESCAPE_HATCH_REGISTRY` entries (`MAX_ESCAPE_HATCHES = 2`).
  - Update `Rise/.agent/skills/rules-compiler/SKILL.md` and `src/compiler/skill_map.test.ts` in the same step whenever adding a file under `src/compiler/` (`50 → 51 → 52`).
  - Toggle checkboxes with `npm.cmd run plan:check`. Omit `*_reference.md` from execution worker prompts by default. Workers return `<= 15` lines and never start Step `N+1`.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_spells_c.md"`:

| Wave | Step | Title | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | Movement Modes, Push/Fling Geometry & Polymorph Natural Weapons (`50 → 51`) | `subagent` | `5f-b` | — | `inherit` | targeted + `typecheck,lint` |
| 2 | Step 2 | Summons, Illusions, Charm/Compulsion & Sphere Long-Tail (`51 → 52`) | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | Step 3 | Remaining Unparsed Audit Closure & Non-Combat Overrides Review | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | Step 4 | Final `927`-Unit Monotonic Ratchet, Escape-Hatch Check & Invariance Tests | `subagent` | Wave 3 | — | `inherit` | targeted + `typecheck,lint` |
| 5 | Step 5 | Full Verification, Master Plan Sync & Reference Ledger Closure | `inline` | Wave 4 | — | `inherit` | full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Close out Stage `5f` across **all `23` mystic sphere modules** — parsing all remaining **movement/flight/swim/glide, push/fling/pull, polymorph/natural-weapon, summon/companion, illusion/charm/compulsion, and sphere-specific long-tail** clauses so that **`100%` of combat-relevant cantrips and spells parse cleanly (`0` `UNPARSED_CLAUSE`, `0` unmapped `5f` LaTeX macros, `0` missing bases, `0` duplicate keys)**, lock final monotonic counts in `corpus.test.ts`, and sync `rules_compiler_plan.md` + `rules_compiler_spells_reference.md` (`src/compiler/` pure files `50 → 52`).

### Measurable Acceptance Criteria

1. `parser/patterns/spell_movement_polymorph.ts` parses fly/swim/glide/burrow/climb speeds, `unsteady`/midair/falling clauses, clockwise/upwards push/fling/pull riders (reusing/extending `SpatialControlRider`), teleportation, natural weapons (`bite`, `claws`), and form-shift grants (`Aquatic Freedom`, `Natural Weapon`, `Flight`, `Misty Step`, `Hurricane`, `Buffet`, `Skyseal`).
2. `parser/patterns/spell_summons_niche.ts` parses summon/construct/companion clauses, illusion/charm/fear/compulsion riders, environmental bonuses/prereqs, non-combat skill clauses inside combat-classified spells, and the remaining long-tail clauses identified in `$env:TEMP/rise_5fb_remaining.json`.
3. Every `SpellUnmodeledDomainKind` routes to its exact closed `CompileReasonCode` (`MISSING_HOOK_MOVEMENT_MODE`, `MISSING_HOOK_POLYMORPH`, `MISSING_HOOK_SUMMON`, `MISSING_HOOK_ILLUSION_SOCIAL`, `NON_COMBAT_CLAUSE`).
4. `audit:rules -- --corpus spell --unparsed` and `--corpus cantrip --unparsed` both report **`0` failing units** (exact combat-relevant denominator reported after any explicit `combat_relevance_overrides.ts` reclassifications).
5. `corpus.test.ts` locks exact monotonic floors for spells and cantrips (`MIN_CANTRIPS_PARSED = 11`, `MIN_SPELLS_PARSED`, `MIN_SPELLS_COMPLETE`, `MAX_SPELLS_ENGINE_GAP`, raised `MIN_COMPILED`, `MAX_ESCAPE_HATCHES = 2`), plus parameter-invariance checks (scaling dice, `mass`, `functionsLike` rank inheritance).
6. `audit:rules` reports `0` `\damagerankundefined`, `0` missing `functionsLike` bases (both combat and excluded), and `0` Rule-of-Two candidates.
7. `skill_map.test.ts` passes with **`52`** pure non-test `.ts` files, full `npm.cmd run verify` passes, `rules_compiler_plan.md` marks `5f` **Done** with verified counts, and `rules_compiler_spells_reference.md` `Status` is updated to `Completed (<commit>)`.

### Non-Goals

- Stage `5g-2` / `5g-3` (remaining caster archetypes and casting feats).
- Stage `5h` (deleting `parse_attack_effect.ts`, `*Modifiers()`, and legacy runtime cutover).
- Implementing new `src/combat/` simulation mechanics for `unsupported_engine_gap` spells.

---

## §2 Concrete Contracts

### §2.1 Extended `SpatialControlRider`, Niche Spell Payloads & Reason-Code Map

```ts
// lower/ir.ts — additive variants only (do not alter existing variants)
export type SpatialControlRider =
  | /* ...existing 9 variants unchanged... */
  | { readonly kind: 'push_or_pull_feet'; readonly direction: 'away' | 'toward' | 'clockwise'; readonly feet: number }
  | { readonly kind: 'teleport_feet'; readonly feet: number };

// parser/ability_parser_types.ts — optional non-attack payload tag for fail-closed gap routing
export type SpellUnmodeledDomainKind =
  | 'movement_mode'
  | 'natural_weapon_form'
  | 'summon_companion'
  | 'illusion_or_social'
  | 'non_combat_utility';
```

| `SpellUnmodeledDomainKind` | `CompileStatus` | Exact `CompileReasonCode` |
| --- | --- | --- |
| `'movement_mode'` | `'unsupported_engine_gap'` | `'MISSING_HOOK_MOVEMENT_MODE'` |
| `'natural_weapon_form'` | `'unsupported_engine_gap'` | `'MISSING_HOOK_POLYMORPH'` |
| `'summon_companion'` | `'unsupported_engine_gap'` | `'MISSING_HOOK_SUMMON'` |
| `'illusion_or_social'` | `'unsupported_engine_gap'` | `'MISSING_HOOK_ILLUSION_SOCIAL'` |
| `'non_combat_utility'` | `'unsupported_engine_gap'` | `'NON_COMBAT_CLAUSE'` |

### §2.2 Final Coverage Accounting Contract (`corpus.test.ts`)

- Report exact disjoint partition summing to `combatRelevant` (`927`, or `927 - overridesExcluded`):
  - `complete` (strict `CompiledActionIR` emitted)
  - `unsupported_engine_gap` (parsed cleanly; exact `CompileReasonCode` emitted)
  - `escape_hatch` (`spell:delayed fireball` only unless graduated)
- Assert `unparsed === 0`, `missingBases === 0`, `duplicateKeys === 0`, and `ruleOfTwoCandidates.length === 0`.

---

## §3 Ordered Steps

### Step 1: Movement Modes, Push/Fling Geometry & Polymorph Natural Weapons (`50 → 51`)
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/lower/ir.ts`
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/ability_parser_types.ts`
  - `typescript/src/compiler/parser/ability_clause_folder.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `typescript/src/compiler/parser/patterns/spell_movement_polymorph.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_movement_polymorph.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_movement_polymorph.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Add `push_or_pull_feet` and `teleport_feet` to `SpatialControlRider`, add `SpellUnmodeledDomainKind` to `ability_parser_types.ts`, and forward `unmodeledDomain` in `buildParsedAbility` (`ability_parser.ts`) per `§2.1`.
- [ ] Author declarative patterns in `spell_movement_polymorph.ts` covering fly/swim/glide/burrow/climb speeds, `unsteady`/falling/hover clauses, weight-limited push/fling/pull/clockwise geometry (`Wind Tunnel`, `Buffet`, `Skyseal`, `Hurricane`, `Windtheft`), teleport clauses, `Misty Step`, `Natural Weapon`, and `Polymorph` form grants.
- [ ] Register `SPELL_MOVEMENT_POLYMORPH_PATTERNS` in `activeAbilityRegistry`, update `SKILL.md` and `skill_map.test.ts` (`50 → 51`).
- [ ] Add unit tests covering `Aeromancy`, `Aquamancy`, `Telekinesis`, and `Polymorph` movement/form spells plus negative/reject tests.

### Step 2: Summons, Illusions, Charm/Compulsion & Sphere Long-Tail (`51 → 52`)
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_summons_niche.ts` [new]
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/parser/spell_summons_niche.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_summons_niche.test.ts src/compiler/lower/action_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Cluster `$env:TEMP/rise_5fb_remaining.json` and author declarative patterns in `spell_summons_niche.ts` covering summons/constructs/companions, illusion/charm/compulsion/fear clauses (`Enchantment`, `Umbramancy`, `Revelation`), environmental conditions, and remaining recurring long-tail clauses across `Astromancy`, `Chronomancy`, `Fabrication`, `Photomancy`, `Terramancy`, `Thaumaturgy`, and `Verdamancy`.
- [ ] Route all `5` `SpellUnmodeledDomainKind` values in `action_lower.ts` to their exact `CompileReasonCode` from the `§2.1` table.
- [ ] Register `SPELL_SUMMON_NICHE_PATTERNS` in `activeAbilityRegistry`, update `SKILL.md` and `skill_map.test.ts` (`51 → 52`).
- [ ] Add unit tests covering every `§2.1` gap mapping plus representative summon, illusion/charm, and non-combat-mixed spells.

### Step 3: Remaining Unparsed Audit Closure & Non-Combat Overrides Review
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_summons_niche.ts`
  - `typescript/src/compiler/parser/patterns/spell_metadata_boons.ts`
  - `typescript/src/compiler/parser/patterns/spell_attacks_debuffs.ts`
  - `typescript/src/compiler/data/combat_relevance_overrides.ts`
  - `typescript/src/compiler/normalize.ts`
- **Worker Gate:** `npm.cmd run audit:rules -- --corpus spell --unparsed --limit 40` and `--corpus cantrip --unparsed --limit 40`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Close every remaining unparsed spell/cantrip clause across the `52`-module layout (keeping all edits within existing `spell_*.ts` pattern files).
- [ ] Review `revelation.ts:242` (`Universal Insight`) and any other pure non-combat skill-only buffs misclassified as `5f`, recording justified entries in `combat_relevance_overrides.ts`.
- [ ] Confirm `audit:rules` shows **`0` unparsed cantrips, `0` unparsed spells, `0` missing bases, `0` duplicate keys, and `0` `5f` unmapped LaTeX macros**.

### Step 4: Final `927`-Unit Monotonic Ratchet, Escape-Hatch Check & Invariance Tests
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/compiler/corpus.test.ts`
  - `typescript/src/compiler/parser/spells_invariance.test.ts` [new]
- **Worker Gate:** `npx.cmd vitest run src/compiler/corpus.test.ts src/compiler/parser/spells_invariance.test.ts src/scripts/audit_rules.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Add `corpus.test.ts` assertions covering all combat-relevant cantrips and spells (`MIN_CANTRIPS_PARSED = 11`, `MIN_SPELLS_PARSED`, `MIN_SPELLS_COMPLETE`, `MAX_SPELLS_ENGINE_GAP`, raised `MIN_COMPILED`, `MAX_ESCAPE_HATCHES = 2`), verifying the exact `§2.2` disjoint partition sum.
- [ ] Write `spells_invariance.test.ts` checking: (a) `functionsLike` rank/tag/type inheritance across all `6` `mass: true` spells (`Attune` → `Attune (target)`), (b) `halfOnMiss` preservation across area spells, (c) `BARRIER_COOLDOWN` / `Attune (deep)` / `Sustain (attunable, minor)` metadata invariance, and (d) composite dice additivity.
- [ ] Confirm `findRuleOfTwoCandidates(ESCAPE_HATCH_REGISTRY)` is empty and check whether `spell:delayed fireball` is `graduationReady`.

### Step 5: Full Verification, Master Plan Sync & Reference Ledger Closure
- **Contracts:** `None`
- **Files:**
  - `.agent/planning/rules_compiler_plan.md`
  - `.agent/planning/rules_compiler_spells_reference.md`
  - `.agent/planning/rules_compiler_spells_a.md`
  - `.agent/planning/rules_compiler_spells_b.md`
  - `.agent/planning/rules_compiler_spells_c.md`
- **Worker Gate:** `npm.cmd run verify` + `npm.cmd run audit:rules -- --cluster-unparsed --min-count 3`
- **Wave / Final Gate:** Full `npm.cmd run verify` (once)
- **Model:** `inherit`

- [ ] Run full `npm.cmd run verify` and capture exact `audit:rules` counts (`total`, `combatRelevant`, `complete`, `unsupported_engine_gap` per `CompileReasonCode`, `escapeHatch`, `excluded_non_combat`, `unmappedMacros`).
- [ ] Update `rules_compiler_plan.md` §0 Stage Tracker (`5f` → **Done**) and Stage `5f` section with verified completion counts.
- [ ] Update `rules_compiler_spells_reference.md` `Status:` to `Completed (<commit>)` with brief verification summary.
- [ ] Flip remaining checkboxes via `npm.cmd run plan:check` across `5f-a`, `5f-b`, and `5f-c`.
