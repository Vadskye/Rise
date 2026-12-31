# Reference Ledger: Remove Legacy Fallback Helpers in `ability_adapter.ts`

- **Status:** Implemented (2026-12-31) — Steps 1–3 complete; `cooldown_simulation.test.ts` updated to use compiler-compatible `BRIEF_COOLDOWN` wording; unrelated pre-existing `action_ai.ts` failures noted below.
- **Plan Date:** 2026-12-31
- **Baseline `HEAD`:** `a93a871f2`; dirty files: `typescript/src/character_sheet/stock_characters/barbarians.ts`, `typescript/src/combat/ability_adapter.ts` (5-line Prettier indentation diff at lines 571–575). Baseline `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` passes (585 LF files, feats-lock OK, 0 typecheck errors, 0 lint errors/warnings).
- **Summary:** Eliminates the `parseCooldownHint` false positive (which attached `cd=2` to `Steady Slam` and any ability containing the word `"briefly"` in target debuff text), lowers real `AbilityCostSpec` cooldowns in `action_lower.ts`, stops running duplicate `parseExtraDamageComponents` / `useHigherPower` regexes on compiled actions, and surfaces `conditionalExtra` riders in `explain_character` output. Retain permanently even if the paired plan is deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status (Match / Bug / Intentional) |
| --- | --- | --- | --- |
| `Steady Slam` debuff & cooldown | `typescript/src/abilities/combat_styles/brute_force.ts:129-138` (`\injury If your attack result hits the target's Fortitude defense, it is \briefly \dazed.`; no cooldown) | `typescript/src/combat/ability_adapter.ts:351-368, 562` (`combined.includes('briefly')` sets `cooldown = 2`) | **Bug** — substring match confuses target debuff duration with ability cooldown |
| `BRIEF_COOLDOWN` constant | `typescript/src/abilities/constants.ts:12` (`"You \\briefly can't use this ability again."`) | `typescript/src/compiler/parser/sentence_segmenter.ts:59-60, 124-128` parses `brief_cooldown`, but `typescript/src/compiler/lower/action_lower.ts` ignores it | **Bug** — parsed cost kind is dropped during lowering |
| `conditionalExtra` runtime | `typescript/src/abilities/combat_styles/brute_force.ts:135` | `typescript/src/combat/combat_turn.ts:1599-1614` checks `secondaryHit && hit && secondary.hitConditionEffect && (secondary.triggerOn !== 'injury' || triggeredInjury)` and applies `dazed` (`duration: 'fixed', durationRemaining: 2`) | **Match** — runtime already enforces `triggerOn: 'injury'` |

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/combat/ability_adapter.ts` | 839 lines | Contains `parseCooldownHint` (lines 351–368), `parseWeaponMultiplier` (188–213), `parseGlobalMultiplier` (215–234), `parseExtraDamageComponents` (236–272), `extractStructuredFallback` (412–490), `adaptActiveAbilityToActionSpec` (493–686), `enrichCompiledAttackFromAbility` (692–793). Pre-tested `rg -n "parseCooldownHint" typescript/src` matches 3 lines (351, 486, 545). |
| `typescript/src/compiler/lower/ir.ts` | 502 lines | Line 309 already declares `readonly cooldown?: number;` on `kind: 'attack'` `CompiledActionIR`. |
| `typescript/src/compiler/lower/action_lower.ts` | 1,190 lines | Line 452 builds `kind: 'attack'` `CompiledActionIR` without `cooldown`. Line 625 reads `parsed.cost` only for `stamina` on `self_buff`. |
| `typescript/src/compiler/parser/sentence_segmenter.ts` | 317 lines | Exports `AbilityCostSpec` union (lines 10–31) with `'brief_cooldown'`, `'barrier_cooldown'`, `'ice_crystal'` (optional `alsoBarrierCooldown`), `'stamina_dazed_short_rest_cooldown'`. |
| `typescript/src/combat/action_ir_translator.ts` | 711 lines | Line 551 already maps `cooldown: ir.cooldown ?? 0`. Lines 56–78 preserve `conditionalExtra` fields verbatim (`defense`, `hitConditionEffect`, `triggerOn`). |
| `typescript/src/scripts/explain_character_formatters.ts` | 1,070 lines | `formatAttackFlags` (lines 103–141) prints `critAcc=`, `cd=`, etc., but omits `action.conditionalExtra`. |
| `typescript/src/combat/ability_adapter.test.ts` | 444 lines | Lines 342–375 test legacy `parseCooldownHint` (`cost: 'Briefly cannot use again'`, `cost: '3-round cooldown'`). Lines 187–225 ("Crushing Blow") return `parsed.ok: false` from `parseActiveAbility`, so they test the **legacy (`!compiled`)** fallback strike path (`extraDamageFlat === 3`). |
| `typescript/src/scripts/explain_character.test.ts` | 560 lines | Lines 340–365 cover `formatActionAiPreviewLines` flag assertions. |

### Symmetric Set Diffs (`AbilityCostSpec` cooldown kinds)

| Set A (`sentence_segmenter.ts` cooldown-bearing kinds) | Set B (lowered in `action_lower.ts` after plan) | `A ∩ B` | `A \ B` (intentionally not round cooldown) | `B \ A` |
| --- | --- | --- | --- | --- |
| `brief_cooldown`, `barrier_cooldown`, `ice_crystal` (with `alsoBarrierCooldown`), `stamina_dazed_short_rest_cooldown` | `brief_cooldown`, `barrier_cooldown`, `ice_crystal` (with `alsoBarrierCooldown`) | 3 | `stamina_dazed_short_rest_cooldown` (short-rest limit, not a round cooldown) | — |

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier (`Hook` / `ESLint|Type|Script|verify` / `Rule` / `Skill`) | Why This Tier |
| --- | --- | --- |
| No resurrection of `parseCooldownHint` | `verify` / negative `rg` gate | Deterministic 0-match check across `typescript/src` |
| Cooldown lowering from `AbilityCostSpec` | Unit tests (`action_lower.test.ts`, `ability_adapter.test.ts`) | Verifies both positive (`brief_cooldown` → `2`) and negative (`Steady Slam` → `undefined`/`0`) |
| `conditionalExtra` visibility in CLI | Unit test (`explain_character.test.ts`) + CLI smoke | Catches missing formatter flag and regression of `cd=2` on `Barbarian 11` |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| `parseCooldownHint(ability)` (`ability_adapter.ts:351-368`) | `resolveCostCooldown(parsed.cost)` (`action_lower.ts`) | Abilities with `"briefly"` in target debuff text (e.g., `Steady Slam`) drop from `cooldown: 2` → `0`. Real `Cost: You briefly can't use this ability again.` and Barrier cooldowns remain `2`. Uncompiled free-text `"3-round cooldown"` hints drop to `0`. Note: 5 sphere files (`cryomancy.ts:489`, `electromancy.ts:429`, `pyromancy.ts:429`, `pyromancy.ts:467`, `toxicology.ts:438`) embed `"You \\briefly can't use this ability again."` inside `effect` text rather than `cost:`, so `COST_BRIEF_COOLDOWN_RE` will not emit `brief_cooldown` for them. | `action_lower.test.ts` + `ability_adapter.test.ts` + `explain_character -- -c 'Barbarian 11'` |
| `parseExtraDamageComponents` on compiled strikes (`ability_adapter.ts:588, 622-626`) | `compiled.extraDamageDice` + `ability.scaling === 'damage' ? 2 * excessRank : compiled.extraDamageFlat` | Identical when compiler IR captures extra damage; stops silent regex overrides on compiled actions. | `ability_adapter.test.ts` + `combat_scenario.test.ts` |
| Inline `/higher of.*mundane.*magical/i` regex on compiled strikes (`ability_adapter.ts:589-590`) | `Boolean(compiled.useHigherPower)` | Single source of truth in compiler IR for compiled actions. | `combat_scenario.test.ts` + full `vitest` suite |

