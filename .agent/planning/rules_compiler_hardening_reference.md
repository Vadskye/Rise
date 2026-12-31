# Rules Compiler Hardening — Reference Ledger

**Status:** Completed (base `HEAD`: `4b34d0a91`)  
**Origin:** Follow-ups from `rules_compiler_retirement.md` ("Opportunities for Future Work").

## 1. Final Coverage Snapshot (post-hardening)

| Corpus | Total | Combat | Complete | Notes |
| :--- | ---: | ---: | ---: | :--- |
| `archetype` | 456 | 456 | 456 | 100.0% combat |
| `augment` | 70 | 59 | 59 | 100.0% combat |
| `feat_feature` | 428 | 337 | 337 | 100.0% combat (`embeddedAbilities` + `level` forwarded) |
| `maneuver` | 302 | 302 | 302 | 100.0% combat |
| `cantrip` | 21 | 6 | 6 | 100.0% combat (5 unmodeled utility cantrips allowlisted) |
| `spell` | 957 | 866 | 866 | 100.0% combat |
| `ritual` | 169 | 0 | 0 | excluded |
| `material` | 15 | 15 | 15 | 100.0% combat |
| **TOTAL** | **2418** | **2041** | **2041** | **100.0% combat, 0 gaps, 0 escape hatches** |

## 2. Key Root-Cause Findings

- **25 `feat_feature` `UNPARSED_CLAUSE` items:** `src/scripts/audit_rules.ts:1291–1306` flattens `f.embeddedAbilities` into plain text (`${e.name}: ${e.rawText}`), and `src/scripts/audit_rules_coverage.ts:110–120` drops `level` and `embeddedAbilities` in `toIntermediateUnit`. When passed intact via `extractFeatUnits()`, all 428 feat features resolve as `365 complete`, `41 excluded`, `22 non-combat failures` — zero combat `UNPARSED_CLAUSE` errors.
- **14 embedded feat abilities tracked as `embedded_action_ref`:**
  - `STAGE_5G2B_DEFERRED_SLUGS` (13): `ancestral_battlecry`, `share_boon`, `celestial_benevolence`, `scouring_light`, `draconic_breath`, `sudden_entropy`, `fateseal`, `imbue_projectile`, `spellstrike`, `violent_hand`, `countermagic`, `mindbreak`, `twinspell`.
  - Unparsed (1): `heavenly_descent` (`feat_feature:Heavenly Warrior:18:0`).
- **5 unmodeled cantrips (`cantrip` gaps):**
  - `cantrip:aquatic freedom` (`movement_mode` — slow swim speed)
  - `cantrip:feather fall` (`movement_mode` — falling damage reduction)
  - `cantrip:natural weapon` (`natural_weapon_form` — bite/claws polymorph)
  - `cantrip:crystal growth` (`resource_economy` — Cryomancy ice crystal economy)
  - `cantrip:bramblepatch` (`zone_barrier` — undergrowth terrain zone)
- **Weapon binding:** `translateActionIr` (`src/builds/compiler_adapter.ts:983`) already emits `weaponBinding: 'auto'` for strikes, and `build_loader.ts` already invokes `rebindUnboundStrikeActions`. Only `mergeCompiledActions`'s `primaryStrike` (`weaponIndex === 0`) fallback and missing `requireMelee` / `requireShield` filtering needed cleanup.

## 3. Target Outcome & Deferred Work

- **Target post-plan coverage:** `2041 / 2041` (`100.0%` combat-relevant complete, `0` gaps, `0` escape hatches).
- **Deferred to separate follow-up plans:**
  - **Phase `6b` balance audit:** Re-run the full seeded combat matrix and refresh `damage_balance_audit.md` against unconditional `.tex`-wins compiled stats.
  - **Optional future lowering of the 14 embedded feat abilities:** Implement `CompiledActionIR` lowering if/when combat sims need them.
  - **Optional explicit weapon slot overrides on `CharacterBuildSpec`:** Add only if builds need non-optimal per-ability weapon selection beyond `auto` melee/shield filtering.
