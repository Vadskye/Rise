# Replace Legacy Monster Ability Parser — Reference Ledger

**Status:** Planned (not yet executed)  
**Baseline HEAD:** `8c2372485 fix parsing of rank scaling abilities`

## 1. Context & Architectural Rationale

`typescript/src/latex/monsters/player_abilities.ts` (1,014 LOC) implements a legacy regex-based monster ability parser and calculator. It duplicates accuracy, strike damage, power scaling, and damage-rank math that also exists in `typescript/src/combat/ability_adapter.ts`, `typescript/src/combat/combat_math.ts`, and `typescript/src/scripts/explain_monster.ts`.

The chosen migration strategy is **Option 1 (Splice)**: use `adaptActiveAbilityToActionSpec` + `@src/combat/combat_math` as the single authoritative source of calculated values, while splicing those numbers into reformatted monster-voiced prose via extracted text helpers (`replaceGenericTerms`, `replacePowerScalingDamage`, `convertLatexToWebText`, `convertPassiveAbilityToMonsterLatex`).

Long-term goal (deferred to future plans): once the compiler AST/IR captures rules text losslessly (including narrative flavor and unmodeled rider clauses), migrate book generation from splicing to full IR-to-LaTeX regeneration.

## 2. Live `HEAD` Baseline & Corpus Inventory

Measured against `8c2372485` via `verify -- --gates eol,feats-lock,typecheck,lint` and a Grimoire audit script across all loaded monsters:

- **Verification gates:** `eol` PASS (568 files LF), `feats-lock` PASS (`sha256=1cb92d09421b`), `typecheck` PASS (0 errors), `lint` PASS (0 errors, 0 warnings).
- **Grimoire corpus:** `120` monsters, `356` active abilities (`173` strikes, `89` damage-rank, `11` brawling), `24` passive abilities.
- **Compiler parse/lower breakdown:**
  - `compiledCompleteAttack`: `266` (74.7%)
  - `compiledCompleteNonAttack`: `51` (14.3%)
  - `compiledIncomplete`: `6` (1.7% — `unsupported_engine_gap` / `unsupported`)
  - `parseFailed`: `33` (9.3%)
- **Adapter breakdown (`adaptActiveAbilityToActionSpec`):**
  - `adaptedOk`: `297` (83.4%)
  - `adaptedNull`: `59` (16.6%)
  - `legacyThrow`: `0`

### Sample Incomplete Abilities
- `Voidstar Golem.Gravity Well` (`unsupported_engine_gap`)
- `Darkroot Treant.Blight` (`unsupported_engine_gap`)
- `Pine Treant.Wall of Thorns` (`unsupported_engine_gap`)
- `Halfsoul Telekine.Sturdy Wall of Force` (`unsupported_engine_gap`)
- `Orc Shaman.Reveal Victory` (`unsupported`)
- `Lichbound.Circle of Death` (`unsupported_engine_gap`)

### Sample Parse-Failed Abilities
- `Mithral Golem.Faster Than Sight`, `Darkroot Treant.Festering Greatclub`
- `Ichor Black/Brown Bear` (`Elite Cleanse`, `Bite`, `Claws`)
- `Ichor Wolf` (`Crush the Fallen`, `Knockdown`)
- `Fledgling/True Vampire` (`Blood Drain`, `Charming Gaze`), `Vampire Lord.Dominating Gaze`

## 3. Complete Caller Inventory (`player_abilities.ts`)

Every non-test caller in the repository:

| Caller File | Imported Symbols | Destination After Migration |
| :--- | :--- | :--- |
| `typescript/src/latex/monsters/convert_monster_to_latex.ts` | `convertAbilityToMonsterLatex`, `convertPassiveAbilityToMonsterLatex` | `resolve_monster_ability.ts`, `monster_ability_text.ts` |
| `typescript/src/scripts/explain_monster.ts` (called by `explain_character.ts`) | `convertLatexToWebText`, `reformatAsMonsterAbility`, `replacePowerScalingDamage` | `monster_ability_text.ts`, `resolve_monster_ability.ts` |
| `typescript/monster_ui/server/preview.ts` | `prepareActiveAbilitiesForWebPreview`, `convertLatexToWebText` | `resolve_monster_ability.ts`, `monster_ability_text.ts` |
| `typescript/src/combat/ability_adapter.ts` | `replacePowerScalingDamage` | `monster_ability_text.ts` |

Test file: `typescript/src/latex/monsters/player_abilities.test.ts` (29,687 bytes; suites cover `reformatAttackTargeting`, `standardizeModifierSign`, `calculateStrikeDamage`, `convertAbilityToMonsterLatex`, `reformatAsMonsterAbility`, `restructureStrikeAbility`, `reformatAttackConsequences`, `calculateDamage`, `convertLatexToWebText`, `prepareActiveAbilitiesForPreview`).

