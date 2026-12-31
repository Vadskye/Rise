# Implement Deferred Embedded Abilities (`embedded_action_lower.ts`)

Companion reference ledger: [implement_deferred_embedded_abilities_reference.md](implement_deferred_embedded_abilities_reference.md)

---

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `4905eac6a` (clean working tree; 0 dirty/untracked files).
- **Verified baseline gates (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → `eol` PASS (587 LF), `feats-lock` PASS (89 feats, 428 features, 32 embedded abilities), `typecheck` PASS (0 errors), `lint` PASS (0 errors, 0 warnings).
- **Corpus baseline:** All **53** slugs in `DEFERRED_POST_5FB_SLUGS` (`28` `5g-2a` + `13` `5g-2b` + `12` `5g-3`) are unique, present in live corpora, and currently `0/53` parse through `parseActiveAbility` as-is.
- **Worker context rules:**
  - Do **not** attach `implement_deferred_embedded_abilities_reference.md` to execution worker prompts by default.
  - Inline exact signatures, line ranges, and checklists in every worker brief; tell workers not to re-read this full plan or `MODULE_MAP.md` unless locating/adding a module.
  - Prefix every `vitest`/`prettier`/`tsx` Worker Gate with `Set-Location typescript;` and run `npx.cmd prettier --write <touched-files>` before targeted tests.
  - Use `npm.cmd run plan:check -- <plan-file> [match-substring...]` to flip checkboxes deterministically.
  - Stop and flag if `HEAD`, a `§2` contract, or a baseline gate diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement implement_deferred_embedded_abilities.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent` / `parallel`:** Coordinator dispatches each step via `invoke_subagent` with `TypeName: "plan-worker"`, passing only its checklist, listed `§2` contract section(s), relevant line ranges, and Worker Gate. Wait for the wave, run the Wave Gate, then start the next wave.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 (IR + runtime mechanics) | `inline` | — | — | `inherit` | targeted vitest + `typecheck` |
| 2 | Step 2 (Split domain modules + classifications) | `inline` | Wave 1 | — | `inherit` | targeted vitest + `skill_map.test.ts` |
| 3 | Step 3 (New overrides: strikes/support/forms/quarry) | `subagent` | Wave 2 | — | `Gemini Helium (Medium)` | targeted vitest |
| 4 | Step 4 (Retire deferred sets + router/caller/test cutover) | `inline` | Wave 3 | — | `inherit` | targeted + negative `rg` + full `verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal & Acceptance Criteria
1. All **53** deferred embedded ability slugs (`STAGE_5G2A_DEFERRED_SLUGS` 28, `STAGE_5G2B_DEFERRED_SLUGS` 13, `STAGE_5G3_DEFERRED_SLUGS` 12) plus bonus `quarry` (from `KNOWN_ENGINE_GAP_REASONS`) are explicitly routed — **0** fall through to a deferred placeholder branch:
   - **24 compiled** (`23` from deferred + `1` bonus `quarry`): `5` strikes, `5` heals/recovery, `8` area/single-target attacks, `5` Shifter combat forms, `1` `quarry` mark.
   - **16 `NON_COMBAT_CLAUSE`**: narrative, social, exploration, and out-of-combat utility abilities.
   - **2 `PENDING_CHOICE`**: `shift_body`, `creature_of_the_night`.
   - **12 `UNPARSED_CLAUSE`**: meta-spell delegation, multi-entity mimics, persistent cross-creature links, and variable-item mechanics.
2. Three small, high-value combat mechanics are added end-to-end (IR → translator → runtime/AI):
   - **Hybrid power** (`hybridPowerStrengthFactor?: 0.5 | 1`) for `smite` and `elemental_infusion`.
   - **Vital wound removal** (`removeVitalWounds?: number`) wired from `CompiledActionIR` (`kind: 'heal'`) to existing `HealActionSpec.removeVitalWounds`.
   - **Quarry target-tracking state** (`setsQuarry?: 1 | 2` on `self_buff` → `CombatantRuntimeState.quarry`).
3. `embedded_action_lower.ts` (currently 756 lines) is decomposed by **domain** into 4 cohesive pure modules + a ~110-line router, with `MODULE_MAP.md` updated in lockstep (`skill_map.test.ts` PASS).
4. `DEFERRED_POST_5FB_SLUGS`, `STAGE_5G2A_DEFERRED_SLUGS`, `STAGE_5G2B_DEFERRED_SLUGS`, and `STAGE_5G3_DEFERRED_SLUGS` are completely retired (negative `rg` gate = 0 matches).

### Non-Goals
- Do **not** implement `fateseal` min-roll floor, `countermagic` ability negation, `celestial_benevolence` damage redirection, or meta-spell delegation (`share_boon`, `imbue_projectile`, `spellstrike`, `twinspell`).
- Do **not** rewrite `parseActiveAbility` or add new DSL templates for these 53 irregular prose blocks.
- Do **not** touch `creature.ts` or `sheet_worker.ts`.

### Why This Design
- **Domain split over generic file name:** Grouping pure override builders into `embedded_strike_overrides.ts`, `embedded_support_overrides.ts`, and `embedded_form_overrides.ts` plus `embedded_action_classifications.ts` keeps every file under ~350 lines and avoids a dumping-ground module.
- **Minimal runtime additions:** `HealActionSpec.removeVitalWounds` already exists in `src/combat/`; `CombatantSnapshot.strength` and `CombatantRuntimeState.quarry` are optional so zero existing test fixtures break.
- **Honest classification:** Narrative/utility/meta-spell abilities are recorded with exact reason codes instead of lossy fake attacks.

---

## §2 Concrete Contracts

### §2.1 `typescript/src/compiler/lower/ir.ts`
Add three optional fields (no breaking changes to existing IR union arms):
- On `CompiledActionIR` (`kind: 'attack'`):
  ```ts
  /** Hybrid magical + Strength power (e.g. Smite, Elemental Infusion rank 2+). */
  readonly hybridPowerStrengthFactor?: 0.5 | 1;
  ```
- On `CompiledActionIR` (`kind: 'self_buff'`):
  ```ts
  /** Sets the actor's active Quarry mark accuracy bonus (+1 base, +2 Quarry+). */
  readonly setsQuarry?: 1 | 2;
  ```
- On `CompiledActionIR` (`kind: 'heal'`):
  ```ts
  /** Number of vital wounds removed by this heal action (Vital Restoration). */
  readonly removeVitalWounds?: number;
  ```

### §2.2 `typescript/src/combat/combat_types.ts`
- On `CombatantSnapshot` (next to `dexterity`):
  ```ts
  readonly strength?: number;
  ```
- On `CombatantRuntimeState` (next to `investedTargetIds`):
  ```ts
  /** Active Quarry mark target ID and accuracy bonus (+1 base, +2 with Quarry+). */
  quarry?: { readonly targetId: string; readonly accuracyBonus: 1 | 2 };
  ```
- On `AttackActionSpec` (next to `useHigherPower`):
  ```ts
  hybridPowerStrengthFactor?: 0.5 | 1;
  ```
- On `SelfBuffActionSpec` (next to `speedBonus`):
  ```ts
  setsQuarry?: 1 | 2;
  ```
*(Note: `HealActionSpec.removeVitalWounds?: number` already exists at line 741.)*

### §2.3 Runtime Forwarding & Resolution
- **`action_ir_translator.ts`:**
  - `heal`: forward `...(ir.removeVitalWounds !== undefined ? { removeVitalWounds: ir.removeVitalWounds } : {})`.
  - `self_buff`: forward `...(ir.setsQuarry !== undefined ? { setsQuarry: ir.setsQuarry } : {})`.
  - `attack`: forward `...(ir.hybridPowerStrengthFactor !== undefined ? { hybridPowerStrengthFactor: ir.hybridPowerStrengthFactor } : {})`.
- **`ability_adapter.ts`:** Populate `strength: creature.strength` (verified getter at `typescript/src/character_sheet/creature.ts:1324`) in `buildCombatantSnapshot` (`ability_adapter.ts:322`).
- **`action_economy.ts`, `combat_turn.ts` & `action_ai.ts`:**
  - Hybrid power helper (`action_economy.ts:881`, `combat_turn.ts:110`, `action_ai.ts:224`):
    ```ts
    if (action.hybridPowerStrengthFactor !== undefined) {
      return snapshot.magicalPower + Math.floor((snapshot.strength ?? 0) * action.hybridPowerStrengthFactor);
    }
    ```
    Evaluated **before** `useHigherPower` / `isMagical`.
  - Quarry accuracy bonus (`action_economy.ts:547` area in `getAttackerReactiveModifiers`): if `attacker.quarry?.targetId === targetId`, push `{ sourceKey: 'quarry_mark', sourceKind: 'buff', value: attacker.quarry.accuracyBonus }`.
  - Quarry application (`combat_turn.ts:720` inline `self_buff` branch): when `action.setsQuarry` is set, select the first living enemy target ID (or explicit target passed to the handler if present) and set `attackerState.quarry = { targetId, accuracyBonus: action.setsQuarry }`.

### §2.4 Domain-Named Embedded Module Exports
All four new modules are **pure Layer 3** (`src/compiler/lower/` — zero `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O imports):
- `embedded_action_classifications.ts`: exports `PENDING_CHOICE_REASONS`, `NON_COMBAT_REASONS`, `NON_COMBAT_SPATIAL_EXCLUSIONS`, `KNOWN_ENGINE_GAP_REASONS`, `KNOWN_ENGINE_GAP_SPATIAL_EXCLUSIONS`.
- `embedded_strike_overrides.ts`: exports `EmbeddedOverrideBuilder` type and `EMBEDDED_STRIKE_OVERRIDES: Readonly<Record<string, EmbeddedOverrideBuilder>>`.
- `embedded_support_overrides.ts`: exports `EMBEDDED_SUPPORT_OVERRIDES: Readonly<Record<string, EmbeddedOverrideBuilder>>`.
- `embedded_form_overrides.ts`: exports `EMBEDDED_FORM_OVERRIDES: Readonly<Record<string, EmbeddedOverrideBuilder>>`.
- `embedded_action_lower.ts`: merges the three override maps into `EMBEDDED_COMPILED_OVERRIDES` and routes cleanly with zero deferred sets.

---

## §3 Ordered Steps

### Step 1: Add Hybrid Power, Vital Wound Forwarding, and Quarry State
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/src/compiler/lower/ir.ts`
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/action_ir_translator.ts`
  - `typescript/src/combat/ability_adapter.ts`
  - `typescript/src/combat/action_economy.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/combat/action_ai.ts`
  - `typescript/src/combat/action_ir_translator.test.ts`
- **Checklist:**
  - [x] Add `hybridPowerStrengthFactor?: 0.5 | 1`, `setsQuarry?: 1 | 2`, and `removeVitalWounds?: number` to `CompiledActionIR` in `ir.ts` (`§2.1`).
  - [x] Add `strength?: number` to `CombatantSnapshot`, `quarry` to `CombatantRuntimeState`, `hybridPowerStrengthFactor?: 0.5 | 1` to `AttackActionSpec`, and `setsQuarry?: 1 | 2` to `SelfBuffActionSpec` in `combat_types.ts` (`§2.2`).
  - [x] Forward all 3 fields in `action_ir_translator.ts` (lines ~375, ~467, ~567) with 1-line invariant comment noting `removeVitalWounds` targets existing `HealActionSpec` field.
  - [x] Populate `strength: creature.strength` on `CombatantSnapshot` in `buildCombatantSnapshot` (`ability_adapter.ts:322`).
  - [x] Update power resolution at all 3 sites — `action_economy.ts:881`, `combat_turn.ts:110` (`getRelevantPower`), and `action_ai.ts:224` (`getRelevantPower`) — for `hybridPowerStrengthFactor` (add inline invariant comment: falls back to `0` Strength when snapshot omits `strength`).
  - [x] Apply `quarry` mark in the inline `self_buff` branch at `combat_turn.ts:720` (selecting the first living enemy target ID when no explicit target is passed) and apply `+1`/`+2` accuracy bonus vs `attacker.quarry.targetId` in `action_economy.ts:547` (`getAttackerReactiveModifiers`).
  - [x] Add unit tests in `action_ir_translator.test.ts` covering forwarding of all 3 fields plus hybrid power calculation and quarry accuracy matching / non-matching targets.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/ir.ts src/combat/combat_types.ts src/combat/action_ir_translator.ts src/combat/ability_adapter.ts src/combat/action_economy.ts src/combat/combat_turn.ts src/combat/action_ai.ts src/combat/action_ir_translator.test.ts; npx.cmd vitest run src/combat/action_ir_translator.test.ts src/combat/action_economy.test.ts src/combat/combat_turn.test.ts; npm.cmd run typecheck`
- **Wave / Final Gate:** None (inline).
- **Model:** `inherit`

### Step 2: Split `embedded_action_lower.ts` into Domain Modules (Move-Only)
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/compiler/lower/embedded_action_classifications.ts` [new]
  - `typescript/src/compiler/lower/embedded_strike_overrides.ts` [new]
  - `typescript/src/compiler/lower/embedded_support_overrides.ts` [new]
  - `typescript/src/compiler/lower/embedded_form_overrides.ts` [new]
  - `typescript/src/compiler/lower/embedded_action_lower.ts`
  - `.agent/skills/rules-compiler/MODULE_MAP.md`
- **Checklist:**
  - [x] Move `PENDING_CHOICE_REASONS`, `NON_COMBAT_REASONS`, `NON_COMBAT_SPATIAL_EXCLUSIONS`, `KNOWN_ENGINE_GAP_REASONS`, `KNOWN_ENGINE_GAP_SPATIAL_EXCLUSIONS` verbatim into `embedded_action_classifications.ts`.
  - [x] Move existing 15 strike overrides (`banestrike`, `perfect_blow`, `invested_blow`, `feral_frenzy`, `sneak_attack`, `no_escape`, `ambush`, `savage_rush`, `death_from_above`, `shred_magic`, `shield_slam`, `deliver_the_duel`, `cyclone`, `trample`, `call_to_heaven`) + `SNEAK_ATTACK_DICE_BY_RANK` and `EmbeddedOverrideBuilder` type into `embedded_strike_overrides.ts`.
  - [x] Move existing 2 support overrides (`assassination`, `aim`) into `embedded_support_overrides.ts`.
  - [x] Create `embedded_form_overrides.ts` with empty `EMBEDDED_FORM_OVERRIDES` map (populated in Step 3).
  - [x] Update `embedded_action_lower.ts` to import and merge the 3 override maps and classification tables (keep `DEFERRED_POST_5FB_SLUGS` sets untouched in this step so behavior is strictly unchanged).
  - [x] Add the 4 new `lower/embedded_*.ts` rows to `.agent/skills/rules-compiler/MODULE_MAP.md` (immediately after `lower/embedded_action_lower.ts` at line 65).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/embedded_action_classifications.ts src/compiler/lower/embedded_strike_overrides.ts src/compiler/lower/embedded_support_overrides.ts src/compiler/lower/embedded_form_overrides.ts src/compiler/lower/embedded_action_lower.ts; npx.cmd vitest run src/compiler/lower/embedded_action_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** None (inline).
- **Model:** `inherit`

### Step 3: Populate Classifications & Overrides for All 53 Deferred Slugs + `quarry`
- **Contracts:** `§2.1, §2.4`
- **Files:**
  - `typescript/src/compiler/lower/embedded_action_classifications.ts`
  - `typescript/src/compiler/lower/embedded_strike_overrides.ts`
  - `typescript/src/compiler/lower/embedded_support_overrides.ts`
  - `typescript/src/compiler/lower/embedded_form_overrides.ts`
  - `typescript/src/compiler/lower/embedded_overrides.test.ts` [new]
- **Checklist:**
  - [x] **`embedded_action_classifications.ts`:**
    - Add **2** `PENDING_CHOICE_REASONS`: `shift_body`, `creature_of_the_night`.
    - Add **16** `NON_COMBAT_REASONS`: `miracle`, `revivify`, `elemental_control`, `form_of_the_fish`, `form_of_the_hawk`, `form_of_the_monkey`, `form_of_the_rat`, `myriad_form`, `photosynthesis`, `plantspeaker`, `detect_anathema`, `ingest_object`, `fey_charm`, `luring_song`, `siren_song`, `charming_gaze` (add `narrative_social` in `NON_COMBAT_SPATIAL_EXCLUSIONS` for `miracle`, `fey_charm`, `luring_song`, `siren_song`, `charming_gaze`).
    - Add **12** `KNOWN_ENGINE_GAP_REASONS`: `form_of_the_viper`, `pass_judgment`, `ancestral_battlecry`, `share_boon`, `celestial_benevolence`, `fateseal`, `imbue_projectile`, `spellstrike`, `countermagic`, `twinspell`, `consume_wealth`, `dominating_gaze`.
    - Remove `quarry` from `KNOWN_ENGINE_GAP_REASONS` (now compiled in `embedded_support_overrides.ts`).
  - [x] **`embedded_strike_overrides.ts` (+5 strikes):**
    - `elemental_infusion`: `attack`, `isStrike: true`, `isMagical: true`, `variantChoices` (Air/Earth/Fire/Water tags), `hybridPowerStrengthFactor: 0.5` at rank `>= 2`, rank 3–7 weapon mult / extra damage / `powerPerDie`.
    - `smite`: `attack`, `isStrike: true`, `isMagical: true`, `hybridPowerStrengthFactor: rank >= 2 ? 1 : 0.5`, rank 3–7 weapon mult / extra damage / `powerPerDie`.
    - `shifting_claw`: `attack`, `isStrike: true`, `isMagical: true`, rank 3–7 weapon mult (`2/3/2`) + extra damage (`0.5/1.0` powerFactor).
    - `sharpening_slash`: `attack`, `isStrike: true`, `isMagical: false`, rank 3–7 weapon mult / extra damage / `powerPerDie`, `postSelfEffects: ['honed']` (add invariant comment: approximates non-crit condition).
    - `violent_hand`: `attack`, `isStrike: true`, `isMelee: true`, `isMagical: true`, level 6–18 weapon mult (`2/3/3/5/8`) + level 12+ `powerFactor: 0.5`.
  - [x] **`embedded_support_overrides.ts` (+14: 5 heals/recovery + 8 attacks + `quarry`):**
    - `divine_aid`: `heal`, `isMagical: true`, `staminaCost: 1`, `targetScope: 'ally'`, rank 1–7 dice + power / `powerPerDie` scaling, `effects: ['braced']`.
    - `lay_on_hands`: `heal`, `isMagical: true`, `staminaCost: 1`, `targetScope: 'ally'`, rank 1–7 dice + power scaling, `removeConditions: 1`.
    - `vital_restoration`: `heal`, `isMagical: true`, `staminaCost: rank >= 5 ? 1 : 3`, `targetScope: 'ally'`, `removeVitalWounds: rank >= 7 ? 2 : 1`.
    - `exchange_soul_fragment`: `heal`, `isMagical: true`, `staminaCost: 1`, `targetScope: 'self'`, rank 3–7 dice + power scaling, `removeConditions: 1`, `repeatNextTurn` hook.
    - `exchange_vitality`: `self_buff`, `isMagical: true`, `targetScope: 'self'`, `effects: ['empowered', 'fortified']` (fixed), `repeatNextTurn` hook.
    - `denounce_the_heathens`: `attack` vs `mental`, `areaShape: 'radius'`, `areaSize: 'M'`, `onHit` `dazed` (`duration: rank >= 7 ? 'condition' : 'brief'`).
    - `scouring_light`: `attack` vs `reflex`, `durationType: 'sustain_standard'`, `areaShape: 'line'`, `areaSize: 'M'`, `halfOnMiss: true`, level 6–21 dice + power scaling.
    - `draconic_breath` & `dragon_breath`: shared helper `buildBreathWeaponOverride` (`attack` vs `reflex`, `areaShape: 'line'`, `halfOnMiss: true`, `cooldown: 2`, rank 1–8 dice + power scaling).
    - `sudden_entropy`: `attack` vs `fortitude`, `isMagical: true`, level 1–18 dice + power scaling.
    - `essence_spike`: `attack` vs `armor_defense`, `isMagical: true`, `useHigherPower: true`, rank 1–7 dice + power scaling.
    - `mindbreak`: `attack` vs `mental`, `isMagical: true`, `cooldown: 2`, level 6–21 dice + power scaling, `onInjury` `apply_effect` (`level >= 21 ? 'confused' : 'dazed'`).
    - `animate_plants`: `attack` vs `reflex`, `isMagical: true`, `onHit` `slowed` + `dot` hook scaled by rank 3–7 (`1d8`→`2d10`).
    - `quarry`: `self_buff`, `usageTime: 'minor'`, `durationType: 'sustain_minor'`, `targetScope: 'ally'`, `setsQuarry: rank >= 6 ? 2 : 1` (matches `Quarry+` at `ranger.ts:235`).
  - [x] **`embedded_form_overrides.ts` (+5 Shifter combat forms):**
    - `form_of_the_bear`: `self_buff`, `defenseModifiers: [{ defense: 'fortitude', value: rank >= 4 ? 2 : 1, sourceKind: 'enhancement' }]`, bite `naturalWeaponOverlay`.
    - `form_of_the_bull`: `self_buff`, gore `naturalWeaponOverlay`, `spatialExclusions: ['movement_path']`.
    - `form_of_the_constrictor`: `self_buff`, `defenseModifiers: [{ defense: 'brawn', value: rank >= 4 ? 2 : 1, sourceKind: 'enhancement' }]`, bite `naturalWeaponOverlay`.
    - `form_of_the_hound`: `self_buff`, `speedBonus: 10`, bite `naturalWeaponOverlay` (`tags: ['Heavy']`).
    - `form_of_the_wolf`: `self_buff`, bite `naturalWeaponOverlay`, `spatialExclusions: ['adjacency_flanking']`.
  - [x] Write `embedded_overrides.test.ts` verifying every single one of the 53 slugs + `quarry` returns the exact expected status, `reasonCode`, `kind`, and rank/level scaling (plus negative check that `quarry` is no longer in `KNOWN_ENGINE_GAP_REASONS`).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/embedded_action_classifications.ts src/compiler/lower/embedded_strike_overrides.ts src/compiler/lower/embedded_support_overrides.ts src/compiler/lower/embedded_form_overrides.ts src/compiler/lower/embedded_overrides.test.ts; npx.cmd vitest run src/compiler/lower/embedded_overrides.test.ts`
- **Wave / Final Gate:** None (single sequential subagent).
- **Model:** `Gemini Helium (Medium)`

### Step 4: Retire Deferred Slug Sets, Update Callers & Tests, Final Gate
- **Contracts:** `§1, §2.4`
- **Files:**
  - `typescript/src/compiler/lower/embedded_action_lower.ts`
  - `typescript/src/compiler/lower/archetype_passive_lower.ts`
  - `typescript/src/compiler/lower/embedded_action_lower.test.ts`
  - `typescript/src/compiler/lower/archetype_passive_lower.test.ts`
- **Checklist:**
  - [x] Remove `STAGE_5G2A_DEFERRED_SLUGS`, `STAGE_5G2B_DEFERRED_SLUGS`, `STAGE_5G3_DEFERRED_SLUGS`, `DEFERRED_POST_5FB_SLUGS`, and the `if (DEFERRED_POST_5FB_SLUGS.has(slug))` branch from `embedded_action_lower.ts`.
  - [x] In `archetype_passive_lower.ts` (line 17 & line 329): replace `STAGE_5G2A_DEFERRED_SLUGS` import with a local `STAGE_5G2A_EMBEDDED_ABILITIES` allowlist containing the exact 28 `5g-2a` slugs.
  - [x] In `embedded_action_lower.test.ts`: remove the `STAGE_5G2A_DEFERRED_SLUGS` / `DEFERRED_POST_5FB_SLUGS` imports and replace the deferred-set test (lines 302–341) with an assertion that `miracle` is `NON_COMBAT_CLAUSE` and `twinspell` is `UNPARSED_CLAUSE` without deferred placeholders.
  - [x] In `archetype_passive_lower.test.ts`:
    - Line 452–458: assert `exchange_soul_fragment` compiles into `bundle.actions` (no longer an `embedded_action_ref`).
    - Line 561–578: assert `form_of_the_bear`, `form_of_the_bull`, `form_of_the_constrictor`, `form_of_the_hound`, `form_of_the_wolf` compile into `bundle.actions` and the remaining 5 (`fish`, `hawk`, `monkey`, `rat`, `viper`) stay in `embedded_action_ref`.
  - [x] Run negative `rg` gate confirming 0 matches for `DEFERRED_POST_5FB_SLUGS|STAGE_5G2A_DEFERRED_SLUGS|STAGE_5G2B_DEFERRED_SLUGS|STAGE_5G3_DEFERRED_SLUGS` in `typescript/src/`.
  - [x] Update `implement_deferred_embedded_abilities_reference.md` `Status:` to `Completed (<commit>)` and run `plan:check`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/embedded_action_lower.ts src/compiler/lower/archetype_passive_lower.ts src/compiler/lower/embedded_action_lower.test.ts src/compiler/lower/archetype_passive_lower.test.ts; npm.cmd run verify`
- **Wave / Final Gate:** Full `npm.cmd run verify` + negative `rg` gate (0 matches in `typescript/src/`).
- **Model:** `inherit`

---

## §4 Retrospective

### What Went Well
- **Clean 4-wave split and worker scoping:** Step 1 (inline IR/runtime), Step 2 (inline move-only split), Step 3 (`plan-worker` subagent), and Step 4 (inline cutover) stayed cleanly separated. The Step 3 worker classified/implemented all 54 slugs (`53` deferred + `quarry`) and wrote `embedded_overrides.test.ts` in one pass from a self-contained brief without re-reading the full plan or reference ledger.
- **Domain-module decomposition:** Splitting `embedded_action_lower.ts` into `embedded_action_classifications.ts`, `embedded_strike_overrides.ts`, `embedded_support_overrides.ts`, and `embedded_form_overrides.ts` produced focused, pure Layer 3 modules verified by `skill_map.test.ts` and ESLint purity rules.
- **Complete retirement of deferred sets:** The negative `rg` gate confirmed **0** remaining references to `DEFERRED_POST_5FB_SLUGS`, `STAGE_5G2A_DEFERRED_SLUGS`, `STAGE_5G2B_DEFERRED_SLUGS`, or `STAGE_5G3_DEFERRED_SLUGS` in `typescript/src/`.
- **Clean static verification:** `npm.cmd run verify` passed `eol` (594 LF), `armor-lock`, `feats-lock`, `materials-lock`, `typecheck` (0 errors), `lint` (0 errors, 0 warnings), `prettier-check`, `validate:stamina`, `validate:monsters`, and `lint:latex` on the first run.

### What Went Poorly / Friction Points
- **Baseline `HEAD` drift & stale `weapons-lock`:** The plan recorded baseline `HEAD` as `4905eac6a` with a clean verify baseline, but actual `HEAD` was `02442b176` (`fire/lightning arrows are alchemical`), which left `weapons-lock` and `src/scripts/extract_weapons.test.ts` failing (`lock 731d096cd1a0 != current 250fe44130f9`).
- **Small contract/type mismatches caught during execution:**
  - `ModifierEntry['sourceKind']` has no `'buff'` member (used `'ability'` for `quarry_mark`).
  - `getAttackerReactiveModifiers` was unexported in `action_economy.ts`, requiring an export for direct unit testing.
  - `AreaSizeCode` uses `'med'` (not `'M'`), and `ActionVariantChoiceIR.addTag` only permits `'keen' | 'impact' | 'subdual' | 'sweeping'` (so `elemental_infusion` omitted `addTag`).
  - `skill_map.test.ts` had a hardcoded `toHaveLength(63)` check (updated to `67`) omitted from Step 2's checklist.
  - `archetype_passive_lower.test.ts` asserted `Dragon:1:Dragon Breath` was an `embedded_action_ref` (`unsupported_engine_gap`), which Step 4's checklist missed updating.
- **Duplicated power helper & thin hybrid-power test coverage:** `getRelevantPower` is duplicated and unexported across `action_economy.ts`, `combat_turn.ts`, and `action_ai.ts`. Step 1 tests verified IR forwarding and `quarry_mark` accuracy matching, but did not directly assert the hybrid formula (`magicalPower + floor(strength * factor)`) across those three call sites.
- **Repeated `read_file` slices on large files:** Reading `combat_types.ts` across 4 slices triggered a budget-guard warning; a single `rg -n` lookup before targeted slicing would have saved turns.

### Opportunities for Future Work

#### Rise Combat Simulation
- **Consolidate `getRelevantPower`:** Extract one shared, exported helper in `src/combat/` used by `action_economy.ts`, `combat_turn.ts`, and `action_ai.ts`, and add direct tests for `hybridPowerStrengthFactor` (`0.5`, `1`, and omitted `strength` fallback).
- **End-to-end Quarry test:** Add a `combat_turn` integration test verifying `setsQuarry: 1 | 2` sets `attackerState.quarry` on an enemy target, applies the accuracy bonus on subsequent attacks, and ignores non-marked targets.
- **Elemental tag variants:** Extend `ActionVariantChoiceIR` so `elemental_infusion` can express Air/Earth/Fire/Water damage tags rather than label-only variants.
- **Remaining engine gaps (if prioritized later):** `ancestral_battlecry`, `fateseal` (min-roll floor), `countermagic` (ability negation), and meta-spell delegation (`spellstrike`, `twinspell`, `imbue_projectile`).
- **Refresh `weapons-lock`:** Run `npm.cmd run extract:weapons` in `typescript/` to bring `weapons-lock` and `extract_weapons.test.ts` back to green after commit `02442b176`.

#### Rules, Skills & Planning Workflow
- **`rules-compiler` / `skill_map.test.ts`:** Either remove the brittle hardcoded `toHaveLength(67)` check in `skill_map.test.ts` (relying on `expect(documentedFiles).toEqual(actualFiles)`) or note it explicitly in `rules-compiler/SKILL.md` whenever modules are added/moved.
- **`create-project-plan` grounding checks:**
  - Verify literal union values (`sourceKind`, `AreaSizeCode`, `ActionVariantChoiceIR.addTag`) in `§2` contracts against the real TypeScript definitions before locking a plan.
  - When a plan compiles previously deferred slugs, include an `rg` step for existing tests asserting `embedded_action_ref` / `unsupported_engine_gap` on those slugs (e.g., `dragon_breath`).
  - Include lockfile health (`verify --gates eol,feats-lock,weapons-lock,typecheck,lint`) in the `§0` baseline check so unrelated stale locks are caught immediately.
- **Tool hygiene on large files:** Always run `rg -n` to gather exact line numbers before slicing files >500 lines (`combat_types.ts`, `combat_turn.ts`) to prevent repeated `read_file` churn.
