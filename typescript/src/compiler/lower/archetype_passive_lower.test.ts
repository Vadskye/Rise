import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARCHETYPE_REGISTRY } from '@src/builds/archetype_registry';
import { generateStockBuildSpecs } from '@src/builds/creature_to_build_spec';
import { buildArchetypeUnitKey } from '@src/compiler/frontends';
import { StrictCompileError } from '@src/compiler/lower';
import {
  ARCHETYPE_EMBEDDED_ABILITIES,
  STAGE_5G1_ARCHETYPES,
  STAGE_5G3_ARCHETYPES,
  compileArchetypePassive,
  parseArchetypePassiveUnit,
} from '@src/compiler/lower/archetype_passive_lower';
import type { CompiledPassiveIR } from '@src/compiler/lower/ir';
import { normalizeUnitText } from '@src/compiler/normalize';
import {
  parsePassiveAbility,
  resolveEmbeddedAbilitySlug,
} from '@src/compiler/parser/passive_parser';
import type { IntermediateUnit } from '@src/compiler/types';

const PASSIVE_PARSER_PATH = path.resolve(__dirname, '../parser/passive_parser.ts');
const ARCHETYPE_LOWER_PATH = path.resolve(__dirname, './archetype_passive_lower.ts');

function loadActiveArchetypeUnits(): readonly IntermediateUnit[] {
  const maxRanks = new Map<string, number>();
  for (const spec of generateStockBuildSpecs({ level: 11 })) {
    for (const entry of spec.archetypes) {
      const prev = maxRanks.get(entry.archetype) ?? 0;
      if (entry.rank > prev) {
        maxRanks.set(entry.archetype, entry.rank);
      }
    }
  }

  const units: IntermediateUnit[] = [];
  for (const [archetypeId, maxRank] of [...maxRanks.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
    const abilities = entry.getRankAbilities().filter((a) => a.rank <= maxRank);
    for (const ability of abilities) {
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

function makeUnit(
  name: string,
  rawText: string,
  archetypeId = 'TestArch',
  rank = 1,
): IntermediateUnit {
  return {
    corpus: 'archetype',
    unitKey: buildArchetypeUnitKey(archetypeId, rank, name, 0),
    name,
    rank,
    rawText,
    normalizedText: normalizeUnitText(rawText),
  };
}

const ALL_STOCK_ARCHETYPES = [
  ...new Set(
    generateStockBuildSpecs({ level: 11 }).flatMap((spec) =>
      spec.archetypes.map((entry) => entry.archetype),
    ),
  ),
].sort();

describe('archetype_passive_lower (all 11 stock classes, 33 archetypes / 113 active RankAbility rows)', () => {
  const activeUnits = loadActiveArchetypeUnits();
  const compiledByKey = new Map<string, CompiledPassiveIR>();

  for (const unit of activeUnits) {
    const result = compileArchetypePassive(unit);
    compiledByKey.set(unit.unitKey, result.ast!.passive!);
  }

  it('covers all 33 archetypes and 113 active RankAbility rows with status complete', () => {
    const seenArchetypes = new Set(activeUnits.map((u) => u.unitKey.split(':')[1]));
    expect([...seenArchetypes].sort()).toEqual(ALL_STOCK_ARCHETYPES);
    expect(seenArchetypes.size).toBe(33);
    expect(activeUnits).toHaveLength(113);
    expect(compiledByKey.size).toBe(113);

    for (const unit of activeUnits) {
      const result = compileArchetypePassive(unit);
      expect(result.status, `expected complete for ${unit.unitKey}`).toBe('complete');
      expect(
        result.ast?.passive?.mods.length,
        `expected non-empty mods for ${unit.unitKey}`,
      ).toBeGreaterThan(0);
    }
  });

  it('routes all 43 embedded active abilities and emits action_passive_mod AST nodes', () => {
    const foundSlugs = new Set<string>();
    for (const unit of activeUnits) {
      const parsed = parseArchetypePassiveUnit(unit);
      expect(parsed.status).toBe('complete');
      for (const action of parsed.ast!.actions) {
        expect(action.kind).toBe('action_passive_mod');
      }
      for (const embedded of parsed.ast!.embeddedAbilities) {
        foundSlugs.add(resolveEmbeddedAbilitySlug(embedded.name));
      }
    }
    expect(foundSlugs.size).toBe(43);
    for (const slug of ARCHETYPE_EMBEDDED_ABILITIES) {
      expect(foundSlugs.has(slug)).toBe(true);
    }
  });

  it('lowers static modifiers and all 5 legacy-drift rules faithfully to .tex', () => {
    expect(compiledByKey.get("archetype:Assassin:4:Assassin's Grace:0")?.mods).toEqual([
      { kind: 'attribute', attribute: 'dexterity', value: 1 },
    ]);
    expect(
      compiledByKey.get('archetype:BattleforgedResilience:4:Primal Resilience:0')?.mods,
    ).toEqual([{ kind: 'attribute', attribute: 'constitution', value: 1 }]);
    expect(compiledByKey.get('archetype:DivineSpellMastery:4:Spell-Trained Mind:0')?.mods).toEqual([
      { kind: 'attribute', attribute: 'willpower', value: 1 },
    ]);
    expect(compiledByKey.get('archetype:CombatDiscipline:2:Enduring Discipline:0')?.mods).toEqual([
      { kind: 'derived_stat', stat: 'mental', value: 2 },
      { kind: 'derived_stat', stat: 'maximum_stamina', value: 2 },
    ]);
    expect(compiledByKey.get('archetype:EquipmentTraining:4:Armored Core:0')?.mods).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 1 },
    ]);
    expect(compiledByKey.get('archetype:DivineSpellMastery:1:Divine Vessel:0')?.mods).toEqual([
      { kind: 'non_combat_access', note: 'skill_bonus:knowledge (souls)' },
      { kind: 'derived_stat', stat: 'magical_power', value: 1 },
    ]);

    // Battle-Scarred: includes Con >= 4 +2 durability omitted by legacy barbarian.ts:527-541.
    expect(compiledByKey.get('archetype:BattleforgedResilience:2:Battle-Scarred:0')?.mods).toEqual([
      { kind: 'derived_stat', stat: 'durability', value: 4 },
      { kind: 'derived_stat', stat: 'injury_point', value: 4 },
      { kind: 'derived_stat', stat: 'durability', value: 2, minConstitution: 4 },
    ]);

    // Savage Precision: includes +1 Brawn omitted by legacy barbarian.ts:631-639.
    expect(compiledByKey.get('archetype:OutlandSavage:1:Savage Precision:0')?.mods).toEqual([
      { kind: 'derived_stat', stat: 'brawn', value: 1 },
      { kind: 'derived_stat', stat: 'brawling_accuracy', value: 1 },
    ]);

    // Armor Expertise: preserves all 3 branches instead of legacy fighter.ts:573-582 Light hardcode.
    expect(compiledByKey.get('archetype:EquipmentTraining:1:Armor Expertise:0')?.mods).toEqual([
      {
        kind: 'armor_class_conditional',
        lightSpeed: 10,
        mediumMaxDex: 4,
        heavyDefenseBonus: 1,
      },
    ]);

    // Mage Armor: free-hand buckler adds +1 Armor and 0 durability (fixes legacy wizard.ts:612-621 +2 dur bug).
    expect(compiledByKey.get('archetype:WizardArcaneMagic:1:Mage Armor:0')?.mods).toEqual([
      {
        kind: 'optional_shield_armor',
        armorBonus: 1,
        durabilityBonus: 1,
        optionalShieldBonus: 1,
      },
    ]);

    // School Specialization: unchosen school emits pending_choice instead of legacy Illusion hardcode.
    expect(compiledByKey.get('archetype:SchoolSpecialist:1:School Specialization:0')?.mods).toEqual(
      [{ kind: 'pending_choice', owner: '5d', choiceKind: 'school_specialization' }],
    );
  });

  it('scales numeric and conditional parameters invariantly without hardcoding', () => {
    const con3 = compileArchetypePassive(
      makeUnit(
        'Battle-Scarred Variant',
        'You gain a +5 bonus to your durability. However, you also increase your injury point by 6. If your Constitution is 3 or higher, you gain an additional +1 durability bonus.',
      ),
    );
    const con4 = compileArchetypePassive(
      makeUnit(
        'Battle-Scarred Variant',
        'You gain a +7 bonus to your durability. However, you also increase your injury point by 8. If your Constitution is 4 or higher, you gain an additional +3 durability bonus.',
      ),
    );

    expect(con3.ast?.passive?.mods).toEqual([
      { kind: 'derived_stat', stat: 'durability', value: 5 },
      { kind: 'derived_stat', stat: 'injury_point', value: 6 },
      { kind: 'derived_stat', stat: 'durability', value: 1, minConstitution: 3 },
    ]);
    expect(con4.ast?.passive?.mods).toEqual([
      { kind: 'derived_stat', stat: 'durability', value: 7 },
      { kind: 'derived_stat', stat: 'injury_point', value: 8 },
      { kind: 'derived_stat', stat: 'durability', value: 3, minConstitution: 4 },
    ]);

    const armorScaled = compileArchetypePassive(
      makeUnit(
        'Armor Expertise Variant',
        'Light or unarmored: You gain a +15 foot bonus to your speed. Medium: The maximum Armor defense bonus you can gain from Dexterity is +5. Heavy: You gain a +2 bonus to your Armor, Brawn, and Fortitude defenses.',
      ),
    );
    expect(armorScaled.ast?.passive?.mods).toEqual([
      {
        kind: 'armor_class_conditional',
        lightSpeed: 15,
        mediumMaxDex: 5,
        heavyDefenseBonus: 2,
      },
    ]);

    const dex3 = compileArchetypePassive(
      makeUnit('Grace Variant', 'You gain a +3 bonus to your Dexterity.'),
    );
    expect(dex3.ast?.passive?.mods).toEqual([
      { kind: 'attribute', attribute: 'dexterity', value: 3 },
    ]);
  });

  it('rejects empty, malformed, and unrecognized passive text fail-closed', () => {
    const empty = parsePassiveAbility('', 'Empty', 'archetype:Test:1:Empty:0');
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.reasonCode).toBe('UNPARSED_CLAUSE');
    }

    const malformed = makeUnit('Bad Passive', 'Whenever a dragon sneezes, roll pi d7 tacos.');
    expect(() => compileArchetypePassive(malformed)).toThrow(StrictCompileError);

    const badMageArmor = makeUnit(
      'Mage Armor',
      '\\beginmagicalactiveabilityMage ArmorStandard action You conjure shiny fuzz.\\endmagicalactiveability',
    );
    expect(() => compileArchetypePassive(badMageArmor)).toThrow(StrictCompileError);
  });

  it('keeps passive_parser.ts and archetype_passive_lower.ts free of combat/ and builds/ imports', () => {
    const forbidden = /@src\/(combat|builds|classes\/archetypes)\//;
    for (const filePath of [PASSIVE_PARSER_PATH, ARCHETYPE_LOWER_PATH]) {
      const source = fs.readFileSync(filePath, 'utf8');
      expect(source, `forbidden import in ${filePath}`).not.toMatch(forbidden);
    }
  });
});

