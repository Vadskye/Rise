# Stage 5f-e: Zones, Walls, Dispel, Breath, Retaliation, Sustain & Overrides (`155` Spells)

> **Type:** Grounded sub-plan (Part 2 of 3) to parse the remaining `618` unparsed Stage `5f` spells of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Preceded by [rules_compiler_spells_d.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_d.md); followed by [rules_compiler_spells_f.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_f.md).
> **Companion Reference:** [rules_compiler_spells_rem_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_rem_reference.md) _(permanently retained shared ledger; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Prerequisite:** Stage `5f-d` complete and verified (`src/compiler/` pure module count = **`55`**, `$env:TEMP/rise_5fd_remaining.txt` available, `0` `\begin`/`\end` list tokens, `0` parsed-but-`unsupported:UNPARSED_CLAUSE` units).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep `src/compiler/` strictly pure and acyclic (`typescript/eslint.config.mjs`). Do **not** edit `src/combat/` or `src/abilities/mystic_spheres/*.ts`.
  - Add new cohesive modules rather than growing `spell_attacks_debuffs.ts` (`700L`), `spell_summons_niche.ts` (`724L`), or `spell_movement_polymorph.ts` (`650L`). Update `.agent/skills/rules-compiler/MODULE_MAP.md` and `src/compiler/skill_map.test.ts` in lockstep (`55 → 56 → 57`).
  - Add entries to `src/compiler/data/combat_relevance_overrides.ts` **only** for spells verified against rules text to have zero combat interaction.
  - Never add duplicate-category `ESCAPE_HATCH_REGISTRY` entries (`MAX_ESCAPE_HATCHES = 2`).
  - Toggle checkboxes with `npm.cmd run plan:check`. Omit `*_reference.md` from execution worker prompts by default. Run `typecheck` before parallel `vitest` on schema/registry edits.
  - **Brief & dump hygiene:** Reuse the single Wave 0 dump (`$env:TEMP/rise_5fd_remaining.txt`) via `--names` / `--terms` instead of re-running full audits in Steps 1–4. Forward the previous step's `shared.ts`, `MODULE_MAP.md`, and `skill_map.test.ts` count delta directly into the next step's brief, and inline the `rules-compiler/SKILL.md` Pattern & Test Cheatsheet (`template syntax`, `activeAbilityRegistry.parse(createCursor(raw))`, `parseActiveAbility(text, key)`, `check:patterns`).
  - Workers return `<= 15` lines and never start Step `N+1`.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_spells_e.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent`:** Dispatch each step via `invoke_subagent` with only its checklist, listed `§2` contract section(s), and Worker Gate. Wait for completion, verify the gate, then start the next wave.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `subagent` | `5f-d` | — | `inherit` | targeted + `typecheck,lint` |
| 2 | Step 2 | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | Step 3 | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | Step 4 | `subagent` | Wave 3 | — | `inherit` | targeted + `typecheck,lint` |
| 5 | Step 5 | `inline` | Wave 4 | — | `inherit` | full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Parse the `155`-spell `5f-e` cohort covering **zones/walls/barriers/cover/obstacles**, **dispel/suppress magic, illumination/darkness & breath/drown/asphyxiate**, **retaliation/reactive attacks, sustain/attune triggers, failure chance & resistances/vulnerabilities/immunities**, and **healing/cleanse/vital rolls/short-rest cooldowns** — plus review the `5` pure skill-only `combat_relevance_overrides.ts` candidates (`src/compiler/` pure modules `55 → 57`).

### Measurable Acceptance Criteria

1. `spell_zone_shapes.ts` (`55 → 56`) parses fog/cloud/river/geyser/cylinder/rupture/earthquake/tremor/wall-area clauses plus line-of-effect/cover/obstacle-ignoring rules (including `wall of water`, `mystic barrier`, `wall of force`, `blade barrier`, `phasing blade`, `phasing spells`, `astral rupture`).
2. `spell_dispel_breath.ts` (`56 → 57`) parses dispel/suppress magic (`attack against a random magical effect`, `cannot explode`, `8 + twice its rank`, target-effect eligibility), illumination/darkness/shadow sentences, and breath/drown/asphyxiate/suffocate + DV-check removal sentences.
3. Targeted extensions to `spell_support_sustain.ts` (`498L`) and `spell_zones_barriers.ts` (`442L`) parse retaliation/reactive-attack clauses (`thorns`, `retributive winds`, `reactive attack vs. Armor`), sustain/attune triggers (`When you cast or sustain`, `Whenever you cast a non-attunable spell`), failure-chance wards (`blur`, `blink`, `mirror image`), and `resistant`/`vulnerable`/`immune` modifiers.
4. Water-drinking/healing/cleanse/vital-roll/short-rest-immunity clauses parse cleanly, and all `5` skill-only candidates (`minor bodymorph`, `artisan's touch`, `blessing of physical prowess`, `gift of knowledge`, `social intuition`) are reviewed and reclassified in `combat_relevance_overrides.ts` if genuinely zero-combat.
5. `audit:rules -- --corpus spell --unparsed` drops to **`<= 235` failing** (leaving the `5f-f` cohort), `skill_map.test.ts` passes at **`57`**, `corpus.test.ts` ratchets `MIN_SPELLS_PARSED` and `MIN_COMPILED` upward, and full `npm.cmd run verify` passes.

### Non-Goals

- Movement/flight/teleport/flicker, polymorph/size/natural-weapon, chronomancy/time, ice-crystal economy, item creation, illusion/charm/fear/detection, and remaining long-tail (`5f-f`).
- Adding new `src/combat/` simulation mechanics.

---

## §2 Concrete Contracts

### §2.1 Zone/Dispel/Breath Gap Routing

Reuse the closed `CompileReasonCode` variants in `types.ts` (including the `4` exact variants added in `5f-d` Step 1):

| Clause Family | `ParsedAbility` Carrier | Exact Lowering Result |
| --- | --- | --- |
| Fog/cloud/river/geyser/rupture/wall/obstacle | `zoneBarrierSpec` | `unsupported_engine_gap` → `MISSING_HOOK_ZONE_BARRIER` |
| Dispel/suppress magic | `unmodeledDomain: 'dispel_suppress'` | `unsupported_engine_gap` → `MISSING_HOOK_DISPEL_SUPPRESS` |
| Breath/drown/asphyxiate + DV-check removal (attached to an attack) | `hasAttack: true` + `hitEffects` | `lowerAttackAbility` → `status: 'complete'` |
| Breath/drown/asphyxiate (non-attack standalone) | `unmodeledDomain: 'modifier_rule'` | `unsupported_engine_gap` → `MISSING_HOOK_MODIFIER_RULE` |
| Retaliation / reactive attack | `retaliateSpecs` / `reactiveAttack` | `lowerSelfBuffAbility` → `status: 'complete'` (`action_lower.ts:417-426`) |
| Healing / cleanse / vital roll / resist / vuln / immune | `healSpec` / `removeConditions` / `preEffects` | `lowerHealAbility` / `lowerSelfBuffAbility` → `status: 'complete'` |

---

## §3 Ordered Steps

### Step 1: Zone Shapes, Walls, Cover & Line-of-Effect Rules (`55 → 56`)
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_zone_shapes.ts` [new]
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_zone_shapes.test.ts` [new]
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/spell_zone_shapes.ts src/compiler/parser/patterns/shared.ts src/compiler/parser/clause_patterns.ts src/compiler/parser/spell_zone_shapes.test.ts src/compiler/skill_map.test.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run check:patterns }; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/parser/spell_zone_shapes.test.ts src/compiler/skill_map.test.ts }`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Inspect remaining zone/wall/cover/line-of-effect clauses in `$env:TEMP/rise_5fd_remaining.txt` (`--terms "zone,wall,cloud,fog,geyser,river,rupture,tremor,earthquake,cover,line of effect,cylinder"`).
- [ ] Create `spell_zone_shapes.ts` parsing cloud/fog/river/geyser/cylinder/rupture/earthquake/tremor creation, difficult terrain fill, wall-area/HP/defense/non-formation rules, cover-granting bubbles/shields/thorns, and single-obstacle line-of-effect ignoring (`phasing blade`, `phasing spells`).
- [ ] Register `SPELL_ZONE_SHAPE_PATTERNS` in `activeAbilityRegistry`, update `MODULE_MAP.md` and `skill_map.test.ts` (`55 → 56`), and add unit tests covering representative zones, walls, and `Aquamancy`/`Astromancy`/`Terramancy`/`Fabrication` spells.

### Step 2: Dispel/Suppress Magic, Illumination & Breath/Drown Clauses (`56 → 57`)
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_dispel_breath.ts` [new]
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/spell_dispel_breath.test.ts` [new]
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/spell_dispel_breath.ts src/compiler/parser/patterns/shared.ts src/compiler/parser/clause_patterns.ts src/compiler/parser/spell_dispel_breath.test.ts src/compiler/skill_map.test.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run check:patterns }; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/parser/spell_dispel_breath.test.ts src/compiler/skill_map.test.ts }`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Inspect remaining dispel/suppress/illumination/breath clauses (`--terms "dispel,suppress,illumination,bright,dim,darkness,breathe,drown,asphyxiat,suffocat"`).
- [ ] Create `spell_dispel_breath.ts` parsing: dispel/suppress magic rules (random magical effect, `cannot explode`, `8 + twice its rank`, valid effect durations, suppression while sustained, unlocking `suppress magic` + its `2` variants), illumination/shadow zone lines (`Photomancy`/`Umbramancy`), and breath/drown/asphyxiate conditions plus DV-check removal sentences (`asphyxiate`, `drowning grasp`, `constraining bubble`, `drowning bubble`).
- [ ] Register `SPELL_DISPEL_BREATH_PATTERNS` in `activeAbilityRegistry`, update `MODULE_MAP.md` and `skill_map.test.ts` (`56 → 57`), and add unit tests including reject checks.

