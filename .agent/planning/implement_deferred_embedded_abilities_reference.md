# Reference Ledger: Implement Deferred Embedded Abilities

- **Status:** Completed (uncommitted on `02442b176`)
- **Plan Date:** 2026-12-31
- **Baseline `HEAD`:** `Rise` `4905eac6a` (clean working tree; baseline `eol,feats-lock,typecheck,lint` all PASS)
- **Summary:** Exhaustive inventory, domain-module split design, and minimal IR/runtime extensions for all 53 slugs in `DEFERRED_POST_5FB_SLUGS` (`28` `5g-2a` + `13` `5g-2b` + `12` `5g-3`) plus bonus `quarry` from `KNOWN_ENGINE_GAP_REASONS`. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source | Current Code | Status |
| --- | --- | --- | --- |
| `Quarry` / `Quarry+` (+1/+2 accuracy vs marked target) | `typescript/src/classes/archetypes/ranger.ts:218-237` | `embedded_action_lower.ts:111` (`KNOWN_ENGINE_GAP_REASONS`) | Gap → planned to compile via `CombatantRuntimeState.quarry` |
| `removeVitalWounds` heal contract | `typescript/src/combat/combat_types.ts:741`, `action_ai.ts:1259` | Missing on `CompiledActionIR` (`kind: 'heal'`) and `action_ir_translator.ts:462` | Gap → planned 1-line IR/translator wiring |
| Hybrid magical + STR power (`smite`, `elemental_infusion`) | Live archetype LaTeX extracted from `ARCHETYPE_REGISTRY` | `action_economy.ts:881`, `combat_turn.ts:110`, & `action_ai.ts:224` only support `useHigherPower` (max) | Gap → planned `hybridPowerStrengthFactor?: 0.5 \| 1` |
| `parseActiveAbility` compatibility across 53 deferred slugs | Scratch probe `probe_parse.ts` against `HEAD` | `0/53` parse/lower as-is (`53/53` `PARSE_FAIL`) | Confirmed — justifies targeted override builders + honest classification |