describe('archetype_passive_lower (Stage 5g-1, 25 martial archetypes / 172 RankAbility rows)', () => {
  const units5g1: IntermediateUnit[] = [];
  for (const archetypeId of STAGE_5G1_ARCHETYPES) {
    const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
    for (const ability of entry.getRankAbilities()) {
      units5g1.push({
        corpus: 'archetype',
        unitKey: buildArchetypeUnitKey(archetypeId, ability.rank, ability.name, 0),
        name: ability.name,
        rank: ability.rank,
        rawText: ability.description,
        normalizedText: normalizeUnitText(ability.description),
      });
    }
  }

  it('parses and lowers all 172/172 RankAbility rows across STAGE_5G1_ARCHETYPES with 0 UNPARSED_CLAUSE', () => {
    expect(STAGE_5G1_ARCHETYPES).toHaveLength(25);
    expect(units5g1).toHaveLength(172);
    const compiled = new Map<string, CompiledPassiveIR>();
    for (const unit of units5g1) {
      const parsed = parseArchetypePassiveUnit(unit);
      expect(parsed.status, `parse failed for ${unit.unitKey}`).toBe('complete');
      expect(parsed.diagnostics).toEqual([]);
      const result = compileArchetypePassive(unit);
      expect(result.status, `lower failed for ${unit.unitKey}`).toBe('complete');
      expect(result.diagnostics).toEqual([]);
      expect(result.ast?.passive?.mods.length).toBeGreaterThan(0);
      compiled.set(unit.unitKey, result.ast!.passive!);
    }
    expect(compiled.size).toBe(172);
  });

  it('lowers key Stage 5g-1 passive patterns faithfully', () => {
    const byKey = (key: string): CompiledPassiveIR => {
      const unit = units5g1.find((u) => u.unitKey === key);
      expect(unit, `missing unit ${key}`).toBeDefined();
      return compileArchetypePassive(unit!).ast!.passive!;
    };

    // Outlandish Speed: +10 foot bonus to speed.
    expect(byKey('archetype:OutlandSavage:5:Outlandish Speed:0').mods).toEqual([
      { kind: 'derived_stat', stat: 'speed', value: 10 },
    ]);

    // Bulwark: +1 bonus to all defenses.
    expect(byKey('archetype:Sentinel:1:Bulwark:0').mods).toEqual([
      { kind: 'scoped_modifier', target: 'all_defenses', value: 1 },
    ]);

    // Amplified Anger: +1 mundane power + conditional Willpower >= 3 bonus.
    expect(byKey('archetype:Battlerager:2:Amplified Anger:0').mods).toEqual([
      { kind: 'derived_stat', stat: 'mundane_power', value: 1 },
      {
        kind: 'rank_upgrade',
        baseName: 'conditional_willpower',
        summary: 'willpower>=3:+1',
        newValue: 1,
      },
    ]);

    // Battle-Scarred+: detectChoiceContainer emits a rank_upgrade summarizing durability (+8),
    // injury point (20), and conditional Con >= 7 (+2 durability).
    const bsPlus = byKey('archetype:BattleforgedResilience:6:Battle-Scarred+:0').mods;
    expect(bsPlus).toEqual([
      {
        kind: 'rank_upgrade',
        baseName: 'Battle-Scarred',
        newValue: 8,
        summary:
          'The durability bonus increases to +8, and the injury point modifier increases to 20. If your Constitution is 7 or higher, you gain an additional +2 durability bonus.',
      },
    ]);

    // Totemist Animal Instincts: \beginraggeditemize choice list.
    expect(byKey('archetype:Totemist:2:Animal Instincts:0').mods).toEqual([
      {
        kind: 'pending_choice',
        owner: '5g',
        choiceKind: 'itemhead_choice:animal_instincts:bear,crocodile,eagle,lion,shark',
      },
    ]);
  });
});