### Step 3: Retaliation, Sustain/Attune Triggers, Failure Chance & Resistances
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_support_sustain.ts`
  - `typescript/src/compiler/parser/patterns/spell_zones_barriers.ts`
  - `typescript/src/compiler/parser/spell_support_sustain.test.ts`
  - `typescript/src/compiler/parser/spell_zones_barriers.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/spell_support_sustain.ts src/compiler/parser/patterns/spell_zones_barriers.ts src/compiler/parser/spell_support_sustain.test.ts src/compiler/parser/spell_zones_barriers.test.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run check:patterns }; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/parser/spell_support_sustain.test.ts src/compiler/parser/spell_zones_barriers.test.ts }`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Extend `spell_support_sustain.ts` (keep `<= 750L`) with recurring sustain/attune triggers (`When you cast or sustain this spell, ...`, `Whenever you cast a non-attunable spell, you can activate this effect as a minor action`, `Whenever you cast or sustain this spell, attacks against you briefly have a N% failure chance`), failure-chance wards (`all attacks against you have a 50% failure chance`, `blur`, `blink`, `mirror image`), and `resistant`/`vulnerable`/`immune` clauses (incl. `However, you are vulnerable to ...` and `Compulsion and Emotion`).
- [ ] Extend `spell_zones_barriers.ts` (keep `<= 750L`) with retaliation clauses (`thorns` + its `2` variants, `retributive winds` range-inheritance sentence, `reactive attack vs. Armor`).
- [ ] Add unit tests covering each added clause family.

### Step 4: Healing, Cleanse, Vital/Cooldowns & `excluded_non_combat` Review
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/parser/patterns/spell_support_sustain.ts`
  - `typescript/src/compiler/parser/spell_support_sustain.test.ts`
  - `typescript/src/compiler/data/combat_relevance_overrides.ts`
  - `typescript/src/scripts/audit_rules.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/parser/patterns/spell_support_sustain.ts src/compiler/parser/spell_support_sustain.test.ts src/compiler/data/combat_relevance_overrides.ts src/scripts/audit_rules.test.ts; if ($LASTEXITCODE -eq 0) { npm.cmd run check:patterns }; if ($LASTEXITCODE -eq 0) { npx.cmd vitest run src/compiler/parser/spell_support_sustain.test.ts src/scripts/audit_rules.test.ts }`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [ ] Add patterns in `spell_support_sustain.ts` for drinking/water restoration (`restorative water`, `cleansing water`), vital-roll bonuses, condition-removal/cleanse/unaffected-by-conditions, and short-rest immunity/cooldown sentences (`immune to ... until it finishes a short rest`, `cannot cast this spell again until you finish a short rest`).
