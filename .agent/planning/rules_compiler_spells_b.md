# Stage 5f-b: Zones, Walls, Barriers, Repeating Hazards, Poisons & Sustain/Attune

> **Type:** Grounded sub-plan (Part 2 of 3) for Stage `5f` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Preceded by [rules_compiler_spells_a.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_a.md); followed by [rules_compiler_spells_c.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_c.md).
> **Companion Reference:** [rules_compiler_spells_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_reference.md) _(permanently retained shared ledger; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Prerequisite:** Stage `5f-a` complete and verified (`src/compiler/` pure module count = **`47`**, `$env:TEMP/rise_5fa_remaining.json` available).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep `src/compiler/` strictly pure and acyclic (`typescript/eslint.config.mjs:75-148`). Do **not** edit `src/combat/` or `src/abilities/mystic_spheres/*.ts`.
  - Unmodeled engine mechanics parse losslessly and lower with explicit `status: 'unsupported_engine_gap'` and exact closed `CompileReasonCode` values (`MISSING_HOOK_ZONE_BARRIER`, `MISSING_HOOK_DELAYED_DMG`, `MISSING_HOOK_POISON_STAGE`, `MISSING_HOOK_RETALIATION`, `MISSING_HOOK_MOVEMENT_MODE`, `MISSING_HOOK_SUMMON`, `MISSING_HOOK_POLYMORPH`, `MISSING_HOOK_ILLUSION_SOCIAL`) — never add duplicate-category `ESCAPE_HATCH_REGISTRY` entries.
  - Update `Rise/.agent/skills/rules-compiler/SKILL.md` and `src/compiler/skill_map.test.ts` in the same step whenever adding a file under `src/compiler/` (`47 → 48 → 49 → 50`).
  - Toggle checkboxes with `npm.cmd run plan:check`. Omit `*_reference.md` from execution worker prompts by default. Workers return `<= 15` lines and never start Step `N+1`.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_spells_b.md"`:

| Wave | Step | Title | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | Add Exact `CompileReasonCode` Variants & Widen `ParsedAbility` | `subagent` | `5f-a` | — | `inherit` | targeted + `typecheck,lint,eol` |
| 2 | Step 2 | Walls, Barriers & Persistent Zones (`47 → 48`) | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | Step 3 | Repeating Hazards, Delayed Formations & Poison Progression (`48 → 49`) | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | Step 4 | Sustain/Attune Maintenance, Healing, Cleanse & Cantrips (`49 → 50`) | `subagent` | Wave 3 | — | `inherit` | targeted + `typecheck,lint` |
| 5 | Step 5 | Lowering Gap Router, `5f-b` Audit Dump & Full Gate | `subagent` | Wave 4 | — | `inherit` | full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Add the `5` exact closed `CompileReasonCode` variants needed for accurate gap reporting, parse all spell **zone/wall/barrier** clauses (~`115` overlapping units), **repeating/escalating hazard, delayed formation, and poison progression** clauses (~`119` overlapping units), and **sustain/attune maintenance, healing/cleanse, and remaining cantrip** clauses (`Crystal Growth`, `Bramblepatch`, `Flow of Life`, `Intensify Poison`, `Aquatic Freedom`, `Feather Fall`, `Instant Reversal -- Attack`), lowering each supported action into `CompiledActionIR` and routing genuinely unmodeled mechanics cleanly to exact `unsupported_engine_gap` diagnostics (`src/compiler/` pure files `47 → 50`).

### Measurable Acceptance Criteria

1. `src/compiler/types.ts` adds the `5` exact `CompileReasonCode` variants (`MISSING_HOOK_POISON_STAGE`, `MISSING_HOOK_MOVEMENT_MODE`, `MISSING_HOOK_SUMMON`, `MISSING_HOOK_POLYMORPH`, `MISSING_HOOK_ILLUSION_SOCIAL`), keeping the union closed with zero overloaded codes.
2. `parser/ability_parser_types.ts` adds minimal closed specs: `ParsedZoneBarrierSpec`, `ParsedHazardRepeatSpec`, `ParsedPoisonSpec`, and `ParsedSustainTriggerSpec`.
3. `parser/patterns/spell_zones_barriers.ts` parses walls (`wall of wind`, `wall of magical energy`, `blade barrier`), HP = `2× power` / destruction rules, pass-blocking rules, ranged accuracy penalties through walls, and difficult/hazardous terrain (`bramblepatch`, undergrowth escalation) with zero registry collisions.
4. `parser/patterns/spell_hazards_poisons.ts` parses repeating area attacks (`when you cast this spell, and during each of your subsequent actions, make an attack vs. ...`), next-turn repeats (`at the start of your next turn, this effect repeats in the same area`), escalation damage (`immediately and with each escalation`), delayed formations (`call dust devil`, `call tornado`), poison accuracy (`equal to your accuracy with this spell`), and poison stage progression (`intensify poison`).
5. `parser/patterns/spell_support_sustain.ts` parses `Sustain`/`Attune` maintenance/dismissal/trigger sentences, `Flow of Life`, `Crystal Growth`, `Aquatic Freedom`, `Feather Fall`, `Instant Reversal -- Attack`, and spell healing/condition-removal clauses (reusing `lowerHealAbility` and `removeConditions`).
6. `lower/action_lower.ts` emits strict `CompiledActionIR` where engine hooks exist and exact `§2.2` `unsupported_engine_gap` codes where they do not, leaving `ESCAPE_HATCH_REGISTRY` at `2` entries (`0` Rule-of-Two violations).
7. `skill_map.test.ts` passes with **`50`** pure non-test `.ts` files, `corpus.test.ts` raises `MIN_SPELLS_PARSED` and `MIN_COMPILED`, `$env:TEMP/rise_5fb_remaining.json` records remaining `5f-c` units, and full `npm.cmd run verify` passes.

### Non-Goals

- Movement speeds (`fly`/`swim`/`glide`/`burrow`), polymorph natural weapons, summons/companions, illusions, and remaining sphere-specific long-tail clauses (Stage `5f-c`).
- Building new `src/combat/` wall-HP, hazard-grid, or poison-stage simulation engines.

---

## §2 Concrete Contracts

### §2.1 Closed Reason Codes & Zone/Hazard/Poison/Sustain Payloads

```ts
// types.ts — append to CompileReasonCode union (zero existing variants changed)
  | 'MISSING_HOOK_POISON_STAGE'
  | 'MISSING_HOOK_MOVEMENT_MODE'
  | 'MISSING_HOOK_SUMMON'
  | 'MISSING_HOOK_POLYMORPH'
  | 'MISSING_HOOK_ILLUSION_SOCIAL'

// parser/ability_parser_types.ts
export interface ParsedZoneBarrierSpec {
  readonly kind: 'wall' | 'barrier' | 'zone' | 'undergrowth';
  readonly blocksPassage?: boolean;
  readonly obstructsSight?: boolean;
  readonly hpFormula?: 'twice_power' | 'power' | 'fixed';
  readonly rangedPenaltyThrough?: number;
  readonly growsOverTime?: boolean;
}

export interface ParsedHazardRepeatSpec {
  readonly mode: 'cast_and_subsequent_actions' | 'next_turn_repeat' | 'each_escalation' | 'delayed_form';
  readonly openSpaceRequiredFt?: number;
  readonly awarenessDv?: number;
  readonly repeatFormula?: ParsedDamageFormula;
}

export interface ParsedPoisonSpec {
  readonly accuracyFromSpell?: boolean;
  readonly progressStages?: number;
  readonly removeSuccesses?: number;
  readonly requiresAlreadyPoisoned?: boolean;
}

export interface ParsedSustainTriggerSpec {
  readonly phase: 'on_cast_or_sustain' | 'on_sustain' | 'start_of_turn' | 'end_of_turn' | 'on_attack_roll';
  readonly dismissOnUse?: boolean;
  readonly dismissOutOfRange?: boolean;
  readonly iceCrystalDelta?: -1 | 0 | 1;
}
```

### §2.2 Fail-Closed Engine-Gap Mapping (`lower/action_lower.ts`)

| Parsed Payload (when no modeled primary action exists) | `CompileStatus` | `CompileReasonCode` |
| --- | --- | --- |
| `zoneBarrierSpec` (wall HP / pass-block / persistent zone) | `'unsupported_engine_gap'` | `'MISSING_HOOK_ZONE_BARRIER'` |
| `hazardRepeatSpec` (`delayed_form` / `next_turn_repeat`) | `'unsupported_engine_gap'` | `'MISSING_HOOK_DELAYED_DMG'` |
| `poisonSpec` (`progressStages` / `accuracyFromSpell`) | `'unsupported_engine_gap'` | `'MISSING_HOOK_POISON_STAGE'` |
| `sustainTriggerSpec` with unmodeled trigger reroll (`Instant Reversal`) | `'unsupported_engine_gap'` | `'MISSING_HOOK_RETALIATION'` |

- When an attack or buff clause *is* fully modeled and only a secondary wall/repeat rider is unmodeled, emit `unsupported_engine_gap` only if the spell's core damage/effect cannot execute faithfully without the missing hook; keep Stage `5c`'s `spell:delayed fireball` escape hatch untouched.

---

## §3 Ordered Steps

### Step 1: Add Exact `CompileReasonCode` Variants & Widen `ParsedAbility`
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/types.ts`
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/ability_parser_types.ts`
  - `typescript/src/compiler/parser/ability_clause_folder.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/corpus.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates eol,typecheck,lint`
- **Model:** `inherit`

- [ ] Append the `5` closed `CompileReasonCode` variants from `§2.1` to `typescript/src/compiler/types.ts:23-32`.
- [ ] Add `ParsedZoneBarrierSpec`, `ParsedHazardRepeatSpec`, `ParsedPoisonSpec`, and `ParsedSustainTriggerSpec` to `ability_parser_types.ts` and optional fields on `ParsedAbility` / `AbilityAccumulator`.
- [ ] Wire corresponding `ParsedClauseItem` union members into `patterns/shared.ts` and `foldClauseItem` in `ability_clause_folder.ts` without touching existing maneuver logic.
- [ ] Propagate the new optional fields in `buildParsedAbility` (`ability_parser.ts`).

### Step 2: Walls, Barriers & Persistent Zones (`47 → 48`)
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_zones_barriers.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_zones_barriers.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_zones_barriers.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Inspect wall/barrier/zone clusters from `$env:TEMP/rise_5fa_remaining.json` before writing patterns.
- [ ] Author declarative patterns in `spell_zones_barriers.ts` for walls of energy/element/wind, HP formulas (`twice your power`), destruction clauses, pass-blocking (`nothing can pass through`), sight obstruction, ranged penalties through walls, expanding storm/zone radii (`Large → Huge → Gargantuan`), and undergrowth/terrain upgrades (`Bramblepatch`).
- [ ] Register `SPELL_ZONE_BARRIER_PATTERNS` in `activeAbilityRegistry`, update `SKILL.md` and `skill_map.test.ts` (`47 → 48`).
- [ ] Add unit tests covering `Wall of Wind`, `Blade Barrier`, `Dust Storm`, `Bramblepatch`, and negative/reject tests for malformed HP/radius phrases.

### Step 3: Repeating Hazards, Delayed Formations & Poison Progression (`48 → 49`)
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_hazards_poisons.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_hazards_poisons.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_hazards_poisons.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Author declarative patterns in `spell_hazards_poisons.ts` for `when you cast this spell, and during each of your subsequent actions, make an attack vs. ...` (`22×`), `at the start of your next turn, this effect repeats in the same area` (`11×`), `immediately and with each escalation` (`11×`), delayed formations (`call dust devil`, `call tornado` incl. open-space requirement & Awareness DV), and poison clauses (`the poison's accuracy is equal to your accuracy with this spell` `14×`, `progresses by N stage`, `removes N successes`, `Intensify Poison`).
- [ ] Register `SPELL_HAZARD_POISON_PATTERNS` in `activeAbilityRegistry`, update `SKILL.md` and `skill_map.test.ts` (`48 → 49`).
- [ ] Add unit tests covering `Acid Pool`, `Call Dust Devil`, `Call Tornado`, `Intensify Poison`, escalation-damage spells in `Toxicology`, and negative/reject tests.

### Step 4: Sustain/Attune Maintenance, Healing, Cleanse & Cantrips (`49 → 50`)
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_support_sustain.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_support_sustain.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_support_sustain.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Author declarative patterns in `spell_support_sustain.ts` for sustain/attune maintenance (`whenever you cast or sustain`, `whenever you sustain`, `at the end/start of your turn`, `dismissed`), ice-crystal tracking (`Crystal Growth`), end-of-turn healing (`Flow of Life`), spell `\hprank` heals/cleanse (`Vivimancy`, `Prayer`, `Channel Divinity`), falling-damage reduction (`Feather Fall`), and attack-roll reroll+dismiss (`Instant Reversal -- Attack`).
- [ ] Register `SPELL_SUPPORT_SUSTAIN_PATTERNS` in `activeAbilityRegistry`, update `SKILL.md` and `skill_map.test.ts` (`49 → 50`).
- [ ] Add unit tests verifying all sustain/attune cantrips and representative `Vivimancy` / `Prayer` / `Channel Divinity` spells parse cleanly.

### Step 5: Lowering Gap Router, `5f-b` Audit Dump & Full Gate
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/lower/action_lower.test.ts`
  - `typescript/src/compiler/corpus.test.ts`
- **Worker Gate:** targeted `action_lower.test.ts` + write remaining unparsed `5f` units to `$env:TEMP/rise_5fb_remaining.json`
- **Wave / Final Gate:** Full `npm.cmd run verify` (once)
- **Model:** `inherit`

- [ ] Wire `§2.2` fail-closed `unsupported_engine_gap` routing into `lowerActiveAbility` (preserving `ESCAPE_HATCH_REGISTRY` unchanged at `2` entries).
- [ ] Add `action_lower.test.ts` assertions confirming each `§2.2` gap category emits its exact `CompileStatus` + `CompileReasonCode` (incl. `MISSING_HOOK_POISON_STAGE`) while modeled spells still return `status: 'complete'`.
- [ ] Raise `MIN_SPELLS_PARSED` and `MIN_COMPILED` in `corpus.test.ts`, dump remaining `5f-c` units to `$env:TEMP/rise_5fb_remaining.json`, and pass full `npm.cmd run verify`.
