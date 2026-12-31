import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARCHETYPE_REGISTRY } from '@src/builds/archetype_registry';
import { compileBuildUnits } from '@src/compiler/compile_build';
import { ESCAPE_HATCH_REGISTRY } from '@src/compiler/escape_hatches';
import {
  buildArchetypeUnitKey,
  extractFeatUnits,
  type FeatFeatureUnit,
} from '@src/compiler/frontends';
import { StrictCompileError } from '@src/compiler/lower';
import {
  EXCLUDED_FEAT_FEATURE_KEYS,
  EXCLUDED_STAGE_5G1_FEAT_KEYS,
  EXCLUDED_STAGE_5G2B_FEAT_KEYS,
  STAGE_5C_FEATS,
  STAGE_5G1_FEATS,
  STAGE_5G2B_FEATS,
  compileFeatFeature,
  type FeatFeatureCompileOutput,
} from '@src/compiler/lower/feat_passive_lower';
import type { CompiledActionIR, CompiledPassiveIR } from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import type { IntermediateUnit } from '@src/compiler/types';
import { FEATS_DATA } from '@src/generated/feats.generated';
import { runRulesAudit } from '@src/scripts/audit_rules';

interface StarterBuildJson {
  readonly name: string;
  readonly identity: { readonly level: number };
  readonly archetypes: readonly { readonly archetype: string; readonly rank: number }[];
  readonly feats: readonly { readonly name: string; readonly subChoice?: string }[];
  readonly abilities: {
    readonly maneuvers: readonly string[];
    readonly spells: readonly string[];
  };
}

const BUILDS_DIR = path.resolve(__dirname, '../../../data/builds');
const FEAT_LOWER_PATH = path.resolve(__dirname, './feat_passive_lower.ts');
const COMPILE_BUILD_PATH = path.resolve(__dirname, '../compile_build.ts');

const STARTER_BUILD_PATHS = [
  'outliers/buff_stacking_caster.json',
  'outliers/crit_explosion_striker.json',
  'outliers/dual_strike_stacker.json',
  'outliers/stamina_burst.json',
  'stock/cleric_11.json',
  'stock/fighter_11.json',
  'stock/rogue_11.json',
  'stock/wizard_11.json',
] as const;

function loadStarterBuilds(): readonly {
  readonly filename: string;
  readonly build: StarterBuildJson;
}[] {
  return STARTER_BUILD_PATHS.map((filename) => ({
    filename,
    build: JSON.parse(fs.readFileSync(path.join(BUILDS_DIR, filename), 'utf8')) as StarterBuildJson,
  }));
}

function loadActiveFeatUnits(
  featNames: ReadonlySet<string>,
  maxLevel: number,
): readonly FeatFeatureUnit[] {
  const feats = FEATS_DATA.filter((f) => featNames.has(f.name));
  return extractFeatUnits(feats).filter((u) => (u.level ?? 1) <= maxLevel);
}