- [ ] Read the exact source definitions of the `5` pure skill-only override candidates (`minor bodymorph`, `artisan's touch`, `blessing of physical prowess`, `gift of knowledge`, `social intuition`) and add `excluded_non_combat` entries in `combat_relevance_overrides.ts` **only** for those with zero combat effect (keep `aqueous form` and `malleable body` in `5f`).
- [ ] Verify any new overrides in `audit_rules.test.ts` (exact reason + owner count) and confirm `0` new `unsupported:UNPARSED_CLAUSE` lowering fallthroughs.

### Step 5: Ratchet Bump, Audit Dump & Full Gate
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/corpus.test.ts`
  - `.agent/planning/rules_compiler_plan.md`
  - `.agent/planning/rules_compiler_spells_rem_reference.md`
  - `.agent/planning/rules_compiler_spells_e.md`
- **Worker Gate:** `Set-Location typescript; npm.cmd run audit:rules -- --stats; if ($LASTEXITCODE -eq 0) { npm.cmd run verify }`
- **Wave / Final Gate:** Full `npm.cmd run verify` (once)
- **Model:** `inherit`

- [ ] Run `npm.cmd run audit:rules -- --stats` and `npm.cmd run audit:rules -- --corpus spell --unparsed --cluster --min-count 2 --limit 400 --out $env:TEMP/rise_5fe_remaining.txt` and record exact remaining count (target `<= 235` failing).
- [ ] Raise `MIN_SPELLS_PARSED` and `MIN_COMPILED` in `corpus.test.ts` to exact verified floors (keep `MAX_ESCAPE_HATCHES = 2`).
- [ ] Update `rules_compiler_plan.md` §0 `5f` row counts, update `rules_compiler_spells_rem_reference.md` status note, flip checkboxes via `npm.cmd run plan:check`, and run full `npm.cmd run verify`.