const STAGE_5G2A_BATCH_A_ARCHETYPES = [
  'ClericDivineMagic',
  'DivineSpellMastery',
  'DomainInfluence',
  'Healer',
  'Preacher',
  'DevotedParagon',
  'DivineSpellExpertise',
  'PaladinDivineMagic',
  'StalwartGuardian',
  'ZealousWarrior',
  'CovenantKeeper',
  'PactMagic',
  'PactSpellMastery',
  'PactboundWarrior',
  'Soulforged',
] as const;

describe('archetype_passive_lower (Stage 5g-2a Batch A: cleric, paladin, votive / 92 rows)', () => {
  const unitsBatchA: IntermediateUnit[] = [];
  for (const archetypeId of STAGE_5G2A_BATCH_A_ARCHETYPES) {
    const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
    for (const ability of entry.getRankAbilities()) {
      unitsBatchA.push({
        corpus: 'archetype',
        unitKey: buildArchetypeUnitKey(archetypeId, ability.rank, ability.name, 0),
        name: ability.name,
        rank: ability.rank,
        rawText: ability.description,
        normalizedText: normalizeUnitText(ability.description),
      });
    }
  }

  const bundleByKey = (key: string) => {
    const unit = unitsBatchA.find((u) => u.unitKey === key);
    expect(unit, `missing unit ${key}`).toBeDefined();
    return compileArchetypePassive(unit!).ast!;
  };

  const byKey = (key: string): CompiledPassiveIR => bundleByKey(key).passive!;

  it('parses and lowers all 92/92 RankAbility rows across cleric, paladin, and votive with 0 UNPARSED_CLAUSE', () => {
    expect(STAGE_5G2A_BATCH_A_ARCHETYPES).toHaveLength(15);
    expect(unitsBatchA).toHaveLength(92);
    for (const unit of unitsBatchA) {
      const parsed = parseArchetypePassiveUnit(unit);
      expect(parsed.status, `parse failed for ${unit.unitKey}`).toBe('complete');
      expect(parsed.diagnostics).toEqual([]);
      const result = compileArchetypePassive(unit);
      expect(result.status, `lower failed for ${unit.unitKey}`).toBe('complete');
      expect(result.diagnostics).toEqual([]);
      expect(result.ast?.passive?.mods.length).toBeGreaterThan(0);
    }
  });

  it('lowers representative cleric, paladin, and votive clauses without Experienced Spellcaster collisions', () => {
    // Cleric: Persuasive Certainty (skill bonus + condition immunity)
    expect(byKey('archetype:Preacher:2:Persuasive Certainty:0').mods).toEqual([
      { kind: 'non_combat_access', note: 'skill_bonus:persuasion' },
      { kind: 'tag_defense', mode: 'immune', tag: 'Dazed' },
    ]);

    // Cleric / Paladin / Votive: Experienced Spellcaster parses distinctly per archetype
    expect(byKey('archetype:DivineSpellMastery:7:Experienced Spellcaster:0').mods).toEqual([
      { kind: 'derived_stat', stat: 'accuracy', value: 1 },
      { kind: 'derived_stat', stat: 'mental', value: 1 },
    ]);
    expect(byKey('archetype:DivineSpellExpertise:7:Experienced Spellcaster:0').mods).toEqual([
      { kind: 'derived_stat', stat: 'accuracy', value: 1 },
      { kind: 'derived_stat', stat: 'armor_defense', value: 1 },
    ]);
    expect(byKey('archetype:PactSpellMastery:7:Experienced Spellcaster:0').mods).toEqual([
      { kind: 'derived_stat', stat: 'accuracy', value: 1 },
      { kind: 'derived_stat', stat: 'maximum_stamina', value: 1 },
    ]);

    // Paladin: Fearless Zeal (dual condition immunity) and Stalwart Resilience+ (dual rank upgrade)
    expect(byKey('archetype:ZealousWarrior:3:Fearless Zeal:0').mods).toEqual([
      { kind: 'tag_defense', mode: 'immune', tag: 'Frightened' },
      { kind: 'tag_defense', mode: 'immune', tag: 'Panicked' },
    ]);
    expect(byKey('archetype:StalwartGuardian:5:Stalwart Resilience+:0').mods).toEqual([
      {
        kind: 'rank_upgrade',
        baseName: 'durability',
        stat: 'durability',
        newValue: 4,
        summary: 'This durability bonus increases to +4, and the vital roll bonus increases to +2.',
      },
      {
        kind: 'rank_upgrade',
        baseName: 'vital_roll',
        stat: 'vital_rolls',
        newValue: 2,
        summary: 'This durability bonus increases to +4, and the vital roll bonus increases to +2.',
      },
    ]);

    // Votive: Sacrificial Covenant (choice container, raggeditemize has no item labels)
    expect(byKey('archetype:CovenantKeeper:1:Sacrificial Covenant:0').mods).toEqual([
      { kind: 'pending_choice', owner: '5g', choiceKind: 'sacrificial_covenant' },
    ]);

    // Deferred embedded action refs
    const miracleMods = byKey('archetype:DomainInfluence:5:Miracle:0').mods;
    expect(miracleMods).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'embedded_action_ref', slug: 'miracle' }),
        { kind: 'roll_rule', rule: 'action_economy', note: 'request_miracle_standard_action' },
      ]),
    );
    const exchangeSoulBundle = bundleByKey('archetype:CovenantKeeper:3:Exchange Soul Fragment:0');
    expect(exchangeSoulBundle.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'heal', name: 'Exchange Soul Fragment' }),
      ]),
    );
    expect(exchangeSoulBundle.passive!.mods).toEqual(
      expect.arrayContaining([{ kind: 'non_combat_access', note: 'exchange_soul_fragment_intro' }]),
    );
    expect(
      exchangeSoulBundle.passive!.mods.some(
        (m) => m.kind === 'embedded_action_ref' && m.slug === 'exchange_soul_fragment',
      ),
    ).toBe(false);
  });
});