## 4. Replacement Equivalence Matrix (Legacy vs. Compiler Adapter)

| Area | Legacy (`player_abilities.ts`) | Compiler Adapter (`ability_adapter.ts` + `combat_math.ts`) | Action / Risk |
| :--- | :--- | :--- | :--- |
| Damage-rank scaling (`\damagerank*`, `\hprank*`) | Calls `calculateDamage(monster, ability, rank, low)` → full power + excess rank scaling | **BUG on HEAD:** When `tryCompileAttackAction` succeeds, returns unscaled base IR `damageDice` (e.g. `Voidstar Golem.Chokeslam+`: `3d8` vs. legacy `17d8`; `Mighty Earthspike`: `3d10` vs. `17d10`; `Earthquake`: `2d6` vs. `2d6+25`; `Birch Treant.Embedded Growth`: `1d10` vs. `1d10+1`) | Fixed in Step 1 by resolving `calculateDamage` inside `adaptActiveAbilityToActionSpec` for damage-rank abilities |
| Strike with secondary `\damagerank` in `effect` | Classified as strike (`Darkroot Treant.Festering Greatclub`: `2d6+10`) | **BUG on HEAD:** `isDamageRankAbility` checks `ability.attack?.hit \|\| effectText`, misclassifying as non-strike (`0` damage) | Fixed in Step 1 by checking primary hit text (`ability.attack?.hit ?? ''`) |
| Plural weapons (`fists`, `claws`, `smallswords`, `talons`, `darts`) | `getWeaponDamageDice('fists', wdi)` counts plural weapon (`Mithral Golem.Fists`: `2d10 * 3 = 6d10+16`) | `buildWeaponSnapshot` singularizes `fists -> fist` (`1d10 * 3 = 3d10+16`) | Deliberate semantic difference; surface in Step 4 parity report for user decision before Step 6 deletion |
| Accuracy computation | Regex + `$accuracy` / `$brawlingaccuracy` string substitution | `computeTotalAccuracy` (`base` + `weapon` + `strike` + `attackModifier` + `scaling`) | Verified in Step 4 parity report |
| Unparseable / incomplete monster abilities | Regex fallback; throws if strike has no weapon | `adaptActiveAbilityToActionSpec` returns `null` (59/356 abilities) | Hybrid fallback in `resolveMonsterAbility` emits warning (`source: 'fallback'`) and formats prose without crashing |
| `checkSuccessfullyConverted` | Contains duplicate `/\\hprank/` check | Deduplicated; returns `string[]` warnings | Minor cleanup in Step 2 |

## 5. Module Layout & Dependency Direction

```text
compiler/ (pure, acyclic — no imports from latex/ or combat/)
  └── combat/ability_adapter.ts (imports replacePowerScalingDamage from monster_ability_text.ts)
        └── latex/monsters/monster_ability_text.ts (pure prose transforms & passive formatter)
        └── latex/monsters/resolve_monster_ability.ts (compiler-backed resolver, splice, web preview, breakdown)
              ├── latex/monsters/convert_monster_to_latex.ts
              ├── scripts/explain_monster.ts (called by explain_character.ts)
              └── monster_ui/server/preview.ts
```

## 6. Key File & Helper References

- `typescript/src/combat/ability_adapter.ts`: `buildWeaponSnapshots`, `adaptActiveAbilityToActionSpec` (`isDamageRankAbility` line `550`, `nonStrikeDamage` line `571`, strike branch line `574`, strike `damageDice` line `610`, non-strike `damageDice` line `659`, `extractStructuredFallback` lines `476-478`)
- `typescript/src/combat/combat_math.ts`: `computeTotalAccuracy`, `floorAwayFromZero`
- `typescript/src/core_mechanics/damage_calculation.ts`: `calculateDamage`, `parseDamageRank`
- `typescript/src/latex/monsters/replace_placeholders.ts`: `replaceAbilityPlaceholders`, `replaceNames`, `addAccuracyToEffect`
- `typescript/src/latex/convert_ability_to_latex.ts`: `convertAbilityToLatex`
- `typescript/src/monsters/weapons.ts`: `PLURAL_WEAPONS` (`line 53`), `getWeaponDamageDice`, `getWeaponAccuracy`, `getWeaponPowerMultiplier`, `getWeaponTags`

## 7. Review Notes & Completion Log

- **Pre-execution review:** Completed (Pass 1 via `plan-reviewer` against `8c2372485`; fixed `ability_adapter.ts` line numbers and `lowPowerScaling` phrasing, added `player_abilities.ts` to Step 2 `Files:`, added `explain_monster.test.ts` to Step 5 Worker Gate, noted ESLint ignores `monster_ui/**`).
- **Completion note:** To be updated on plan exit (`Status: Completed (<commit>)`).