## 5. Helper-Body & Cross-Ref Spot-Checks

- `adaptActiveAbilityToActionSpec` (`ability_adapter.ts:562`): `compiled ? compiled.cooldown || cooldownHint : fallback!.cooldown` lets `cooldownHint` override `compiled.cooldown === 0`.
- `adaptActiveAbilityToActionSpec` (`ability_adapter.ts:588`): `parseExtraDamageComponents` runs unconditionally for strikes even when `compiled` is non-null, unlike `parseWeaponMultiplier`/`parseGlobalMultiplier` which are already gated by `!compiled`.
- `extractStructuredFallback` (`ability_adapter.ts:486`): only caller of `parseCooldownHint` besides line 545. The `dealt damage to you since your last turn` branch (`ability_adapter.ts:359`) has 0 matches in `typescript/src/abilities`.
- `enrichCompiledAttackFromAbility` (`ability_adapter.ts:713-716`): already implements `ability.scaling === 'damage' && excessRank > 0 -> extraDamageFlat = 2 * excessRank`, confirming exact formula parity.
- `explain_character_formatters.ts:129-131`: only caller printing `cd=${action.cooldown}`.

## 6. Prior-Art / Cross-Repo Pitfalls

- `unify_combat_ir_pipeline_reference.md` (completed earlier on 2026-12-31): removed `compiler_adapter.ts` and made `buildSnapshotForCreature` skip `adaptActiveAbilityToActionSpec` for actions owned by `compiledArchetypeActions`. However, `adaptActiveAbilityToActionSpec` is still called for non-archetype compiled maneuvers/spells (like `Steady Slam` on `Barbarian 11`), which is why `parseCooldownHint` still fired on compiled actions.

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  - Keep `extractStructuredFallback`, `parseWeaponMultiplier`, and `parseGlobalMultiplier` scoped to `!compiled` rather than deleting them in this plan (chosen via user quiz on 2026-12-31; keeps monster/synthetic test abilities working without expanding scope).
  - Surface `conditionalExtra` in `explain_character_formatters.ts` as a compact flag (`onInjury+fort->dazed`) rather than leaving it hidden.
  - Lower `brief_cooldown`, `barrier_cooldown`, and `ice_crystal.alsoBarrierCooldown` in `action_lower.ts` rather than trying to make the regex in `parseCooldownHint` "smarter".
- **Multi-Part LOC Headroom:**
  - `typescript/src/combat/ability_adapter.ts`: `839` lines → `~815` lines (cleaner compiled/legacy split).
  - `typescript/src/compiler/lower/action_lower.ts`: `1,190` lines → `~1,208` lines (+18 lines for `resolveCostCooldown`).
  - `typescript/src/scripts/explain_character_formatters.ts`: `1,070` lines → `~1,092` lines (+22 lines for `formatConditionalExtraFlag`).