const STAGE_5G2A_BATCH_B_ARCHETYPES = [
  'Elementalist',
  'NatureMagic',
  'NatureSpellMastery',
  'Oakheart',
  'Shifter',
  'ArcaneSpellIntuition',
  'DraconicMagic',
  'InnateArcanist',
  'SorcererArcaneMagic',
  'WildMagic',
  'Alchemist',
  'ArcaneScholar',
  'ArcaneSpellMastery',
  'SchoolSpecialist',
  'WizardArcaneMagic',
] as const;

describe('archetype_passive_lower (Stage 5g-2a Batch B: druid, sorcerer, wizard / 102 rows)', () => {
  const unitsBatchB: IntermediateUnit[] = [];
  for (const archetypeId of STAGE_5G2A_BATCH_B_ARCHETYPES) {
    const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
    for (const ability of entry.getRankAbilities()) {
      unitsBatchB.push({
        corpus: 'archetype',
        unitKey: buildArchetypeUnitKey(archetypeId, ability.rank, ability.name, 0),
        name: ability.name,
        rank: ability.rank,
        rawText: ability.description,
        normalizedText: normalizeUnitText(ability.description),
      });
    }
  }

  const bundleByKey = (key: string) => {
    const unit = unitsBatchB.find((u) => u.unitKey === key);
    expect(unit, `missing unit ${key}`).toBeDefined();
    return compileArchetypePassive(unit!).ast!;
  };

  const byKey = (key: string): CompiledPassiveIR => bundleByKey(key).passive!;

  it('parses and lowers all 102/102 RankAbility rows across druid, sorcerer, and wizard', () => {
    expect(STAGE_5G2A_BATCH_B_ARCHETYPES).toHaveLength(15);
    expect(unitsBatchB).toHaveLength(102);

    for (const unit of unitsBatchB) {
      const parsed = parseArchetypePassiveUnit(unit);
      expect(parsed.status, `parse failed for ${unit.unitKey}`).toBe('complete');
      expect(parsed.diagnostics).toEqual([]);
      const result = compileArchetypePassive(unit);
      expect(result.status, `lower failed for ${unit.unitKey}`).toBe('complete');
      expect(result.diagnostics).toEqual([]);
      expect(result.ast?.passive?.mods.length).toBeGreaterThan(0);
    }
  });

  it('lowers Contingency+/++, Draconic Bloodline, Wildspell, sorcerer Mage Armor, and druid form_of_* refs', () => {
    // Wizard: Contingency+ / Contingency++
    expect(byKey('archetype:ArcaneScholar:5:Contingency+:0').mods).toEqual([
      { kind: 'rank_upgrade', baseName: 'contingency', summary: 'stamina_cost_1', newValue: 1 },
    ]);
    expect(byKey('archetype:ArcaneScholar:7:Contingency++:0').mods).toEqual([
      {
        kind: 'rank_upgrade',
        baseName: 'contingency',
        summary: 'extra_attunement_point_max_3_contingencies',
        newValue: 3,
      },
    ]);

    // Wizard: School Specialization+ branches rank 4 vs rank 7 by text
    expect(byKey('archetype:SchoolSpecialist:4:School Specialization+:0').mods).toEqual([
      { kind: 'rank_upgrade', baseName: 'school_specialization', summary: 'improve' },
    ]);
    expect(byKey('archetype:SchoolSpecialist:7:School Specialization+:0').mods).toEqual([
      { kind: 'rank_upgrade', baseName: 'school_specialization', summary: 'full_potential' },
    ]);

    // Sorcerer: Draconic Bloodline & Wildspell
    expect(byKey('archetype:DraconicMagic:1:Draconic Bloodline:0').mods).toEqual([
      { kind: 'pending_choice', owner: '5g', choiceKind: 'draconic_bloodline' },
    ]);
    expect(byKey('archetype:WildMagic:1:Wildspell:0').mods).toEqual([
      {
        kind: 'roll_rule',
        rule: 'action_economy',
        note: 'wild_magic_roll_1d10_on_damaging_spell',
      },
    ]);

    // Sorcerer: Mage Armor emits +1 durability per .tex (NOT legacy +2)
    expect(byKey('archetype:SorcererArcaneMagic:1:Mage Armor:0').mods).toEqual([
      {
        kind: 'optional_shield_armor',
        armorBonus: 1,
        durabilityBonus: 1,
        optionalShieldBonus: 1,
      },
    ]);

    // Druid: Shifter Wild Aspects compiles 5 combat forms into bundle.actions and leaves 5 non-combat/gap forms in embedded_action_ref
    const wildAspectBundle = bundleByKey('archetype:Shifter:1:Wild Aspects:0');
    const compiledFormNames = wildAspectBundle.actions
      .filter((a) => a.name.startsWith('Form of the '))
      .map((a) => a.name);
    expect(compiledFormNames).toEqual([
      'Form of the Bear',
      'Form of the Bull',
      'Form of the Constrictor',
      'Form of the Hound',
      'Form of the Wolf',
    ]);
    const formSlugs = wildAspectBundle
      .passive!.mods.filter(
        (m) => m.kind === 'embedded_action_ref' && m.slug.startsWith('form_of_'),
      )
      .map((m) => (m.kind === 'embedded_action_ref' ? m.slug : ''));
    expect(formSlugs).toEqual([
      'form_of_the_fish',
      'form_of_the_hawk',
      'form_of_the_monkey',
      'form_of_the_rat',
      'form_of_the_viper',
    ]);
  });
});

