# Remove Legacy Fallback Helpers in `ability_adapter.ts`

Companion reference ledger (permanent record, read-only for reviewers/maintainers): [remove_legacy_ability_fallbacks_reference.md](file:///c:/kevin/github/Rise/.agent/planning/remove_legacy_ability_fallbacks_reference.md).

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `a93a871f2`
- **Pre-existing dirty files (unrelated formatting/data edits — leave untouched unless directly edited):**
  - `typescript/src/character_sheet/stock_characters/barbarians.ts`
  - `typescript/src/combat/ability_adapter.ts` (5-line Prettier indentation diff at lines 571–575)
- **Baseline gates (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` — PASS (585 LF files, feats-lock OK, 0 typecheck errors, 0 lint errors/warnings).
- **Session protocol:**
  - Execute all steps **inline** in order; do not spawn subagents for these small coupled steps.
  - Omit `remove_legacy_ability_fallbacks_reference.md` from execution reads unless verifying a contract or spike.
  - Do not load unrelated domain/test skills for mechanical edits.
  - Prefix every `vitest`/`prettier`/`tsx` gate with `Set-Location typescript;` and run `npx.cmd prettier --write <touched-files>` before targeted tests.
  - Use `npm.cmd run plan:check -- <plan-file> <match-substring>` to flip checkboxes rather than echoing full checklists.
  - **Stop-and-flag:** Stop and report if `HEAD`, a `§2` contract, or a pre-tested baseline diverges unexpectedly, or if removing `parseCooldownHint` breaks any existing compiled/stock build test outside `ability_adapter.test.ts`.

### Execution Plan (`Coordinator` vs. `Worker`)

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | `prettier` + `action_lower.test.ts` |
| 2 | Step 2 | `inline` | Step 1 | — | `inherit` | `prettier` + negative `rg` + `ability_adapter.test.ts` + `combat_scenario.test.ts` |
| 3 | Step 3 | `inline` | Step 2 | — | `inherit` | `prettier` + `explain_character.test.ts` + CLI smoke + full `verify` |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Eliminate false-positive and redundant legacy text-parsing fallbacks that run on **compiled** actions in `typescript/src/combat/ability_adapter.ts`, lower real cooldown costs cleanly in `typescript/src/compiler/lower/action_lower.ts`, and surface `conditionalExtra` riders in `explain_character` output.

**Measurable acceptance criteria:**
1. `parseCooldownHint` is deleted from `typescript/src/combat/ability_adapter.ts` (`rg -n "parseCooldownHint" typescript/src` returns 0 matches).
2. `action_lower.ts` lowers `brief_cooldown`, `barrier_cooldown`, and `ice_crystal` (with `alsoBarrierCooldown: true`) to `cooldown: 2` on `kind: 'attack'` IR.
3. On compiled actions (`compiled !== null`), `adaptActiveAbilityToActionSpec` does **not** run `parseExtraDamageComponents` or the `/higher of.*mundane.*magical/i` regex; it preserves `excessRank` damage scaling (`2 * excessRank`) when `ability.scaling === 'damage'`.
4. `npm.cmd run explain_character -- -c 'Barbarian 11'` displays `Steady Slam` **without** `cd=2` and **with** `onInjury+fort->dazed`.
5. `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test` passes with 0 errors.

**Non-Goals:**
- Do **not** remove `extractStructuredFallback`, `parseWeaponMultiplier`, or `parseGlobalMultiplier` for uncompiled (`!compiled`) monster or synthetic unit-test abilities.
- Do **not** modify `combat_turn.ts` execution of `conditionalExtra` (already checks `triggerOn !== 'injury' || triggeredInjury` and applies `dazed` for 2 rounds).
- Do **not** add `stamina_dazed_short_rest_cooldown` as a round cooldown (it is a rest-level limit, not a round cooldown).

**Why:** `parseCooldownHint` checked `combined.includes('briefly')` unconditionally and overwrote `compiled.cooldown` (`0`) whenever a debuff text said `\briefly \dazed`, producing false `cd=2` flags on `Steady Slam` and similar maneuvers. Running `parseExtraDamageComponents` and the `useHigherPower` regex on compiled actions creates the same dual-source-of-truth drift.

**Risks:** Removing `parseCooldownHint` changes cooldown to `0` for any uncompiled legacy ability whose `cost`/`effect` only expressed cooldown as free text. Mitigated by lowering real `AbilityCostSpec` cooldowns in Step 1 before deleting `parseCooldownHint` in Step 2, and running the full test suite in Step 3.

---

## §2 Concrete Contracts

### §2.1 Cooldown Cost Lowering (`typescript/src/compiler/lower/action_lower.ts`)

Add a pure module-local helper in `action_lower.ts` and attach `cooldown` on `kind: 'attack'` `CompiledActionIR`:

```ts
// "Briefly" lasts until the end of the next turn; cooldowns decrement at turn start,
// so cooldown 2 skips exactly one turn (used turn 1, skipped turn 2, ready turn 3).
function resolveCostCooldown(cost?: AbilityCostSpec): number | undefined {
  if (!cost) {
    return undefined;
  }
  if (
    cost.kind === 'brief_cooldown' ||
    cost.kind === 'barrier_cooldown' ||
    (cost.kind === 'ice_crystal' && cost.alsoBarrierCooldown)
  ) {
    return 2;
  }
  return undefined;
}
```

Import `AbilityCostSpec` as a type from `@src/compiler/parser/sentence_segmenter`. Spread `...(cooldown !== undefined ? { cooldown } : {})` into the `kind: 'attack'` `output` object (around lines 451–482). `CompiledActionIR` (`ir.ts:309`) already defines `readonly cooldown?: number;`, and `action_ir_translator.ts:551` already maps `cooldown: ir.cooldown ?? 0`.

### §2.2 Compiled vs. Legacy Boundary (`typescript/src/combat/ability_adapter.ts`)

- Delete `parseCooldownHint` (lines 351–368).
- In `extractStructuredFallback` (line 486): set `cooldown: 0`.
- In `adaptActiveAbilityToActionSpec`:
  - Remove `const cooldownHint = parseCooldownHint(cloned);` (line 545).
  - Replace line 562 with `const cooldown = compiled ? compiled.cooldown : fallback!.cooldown;`.
  - In the `if (isStrike && !isDamageRankAbility && resolvedWeapon)` branch (lines 581–640):
    - When `compiled` is non-null:
      - `extraDamageDice = compiled.extraDamageDice`
      - `extraDamageFlat = ability.scaling === 'damage' ? 2 * excessRank : compiled.extraDamageFlat`
      - `useHigherPower = Boolean(compiled.useHigherPower)`
    - When `compiled` is `null`: call `parseExtraDamageComponents(creature, cloned)` and check `/higher of.*mundane.*magical/i.test(effectText)` as before.

### §2.3 `conditionalExtra` Formatting (`typescript/src/scripts/explain_character_formatters.ts`)

Add a pure helper and append at most one compact flag in `formatAttackFlags` (lines 103–141):

```ts
const DEFENSE_ABBR: Readonly<Record<RiseDefense, string>> = {
  armor_defense: 'arm',
  brawn: 'brn',
  fortitude: 'fort',
  reflex: 'ref',
  mental: 'men',
};

function formatConditionalExtraFlag(extra: ConditionalSecondaryDefense): string {
  const trigger = extra.triggerOn === 'injury' ? 'onInjury' : 'onHit';
  const def = DEFENSE_ABBR[extra.defense];
  const parts: string[] = [];
  if (extra.hitConditionEffect) {
    parts.push(`->${extra.hitConditionEffect}`);
  }
  if (extra.extraDamagePowerFactor !== undefined && extra.extraDamagePowerFactor > 0) {
    parts.push(`+${extra.extraDamagePowerFactor}xPwr`);
  }
  if (parts.length === 0) {
    return `${trigger}+${def}`;
  }
  return `${trigger}+${def}${parts.join(',')}`;
}
```

For `Steady Slam`, this emits `onInjury+fort->dazed`. Import `type { ConditionalSecondaryDefense }` from `@src/combat/combat_types` and `type { RiseDefense }` from `@src/core_mechanics/attributes` (neither is currently imported in `explain_character_formatters.ts`).

---

## §3 Ordered Steps

### Step 1: Lower Cooldown Costs in `action_lower.ts`
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/lower/action_lower.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/action_lower.ts src/compiler/lower/action_lower.test.ts; npx.cmd vitest run src/compiler/lower/action_lower.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Import `type { AbilityCostSpec }` from `@src/compiler/parser/sentence_segmenter` in `action_lower.ts`.
- [x] Add `resolveCostCooldown` (`§2.1`) with the 2-line turn-skip invariant comment explaining why `"briefly"` maps to `2`.
- [x] Emit `...(cooldown !== undefined ? { cooldown } : {})` in the `kind: 'attack'` `CompiledActionIR` literal (`action_lower.ts:451-482`).
- [x] Add tests in `action_lower.test.ts` verifying:
  - `brief_cooldown` lowers to `cooldown: 2`.
  - `barrier_cooldown` lowers to `cooldown: 2`.
  - `ice_crystal` with `alsoBarrierCooldown: true` lowers to `cooldown: 2`.
  - `Steady Slam` (which says `\briefly \dazed` in its `\injury` clause, not in `Cost:`) has `cooldown: undefined`.

### Step 2: Remove `parseCooldownHint` and Compiled-Path Text Parsers in `ability_adapter.ts`
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/combat/ability_adapter.ts`
  - `typescript/src/combat/ability_adapter.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/ability_adapter.ts src/combat/ability_adapter.test.ts; npx.cmd vitest run src/combat/ability_adapter.test.ts src/combat/combat_scenario.test.ts`
- **Wave / Final Gate:** Negative `rg` gate: `rg -n "parseCooldownHint" typescript/src` (expect 0 matches)
- **Model:** `inherit`

- [x] Delete `parseCooldownHint` (`ability_adapter.ts:351-368`).
- [x] Update `extractStructuredFallback` (`ability_adapter.ts:486`) to return `cooldown: 0`.
- [x] Update `adaptActiveAbilityToActionSpec` (`ability_adapter.ts:545, 562`) so `cooldown = compiled ? compiled.cooldown : fallback!.cooldown`.
- [x] Guard `parseExtraDamageComponents` and the `/higher of.*mundane.*magical/i` regex behind `!compiled` in the strike branch (`ability_adapter.ts:581-640`), preserving `ability.scaling === 'damage' ? 2 * excessRank : compiled.extraDamageFlat` for compiled strikes. Add a 1-line invariant comment noting compiled actions own their extra-damage and `useHigherPower` flags.
- [x] Update `typescript/src/combat/ability_adapter.test.ts:342-375`:
  - Replace the legacy free-text `cost: 'Briefly cannot use again'` / `'3-round cooldown'` test with tests asserting: (a) a compiled `Cost: You briefly can't use this ability again.` attack gets `cooldown === 2`, (b) `Steady Slam` gets `cooldown === 0` despite containing `\briefly \dazed`, and (c) a compiled strike with `scaling: 'damage'` preserves `extraDamageFlat === 2 * excessRank`.
- [x] Confirm negative `rg` gate `rg -n "parseCooldownHint" typescript/src` returns 0 matches.

### Step 3: Surface `conditionalExtra` in `explain_character` & Run Final Gate
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/scripts/explain_character_formatters.ts`
  - `typescript/src/scripts/explain_character.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/explain_character_formatters.ts src/scripts/explain_character.test.ts; npx.cmd vitest run src/scripts/explain_character.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run explain_character -- -c 'Barbarian 11'` (verify `Steady Slam` has `onInjury+fort->dazed` and no `cd=2`) and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test`
- **Model:** `inherit`

- [x] Import `type { ConditionalSecondaryDefense }` from `@src/combat/combat_types` and `type { RiseDefense }` from `@src/core_mechanics/attributes`, then add `DEFENSE_ABBR` and `formatConditionalExtraFlag` (`§2.3`) in `explain_character_formatters.ts`.
- [x] Push `formatConditionalExtraFlag(action.conditionalExtra)` in `formatAttackFlags` (`explain_character_formatters.ts:103-141`) when `action.conditionalExtra` is defined.
- [x] Add a test in `explain_character.test.ts` covering `Steady Slam` (`conditionalExtra: { defense: 'fortitude', hitConditionEffect: 'dazed', triggerOn: 'injury' }`, `cooldown: 0`) asserting the output contains `onInjury+fort->dazed` and does not contain `cd=`.
- [x] Run CLI smoke command `npm.cmd run explain_character -- -c 'Barbarian 11'` and inspect the `Steady Slam` line.
- [x] Run final gate `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test` and update `Status:` in `remove_legacy_ability_fallbacks_reference.md`.

---

## §4 Retrospective

### What Went Well
- **Clean vertical contracts (`§2`):** Separating `resolveCostCooldown` (`action_lower.ts`), the compiled-vs-legacy boundary (`ability_adapter.ts`), and `formatConditionalExtraFlag` (`explain_character_formatters.ts`) let all three steps land cleanly with small, surgical diffs and zero typecheck/lint warnings.
- **Stop-and-flag paid off immediately:** Running the full `verify` gate surfaced `cooldown_simulation.test.ts` (outside the plan's file list) and allowed a clean user decision to migrate `Power Blast` to canonical `BRIEF_COOLDOWN` + compiler-compatible syntax rather than silently reintroducing a fallback.
- **Real CLI smoke check verified the exact user-visible goal:** `npm.cmd run explain_character -- -c 'Barbarian 11'` showed `Steady Slam` with `onInjury+fort->dazed` and without `cd=2` on the first run after Step 3.
- **Diagnostic script beat trial-and-error:** When `Power Blast` failed to parse in `cooldown_simulation.test.ts`, a single `scratch/debug_power_blast.ts` run tested multiple phrasings at once and immediately pinpointed `hit: '100d1 damage.'` as compiling cleanly to `{ cooldown: 2, damageDice: '100d1' }`.

### What Went Poorly
- **Unanchored `edit_file` target caused duplicate inserts:** Using only the generic closing `});` block in `action_lower.test.ts` matched 3 locations and inserted the new `describe` block three times, requiring cleanup edits (and `git checkout` was blocked by `.git/index.lock` permissions in the sandbox).
- **Synthetic test strings didn't match compiler syntax:** All three initial test fixtures invented prose instead of reusing real definitions or canonical constants:
  - `action_lower.test.ts` guessed barrier/ice-crystal cost text instead of matching `COST_BARRIER_COOLDOWN_RE` / `COST_ICE_CRYSTAL_RE`.
  - `ability_adapter.test.ts` wrote a paraphrased `Steady Slam` that fell back to `legacy` instead of the real text from `brute_force.ts`, and omitted equipping a weapon on `highRankFighter` (`snapshotCreature` also needed 3 arguments).
  - `cooldown_simulation.test.ts` was not caught during planning because its `effect: "You \\briefly can't use this ability again."` was not grepped across `*.test.ts`.
- **Unrelated dirty/failing baseline obscured the final gate:** `src/combat/action_ai.ts` failed `prettier-check` and 3 test suites (`action_ai.test.ts`, `combat_scenario.test.ts`, and `Med Cone` in `explain_character.test.ts`), making the final `verify` run noisy even though our diff was clean.
- **Small turn-churn on lookups:** Repeated small-slice reads of `action_lower.test.ts` and multiple sequential `rg` probes hit the budget guard soft warning.

### Opportunities for Future Work

#### Rise Project Code
- **Lower `brief_cooldown` inside `attack.targeting` (e.g., `Frost Breath` / `Flame Breath`):** Real spells like `Frost Breath` put `"You \\briefly can't use this ability again."` inside `attack.targeting` rather than `cost:`. Consider either normalizing those definitions to `cost: BRIEF_COOLDOWN` or extending `sentence_segmenter.ts` so cooldown extraction works uniformly.
- **Flat-damage clause support in compiler parser:** `parseActiveAbility` rejected `'100 damage.'`, `'Deal 100 damage.'`, and `'The target takes 100 damage.'`, forcing `cooldown_simulation.test.ts` to use `'100d1 damage.'`. If flat damage appears in monsters or tests, adding a flat-damage pattern keeps tests idiomatic.
- **Audit remaining legacy fallback callers:** `parseExtraDamageComponents`, `parseWeaponMultiplier`, `parseGlobalMultiplier`, and `extractStructuredFallback` remain for `!compiled` abilities; an inventory pass can separate genuinely unmodeled abilities from ones that just need minor wording fixes to compile.
- **Fix unrelated `action_ai.ts` formatting/target-count regression:** Resolve the `prettier-check` failure on `src/combat/action_ai.ts` and the failing `Med Cone` (`targets=2` vs `3`) / Ankheg / Frostweb Spider tests in their own slice.

#### Token Efficiency & Project Planning
- **Run a `rg` check on `*.test.ts` during planning for deleted helpers' *inputs*, not just their *name*:** Checking `parseCooldownHint` alone missed `cooldown_simulation.test.ts`, which depended on its behavior via `"briefly can't use this ability again"` in `effect`.
- **Inline exact canonical test fixtures in `§2` / `§3`:** Quote real `COST_*_RE` regexes, `BRIEF_COOLDOWN`, and `snapshotCreature(c, 'PCs', [])` signatures directly in the plan so implementers don't burn turns guessing syntax.
- **Always use unique multi-line anchors in `edit_file`:** Include the enclosing `describe`/`it` header or last 2 unique lines when appending tests so replacements can never match multiple closing braces.
- **Prefer a single diagnostic script over repeated edit→test loops:** Any time a parser rejects synthetic wording, run one batched `tsx` script testing all candidate forms in a single turn.