function loadActiveArchetypeUnitsForRanks(
  ranks: ReadonlyMap<string, number>,
): readonly IntermediateUnit[] {
  const units: IntermediateUnit[] = [];
  for (const [archetypeId, maxRank] of [...ranks.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
    for (const ability of entry.getRankAbilities().filter((a) => a.rank <= maxRank)) {
      units.push({
        corpus: 'archetype',
        unitKey: buildArchetypeUnitKey(archetypeId, ability.rank, ability.name, 0),
        name: ability.name,
        rank: ability.rank,
        rawText: ability.description,
        normalizedText: normalizeUnitText(ability.description),
      });
    }
  }
  return units;
}

function makeFeatUnit(
  name: string,
  rawText: string,
  featName = 'Test Feat',
  level = 1,
): IntermediateUnit {
  return {
    corpus: 'feat_feature',
    unitKey: `feat_feature:${featName}:${level}:0`,
    name,
    level,
    rawText,
    normalizedText: normalizeUnitText(rawText),
  };
}

describe('feat_passive_lower (Stage 5c, 8 feats / 23 level <= 11 rows)', () => {
  const builds = loadStarterBuilds();
  const activeFeatUnits = loadActiveFeatUnits(new Set(STAGE_5C_FEATS), 11);
  const compiledByKey = new Map<string, FeatFeatureCompileOutput>();
  const statusByKey = new Map<string, string>();

  for (const unit of activeFeatUnits) {
    const result = compileFeatFeature(unit, { level: 11 });
    statusByKey.set(unit.unitKey, result.status);
    if (result.ast) {
      compiledByKey.set(unit.unitKey, result.ast);
    }
  }

  function getPassiveMods(unitKey: string): CompiledPassiveIR['mods'] {
    const out = compiledByKey.get(unitKey);
    if (!out || out.kind !== 'bundle' || !out.bundle.passive) {
      throw new Error(`Expected passive bundle output for "${unitKey}".`);
    }
    return out.bundle.passive.mods;
  }

  function getAction(unitKey: string): CompiledActionIR {
    const out = compiledByKey.get(unitKey);
    if (!out || out.kind !== 'bundle' || out.bundle.actions.length === 0) {
      throw new Error(`Expected action bundle output for "${unitKey}".`);
    }
    return out.bundle.actions[0];
  }

  it('covers exactly 8 feats and 23 level <= 11 rows (22 combat-relevant + 1 excluded)', () => {
    const featNamesInBuilds = new Set<string>();
    for (const { build } of builds) {
      for (const f of build.feats) {
        featNamesInBuilds.add(f.name);
      }
    }
    expect([...featNamesInBuilds].sort()).toEqual([...STAGE_5C_FEATS].sort());
    expect(activeFeatUnits).toHaveLength(23);

    const excludedKeys = activeFeatUnits
      .filter((u) => statusByKey.get(u.unitKey) === 'excluded_non_combat')
      .map((u) => u.unitKey);
    const combatKeys = activeFeatUnits
      .filter((u) => statusByKey.get(u.unitKey) === 'complete')
      .map((u) => u.unitKey);

    expect(excludedKeys).toEqual([...EXCLUDED_FEAT_FEATURE_KEYS]);
    expect(excludedKeys).toEqual(['feat_feature:Toughness:6:1']);
    expect(combatKeys).toHaveLength(22);
    expect(combatKeys.length + excludedKeys.length).toBe(23);
  });

  it('lowers every passive feat feature faithfully to rules text', () => {
    // Ghostblade
    expect(getPassiveMods('feat_feature:Ghostblade:1:0')).toEqual([
      { kind: 'hp_attr_override', rule: 'lower_dex_wil', optional: true },
    ]);
    expect(getPassiveMods('feat_feature:Ghostblade:1:1')).toEqual([
      { kind: 'pending_choice', owner: '5g', choiceKind: 'ghost_step' },
    ]);

    // Greatweapon Warrior (Feats.tex:965 specifies "increase the tag's value by 2")
    expect(getPassiveMods('feat_feature:Greatweapon Warrior:1:0')).toEqual([
      {
        kind: 'conditional_weapon_tag',
        grip: 'two_handed',
        addTag: 'Sweeping (1)',
        upgradeIncrement: 2,
      },
    ]);
    expect(getPassiveMods('feat_feature:Greatweapon Warrior:6:0')).toEqual([
      { kind: 'derived_stat', stat: 'magical_power', value: 1 },
      { kind: 'derived_stat', stat: 'mundane_power', value: 1 },
    ]);

    // Toughness
    expect(getPassiveMods('feat_feature:Toughness:1:0')).toEqual([
      { kind: 'derived_stat', stat: 'fortitude', value: 3 },
    ]);
    expect(getPassiveMods('feat_feature:Toughness:6:0')).toEqual([
      { kind: 'derived_stat', stat: 'durability', value: 3 },
    ]);
    expect(compiledByKey.get('feat_feature:Toughness:6:1')).toEqual({ kind: 'excluded' });

    // Prepared Spellcasting
    expect(getPassiveMods('feat_feature:Prepared Spellcasting:1:0')).toEqual([
      { kind: 'non_combat_access', note: 'ritual_book:ritual_access' },
    ]);
    expect(getPassiveMods('feat_feature:Prepared Spellcasting:1:1')).toEqual([
      { kind: 'pending_choice', owner: '5d', choiceKind: 'spellbook' },
    ]);
    expect(getPassiveMods('feat_feature:Prepared Spellcasting:6:0')).toEqual([
      { kind: 'derived_stat', stat: 'magical_power', value: 1 },
      { kind: 'non_combat_access', note: 'skill_bonus:knowledge (arcana)' },
    ]);

    // Sphere Focus: Pyromancy
    expect(getPassiveMods('feat_feature:Sphere Focus: Pyromancy:1:0')).toEqual([
      { kind: 'tag_defense', mode: 'resistant', tag: 'Fire' },
    ]);
    expect(getPassiveMods('feat_feature:Sphere Focus: Pyromancy:1:1')).toEqual([
      { kind: 'conditional_area_expand', tag: 'Fire', removesHalfOnMiss: true },
    ]);
    expect(getPassiveMods('feat_feature:Sphere Focus: Pyromancy:6:0')).toEqual([
      { kind: 'pending_choice', owner: '5d', choiceKind: 'overheated_pyromancy' },
    ]);

    // Twin-Weapon Fighting
    expect(getPassiveMods('feat_feature:Twin-Weapon Fighting:1:0')).toEqual([
      { kind: 'non_combat_access', note: 'twin_wielding:definition' },
    ]);
    expect(getPassiveMods('feat_feature:Twin-Weapon Fighting:1:1')).toEqual([
      { kind: 'pending_choice', owner: '5d', choiceKind: 'twin_weapon_stance' },
    ]);
    expect(getPassiveMods('feat_feature:Twin-Weapon Fighting:6:0')).toEqual([
      { kind: 'pending_choice', owner: '5g', choiceKind: 'twinned_enhancement' },
    ]);

    // Mystic Synthesist
    expect(getPassiveMods('feat_feature:Mystic Synthesist:1:0')).toEqual([
      { kind: 'pending_choice', owner: '5d', choiceKind: 'invented_metamagic' },
    ]);
    expect(getPassiveMods('feat_feature:Mystic Synthesist:6:0')).toEqual([
      { kind: 'non_combat_access', note: 'prolific_inventor:insight_point' },
    ]);
    expect(getPassiveMods('feat_feature:Mystic Synthesist:6:1')).toEqual([
      { kind: 'pending_choice', owner: '5d', choiceKind: 'unbound_creativity' },
    ]);
  });

  it('scopes Weapon Focus modifiers with requiresSubChoice: true', () => {
    expect(getPassiveMods('feat_feature:Weapon Focus:1:0')).toEqual([
      { kind: 'pending_choice', owner: '5d', choiceKind: 'focused_weapon' },
    ]);
    expect(getPassiveMods('feat_feature:Weapon Focus:1:1')).toEqual([
      { kind: 'weapon_dice_increment', bonus: 1, requiresSubChoice: true },
    ]);
    expect(getPassiveMods('feat_feature:Weapon Focus:6:0')).toEqual([
      { kind: 'strike_accuracy', bonus: 1, requiresSubChoice: true },
    ]);
  });

  it('delegates Ghostblade:6:0 Spectral Slice to action_lower with useHigherPower: true', () => {
    const spectral = getAction('feat_feature:Ghostblade:6:0');
    expect(spectral.kind).toBe('attack');
    if (spectral.kind === 'attack') {
      expect(spectral.sourceKind).toBe('feat_feature');
      expect(spectral.useHigherPower).toBe(true);
      expect(spectral.defenses).toEqual(['reflex']);
      expect(spectral.options.isStrike).toBe(true);
      expect(spectral.options.isMelee).toBe(true);
      expect(spectral.options.weaponMultiplier).toBe(2);
    }

    // Also verifies flat IntermediateUnit delegation (as emitted by audit_rules).
    const flatSpectral = activeFeatUnits.find((u) => u.unitKey === 'feat_feature:Ghostblade:6:0')!;
    const flatUnitOnly: IntermediateUnit = {
      corpus: flatSpectral.corpus,
      unitKey: flatSpectral.unitKey,
      name: flatSpectral.name,
      level: flatSpectral.level,
      rawText: flatSpectral.rawText,
      normalizedText: flatSpectral.normalizedText,
    };
    const flatCompiled = compileFeatFeature(flatUnitOnly, { level: 11 });
    expect(flatCompiled.status).toBe('complete');
    expect(flatCompiled.ast?.kind).toBe('bundle');
    if (flatCompiled.ast?.kind === 'bundle') {
      const firstAction = flatCompiled.ast.bundle.actions[0];
      expect(firstAction?.kind).toBe('attack');
      if (firstAction?.kind === 'attack') {
        expect(firstAction.useHigherPower).toBe(true);
      }
    }
  });

  it('scales feat passive parameters invariantly from rules text', () => {
    const cleaveScaled = compileFeatFeature(
      makeFeatUnit(
        'Cleave Variant',
        "Whenever you make a melee strike using a weapon you hold in two hands, it gains the Cleaving (3) tag. If the weapon already has the Cleaving tag, you instead increase the tag's value by 4.",
      ),
    );
    expect(cleaveScaled.ast).toEqual({
      kind: 'bundle',
      bundle: {
        passive: {
          unitKey: 'feat_feature:Test Feat:1:0',
          name: 'Cleave Variant',
          mods: [
            {
              kind: 'conditional_weapon_tag',
              grip: 'two_handed',
              addTag: 'Cleaving (3)',
              upgradeIncrement: 4,
            },
          ],
        },
        actions: [],
      },
    });

    const wfScaled = compileFeatFeature(
      makeFeatUnit(
        'Mighty Weapon Variant',
        'You gain a +3 bonus to your weapon dice increment with your focused weapon.',
      ),
    );
    expect(wfScaled.ast).toEqual({
      kind: 'bundle',
      bundle: {
        passive: {
          unitKey: 'feat_feature:Test Feat:1:0',
          name: 'Mighty Weapon Variant',
          mods: [{ kind: 'weapon_dice_increment', bonus: 3, requiresSubChoice: true }],
        },
        actions: [],
      },
    });

    const accScaled = compileFeatFeature(
      makeFeatUnit(
        'Precise Focus Variant',
        'You gain a +2 bonus to accuracy with strikes using your focused weapon.',
      ),
    );
    expect(accScaled.ast).toEqual({
      kind: 'bundle',
      bundle: {
        passive: {
          unitKey: 'feat_feature:Test Feat:1:0',
          name: 'Precise Focus Variant',
          mods: [{ kind: 'strike_accuracy', bonus: 2, requiresSubChoice: true }],
        },
        actions: [],
      },
    });
  });

  it('compiles all 8 starter builds cleanly via compileBuildUnits (100 combat + 1 excluded = 101 rows)', () => {
    const audit = runRulesAudit({});
    const unitsByKey = new Map(audit.units.map((u) => [u.unitKey, u]));

    const allArchetypeRanks = new Map<string, number>();
    const allFeatNames = new Set<string>();
    const allActionKeys = new Set<string>();

    for (const { build } of builds) {
      const buildArchRanks = new Map(build.archetypes.map((a) => [a.archetype, a.rank]));
      const buildFeatNames = new Set(build.feats.map((f) => f.name));
      const buildActionKeys = new Set([
        ...build.abilities.maneuvers.map((m) => `maneuver:${m.trim().toLowerCase()}`),
        ...build.abilities.spells.map((s) => `spell:${s.trim().toLowerCase()}`),
      ]);

      for (const [k, r] of buildArchRanks) {
        allArchetypeRanks.set(k, Math.max(allArchetypeRanks.get(k) ?? 0, r));
      }
      for (const f of buildFeatNames) {
        allFeatNames.add(f);
      }
      for (const a of buildActionKeys) {
        allActionKeys.add(a);
      }

      const buildActionUnits = [...buildActionKeys].sort().map((k) => {
        const unit = unitsByKey.get(k);
        if (!unit) {
          throw new Error(`Missing audit unit "${k}" referenced by "${build.name}".`);
        }
        return unit;
      });

      const compiled = compileBuildUnits({
        archetypeUnits: loadActiveArchetypeUnitsForRanks(buildArchRanks),
        featUnits: loadActiveFeatUnits(buildFeatNames, build.identity.level),
        actionUnits: buildActionUnits,
        buildLevel: build.identity.level,
        escapeHatches: ESCAPE_HATCH_REGISTRY,
      });

      const expectedHatches = [...buildActionKeys]
        .filter((k) => k === 'spell:delayed fireball')
        .sort();
      expect([...compiled.escapeHatchUnitKeys].sort(), `hatches for ${build.name}`).toEqual(
        expectedHatches,
      );
      if (buildFeatNames.has('Toughness')) {
        expect(compiled.excludedUnitKeys).toEqual(['feat_feature:Toughness:6:1']);
      } else {
        expect(compiled.excludedUnitKeys).toEqual([]);
      }
    }

    const unionArchUnits = loadActiveArchetypeUnitsForRanks(allArchetypeRanks);
    const unionFeatUnits = loadActiveFeatUnits(allFeatNames, 11);
    const unionActionUnits = [...allActionKeys].sort().map((k) => unitsByKey.get(k)!);

    expect(unionArchUnits).toHaveLength(52);
    expect(unionFeatUnits).toHaveLength(23);
    expect(unionActionUnits).toHaveLength(26);

    const unionCompiled = compileBuildUnits({
      archetypeUnits: unionArchUnits,
      featUnits: unionFeatUnits,
      actionUnits: unionActionUnits,
      buildLevel: 11,
      escapeHatches: ESCAPE_HATCH_REGISTRY,
    });

    // 52 archetype + 21 passive feat = 73 passives; 32 actions (incl. Aim / Part 2 feat embedded actions).
    expect(unionCompiled.passives).toHaveLength(73);
    expect(unionCompiled.actions).toHaveLength(32);
    expect(unionCompiled.passives.length + unionCompiled.actions.length).toBe(105);
    expect(unionCompiled.excludedUnitKeys).toEqual(['feat_feature:Toughness:6:1']);
    expect([...unionCompiled.escapeHatchUnitKeys].sort()).toEqual(['spell:delayed fireball']);
  });

  it('rejects malformed, unsupported, and wrong-corpus inputs fail-closed', () => {
    const malformed = makeFeatUnit('Bad Feat', 'Whenever the moon turns green, roll 3d9 waffles.');
    expect(() => compileFeatFeature(malformed)).toThrow(StrictCompileError);

    const empty = makeFeatUnit('Empty Feat', '');
    expect(() => compileFeatFeature(empty)).toThrow(StrictCompileError);

    const wrongCorpus: IntermediateUnit = {
      corpus: 'archetype',
      unitKey: 'archetype:Test:1:Fortified Body:0',
      name: 'Fortified Body',
      rawText: 'You gain a +3 bonus to your Fortitude defense.',
      normalizedText: 'You gain a +3 bonus to your Fortitude defense.',
    };
    expect(() => compileFeatFeature(wrongCorpus)).toThrow(StrictCompileError);

    expect(() =>
      compileBuildUnits({
        archetypeUnits: [],
        featUnits: [malformed],
        actionUnits: [],
      }),
    ).toThrow(StrictCompileError);
  });

  it('keeps feat_passive_lower.ts and compile_build.ts free of combat/ and builds/ imports', () => {
    const forbidden = /@src\/(combat|builds|classes\/archetypes)\//;
    for (const filePath of [FEAT_LOWER_PATH, COMPILE_BUILD_PATH]) {
      const source = fs.readFileSync(filePath, 'utf8');
      expect(source, `forbidden import in ${filePath}`).not.toMatch(forbidden);
    }
  });
});

describe('feat_passive_lower (Stage 5g-1, 40 feats / 168 owned + 34 excluded rows)', () => {
  const stage5g1Set = new Set(STAGE_5G1_FEATS);
  const featUnits = extractFeatUnits(FEATS_DATA.filter((f) => stage5g1Set.has(f.name)));
  const unitByKey = new Map(featUnits.map((u) => [u.unitKey, u]));

  it('compiles 168/168 5g rows with 0 UNPARSED_CLAUSE and classifies 34/34 excluded rows', () => {
    expect(STAGE_5G1_FEATS).toHaveLength(40);
    expect(EXCLUDED_STAGE_5G1_FEAT_KEYS.size).toBe(34);
    expect(featUnits).toHaveLength(202);

    const excludedSeen: string[] = [];
    const compiledSeen: string[] = [];
    const failures: string[] = [];

    for (const unit of featUnits) {
      try {
        const result = compileFeatFeature(unit, { level: unit.level ?? 21 });
        if (result.status === 'excluded_non_combat') {
          excludedSeen.push(unit.unitKey);
        } else if (result.status === 'complete') {
          compiledSeen.push(unit.unitKey);
        } else {
          failures.push(`${unit.unitKey}: unexpected status ${result.status}`);
        }
      } catch (err) {
        failures.push(`${unit.unitKey}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    expect(failures).toEqual([]);
    expect(excludedSeen.sort()).toEqual([...EXCLUDED_STAGE_5G1_FEAT_KEYS].sort());
    expect(excludedSeen).toHaveLength(34);
    expect(compiledSeen).toHaveLength(168);
  });

  it('remaps orphan \\plus links and distinguishes duplicate Sanctified Garb\\plus rows', () => {
    const martial = compileFeatFeature(unitByKey.get('feat_feature:Martial Training:12:0')!);
    expect(martial.ast?.kind).toBe('bundle');
    if (martial.ast?.kind === 'bundle') {
      expect(martial.ast.bundle.passive?.mods[0]).toMatchObject({
        kind: 'rank_upgrade',
        baseName: 'Equipment Expertise',
      });
    }

    const swift = compileFeatFeature(unitByKey.get('feat_feature:Swiftrunner:18:1')!);
    expect(swift.ast?.kind).toBe('bundle');
    if (swift.ast?.kind === 'bundle') {
      expect(swift.ast.bundle.passive?.mods[0]).toMatchObject({
        kind: 'rank_upgrade',
        baseName: 'Rapid Movement',
        stat: 'speed',
        newValue: 20,
      });
    }

    const garb12 = compileFeatFeature(unitByKey.get('feat_feature:Ascetic:12:0')!);
    expect(garb12.ast?.kind).toBe('bundle');
    if (garb12.ast?.kind === 'bundle') {
      expect(garb12.ast.bundle.passive?.mods[0]).toMatchObject({
        kind: 'rank_upgrade',
        baseName: 'Sanctified Garb',
        stat: 'armor_defense',
        newValue: 3,
      });
    }

    const garb18 = compileFeatFeature(unitByKey.get('feat_feature:Ascetic:18:0')!);
    expect(garb18.ast?.kind).toBe('bundle');
    if (garb18.ast?.kind === 'bundle') {
      expect(garb18.ast.bundle.passive?.mods[0]).toMatchObject({
        kind: 'rank_upgrade',
        baseName: 'Sanctified Garb',
        stat: 'durability',
        newValue: 3,
      });
    }
  });
});

describe('feat_passive_lower (Stage 5g-2b, 37 feats / 169 owned + 7 excluded rows)', () => {
  const stage5g2bSet = new Set(STAGE_5G2B_FEATS);
  const featUnits = extractFeatUnits(FEATS_DATA.filter((f) => stage5g2bSet.has(f.name)));
  const unitByKey = new Map(featUnits.map((u) => [u.unitKey, u]));

  it('compiles 169/169 5g rows with 0 UNPARSED_CLAUSE and classifies 7/7 excluded rows', () => {
    expect(STAGE_5G2B_FEATS).toHaveLength(37);
    expect(EXCLUDED_STAGE_5G2B_FEAT_KEYS.size).toBe(7);
    expect(new Set([...STAGE_5G1_FEATS, ...STAGE_5G2B_FEATS]).size).toBe(77);
    expect(featUnits).toHaveLength(176);

    const excludedSeen: string[] = [];
    const compiledSeen: string[] = [];
    const failures: string[] = [];

    for (const unit of featUnits) {
      try {
        const result = compileFeatFeature(unit, { level: unit.level ?? 21 });
        if (result.status === 'excluded_non_combat') {
          excludedSeen.push(unit.unitKey);
        } else if (result.status === 'complete') {
          compiledSeen.push(unit.unitKey);
        } else {
          failures.push(`${unit.unitKey}: unexpected status ${result.status}`);
        }
      } catch (err) {
        failures.push(`${unit.unitKey}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    expect(failures).toEqual([]);
    expect(excludedSeen.sort()).toEqual([...EXCLUDED_STAGE_5G2B_FEAT_KEYS].sort());
    expect(excludedSeen).toHaveLength(7);
    expect(compiledSeen).toHaveLength(169);
  });

  it('defers embedded blocks on Telekinesis and Thaumaturgy cleanly', () => {
    const tk = compileFeatFeature(unitByKey.get('feat_feature:Sphere Focus: Telekinesis:6:0')!);
    expect(tk.ast?.kind).toBe('bundle');
    if (tk.ast?.kind === 'bundle') {
      expect(tk.ast.bundle.passive?.mods).toContainEqual(
        expect.objectContaining({
          kind: 'embedded_action_ref',
          slug: 'violent_hand',
          status: 'unsupported_engine_gap',
        }),
      );
    }

    const th = compileFeatFeature(unitByKey.get('feat_feature:Sphere Focus: Thaumaturgy:12:0')!);
    expect(th.ast?.kind).toBe('bundle');
    if (th.ast?.kind === 'bundle') {
      expect(th.ast.bundle.passive?.mods).toContainEqual(
        expect.objectContaining({
          kind: 'embedded_action_ref',
          slug: 'countermagic',
          status: 'unsupported_engine_gap',
        }),
      );
    }
  });

  it('compiles Sphere Focus metamagic, Draconic Ancestry, Spellwarped ranks, and Blood Magic:12:0', () => {
    const windborne = compileFeatFeature(
      unitByKey.get('feat_feature:Sphere Focus: Aeromancy:6:0')!,
    );
    expect(windborne.ast?.kind).toBe('bundle');
    if (windborne.ast?.kind === 'bundle') {
      expect(windborne.ast.bundle.passive?.mods).toEqual([
        { kind: 'pending_choice', owner: '5d', choiceKind: 'metamagic:windborne spell' },
      ]);
    }

    const draconic = compileFeatFeature(unitByKey.get('feat_feature:Draconic Ancestry:1:0')!);
    expect(draconic.ast?.kind).toBe('bundle');
    if (draconic.ast?.kind === 'bundle') {
      expect(draconic.ast.bundle.passive?.mods).toEqual([
        { kind: 'pending_choice', owner: '5d', choiceKind: 'draconic_ancestry_dragon_type' },
      ]);
    }

    for (const [lvl, rank] of [
      [3, 1],
      [6, 2],
      [9, 3],
      [12, 4],
      [15, 5],
      [18, 6],
      [21, 7],
    ] as const) {
      const sw = compileFeatFeature(unitByKey.get(`feat_feature:Spellwarped:${lvl}:0`)!);
      expect(sw.ast?.kind).toBe('bundle');
      if (sw.ast?.kind === 'bundle') {
        expect(sw.ast.bundle.passive?.mods).toEqual([
          { kind: 'pending_choice', owner: '5g', choiceKind: `spellwarped_rank:${rank}` },
        ]);
      }
    }

    const fountain = compileFeatFeature(unitByKey.get('feat_feature:Blood Magic:12:0')!);
    expect(fountain.ast?.kind).toBe('bundle');
    if (fountain.ast?.kind === 'bundle') {
      expect(fountain.ast.bundle.passive?.mods).toEqual([
        {
          kind: 'roll_rule',
          rule: 'action_economy',
          value: 2,
          note: 'hp_bonus_durability_multiplier',
        },
      ]);
    }

    const barbaric = compileFeatFeature(unitByKey.get('feat_feature:Barbaric Ancestry:6:0')!);
    expect(barbaric.ast?.kind).toBe('bundle');
    if (barbaric.ast?.kind === 'bundle') {
      expect(barbaric.ast.bundle.passive?.mods).toEqual([
        { kind: 'derived_stat', stat: 'vital_rolls', value: 1 },
        { kind: 'derived_stat', stat: 'durability', value: 2 },
      ]);
    }
  });
});