---

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/compiler/lower/embedded_action_lower.ts` | 756 | Contains `PENDING_CHOICE_REASONS`, `NON_COMBAT_REASONS`, `KNOWN_ENGINE_GAP_REASONS`, `EMBEDDED_COMPILED_OVERRIDES` (17 entries), and 4 deferred slug sets (`28 + 13 + 12 = 53`). |
| `typescript/src/compiler/lower/embedded_action_lower.test.ts` | 1,001 | Asserts exact deferred set sizes (`28`, `13`, `12`, `53`) at lines 303–306 and placeholder responses for `miracle` / `twinspell` at lines 312–340. |
| `typescript/src/compiler/lower/archetype_passive_lower.ts` | 411 | Imports `STAGE_5G2A_DEFERRED_SLUGS` (line 17) and checks `!STAGE_5G2A_DEFERRED_SLUGS.has(slug)` (line 329). |
| `typescript/src/compiler/lower/archetype_passive_lower.test.ts` | 658 | Asserts `miracle` & `exchange_soul_fragment` are `embedded_action_ref` (lines 445–458) and all 10 `form_of_*` are `embedded_action_ref` (lines 561–578). |
| `typescript/src/compiler/lower/ir.ts` | 502 | `CompiledActionIR` union (`attack`, `self_buff`, `heal`, `zone`); lacks `hybridPowerStrengthFactor`, `setsQuarry`, `removeVitalWounds`. |
| `typescript/src/combat/action_ir_translator.ts` | 711 | Already supports `useHigherPower`, `naturalWeaponOverlay`, `defenseModifiers`, `variantChoices`, `conditionalMultiplier`, `powerPerDie`, `durationType`. |
| `typescript/src/combat/combat_types.ts` | 829 | `CombatantSnapshot` has `dexterity` (line 104), `mundanePower`, `magicalPower`, but no `strength`; `HealActionSpec` already has `removeVitalWounds?: number` (line 741). |
| `typescript/src/combat/action_economy.ts` | 1,044 | `rawPower` computed at line 881; reactive accuracy modifiers at line 547. |
| `typescript/src/combat/combat_turn.ts` | 2,478 | `getRelevantPower` at line 110; inline `self_buff` execution at lines 720–825 (no `executeSelfBuff` helper exists). |
| `typescript/src/combat/action_ai.ts` | 1,317 | `getRelevantPower` at line 224; `removeVitalWounds` scored at line 1259. |
| `.agent/skills/rules-compiler/MODULE_MAP.md` | 80 | Row for `lower/embedded_action_lower.ts` at line 65; enforced 1:1 by `skill_map.test.ts`. |

### Exhaustive 53-Slug Inventory & Symmetric Set Check

- Script verification against live `ARCHETYPE_REGISTRY` + `FEATS_DATA`: `TOTAL_FOUND=53`, `UNIQUE_SLUGS=53`, `MISSING=[]`, `DUPLICATE_SLUGS=0`.
- Exact bucket partition of the 53 deferred slugs (+ 1 bonus `quarry` from `KNOWN_ENGINE_GAP_REASONS`):
  - **Compiled (`23` deferred + `1` `quarry` = `24`):**
    - Strikes (`5`): `elemental_infusion`, `smite`, `shifting_claw`, `sharpening_slash`, `violent_hand`
    - Heals & recovery (`5`): `divine_aid`, `lay_on_hands`, `vital_restoration`, `exchange_soul_fragment`, `exchange_vitality`
    - Area / single-target attacks (`8`): `denounce_the_heathens`, `scouring_light`, `draconic_breath`, `dragon_breath`, `sudden_entropy`, `essence_spike`, `mindbreak`, `animate_plants`
    - Shifter combat forms (`5`): `form_of_the_bear`, `form_of_the_bull`, `form_of_the_constrictor`, `form_of_the_hound`, `form_of_the_wolf`
    - Bonus from `KNOWN_ENGINE_GAP_REASONS` (`1`): `quarry`
  - **`NON_COMBAT_CLAUSE` (`16`):** `miracle`, `revivify`, `elemental_control`, `form_of_the_fish`, `form_of_the_hawk`, `form_of_the_monkey`, `form_of_the_rat`, `myriad_form`, `photosynthesis`, `plantspeaker`, `detect_anathema`, `ingest_object`, `fey_charm`, `luring_song`, `siren_song`, `charming_gaze`
  - **`PENDING_CHOICE` (`2`):** `shift_body`, `creature_of_the_night`
  - **`UNPARSED_CLAUSE` (`12`):** `form_of_the_viper`, `pass_judgment`, `ancestral_battlecry`, `share_boon`, `celestial_benevolence`, `fateseal`, `imbue_projectile`, `spellstrike`, `countermagic`, `twinspell`, `consume_wealth`, `dominating_gaze`
- Sum check: `23 + 16 + 2 + 12 = 53`.

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Purity & acyclic imports in 4 new `lower/embedded_*.ts` modules | `ESLint` + unit test (`embedded_action_lower.test.ts`) | Already enforced repo-wide for `src/compiler/`. |
| `MODULE_MAP.md` 1:1 parity for new modules | `Script / verify` (`skill_map.test.ts`) | Existing automated parity gate. |
| Zero leftover deferred slug sets | Negative `rg` gate in Step 4 | Prevents dead exports/fallback branches from lingering. |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Parity Gate |
| --- | --- | --- | --- |
| `DEFERRED_POST_5FB_SLUGS` catch-all returning generic `"Deferred until Stage 5f-b completes"` | Explicit per-slug entries across `embedded_{action_classifications,strike_overrides,support_overrides,form_overrides}.ts` | 23 deferred slugs now compile to typed `CompiledActionIR`; 30 return specific `NON_COMBAT_CLAUSE`/`PENDING_CHOICE`/`UNPARSED_CLAUSE` reasons; `quarry` compiles to `self_buff`. | `embedded_overrides.test.ts` covers all 54 slugs. |
| Monolithic `embedded_action_lower.ts` (756 lines) | 4 domain modules + ~110-line router | Identical routing order and outputs for existing 5g-1 & Part 2 abilities. | Step 2 runs `embedded_action_lower.test.ts` before adding any new entries. |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `routeEmbeddedAbility` (`embedded_action_lower.ts:660`): Checks `PENDING_CHOICE_REASONS` → `NON_COMBAT_REASONS` → `KNOWN_ENGINE_GAP_REASONS` → `EMBEDDED_COMPILED_OVERRIDES` → deferred set (removed in Step 4) → `parseActiveAbility` + `lowerActiveAbility`.
- `archetype_passive_lower.ts:329`: Guards against unexpected embedded archetype abilities; must retain recognition for all 28 `5g-2a` slugs after `STAGE_5G2A_DEFERRED_SLUGS` is deleted.
- `action_economy.ts:881`, `combat_turn.ts:110`, & `action_ai.ts:224`: All three independently compute attack power; `hybridPowerStrengthFactor` must be added to **all three** so execution and AI scoring stay aligned.
- `combat_turn.ts:720`: Handles `self_buff` inline (there is no `executeSelfBuff` function in `src/combat/`).
- `ranger.ts:231-235`: `Quarry+` unlocks at `rank: 6` (not rank 5).
- `ability_adapter.ts:322`: Only `CombatantSnapshot` builder (`buildCombatantSnapshot`); `Creature.strength` getter exists at `typescript/src/character_sheet/creature.ts:1324`.
- `archetype_passive_lower.test.ts:452-458` & `:561-578`: Hardcode `embedded_action_ref` assertions for `exchange_soul_fragment` and all 10 `form_of_*` slugs; must be updated in Step 4.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **Generic module naming:** Avoided `embedded_deferred_overrides.ts` in favor of domain-aligned modules (`embedded_action_classifications.ts`, `embedded_strike_overrides.ts`, `embedded_support_overrides.ts`, `embedded_form_overrides.ts`).
- **Pre-existing runtime field mismatch:** Always check `combat_types.ts` before proposing new runtime fields — `HealActionSpec.removeVitalWounds` already exists and only needed IR/translator wiring.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  - Include **3** small, high-value mechanics (`hybridPowerStrengthFactor`, `removeVitalWounds` IR wiring, `quarry` mark state) while honestly deferring `fateseal`, `countermagic`, `celestial_benevolence`, and meta-spell delegation.
  - Retire `DEFERRED_POST_5FB_SLUGS` sets completely (zero external callers outside `compiler/lower/`).
- **Multi-Part LOC Headroom:**
  - `embedded_action_lower.ts`: `756` → `~110` lines (massive headroom).
  - `embedded_action_classifications.ts`: `~160` lines [new].
  - `embedded_strike_overrides.ts`: `~360` lines [new].
  - `embedded_support_overrides.ts`: `~240` lines [new].
  - `embedded_form_overrides.ts`: `~110` lines [new].
  - `embedded_action_lower.test.ts`: `1,001` → `~960` lines (new tests live in `embedded_overrides.test.ts`).
