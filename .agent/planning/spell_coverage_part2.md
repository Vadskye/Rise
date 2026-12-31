# Spell Coverage Part 2 — Retaliation, Delayed Damage, Escape-Hatch Graduation & Illusion/Social

> Companion reference ledger: [spell_coverage_part2_reference.md](spell_coverage_part2_reference.md) | Parent roadmap: [spell_coverage_roadmap.md](spell_coverage_roadmap.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `8ae709bf25d08ee50a0906d0aea06743ce9c1b70` (`increase spell coverage`; clean working tree).
- **Baseline Verification (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 579 LF, `feats-lock` 89 feats / 428 features / 32 embedded, `sha256=4e5e899e7f5c`, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Coverage Baseline (`audit:rules -- --coverage`):** `spell` `total=957`, `combat=885`, `complete=676` (`76.4%` combat), `partial=0`, `unsup=0`, `gap=209`, `excl=72`, `hatch=1` (`spell:delayed fireball`, already counted inside `complete=676`).
- **Part 2 Bucket Sum (47 items = `46` gap + `1` hatch):** `MISSING_HOOK_DELAYED_DMG` (`16`) + `ESCAPE_HATCH` (`1`) + `MISSING_HOOK_ILLUSION_SOCIAL` (`4`) + `MISSING_HOOK_RETALIATION` (`26`).
- **Stop-and-Flag Rules:** Stop if a spell conflicts with `comprehensive_codex/combat/` or `core_book/Glossary.tex`; do **not** add any entry to `ESCAPE_HATCH_REGISTRY`; do **not** touch `cantrip:*` (`6` gap cantrips excluded) or Part 3 buckets (`ZONE_BARRIER`, `MOVEMENT_MODE`, `POLYMORPH`, `SUMMON`, `RESOURCE_ECONOMY`); do **not** edit `spell_part1_specs.ts` or rewrite `creature.ts`/`sheet_worker.ts`.
- **Token-Hygiene Handoffs:** Workers execute inline checklists and targeted `rg -n` line ranges only; do **not** attach or re-read `spell_coverage_part2_reference.md` or `rules-compiler/MODULE_MAP.md` (except Step 1 which adds `spell_part2_specs.ts` and updates `MODULE_MAP.md` in lockstep for `skill_map.test.ts`). Use `npm.cmd run plan:check -- <plan-file> ...` to tick checkboxes. Prefix every `vitest`/`prettier`/`tsx` command with `Set-Location typescript;` and run `npx.cmd prettier --write <touched-files>` before tests.
- **Pre-Flight Check:** Run `npm.cmd run typecheck` and `npm.cmd run check:patterns` (when touching parser/pattern files) before targeted `vitest` runs.

### Execution Plan (`Coordinator` vs. `Worker`)

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent`:** Dispatch via `invoke_subagent` with `TypeName: "plan-worker"` (fallback `self` only if unavailable), passing only the step checklist, its `§2` contract section(s), and Worker Gate. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate (`Set-Location typescript;`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Step 1 | `subagent` (`plan-worker`) | — | — | `Gemini Helium (Medium)` | `prettier` + `typecheck` + `check:patterns` + targeted delayed/corpus tests |
| 2 | Step 2 | `subagent` (`plan-worker`) | Wave 1 | — | `Gemini Helium (Medium)` | `prettier` + `typecheck` + `check:patterns` + targeted combat/parser tests |
| 3 | Step 3 | `subagent` (`plan-worker`) | Wave 2 | — | `Gemini Helium (Medium)` | `prettier` + `typecheck` + targeted hook/retaliation/turn tests |
| 4 | Step 4 | `subagent` (`plan-worker`) | Wave 3 | — | `Gemini Helium (Medium)` | `prettier` + `typecheck` + `check:patterns` + targeted boost/lower tests |
| 5 | Step 5 | `inline` | Wave 4 | — | `inherit` | `ESCAPE_HATCH_REGISTRY` cutover, negative `rg` gate, roadmap sync, full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal
Resolve **all 47 Part 2 items** (`46` gap spells + `1` escape hatch) so **0 spells** remain in `MISSING_HOOK_DELAYED_DMG`, `MISSING_HOOK_ILLUSION_SOCIAL`, or `MISSING_HOOK_RETALIATION`, and `ESCAPE_HATCH_REGISTRY` is empty (`hatch=0`). Exact post-Part-2 `spell` coverage:
- `total=957`, `combat=884` (`-1`: `spell:cryptic spells` → `excluded_non_combat`), `complete=719` (`+43`, `81.3%` combat), `partial=0`, `unsup=0`, `gap=165` (`-44` net; `+2` re-tagged to Part 3), `excl=73` (`+1`), `hatch=0` (`-1`).
- Sum check: `719 + 0 + 0 + 165 + 73 = 957`. Part 3 exact sum: `ZONE_BARRIER` `77` + `MOVEMENT_MODE` `38` + `POLYMORPH` `25` + `SUMMON` `16` + `RESOURCE_ECONOMY` `9` = `165`.

### Non-Goals
- No edits to `cantrip:*` (`6` gap cantrips remain out of scope).
- No interactive reaction prompts or AI sub-trees for spending attunements; one-shot enhancements (R4) apply automatically to the next matching attack/action and dismiss themselves.
- No 2D grid/open-space/overhang/coordinate tracking; height and tunnel preconditions emit `spatialExclusions`.
- `spell:icecraft` and `spell:time lock -- location` are re-tagged to Part 3 (`summon_companion` and `movement_mode`), not implemented here.
- `spell:delayed fireball` ignores its Cold-destroy bead and midair coordinate anchor per locked roadmap decision #6.

### Why This Design
- Live `HEAD` already provides `delayed_effects.ts` (`queueDelayedDamage`, `tickDelayedEffects`), `CombatHookKind` (`onTurnStart`, `onTurnEnd`, `onAttackRoll`, `onDamageTaken`, `onInjury`, `onAttacked`, `onBeingHit`, `onMissAgainstSelf`), `executeRetaliations`, `applyEffect`, and `stasis` expiry-pause in `combat_turn.ts:1889-1901`.
- Reading the real helper body uncovered a silent bug: `combat_turn.ts:1292-1310` dispatches `onDamageTaken` and `onInjury` **only** against `combinedAttackerHooks` (attacker-side), never `targetHooks` (defender-side). Step 3 adds defender-side dispatch so `acidic blood` and `retributive lifebond` actually fire.
- Placing Part 2 declarative spell specs in a pure sibling `src/compiler/parser/spell_part2_specs.ts` mirrors `spell_part1_specs.ts` without bloating Part 1 or `action_lower.ts` (914 LOC).
- Keeping `combat_turn.ts` (1933 LOC) edits minimal by placing pure trigger/boost/delayed-action helpers in `src/combat/delayed_effects.ts` (85 LOC) and `src/combat/hook_dispatch.ts` (392 LOC) preserves headroom for Part 3.

### Risks & Reversibility
- **Half-migrated state (Steps 1–4):** `spell:delayed fireball` stays in `ESCAPE_HATCH_REGISTRY` during Steps 1–4 (`gradReady=1` in Step 1) until Step 5 removes it atomically alongside all test-suite assertions, keeping every intermediate step green.
- **Test ratchets:** `escape_hatches.test.ts`, `action_lower.test.ts`, `feat_passive_lower.test.ts`, `build_loader.test.ts`, `audit_rules.test.ts`, `corpus.test.ts`, and `simulate_fight.test.ts` assert current `'spell:delayed fireball'` / `'spell:acidic blood'` state; Step 5 updates them in one pass.
- **Purity boundary:** All `src/compiler/` files obey `typescript/eslint.config.mjs` (zero `src/combat/` imports, zero `JSON.stringify`/`Math.random`).

---

## §2 Concrete Contracts

Define each new pure IR/runtime extension **once** here. Zero closures in `CompiledActionIR`, `CombatHookEffect`, or `FightState`.

### §2.1 Delayed Reactive Attacks & Turn-Start/End Timing (`src/combat/delayed_effects.ts`, `src/combat/combat_types.ts`, `src/combat/hook_dispatch.ts`)
- Extend `DelayedDamageEntry` (`combat_types.ts:349-364`):
  - `tickOn: 'source_turn_start' | 'source_turn_end' | 'target_turn_end'` (additive union member `'source_turn_start'`).
  - Optional `reactiveAttack?: { readonly defenses: readonly RiseDefense[]; readonly accuracyModifier?: number; readonly isArea?: boolean; readonly targetLimit?: number; readonly fullHpAccuracyBonus?: number; readonly doubleExtraDamage?: boolean; readonly isMagical?: boolean; readonly injuryEffectId?: EffectId; readonly halfOnMiss?: boolean; readonly enemiesOnly?: boolean; }`.
- Extend `CombatHookEffect` (`kind: 'delayed_damage'`), `DelayedDamageHookPayload` (`hook_dispatch.ts:33-42` + forwarding in `case 'delayed_damage':` at L234-245 + `combat_turn.ts:384`), and `CompiledHookIR` (`ir.ts:88-127`, using `EngineEffectId` for `injuryEffectId`, which is assignable to `EffectId`) with matching optional `tickOn` and `reactiveAttack` payload.
- Update `compiler_adapter.ts:532` from hardcoded `tickOn: 'source_turn_end'` to `tickOn: hook.tickOn ?? 'source_turn_end'`.
- Add `'onTurnStart' | 'onDamageTaken'` to `CompiledHookIR.trigger` (`ir.ts:95`) and `'delayed_action_buff'` to `CompiledHookIR.kind` (`ir.ts:96-107`).
- `tickDelayedEffects` triggers `'source_turn_start'` entries at start of turn (via new call in `combat_turn.ts` right after `tickStartOfTurnEffects`) and `'source_turn_end'`/`'target_turn_end'` at end of turn (`handleEndOfTurn`).
- When a triggered entry carries `reactiveAttack`, execute it via existing `executeReactiveAttack(...)` (evaluating `fullHpAccuracyBonus` when `actor.hp >= actorSnapshot.maxHp`, and `enemiesOnly` target filter); otherwise apply direct `dice`/`flat` damage as before.

### §2.2 Delayed Self Action-Economy & Stasis Rules
- New `CombatHookEffect` / `CompiledHookIR` variant:
  - `{ kind: 'delayed_action_buff'; triggerOn: 'after_stasis' | 'source_turn_start'; extraMinor?: number; extraStandard?: number; addSpeedToMovement?: boolean; disableMoveActions?: boolean; zeroMovement?: boolean }`
- Stored on `CombatantRuntimeState.pendingTurnBuffs?: { extraMinor?: number; extraStandard?: number; addSpeedToMovement?: boolean; disableMoveActions?: boolean; zeroMovement?: boolean }[]` and applied during `resetTurnActions` once `stasis` is absent (for `after_stasis`) or on next turn start.
- `temporal stasis`: self/ally `stasis` (duration `condition` / `sustained`, max 5 turns on self) + post-expiry short-rest immunity flag `stasisImmuneUntilShortRest?: boolean` (checked in `applyEffect` when `effectId === 'stasis'`).

### §2.3 Defender Triggered Hooks, Negation, Rerolls & Phoenix Resurrect
- In `combat_turn.ts` attack resolution (after line 1356 `onAttacked`): dispatch defender-side `onDamageTaken` (when `bd.finalDamage > 0`) and `onInjury` (when `triggeredInjury`) against `targetHooks` with `actorId = targetId, targetId = attackerId`, collecting `retaliations` and calling `executeRetaliations` (capped at once per turn per `sourceKey` via `triggeredThisTurnSourceKeys?: string[]` on `CombatantRuntimeState`, cleared at start of turn — enforces `acidic blood` 1/turn).
- New pure runtime counters/flags on `CombatantRuntimeState` (zero closures; attached by `CombatHookEffect` on active buffs):
  - `negateMagicAttacks?: { remaining: number; sourceKey: string; onHitOnly?: boolean }` (`absorb magic`: `onHitOnly: false`, consumes 1 charge per incoming magical attack targeting the bearer before hit/miss/effect application; `greater absorb magic`: `onHitOnly: true`, consumes 1 charge only when a magical attack beats the bearer's defenses; AoE consumes 1 charge for the bearer only, and the source attunement is removed when `remaining === 0`).
  - `autoProtectUnaware?: { sourceKey: string; grantBraced?: boolean }` (`precognitive defense`, `greater precognitive defense` — when targeted while carrying `unaware` or partially unaware, dismisses attunement, grants brief immunity to `dazed`/`unaware`/`partially unaware`, and sets `braced` if `grantBraced`).
  - `negateNextVitalWound?: { sourceKey: string }` (`blessing of vitality` — intercepts 1 vital wound in `applyDamageToCombatant`/wound application and dismisses).
  - `rerollOnMiss?: { sourceKey: string; dismissOnHit: boolean }` (`blessing of precision` — on missed attack, rerolls d20 keeping higher; removes effect if reroll hits/crits).
  - `rewindActionOnMiss?: { sourceKey: string }` (`instant reversal -- decision` — on missed attack before damage, rerolls the attack once keeping stamina spent and dismisses).
  - `phoenixResurrect?: { sourceKey: string; staminaCost: number; pending?: boolean }` (`soul of the phoenix` — in `handleCreatureDeath` at `combat_turn.ts:1511-1527`, if armed and not yet pending, mark `pending = true`, keep `combatantId` inside `state.aliveIdsByTeam[teamName]` so `checkVictory` at L1568-1569 does not end the fight prematurely and the turn loop at L455 still visits it, skip it as a valid attack target while `defeated && phoenixResurrect?.pending`, and at the start of its next turn — **before** any `defeated` skip — resurrect it: `defeated = false`, `hp = maxHp`, clear conditions, clamp vital rolls `<= 0` to `1`, subtract `staminaCost`, clear `phoenixResurrect`, and dismiss the attunement).
  - `illusoryTwinActive?: { sourceKey: string }` (`illusory twin` — 1-charge 0-defense intercept on targeted attack, then destroys twin & dismisses).
  - `stackingMentalPenalty?: number` (`demotivate` — `-2` hit / `-4` crit stacking penalty to Mental defense, clamped at `-10`).
  - `tagImmunities?: readonly string[]` (`unwavering faith` — immune to `'compulsion'` and `'emotion'` tagged attacks; checked in attack eligibility/resolution).
  - `sympatheticLink?: boolean` (`sympathetic link` — `+2` enhancement accuracy bonus on `compulsion`/`emotion` attacks).
  - `freeSprint?: { sourceKey: string }` (`burst of speed` — waives next `sprint` stamina cost and dismisses).
  - `autoSustain?: { sourceKey: string }` (`second mind` — skips manual action slot cost for 1 free/minor sustained ability in `processSustainAtTurnStart`).
  - `chainRangeBonusFt?: number` (`distant chain` — non-grid range annotation `+15`/`+30`, mirroring Part 1 `spellRangeBonusFt`).

### §2.4 One-Shot Dismissed-on-Use Enhancements (R4)
- Pure `OneShotEnhancement` entry in `CombatantRuntimeState.pendingOneShotEnhancements?: OneShotEnhancement[]`:
  - Fields: `readonly sourceKey: string; readonly appliesTo: 'strike' | 'non_attunable_spell' | 'fire_ability' | 'magical_ability' | 'any_attack'; readonly accuracyBonus?: number; readonly extraDamageDice?: DicePool; readonly addTag?: string; readonly stripTag?: string; readonly selfHpLoss?: number; readonly selfHpLossHalfMax?: boolean; readonly repeatNextTurn?: boolean; readonly expiresEndOfTurn?: boolean; readonly dismissOnUse: boolean;`
- Consumed in `resolveAttack` (before rolling) when an attack matches `appliesTo`; **all matching armed enhancements stack and consume together** on that attack (e.g., `charged blade` + `unerring blade` on one strike both apply and both dismiss; non-matching attacks leave them armed, and `expiresEndOfTurn` clears unspent entries at end of turn).
- Maps all 8 R4 spells: `bloodfuel` (`+1d8`, strip `Life`, `-2` HP or half max HP for `+4` acc), `charged blade` (`+1d6` + `Electricity` tag), `crystalline power` (`+2` acc + `+1d6`), `divine power` (`+1d6`, `expiresEndOfTurn`), `enhance magic -- might` (`+1d6` magical, `expiresEndOfTurn`), `enhance magic -- echo` (`repeatNextTurn: true` reusing §2.1 `source_turn_start` delayed reactive attack), `unerring blade` (`+4` acc), `channel flame` (`+2` acc default Small mundane fire in non-grid combat).

### §2.5 Pure Spec Module (`src/compiler/parser/spell_part2_specs.ts`)
- Mirrors `spell_part1_specs.ts`: exports `PART2_RETAG_DOMAINS` (`spell:icecraft` → `'summon_companion'`, `spell:time lock -- location` → `'movement_mode'`) and `applyPart2SpellSpec(ability: ParsedAbility, unitKey: string): ParsedAbility`.
- Called right after `applyPart1SpellSpec` in `src/compiler/parser/functions_like_delta.ts:1161,1195`.
- Add `spell_part2_specs.ts` row to `.agent/skills/rules-compiler/MODULE_MAP.md` in lockstep (`skill_map.test.ts`).

---

## §3 Ordered Implementation Steps

### Step 1 — Implement Delayed Reactive Attacks & `spell_part2_specs.ts` Foundation (`13` Spells incl. `delayed fireball`)
- **Contracts:** `§2.1, §2.5`
- **Files:**
  - `typescript/src/combat/combat_types.ts` (extend `DelayedDamageEntry` & `CombatHookEffect`)
  - `typescript/src/combat/delayed_effects.ts` (support `'source_turn_start'` + `reactiveAttack` trigger helper)
  - `typescript/src/combat/hook_dispatch.ts` (forward `tickOn` + `reactiveAttack` in `DelayedDamageHookPayload` and `case 'delayed_damage':` at L234-245)
  - `typescript/src/combat/combat_turn.ts` (forward `tickOn`/`reactiveAttack` at L384; call start-of-turn delayed tick after `tickStartOfTurnEffects`; execute `reactiveAttack` entries)
  - `typescript/src/compiler/lower/ir.ts` (add `tickOn`, `reactiveAttack` using `EngineEffectId`, `'onTurnStart' | 'onDamageTaken'` trigger at L95, and `'delayed_action_buff'` kind at L96-107)
  - `typescript/src/compiler/parser/spell_part2_specs.ts` [new]
  - `typescript/src/compiler/parser/functions_like_delta.ts` (wire `applyPart2SpellSpec` at L1161, L1195)
  - `typescript/src/compiler/lower/action_lower.ts` (lower `delayed_form`/`next_turn_repeat` and `delayedHook` without requiring `hatch`)
  - `typescript/src/builds/compiler_adapter.ts` (change L532 hardcoded `tickOn: 'source_turn_end'` to `hook.tickOn ?? 'source_turn_end'`, pass `reactiveAttack` through)
  - `.agent/skills/rules-compiler/MODULE_MAP.md` (add `spell_part2_specs.ts` row for `skill_map.test.ts`)
  - Tests: `typescript/src/combat/delayed_effects.test.ts`, `typescript/src/compiler/skill_map.test.ts`, `typescript/src/compiler/lower/action_lower.test.ts` (update L598-609)
- **Checklist:**
  - [x] Implement `tickOn: 'source_turn_start' | 'source_turn_end' | 'target_turn_end'` and optional `reactiveAttack` payload across `DelayedDamageEntry`, `CompiledHookIR` (plus `'onTurnStart' | 'onDamageTaken'` triggers and `'delayed_action_buff'` kind), `CombatHookEffect`, `hook_dispatch.ts:234-245`, `compiler_adapter.ts:532`, and `combat_turn.ts:384`.
  - [x] Trigger `source_turn_start` entries in `combat_turn.ts` right after `tickStartOfTurnEffects`; keep `source_turn_end` and `target_turn_end` in `handleEndOfTurn`. Add a 1–2 line invariant comment noting defeated targets/sources are dropped cleanly.
  - [x] Create `spell_part2_specs.ts` (pure, zero `src/combat/` imports) covering the **12 delayed reactive attack spells** (`call dust devil`, `call tornado`, `call massive tornado`, `rain of arrows`, `mighty rain of arrows`, `lifebomb`, `massive lifebomb`, `mystic artillery`, `mighty mystic artillery`, `solar flare`, `executioner's axe`, `mighty executioner's axe`) plus `delayed fireball` standard lowering (ignoring Cold-destroy bead & coordinate anchor; leave `ESCAPE_HATCH_REGISTRY` intact until Step 5).
  - [x] Record non-grid `spatialExclusions` for open-space height (`call dust devil`/`tornado`/`massive tornado`) and tunnel/overhang geometry (`rain of arrows`/`mighty rain of arrows`).
  - [x] Update `action_lower.test.ts:598-609` so `delayed_form`/`next_turn_repeat` assert lowered `complete` IR instead of `MISSING_HOOK_DELAYED_DMG`, update `MODULE_MAP.md` for `spell_part2_specs.ts`, and add focused tests covering `source_turn_start` vs `source_turn_end`, `fullHpAccuracyBonus` (`lifebomb`), `enemiesOnly`, `doubleExtraDamage` (`mighty executioner's axe`/`mighty mystic artillery`), `injuryEffectId: 'dazzled'` (`solar flare`), and defeated-target cleanup.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/combat_types.ts src/combat/delayed_effects.ts src/combat/hook_dispatch.ts src/combat/combat_turn.ts src/compiler/lower/ir.ts src/compiler/parser/spell_part2_specs.ts src/compiler/parser/functions_like_delta.ts src/compiler/lower/action_lower.ts src/builds/compiler_adapter.ts src/combat/delayed_effects.test.ts src/compiler/lower/action_lower.test.ts; npm.cmd run typecheck; npm.cmd run check:patterns; npx.cmd vitest run src/combat/delayed_effects.test.ts src/compiler/skill_map.test.ts src/compiler/lower/action_lower.test.ts`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

### Step 2 — Close Stasis/Delayed-Buff, Misrouted `DELAYED_DMG`, and `ILLUSION_SOCIAL` (`8` Spells)
- **Contracts:** `§2.2, §2.3, §2.5`
- **Files:**
  - `typescript/src/compiler/data/combat_relevance_overrides.ts` (add `'spell:cryptic spells': { owner: 'excluded_non_combat', ... }`)
  - `typescript/src/compiler/parser/spell_part2_specs.ts` (add `pour time sideways`, `greater pour time sideways`, `temporal stasis`, `massive wave of senescence`, `demotivate`, `sympathetic link`, `unwavering faith`)
  - `typescript/src/combat/combat_types.ts` (`pendingTurnBuffs`, `stasisImmuneUntilShortRest`, `stackingMentalPenalty`, `tagImmunities`, `sympatheticLink`)
  - `typescript/src/combat/effects.ts` (enforce `stasisImmuneUntilShortRest` on `stasis` application; apply `stackingMentalPenalty` clamped at `-10`)
  - `typescript/src/combat/combat_context.ts` (check `tagImmunities` and `sympatheticLink` `+2` accuracy on `compulsion`/`emotion` attacks)
  - `typescript/src/combat/combat_turn.ts` (apply `pendingTurnBuffs` in `resetTurnActions` once `stasis` clears; clear `stasisImmuneUntilShortRest` on short rest)
  - `typescript/src/builds/compiler_adapter.ts` (map new hook/stat fields)
  - Tests: `typescript/src/combat/effects.test.ts`, `typescript/src/combat/combat_context.test.ts`
- **Checklist:**
  - [x] Reclassify `spell:cryptic spells` to `excluded_non_combat` in `COMBAT_RELEVANCE_OVERRIDES` (exact prose: "does not alter the mechanical effects of the spell in any way").
  - [x] Fix `spell:massive wave of senescence` as an instant cone attack vs. Fortitude (hit: `dazzled` + `deafened`, crit: briefly `confused`; **no** delayed damage).
  - [x] Lower `spell:pour time sideways` and `spell:greater pour time sideways` via `delayed_action_buff` (`after_stasis`) + brief self `stasis`. Add 1–2 line invariant comment noting `greater` sets `disableMoveActions` and `zeroMovement` alongside `+1` standard action.
  - [x] Lower `spell:temporal stasis` (sustain minor, self up to 5 turns or ally `stasis`) with post-expiry `stasisImmuneUntilShortRest`.
  - [x] Lower `spell:demotivate` (Mental `+2` attack, stacking `-2` hit / `-4` crit penalty clamped at `-10`), `spell:sympathetic link` (`+2` acc on `compulsion`/`emotion`), and `spell:unwavering faith` (`tagImmunities: ['compulsion', 'emotion']`).
  - [x] Add focused tests verifying `demotivate` clamping (`-10` cap), `stasis` short-rest immunity, `after_stasis` buff firing only after `stasis` ends, and `unwavering faith` blocking `compulsion`/`emotion` attacks.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/data/combat_relevance_overrides.ts src/compiler/parser/spell_part2_specs.ts src/combat/combat_types.ts src/combat/effects.ts src/combat/combat_context.ts src/combat/combat_turn.ts src/builds/compiler_adapter.ts src/combat/effects.test.ts src/combat/combat_context.test.ts; npm.cmd run typecheck; npm.cmd run check:patterns; npx.cmd vitest run src/combat/effects.test.ts src/combat/combat_context.test.ts`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

### Step 3 — Implement Defender Retaliation, Negation, Reroll & Phoenix Hooks (`12` Spells)
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/combat/combat_types.ts` (add `triggeredThisTurnSourceKeys`, `negateMagicAttacks`, `autoProtectUnaware`, `negateNextVitalWound`, `rerollOnMiss`, `rewindActionOnMiss`, `phoenixResurrect`)
  - `typescript/src/combat/hook_dispatch.ts` (handle new `CombatHookEffect` payloads cleanly without closures)
  - `typescript/src/combat/combat_turn.ts` (dispatch defender-side `onDamageTaken` and `onInjury` against `targetHooks` with `actorId = targetId, targetId = attackerId`; integrate `negateMagicAttacks`, `autoProtectUnaware`, `negateNextVitalWound`, `rerollOnMiss`, `rewindActionOnMiss`, `phoenixResurrect` pending queue in `handleCreatureDeath`)
  - `typescript/src/compiler/lower/ir.ts` (add corresponding `CompiledHookIR` fields)
  - `typescript/src/compiler/parser/spell_part2_specs.ts` (add the 12 R1/R2/R3/R5 spells)
  - `typescript/src/builds/compiler_adapter.ts` (map new hook payloads)
  - Tests: `typescript/src/combat/hook_dispatch.test.ts`, `typescript/src/combat/combat_turn.test.ts`
- **Checklist:**
  - [x] Fix defender-side `onDamageTaken` and `onInjury` dispatch in `combat_turn.ts` (right after `onAttacked` at L1356) with per-turn dedup via `triggeredThisTurnSourceKeys` (cleared at start of turn). Add 1–2 line invariant comment explaining attacker-vs-defender hook polarity.
  - [x] Lower **R1 (4):** `acidic blood`, `mighty acidic blood` (req `blooded`, 1/turn HP loss → reactive Fortitude & Reflex vs adjacent enemies, half on miss; note raw LaTeX typo missing word `"lose"` in `mighty acidic blood`), `retributive lifebond`, `mighty retributive lifebond` (enemy injury → reactive Fortitude).
  - [x] Lower **R2 (5):** `absorb magic`, `greater absorb magic` (2-charge magic attack negation; `greater` also sets existing Part 1 `magicDefenseBonus: 1`), `precognitive defense`, `greater precognitive defense` (`autoProtectUnaware`; `greater` sets `grantBraced: true`), `blessing of vitality` (`negateNextVitalWound`).
  - [x] Lower **R3 (2):** `blessing of precision` (`rerollOnMiss`, dismiss on hit/crit), `instant reversal -- decision` (`rewindActionOnMiss`, stamina not refunded).
  - [x] Lower **R5 (1):** `soul of the phoenix` (`phoenixResurrect` with `pending` flag: in `handleCreatureDeath` at `combat_turn.ts:1511-1527`, keep `combatantId` inside `aliveIdsByTeam` so `checkVictory` at L1568-1569 stays ongoing and turn loop at L455 visits it; skip pending ash as an attack target; resurrect at start of next turn before `defeated` skip with full HP, cleared conditions, vital rolls `<= 0` → `1`, `-3` stamina, dismiss).
  - [x] Add focused tests verifying: `acidic blood` fires at most once/turn on defender HP loss (not attacker hit), `absorb magic` decrements 2→1→0 before hit/miss vs `greater absorb magic` only on defense-beating hits, `blessing of precision` rerolls on miss and dismisses only on hit/crit, and `soul of the phoenix` resurrects even when last standing ally (with clamped vital rolls and `-3` stamina).
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/combat_types.ts src/combat/hook_dispatch.ts src/combat/combat_turn.ts src/compiler/lower/ir.ts src/compiler/parser/spell_part2_specs.ts src/builds/compiler_adapter.ts src/combat/hook_dispatch.test.ts src/combat/combat_turn.test.ts; npm.cmd run typecheck; npx.cmd vitest run src/combat/hook_dispatch.test.ts src/combat/combat_turn.test.ts`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

### Step 4 — Implement One-Shot Enhancements (R4), Misc R6 & Part 3 Re-Tags (`14` Spells)
- **Contracts:** `§2.4, §2.5`
- **Files:**
  - `typescript/src/combat/combat_types.ts` (`OneShotEnhancement`, `pendingOneShotEnhancements`, `illusoryTwinActive`, `freeSprint`, `autoSustain`, `chainRangeBonusFt`)
  - `typescript/src/combat/combat_turn.ts` (consume matching `pendingOneShotEnhancements` in `resolveAttack`, expire `expiresEndOfTurn` entries in `handleEndOfTurn`, handle `illusoryTwinActive` 1-hit intercept, `autoSustain` slot skip in `processSustainAtTurnStart`, `freeSprint` cost waiver)
  - `typescript/src/compiler/lower/ir.ts` & `typescript/src/compiler/lower/action_lower.ts` (allow `on_attack_roll`/`dismissOnUse` trigger specs to lower instead of emitting `MISSING_HOOK_RETALIATION`)
  - `typescript/src/compiler/parser/spell_part2_specs.ts` (add **R4 (8)** + **R6 (4)** + `PART2_RETAG_DOMAINS` for `spell:icecraft` & `spell:time lock -- location`)
  - `typescript/src/builds/compiler_adapter.ts` (map `OneShotEnhancement` & R6 runtime fields)
  - Tests: `typescript/src/combat/combat_turn.test.ts`, `typescript/src/compiler/lower/action_lower.test.ts`
- **Checklist:**
  - [x] Lower **R4 (8):** `bloodfuel` (req `blooded`, `+1d8`, strip `Life`, `-2` HP or half max HP for `+4` acc), `charged blade` (`+1d6` + `Electricity` tag), `crystalline power` (`+2` acc + `+1d6`), `divine power` (`+1d6`, `expiresEndOfTurn`), `enhance magic -- might` (`+1d6` magical, `expiresEndOfTurn`), `enhance magic -- echo` (`repeatNextTurn: true` reusing §2.1 `source_turn_start` delayed attack), `unerring blade` (`+4` acc), `channel flame` (`+2` acc default Small mundane fire on `Fire` ability).
  - [x] Lower **R6 complete (4):** `burst of speed` (`freeSprint`), `distant chain` (`chainRangeBonusFt: 15`, enhance once `+30`), `second mind` (`autoSustain`), `illusory twin` (`illusoryTwinActive` 1-hit 0-defense intercept then dismiss).
  - [x] Re-tag **R6 deferred (2)** in `PART2_RETAG_DOMAINS`: `'spell:icecraft': 'summon_companion'` and `'spell:time lock -- location': 'movement_mode'`.
  - [x] Add 1–2 line invariant comment on `pendingOneShotEnhancements` consumption noting non-matching attacks leave the enhancement armed and `expiresEndOfTurn` clears unspent buffs at turn end.
  - [x] Update `action_lower.test.ts:629-656` so `on_attack_roll`/`dismissOnUse` assert lowered `complete` IR instead of `MISSING_HOOK_RETALIATION`, and add focused tests verifying `bloodfuel` strips `Life` and dismisses, `charged blade` + `unerring blade` stack and consume together on a `strike`, `enhance magic -- echo` queues a `source_turn_start` repeat, `illusory twin` intercepts exactly 1 targeted attack, and `icecraft`/`time lock -- location` emit `MISSING_HOOK_SUMMON`/`MISSING_HOOK_MOVEMENT_MODE`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/combat_types.ts src/combat/combat_turn.ts src/compiler/lower/ir.ts src/compiler/lower/action_lower.ts src/compiler/parser/spell_part2_specs.ts src/builds/compiler_adapter.ts src/combat/combat_turn.test.ts src/compiler/lower/action_lower.test.ts; npm.cmd run typecheck; npm.cmd run check:patterns; npx.cmd vitest run src/combat/combat_turn.test.ts src/compiler/lower/action_lower.test.ts`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

### Step 5 — Graduate `spell:delayed fireball`, Update Test Ratchets, Sync Roadmap & Full Verify Gate
- **Contracts:** `§1` exact post-Part-2 counts (`complete=719`, `gap=165`, `excl=73`, `hatch=0`).
- **Files:**
  - `typescript/src/compiler/escape_hatches.ts` (empty `ESCAPE_HATCH_REGISTRY` to `Object.freeze({})` and update JSDoc)
  - `typescript/src/compiler/lower/action_lower.ts` (remove obsolete `if (parsed.delayedHook && !hatch)` branch at L324-331)
  - Tests: `typescript/src/compiler/escape_hatches.test.ts` (L45, L149, L170), `typescript/src/compiler/lower/action_lower.test.ts` (L114-122, L758-813), `typescript/src/compiler/lower/feat_passive_lower.test.ts` (L394, L427), `typescript/src/builds/build_loader.test.ts` (L455-463), `typescript/src/scripts/audit_rules.test.ts` (L755), `typescript/src/compiler/corpus.test.ts` (L497, L517, L518, L523; assert `escapeHatchCount === 0` and ratchet `spell` gap ceiling to `165`)
  - Docs: `.agent/planning/spell_coverage_roadmap.md`, `.agent/planning/spell_coverage_part2_reference.md` (flip `Status:` to `Completed (<commit>)`)
- **Checklist:**
  - [x] Empty `ESCAPE_HATCH_REGISTRY` (`Object.freeze({})`) and remove the legacy `delayedHook && !hatch` failure branch from `action_lower.ts`.
  - [x] Update test suites listed above so `ESCAPE_HATCH_REGISTRY` is asserted empty (`[]`), `spell:delayed fireball` compiles without `escapeHatch: true`, and `spell:acidic blood` compiles cleanly (no longer `fallbackActions: 1`). Keep `simulate_fight.test.ts:39,49` if they are synthetic display tests using literal fixture strings.
  - [x] Add/verify corpus ratchet assertions in `corpus.test.ts`: `Object.keys(ESCAPE_HATCH_REGISTRY)` is `[]`, `archetype` 456/456, `augment` 59/59, `maneuver` 302/302, `material` 15/15, `cantrip` 5/11 unchanged, and `spell` gap `<= 165`.
  - [x] Run coverage audit and confirm exact counts: `spell` `total=957`, `combat=884`, `complete=719`, `partial=0`, `unsup=0`, `gap=165`, `excl=73`, `hatch=0`, with **0** spells in `MISSING_HOOK_DELAYED_DMG`, `MISSING_HOOK_ILLUSION_SOCIAL`, or `MISSING_HOOK_RETALIATION`.
  - [x] Sync `spell_coverage_roadmap.md` (mark Part 2 `Completed`, update Part 3 remaining counts: `ZONE_BARRIER` 77, `MOVEMENT_MODE` 38, `POLYMORPH` 25, `SUMMON` 16, `RESOURCE_ECONOMY` 9 → `165` total) and flip `spell_coverage_part2_reference.md` `Status:` to `Completed`.
  - [x] Use `npm.cmd run plan:check` to mark all plan checkboxes done.
- **Worker Gate:** `Set-Location typescript; npm.cmd run audit:rules -- --coverage; npm.cmd run verify -- --negative-grep "src/compiler/escape_hatches.ts=delayed fireball" --negative-grep "src/compiler/lower/action_lower.ts=parsed\.delayedHook && !hatch"` (full default gates: `eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters,lint:latex`)
- **Wave / Final Gate:** Full `npm.cmd run verify` PASS + `rg -n "MISSING_HOOK_(DELAYED_DMG|RETALIATION|ILLUSION_SOCIAL)"` verified zero matches in live `audit:rules -- --coverage --corpus spell` output.
- **Model:** `inherit`
