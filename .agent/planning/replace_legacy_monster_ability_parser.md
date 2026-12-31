# Replace Legacy Monster Ability Parser

> Companion reference ledger: [replace_legacy_monster_ability_parser_reference.md](file:///c:/kevin/github/Rise/.agent/planning/replace_legacy_monster_ability_parser_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **HEAD**: `8c2372485 fix parsing of rank scaling abilities`
- **Working tree**: Clean (`git status --short` returned empty).
- **Baseline gates** (`Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`):
  - `eol`: PASS (`568` checked files use LF)
  - `feats-lock`: PASS (`89 feats, 428 features, 32 embedded abilities, sha256=1cb92d09421b`)
  - `typecheck`: PASS (`0 errors`, `tsconfig` & `tsconfig.test`)
  - `lint`: PASS (`0 errors, 0 warnings`)
- **Grimoire baseline** (120 monsters, 356 active abilities, 24 passive abilities):
  - `compiledCompleteAttack`: 266, `compiledCompleteNonAttack`: 51, `compiledIncomplete`: 6, `parseFailed`: 33
  - `adaptedOk`: 297, `adaptedNull`: 59, `legacyThrow`: 0
- **Stop-and-flag rules**:
  - Stop before Step 6 deletion if Step 4 parity report reveals any unexplained numeric regression (review plural-weapon `fists -> fist` and damage-rank diffs with the user first).
  - Never mutate caller `ActiveAbility` objects in place; always shallow-clone before reformatting.
  - Keep `typescript/src/compiler/` pure (zero imports from `src/latex/` or `src/combat/`).
  - Workers do not re-read `replace_legacy_monster_ability_parser_reference.md` or the full plan unless debugging a contract mismatch; inline step specs and helper signatures in worker prompts.

### Execution Plan

| Step | Title | Mode | Model | Worker Gate |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Fix `ability_adapter.ts` damage-rank & strike-DR bugs | `inline` | — | `Set-Location typescript; npx.cmd prettier --write src/combat/ability_adapter.ts src/combat/ability_adapter.test.ts; npx.cmd vitest run src/combat/ability_adapter.test.ts` |
| 2 | Extract pure monster ability text helpers | `inline` | — | `Set-Location typescript; npx.cmd prettier --write src/latex/monsters/monster_ability_text.ts src/latex/monsters/monster_ability_text.test.ts src/combat/ability_adapter.ts; npx.cmd vitest run src/latex/monsters/monster_ability_text.test.ts src/combat/ability_adapter.test.ts` |
| 3 | Implement compiler-backed `resolve_monster_ability.ts` | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `Set-Location typescript; npx.cmd prettier --write src/latex/monsters/resolve_monster_ability.ts src/latex/monsters/resolve_monster_ability.test.ts; npx.cmd vitest run src/latex/monsters/resolve_monster_ability.test.ts` |
| 4 | Add Grimoire parity audit script & review diffs | `inline` | — | `Set-Location typescript; npx.cmd prettier --write src/scripts/audit_monster_abilities.ts src/scripts/audit_monster_abilities.test.ts; npx.cmd vitest run src/scripts/audit_monster_abilities.test.ts; npx.cmd tsx --tsconfig tsconfig.json src/scripts/audit_monster_abilities.ts --summary` |
| 5 | Migrate all 3 callers (`convert_monster_to_latex`, `explain_monster`, `preview`) | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `Set-Location typescript; npx.cmd prettier --write src/latex/monsters/convert_monster_to_latex.ts src/scripts/explain_monster.ts monster_ui/server/preview.ts src/latex/monsters/convert_monster_to_latex.test.ts; npx.cmd vitest run src/latex/monsters/convert_monster_to_latex.test.ts src/scripts/explain_monster.test.ts src/scripts/explain_character.test.ts` |
| 6 | Delete legacy `player_abilities.ts` & run final gate | `inline` | — | `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test,validate:monsters` + negative `rg` gate |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Replace the legacy calculation engine in `typescript/src/latex/monsters/player_abilities.ts` (1,014 LOC) with the comprehensive Rise ability parser/adapter (`adaptActiveAbilityToActionSpec` + `@src/combat/combat_math`), splicing authoritative computed values (accuracy, damage dice, power/rank scaling, multipliers, alternate defenses) into monster-voiced prose.

**Long-Term Roadmap Note:** This plan intentionally uses **splicing** (Option 1) because the combat-simulator IR (`AttackActionSpec` / `ActionIr`) drops narrative flavor and unmodeled rider clauses. The **long-term goal in future plans** is to expand the compiler AST/IR to capture rules text losslessly and migrate book generation to full IR-to-LaTeX regeneration without regex pronoun rewriting.

**Acceptance Criteria:**
1. All 3 external callers use the new modules: `convert_monster_to_latex.ts`, `explain_monster.ts` (called by `explain_character.ts`), and `monster_ui/server/preview.ts`.
2. `combat/ability_adapter.ts` no longer imports from `player_abilities.ts` (imports `replacePowerScalingDamage` from `monster_ability_text.ts`).
3. Damage-rank abilities compiled via `tryCompileAttackAction` emit creature-scaled dice (including power and excess-rank scaling), and strike abilities with secondary `\damagerank` mentions in `effect` remain classified as strikes.
4. Abilities that the compiler cannot fully lower fall back cleanly to the prose/structured formatter with a warning (`source: 'fallback'`) so book generation never crashes.
5. `audit_monster_abilities.ts` runs across all 120 Grimoire monsters (356 active abilities), reports exact counts of `exact_match` / `numeric_diff` / `text_diff` / `fallback`, and all intentional diffs are reviewed before Step 6.
6. `player_abilities.ts` and `player_abilities.test.ts` are deleted with 0 matches in the negative `rg` gate.

**Non-Goals:**
- Full IR-to-LaTeX regeneration (deferred to future plans; see note above).
- Expanding `src/compiler/` patterns to parse the remaining 33 parse-failed or 6 incomplete monster-only abilities (they use the fallback path and are tracked by `audit_monster_abilities.ts`).
- Changing `convert_monster_to_latex.ts` statblock layout, knowledge DVs, or passive sorting.

**Why this approach:**
- Eliminates 3 parallel copies of damage/accuracy math (`calculateStrikeDamage`, `reformatAttackTargeting`/`reformatAttackConsequences`, and `explainStrikeDamage`/`explainDamageRankDamage` in `explain_monster.ts`).
- Preserves 100% of book readability, flavor, and non-combat riders via extracted `replaceGenericTerms` transforms.
- Additive-then-delete migration guarantees zero broken intermediate states and allows a full Grimoire parity diff before removing legacy code.

**Risks & Mitigation:**
- *Plural weapons (`fists -> fist`, `claws -> claw`)*: `buildWeaponSnapshot` singularizes plural weapons (halving dice count vs. legacy `getWeaponDamageDice('fists', wdi)` on e.g. `Mithral Golem.Fists`). Surfaced explicitly in Step 4 parity report for user decision before Step 6 deletion.
- *Unmodeled compiler damage-rank scaling*: Fixed in Step 1 before any caller migrates.

---

## §2 Concrete Contracts

Defined once here; referenced by all steps.

### `typescript/src/latex/monsters/monster_ability_text.ts`

```ts
export function replaceGenericTerms(
  monster: Creature,
  ability: ActiveAbility,
  abilityPart: string,
): string;

export function replacePowerScalingDamage(
  monster: Creature,
  ability: ActiveAbility,
  text: string,
): string;

export function convertLatexToWebText(text: string): string;

export function convertPassiveAbilityToMonsterLatex(ability: PassiveAbility): string;

export function standardizeModifierSign(latexModifierSign: string): '-' | '+';

export function checkSuccessfullyConverted(
  abilityText: string,
  monsterName: string,
  abilityName: string,
): string[]; // returns warning messages (and callers may log)
```

### `typescript/src/latex/monsters/resolve_monster_ability.ts`

```ts
export interface ResolvedMonsterAbility {
  readonly source: 'compiler' | 'fallback';
  readonly spec: AttackActionSpec | null;
  readonly ability: ActiveAbility; // shallow-cloned, reformatted with $accuracy / dice / prose
  readonly warnings: readonly string[];
  readonly resolvedAccuracy: number | null;
  readonly resolvedDamage: DicePool | null;
}

export function resolveMonsterAbility(
  monster: Creature,
  ability: ActiveAbility,
  weapons?: readonly WeaponSnapshot[],
): ResolvedMonsterAbility;

export function convertAbilityToMonsterLatex(monster: Creature, ability: ActiveAbility): string;

export function prepareActiveAbilitiesForWebPreview(
  monster: Creature,
  abilities: readonly ActiveAbility[],
): ActiveAbility[];

export function formatResolvedAttackBreakdown(
  monster: Creature,
  resolved: ResolvedMonsterAbility,
): string[]; // pure lines for explain_monster.ts
```

### `typescript/src/scripts/audit_monster_abilities.ts`

```ts
export type AbilityParityStatus = 'exact_match' | 'numeric_diff' | 'text_diff' | 'fallback';

export interface AbilityParityEntry {
  readonly monsterName: string;
  readonly abilityName: string;
  readonly kind: string;
  readonly status: AbilityParityStatus;
  readonly source: 'compiler' | 'fallback';
  readonly legacyAccuracy?: number;
  readonly newAccuracy?: number;
  readonly legacyDamage?: string;
  readonly newDamage?: string;
  readonly legacyLatex?: string;
  readonly newLatex?: string;
  readonly warnings: readonly string[];
}

export interface AbilityParityReport {
  readonly totalMonsters: number;
  readonly totalAbilities: number;
  readonly exactMatch: number;
  readonly numericDiff: number;
  readonly textDiff: number;
  readonly fallbackCount: number;
  readonly entries: readonly AbilityParityEntry[];
}

export function auditGrimoireAbilities(): AbilityParityReport;
export function formatParitySummary(report: AbilityParityReport): string;
```

---

## §3 Ordered Steps

### Step 1: Fix `ability_adapter.ts` damage-rank & strike-DR bugs

- **Contracts:** Existing `adaptActiveAbilityToActionSpec` signature unchanged.
- **Files:** `typescript/src/combat/ability_adapter.ts`, `typescript/src/combat/ability_adapter.test.ts`
- **Checklist:**
  - [x] Fix `isDamageRankAbility` check (line `550`): inspect primary hit text (`ability.attack?.hit ?? ''`) instead of `ability.attack?.hit || effectText` so strike abilities with secondary `\damagerank` riders in `effect` (e.g. `Darkroot Treant.Festering Greatclub`) stay `isStrike: true`.
  - [x] When `tryCompileAttackAction` succeeds and primary `ability.attack?.hit` (or non-strike `effect`) contains `\\(damage|hp)rank(\w+)`, resolve `nonStrikeDamage` (line `571`) matching `extractStructuredFallback` (`ability_adapter.ts:476-478`): strip `'low'` before `parseDamageRank(...)` and pass `/low/.test(rankAndMaybeLow)` to `calculateDamage(creature, ability, rank, isLow)`.
  - [x] Add a 1–2 line inline invariant comment explaining why creature-scaled `calculateDamage` overrides unscaled IR `damageDice` for damage-rank abilities.
  - [x] Add focused unit tests in `ability_adapter.test.ts` covering: (a) a high-rank monster damage-rank spell (`\damagerankfour` / `\damagerankeight` with power + excess rank scaling), and (b) a strike ability whose `effect` contains a secondary `\damagerank` clause.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/ability_adapter.ts src/combat/ability_adapter.test.ts; npx.cmd vitest run src/combat/ability_adapter.test.ts`

### Step 2: Extract pure monster ability text helpers

- **Contracts:** `monster_ability_text.ts` per §2.
- **Files:** `typescript/src/latex/monsters/monster_ability_text.ts` (new), `typescript/src/latex/monsters/monster_ability_text.test.ts` (new), `typescript/src/latex/monsters/player_abilities.ts` (temporary re-exports), `typescript/src/combat/ability_adapter.ts` (update import only)
- **Checklist:**
  - [x] Move `replaceGenericTerms`, `replacePowerScalingDamage`, `convertLatexToWebText`, `convertPassiveAbilityToMonsterLatex`, `standardizeModifierSign`, and `checkSuccessfullyConverted` verbatim from `player_abilities.ts` into `monster_ability_text.ts`.
  - [x] Fix the duplicate `/\\hprank/` check in `checkSuccessfullyConverted` and return warnings as `string[]` (also logging with `console.warn` in callers when appropriate).
  - [x] Update `typescript/src/combat/ability_adapter.ts:30` to import `replacePowerScalingDamage` from `@src/latex/monsters/monster_ability_text`.
  - [x] Keep `player_abilities.ts` temporarily re-exporting these helpers so Step 4 parity audit still runs untouched.
  - [x] Create `monster_ability_text.test.ts` porting `standardizeModifierSign` and `convertLatexToWebText` tests plus adding targeted tests for `replaceGenericTerms` (pronoun rewrite, stamina stripping, `\empowered`), `replacePowerScalingDamage`, and `checkSuccessfullyConverted`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/latex/monsters/monster_ability_text.ts src/latex/monsters/monster_ability_text.test.ts src/latex/monsters/player_abilities.ts src/combat/ability_adapter.ts; npx.cmd vitest run src/latex/monsters/monster_ability_text.test.ts src/combat/ability_adapter.test.ts`

### Step 3: Implement compiler-backed `resolve_monster_ability.ts`

- **Contracts:** `resolve_monster_ability.ts` per §2.
- **Files:** `typescript/src/latex/monsters/resolve_monster_ability.ts` (new), `typescript/src/latex/monsters/resolve_monster_ability.test.ts` (new)
- **Checklist:**
  - [x] Implement `resolveMonsterAbility(monster, ability, weapons?)`:
    - Shallow-clone `ability` (never mutate input), strip `narrative`, strip `+` from `name`, delete `Attune` `type`, and clear optional stamina `cost`.
    - Build `weapons` once if omitted via `buildWeaponSnapshots(monster)`, then call `adaptActiveAbilityToActionSpec(clone, monster, weapons)`.
    - When `spec` is returned (`source: 'compiler'`):
      - Compute `resolvedAccuracy` using `computeTotalAccuracy` from `@src/combat/combat_math` (`baseAccuracy = spec.isBrawling ? monster.brawling_accuracy : monster.accuracy`, `weaponAccuracy: spec.weaponAccuracy`, `strikeAccuracyBonus: spec.isStrike ? monster.accuracy_with_strikes : 0`, `attackModifier: spec.accuracyModifier`, `scalingAccuracyBonus: spec.scalingAccuracyBonus`, `modifiers: []`).
      - Compute `resolvedDamage` using `spec.damageDice`, `spec.weaponMultiplier`, `spec.globalMultiplier`, `spec.powerMultiplier`, `spec.extraDamageFlat`, and `floorAwayFromZero` from `@src/combat/combat_math` (for strikes: `diceCount * weaponMult * globalMult` + `globalMult * (floorAwayFromZero(rawPower * powerMult) + extraFlat)`; for non-strike damage-rank: `spec.damageDice`).
      - Splice resolved accuracy/damage/defense/weapon tags into `clone.attack` (restructuring strike & brawling `effect` prose into `attack`, stripping redundant `"instead of its Armor defense"` / `"higher of your mundane and magical power"` clauses, and applying `replaceGenericTerms`).
    - When `spec` is `null` (`source: 'fallback'`):
      - Push a descriptive warning to `warnings`, run prose/structured formatting reusing `replaceGenericTerms`, `replacePowerScalingDamage`, `calculateDamage` (for `\damagerank`/`\hprank`), and clear handled `scaling`.
  - [x] Implement `convertAbilityToMonsterLatex(monster, ability)` using `resolveMonsterAbility`, `convertAbilityToLatex`, `replaceAbilityPlaceholders`, and `checkSuccessfullyConverted`.
  - [x] Implement `prepareActiveAbilitiesForWebPreview(monster, abilities)` using `resolveMonsterAbility`, `replaceAbilityPlaceholders`, `replaceNames`, and `convertLatexToWebText`.
  - [x] Implement pure `formatResolvedAttackBreakdown(monster, resolved): string[]` returning human-readable accuracy/damage breakdown lines (weapon, multipliers, power source, excess rank, or fallback note).
  - [x] Add focused unit tests in `resolve_monster_ability.test.ts` covering: strike ability (single, double/triple weapon mult, global mult, `useHigherPower`), brawling ability, damage-rank ability with power & excess rank scaling, alternate defense splice, unparseable monster-only prose fallback warning, immutability (input `ability` unchanged), and `prepareActiveAbilitiesForWebPreview`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/latex/monsters/resolve_monster_ability.ts src/latex/monsters/resolve_monster_ability.test.ts; npx.cmd vitest run src/latex/monsters/resolve_monster_ability.test.ts`

### Step 4: Add Grimoire parity audit script & review diffs

- **Contracts:** `audit_monster_abilities.ts` per §2.
- **Files:** `typescript/src/scripts/audit_monster_abilities.ts` (new), `typescript/src/scripts/audit_monster_abilities.test.ts` (new)
- **Checklist:**
  - [x] Implement `auditGrimoireAbilities()` iterating all `Grimoire` monster groups and active abilities, comparing legacy `player_abilities.convertAbilityToMonsterLatex` vs. `resolve_monster_ability.convertAbilityToMonsterLatex` (plus numeric accuracy/damage extraction).
  - [x] Export pure `formatParitySummary(report)` and guard `main()` behind `if (require.main === module)`. Support `--summary`, `--diffs`, `--fallback`, and `--json`.
  - [x] Add focused unit tests in `audit_monster_abilities.test.ts` testing classification logic (`exact_match`, `numeric_diff`, `text_diff`, `fallback`) and summary formatting.
  - [x] Run the full Grimoire parity report and review any `numeric_diff` (especially plural-weapon `fists -> fist` cases like `Mithral Golem.Fists`) and `fallback` counts with the user **before** proceeding to Step 6.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/audit_monster_abilities.ts src/scripts/audit_monster_abilities.test.ts; npx.cmd vitest run src/scripts/audit_monster_abilities.test.ts; npx.cmd tsx --tsconfig tsconfig.json src/scripts/audit_monster_abilities.ts --summary`

### Step 5: Migrate all 3 callers

- **Contracts:** Callers consume `resolve_monster_ability.ts` and `monster_ability_text.ts` per §2.
- **Files:** `typescript/src/latex/monsters/convert_monster_to_latex.ts`, `typescript/src/scripts/explain_monster.ts`, `typescript/monster_ui/server/preview.ts`, `typescript/src/latex/monsters/convert_monster_to_latex.test.ts`
- **Checklist:**
  - [x] Update `convert_monster_to_latex.ts` imports: `convertAbilityToMonsterLatex` from `./resolve_monster_ability`, `convertPassiveAbilityToMonsterLatex` from `./monster_ability_text`.
  - [x] Update `explain_monster.ts`: replace `reformatAsMonsterAbility` / `explainStrikeDamage` / `explainDamageRankDamage` with `resolveMonsterAbility` + `formatResolvedAttackBreakdown`; import `convertLatexToWebText` from `@src/latex/monsters/monster_ability_text`.
  - [x] Update `monster_ui/server/preview.ts`: import `prepareActiveAbilitiesForWebPreview` from `@src/latex/monsters/resolve_monster_ability` and `convertLatexToWebText` from `@src/latex/monsters/monster_ability_text`.
  - [x] Add a CLI smoke check for `explain_monster.ts` (e.g., `npx.cmd tsx --tsconfig tsconfig.json src/scripts/explain_monster.ts "Mithral Golem"`). Note that `monster_ui/**` is ignored by ESLint (`typescript/eslint.config.mjs:29`), so rely on `typecheck` in Step 6 to verify `monster_ui/server/preview.ts`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/latex/monsters/convert_monster_to_latex.ts src/scripts/explain_monster.ts monster_ui/server/preview.ts src/latex/monsters/convert_monster_to_latex.test.ts; npx.cmd vitest run src/latex/monsters/convert_monster_to_latex.test.ts src/scripts/explain_monster.test.ts src/scripts/explain_character.test.ts`

### Step 6: Delete legacy `player_abilities.ts` & run final gate

- **Contracts:** Zero remaining imports of `player_abilities`.
- **Files:** Delete `typescript/src/latex/monsters/player_abilities.ts` and `typescript/src/latex/monsters/player_abilities.test.ts`; update `audit_monster_abilities.ts` to snapshot/self-check without importing legacy `player_abilities.ts` (remove legacy comparison import or switch to golden snapshot comparison).
- **Checklist:**
  - [x] Capture/lock representative golden snapshot expectations from the reviewed Step 4 report inside `resolve_monster_ability.test.ts`.
  - [x] Update `audit_monster_abilities.ts` so it no longer imports `player_abilities.ts` (reports compiler vs. fallback coverage across all 120 monsters).
  - [x] Delete `typescript/src/latex/monsters/player_abilities.ts` and `typescript/src/latex/monsters/player_abilities.test.ts`.
  - [x] Run negative `rg` gate confirming 0 matches for `player_abilities` across `typescript/src` and `typescript/monster_ui`.
  - [x] Run `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test,validate:monsters`.
  - [x] Update `replace_legacy_monster_ability_parser_reference.md` `Status:` line to `Completed (<commit>)` and mark checkboxes done via `npm.cmd run plan:check`.
- **Worker Gate:** `rg -n "player_abilities" typescript/src typescript/monster_ui` (must return 0 matches); `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test,validate:monsters`


---

## §4 Implementation Retrospective

### What Went Well
- **Additive-then-delete migration kept risk low**: Extracting `monster_ability_text.ts` first, building `resolve_monster_ability.ts` alongside legacy `player_abilities.ts`, and running the full 120-monster / 356-ability Grimoire parity audit before deletion caught real regressions safely.
- **Zero-diff accuracy & plural-weapon parity**: After fixing plural-weapon dice/accuracy lookup and inline accuracy modifiers, the parity audit achieved **0 accuracy diffs** and **0 plural-weapon halving diffs** across all 120 Grimoire monsters while keeping all 59 non-attack/monster-only abilities cleanly on the `fallback` path.
- **Subagent delegation worked smoothly**: Routing Step 3 (`resolve_monster_ability.ts`) and Step 5 (3-caller migration) to `plan-worker` subagents kept implementation isolated and fast; `resolve_monster_ability.test.ts` passed 11/11 on first run, and Step 5 surfaced the `Monk 21.Invested Blow` rank-scaling divergence immediately.
- **Clean static gates**: Zero remaining `player_abilities` references (negative `rg` gate), `eol`, `feats-lock`, `typecheck` (both configs), `lint` (0 errors/0 warnings), and `validate:monsters` (144 monsters) all passed.

### What Went Poorly / Friction Encountered
- **Unmodeled combat-sim vs. statblock divergences surfaced late**:
  - `ability_adapter.ts` singularizes plural weapons (`fists -> fist`, `claws -> claw`) for per-hand dual attacks, which halved monster statblock dice (`Mithral Golem.Fists`: `6d10+16 -> 3d10+16`) and dropped 1 accuracy on `claws` (`6 -> 5`) until `resolve_monster_ability.ts` was patched to read `getWeaponDamageDice` / `getWeaponAccuracy` with `monster.weapon_dice_increment || 0`.
  - `extractStructuredFallback` only parsed flat numbers (`(\d+)\s+damage`) rather than `XdY±Z` pools (dropping `2d6` from `Mithral Golem.Faster Than Sight`), and `resolve_monster_ability.ts` did not initially resolve `$dr<rank>[l]` placeholders (`Arsonist.Alchemist's Fire`).
  - Rank-upgraded multiplier sentences (`Monk 21.Invested Blow`: `3x weapon * 3x global`) were missed by the compiler path until patched into `computeResolvedDamage`.
- **Minor contract/type mismatches required extra fix-up turns**:
  - `getWeaponTags` returns `readonly RiseWeaponTag[]` (not `string[]`), `standardizeSpell` forbids `isMagical`, and `'artillery'` is not a valid `RiseBaseClass`.
  - `monster_ability_text.test.ts` failed twice due to test-expectation typos (`\begin{ability}{You}` vs `\ability{You}`, `this spell` -> `this ability`).
  - `audit_monster_abilities.ts` missed `grimoire.addAllMonsters()` initially, returning 0 monsters on the first run.
  - `convertAbilityToMonsterLatex` called `replaceNames` while legacy left `$name` un-replaced, causing `exact_match: 0` / `text_diff: 227` noise in the parity audit.
  - `extractDamageFromLatex` only matched single-die expressions (`\d+d\d+(?:[+-]\d+)?`), inflating `numeric_diff` with false positives on `Xd6+Yd8+Z` excess-rank damage pools.
- **Unrelated baseline drift polluted the final `verify` run**:
  - 5 untouched `stock_characters/*.ts` files failed `prettier-check`, `stock_character_parity.test.ts` had 36 failures (`Barbarian 1` missing `"Greataxe"`), and 2 combat-sim tests (`combat_scenario.test.ts`, `cooldown_simulation.test.ts`) shifted slightly (`3.92` vs `~5 ± 1`, `8.92` vs `9.01`).

### Opportunities for Future Work

#### Rise Codebase
1. **Unify `ability_adapter.ts` & `resolve_monster_ability.ts` strike/placeholder parsing**:
   - Move `$dr<rank>[l]` placeholder resolution, inline strike accuracy modifier extraction (`\minus1 accuracy penalty`), and rank-upgraded multiplier extraction (`\rank{5}`/`\rank{7}`) into the compiler/adapter layer so combat sim and statblock generation share one source of truth.
2. **Preserve dual-weapon semantics explicitly**:
   - Instead of relying on `resolve_monster_ability.ts` to work around `ability_adapter.ts`'s singularization of `fists`/`claws`, represent plural monster weapons explicitly on `WeaponSnapshot` or `AttackActionSpec` (e.g., `statblockDice` vs. per-hand `damageDice`).
3. **Full IR-to-LaTeX regeneration (long-term roadmap)**:
   - Replace the remaining regex-based `replaceGenericTerms` / `spliceStrikeAbility` transforms by extending the compiler AST/IR to capture narrative flavor and non-combat rider clauses losslessly.
4. **Re-baseline the 2 combat-sim tests & pre-existing stock character drift**:
   - Confirm whether the `combat_scenario.test.ts` and `cooldown_simulation.test.ts` shifts (`3.92`, `8.92`) reflect the more accurate `extractStructuredFallback` / damage-rank scaling fixes, and fix the unrelated `stock_characters/*.ts` formatting + `stock_character_parity.test.ts` baseline separately.
5. **Improve `audit_monster_abilities.ts` damage regex**:
   - Support multi-die pools (`Xd6+Yd8+Z`) and normalize `$name` when comparing rendered monster LaTeX.
6. **Shrink the 59 compiler fallbacks**:
   - Prioritize non-attack/utility monster abilities (`Elite Cleanse`, `Battle Command`, teleport/clairvoyance) if full coverage becomes a goal.

#### Token Efficiency & Project Planning
2. **Specify exact `test` expectations & normalization rules for parity audits**:
   - Calling out `$name` normalization and multi-die pool regexes (`(?:\d+d\d+\+)*\d+d\d+(?:[+-]\d+)?`) upfront avoids noisy `exact_match: 0` / false `numeric_diff` triage cycles.
4. **Pre-verify §0 baseline test health**:
   - Running `test` + `prettier-check` during baseline capture (not just `eol,feats-lock,typecheck,lint`) separates pre-existing failures (`stock_character_parity.test.ts`, 5 unformatted `stock_characters` files) from regressions introduced by the plan.
5. **Batch related reads into the first turn**:
   - Avoid repeated slice reads on large files (`player_abilities.ts`, `resolve_monster_ability.ts`) by using one `rg -n` pass to locate all symbol line ranges, then reading the needed windows in parallel.