describe('archetype_passive_lower (Stage 5g-3, 10 uncommon species archetypes / 90 RankAbility rows)', () => {
  const units5g3: IntermediateUnit[] = [];
  for (const archetypeId of STAGE_5G3_ARCHETYPES) {
    const entry = ARCHETYPE_REGISTRY[archetypeId as keyof typeof ARCHETYPE_REGISTRY];
    for (const ability of entry.getRankAbilities()) {
      units5g3.push({
        corpus: 'archetype',
        unitKey: buildArchetypeUnitKey(archetypeId, ability.rank, ability.name, 0),
        name: ability.name,
        rank: ability.rank,
        rawText: ability.description,
        normalizedText: normalizeUnitText(ability.description),
      });
    }
  }

  const bundleByKey = (key: string) => {
    const unit = units5g3.find((u) => u.unitKey === key);
    expect(unit, `missing unit ${key}`).toBeDefined();
    return compileArchetypePassive(unit!).ast!;
  };

  const byKey = (key: string): CompiledPassiveIR => bundleByKey(key).passive!;

  it('parses and lowers all 90/90 RankAbility rows across STAGE_5G3_ARCHETYPES with 0 UNPARSED_CLAUSE', () => {
    expect(STAGE_5G3_ARCHETYPES).toHaveLength(10);
    expect(units5g3).toHaveLength(90);

    for (const unit of units5g3) {
      const parsed = parseArchetypePassiveUnit(unit);
      expect(parsed.status, `parse failed for ${unit.unitKey}`).toBe('complete');
      expect(parsed.diagnostics).toEqual([]);
      const result = compileArchetypePassive(unit);
      expect(result.status, `lower failed for ${unit.unitKey}`).toBe('complete');
      expect(result.diagnostics).toEqual([]);
      expect(result.ast?.passive?.mods.length).toBeGreaterThan(0);
    }
  });

  it('lowers Dragon:2:Draconic Power, Automaton:6:Artificial Mind, Vampire passives, and deferred refs', () => {
    expect(byKey('archetype:Dragon:2:Draconic Power:0').mods).toEqual([
      {
        kind: 'roll_rule',
        rule: 'power_attr_override',
        note: 'half_str_to_magical_half_wil_to_mundane',
      },
    ]);
    expect(byKey('archetype:Automaton:6:Artificial Mind:0').mods).toEqual([
      { kind: 'tag_defense', mode: 'immune', tag: 'Compulsion' },
      { kind: 'tag_defense', mode: 'immune', tag: 'Emotion' },
    ]);
    expect(byKey('archetype:Vampire:5:Unholy Resilience:0').mods).toEqual([
      { kind: 'derived_stat', stat: 'armor_defense', value: 1 },
      { kind: 'derived_stat', stat: 'brawn', value: 1 },
      { kind: 'derived_stat', stat: 'reflex', value: 1 },
      { kind: 'derived_stat', stat: 'mental', value: 1 },
      { kind: 'derived_stat', stat: 'fortitude', value: -2 },
    ]);
    expect(byKey('archetype:Vampire:3:Charming Gaze:0').mods).toEqual(
      expect.arrayContaining([
        { kind: 'pending_choice', owner: '5g', choiceKind: 'embedded_ability:charming_gaze' },
        expect.objectContaining({
          kind: 'embedded_action_ref',
          slug: 'charming_gaze',
          status: 'unsupported_engine_gap',
        }),
      ]),
    );
    const dragonBreathBundle = bundleByKey('archetype:Dragon:1:Dragon Breath:0');
    expect(dragonBreathBundle.actions).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'attack', name: 'Dragon Breath' })]),
    );
    expect(
      dragonBreathBundle.passive!.mods.some(
        (m) => m.kind === 'embedded_action_ref' && m.slug === 'dragon_breath',
      ),
    ).toBe(false);
  });
});
