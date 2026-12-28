/**
 * Pure feat-specific passive rule parser (Layer 3).
 * Handles Stage 5c feat rules (`parseFeatPassiveModifiers`) and Stage 5g-1
 * declarative pattern/lookup tables (`classifyFeatPassive`).
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { CompilerDerivedStatKey, PassiveModPayload } from '@src/compiler/ast';

const SPHERE_TO_ELEMENT_TAG: Readonly<Record<string, string>> = {
  pyromancy: 'Fire',
  cryomancy: 'Cold',
  electromancy: 'Lightning',
};

/**
 * Orphan `\plus` display-name remappings (avoids editing generated `feats.generated.ts`).
 * Maps normalized stripped base name (lowercase) to canonical base feature name.
 */
const ORPHAN_PLUS_BASE_NAME: Readonly<Record<string, string>> = {
  'equipment training': 'Equipment Expertise',
  'rapid movement': 'Rapid Movement',
};

/** Optional derived-stat hint for rank-upgrade rows whose prose only says "bonus increases to +N". */
const UPGRADE_STAT_BY_BASE: Readonly<Record<string, CompilerDerivedStatKey>> = {
  'combat leader': 'initiative',
  'combat prediction': 'initiative',
  'fortified body': 'fortitude',
  'lightning reflexes': 'reflex',
  'mental discipline': 'mental',
  'precise focus': 'accuracy_with_strikes',
  'rapid movement': 'speed',
  'staggering brawn': 'brawn',
};

type FeatRuleFn = (
  match: RegExpExecArray,
  clean: string,
  name: string,
) => readonly PassiveModPayload[];

interface FeatPatternRule {
  readonly re: RegExp;
  readonly build: FeatRuleFn;
}

function stripPlusSuffix(name: string): { readonly baseName: string; readonly isUpgrade: boolean } {
  const trimmed = name.trim();
  const stripped = trimmed.replace(/(?:\\plus|\+)+\s*$/i, '').trim();
  const isUpgrade = stripped.length < trimmed.length;
  const remapped = ORPHAN_PLUS_BASE_NAME[stripped.toLowerCase()];
  return { baseName: remapped ?? stripped, isUpgrade };
}

function makeUpgrade(
  name: string,
  clean: string,
  stat?: CompilerDerivedStatKey,
  newValue?: number,
): readonly PassiveModPayload[] {
  const { baseName } = stripPlusSuffix(name);
  const resolvedStat = stat ?? UPGRADE_STAT_BY_BASE[baseName.toLowerCase()];
  return [
    {
      kind: 'rank_upgrade',
      baseName,
      summary: clean,
      ...(resolvedStat !== undefined ? { stat: resolvedStat } : {}),
      ...(newValue !== undefined ? { newValue } : {}),
    },
  ];
}

function n(s: string | undefined): number {
  return Number.parseInt(s ?? '0', 10);
}

/**
 * Parses Stage 5c feat-specific passive rules text into closed `PassiveModPayload` entries,
 * keeping numeric/tag parameters parsed directly from the prose.
 */
export function parseFeatPassiveModifiers(
  name: string,
  text: string,
): readonly PassiveModPayload[] | undefined {
  const clean = text
    .replace(/\s*\(see [^)]+\)/gi, '')
    .replace(/\u2019/g, "'")
    .trim();
  const lowerName = name.trim().toLowerCase();
  const lowerText = clean.toLowerCase();

  // Ghostblade:1:0 (`Ghost Shroud`): optional override ("can use").
  if (
    /^You can use the lower of your Dexterity and Willpower in place of your Constitution to determine your hit points\.?$/i.test(
      clean,
    )
  ) {
    return [{ kind: 'hp_attr_override', rule: 'lower_dex_wil', optional: true }];
  }

  // Greatweapon Warrior:1:0 (`Cleave`).
  const cleaveBaseMatch =
    /Whenever you make a melee strike using a weapon you hold in (?:two|2) hands,\s*it gains the ([A-Za-z]+)\s*\((\d+)\)\s*tag/i.exec(
      clean,
    );
  if (cleaveBaseMatch) {
    const upgradeMatch = /increase the tag's value by (\d+)/i.exec(clean);
    const tagName = cleaveBaseMatch[1];
    const baseCount = Number.parseInt(cleaveBaseMatch[2], 10);
    const upgradeIncrement = upgradeMatch ? Number.parseInt(upgradeMatch[1], 10) : 1;
    return [
      {
        kind: 'conditional_weapon_tag',
        grip: 'two_handed',
        addTag: `${tagName} (${baseCount})`,
        upgradeIncrement,
      },
    ];
  }

  // Sphere Focus: Pyromancy:1:1 (`Spreading Flame`).
  const areaExpandMatch =
    /Whenever you cast a spell (?:from the ([A-Za-z]+) mystic sphere|with the ([A-Za-z]+) tag) with a standard area,\s*you can increase its area to the next standard area category[\s\S]*?deals no damage against targets that it misses/i.exec(
      clean,
    );
  if (areaExpandMatch) {
    const rawSphereOrTag = areaExpandMatch[1] ?? areaExpandMatch[2];
    const tag = SPHERE_TO_ELEMENT_TAG[rawSphereOrTag.toLowerCase()] ?? rawSphereOrTag;
    return [{ kind: 'conditional_area_expand', tag, removesHalfOnMiss: true }];
  }

  // Weapon Focus:1:1 (`Mighty Weapon`).
  const weaponDiceMatch =
    /^You gain a \+(\d+) bonus to your weapon dice increment with your focused weapon\.?$/i.exec(
      clean,
    );
  if (weaponDiceMatch) {
    return [
      {
        kind: 'weapon_dice_increment',
        bonus: Number.parseInt(weaponDiceMatch[1], 10),
        requiresSubChoice: true,
      },
    ];
  }

  // Weapon Focus:6:0 (`Precise Focus`).
  const strikeAccMatch =
    /^You gain a \+(\d+) bonus to accuracy with strikes using your focused weapon\.?$/i.exec(clean);
  if (strikeAccMatch) {
    return [
      {
        kind: 'strike_accuracy',
        bonus: Number.parseInt(strikeAccMatch[1], 10),
        requiresSubChoice: true,
      },
    ];
  }

  // Feat choice containers & deferred Stage 5d/5g hooks.
  if (lowerName === 'focused weapon' || lowerText.includes('this is your focused weapon')) {
    return [{ kind: 'pending_choice', owner: '5d', choiceKind: 'focused_weapon' }];
  }
  if (
    lowerName === 'twin-weapon stance' ||
    /enter (?:one|1) of the stances below or change which stance you are in/i.test(clean)
  ) {
    return [{ kind: 'pending_choice', owner: '5d', choiceKind: 'twin_weapon_stance' }];
  }
  if (
    lowerName === 'twinned enhancement' ||
    lowerText.includes('attune to the magical weapon multiple times')
  ) {
    return [{ kind: 'pending_choice', owner: '5g', choiceKind: 'twinned_enhancement' }];
  }
  if (
    lowerName === 'invented metamagic' ||
    /choose (?:one|1) invented metamagic ability from the list below/i.test(clean)
  ) {
    return [{ kind: 'pending_choice', owner: '5d', choiceKind: 'invented_metamagic' }];
  }
  if (
    lowerName === 'unbound creativity' ||
    /apply (?:two|2) metamagic effects to your spells/i.test(clean)
  ) {
    return [{ kind: 'pending_choice', owner: '5d', choiceKind: 'unbound_creativity' }];
  }
  if (lowerName === 'spellbook' || /choose up to (?:three|3) spells you do not know/i.test(clean)) {
    return [{ kind: 'pending_choice', owner: '5d', choiceKind: 'spellbook' }];
  }
  if (
    lowerName === 'overheated pyromancy' ||
    (lowerText.includes('additional non-attunable spell') &&
      lowerText.includes('this is a metamagic effect'))
  ) {
    return [{ kind: 'pending_choice', owner: '5d', choiceKind: 'overheated_pyromancy' }];
  }
  if (
    lowerName === 'ghost step' ||
    (lowerText.includes('when you use the run or sprint abilities') &&
      lowerText.includes('become invisible'))
  ) {
    return [{ kind: 'pending_choice', owner: '5g', choiceKind: 'ghost_step' }];
  }

  // Feat non-combat access / prerequisite definitions.
  if (
    lowerName === 'ritual book' ||
    lowerText.includes('ability to perform rituals to create unique magical effects')
  ) {
    return [{ kind: 'non_combat_access', note: 'ritual_book:ritual_access' }];
  }
  if (
    lowerName === 'prolific inventor' ||
    /^You gain an additional insight point\.?$/i.test(clean)
  ) {
    return [{ kind: 'non_combat_access', note: 'prolific_inventor:insight_point' }];
  }
  if (
    lowerName === 'twin-wielding' ||
    lowerText.includes('you are considered to be twin-wielding while')
  ) {
    return [{ kind: 'non_combat_access', note: 'twin_wielding:definition' }];
  }

  return undefined;
}

/** Declarative Stage 5g-1 rules for the 40 target feats (checked in order). */
const FEAT_PATTERN_RULES: readonly FeatPatternRule[] = [
  // Ascetic:12:0 / 18:0 duplicate `Sanctified Garb\plus` distinguished by prose.
  {
    re: /^The Armor defense bonus increases to \+(\d+)\.?$/i,
    build: (m, clean, name) => makeUpgrade(name, clean, 'armor_defense', n(m[1])),
  },
  {
    re: /^The durability bonus you gain from each attunement increases to (\d+)\.?$/i,
    build: (m, clean, name) => makeUpgrade(name, clean, 'durability', n(m[1])),
  },
  // Direct numeric / stat / defense / scoped-modifier rules.
  {
    re: /^You reduce your maximum attunement points by (\d+)\.?$/i,
    build: (m) => [{ kind: 'derived_stat', stat: 'attunement_points', value: -n(m[1]) }],
  },
  {
    re: /^You gain a \+(\d+) accuracy bonus\.?$/i,
    build: (m) => [{ kind: 'derived_stat', stat: 'accuracy', value: n(m[1]) }],
  },
  {
    re: /^You gain a \+(\d+) bonus to initiative\.?$/i,
    build: (m) => [{ kind: 'derived_stat', stat: 'initiative', value: n(m[1]) }],
  },
  {
    re: /^You gain a \+(\d+) accuracy bonus with (?:ranged )?strikes(?: using shields)?\.?$/i,
    build: (m, clean) => [
      {
        kind: 'strike_accuracy',
        bonus: n(m[1]),
        ...(/(?:ranged|shields)/i.test(clean) ? { requiresSubChoice: true } : {}),
      },
    ],
  },
  {
    re: /^You gain a \+(\d+) bonus to accuracy with strikes using weapons that you are twin-wielding\.?$/i,
    build: (m) => [{ kind: 'strike_accuracy', bonus: n(m[1]), requiresSubChoice: true }],
  },
  {
    re: /^You gain a \+(\d+) bonus to your mundane power and magical power\. You also gain a \+(\d+) bonus to your durability\.?$/i,
    build: (m) => [
      { kind: 'derived_stat', stat: 'mundane_power', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'magical_power', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'durability', value: n(m[2]) },
    ],
  },
  {
    re: /^You gain a \+(\d+) bonus to your durability and non-Armor defenses\.?$/i,
    build: (m) => [
      { kind: 'derived_stat', stat: 'durability', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'brawn', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'fortitude', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'reflex', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'mental', value: n(m[1]) },
    ],
  },
  {
    re: /^You gain a \+(\d+) bonus to your defenses against magical abilities\./i,
    build: (m) => [
      { kind: 'scoped_modifier', target: 'defenses_vs_magical', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'attunement_points', value: -1 },
    ],
  },
  {
    re: /^You gain a \+(\d+) accuracy bonus against unaware and partially unaware creatures\.?$/i,
    build: (m) => [{ kind: 'scoped_modifier', target: 'accuracy_vs_unaware', value: n(m[1]) }],
  },
  {
    re: /^You reduce your longshot penalty with crossbows by (\d+)\.?$/i,
    build: (m) => [
      {
        kind: 'scoped_modifier',
        target: 'longshot_penalty_reduction',
        value: n(m[1]),
        note: 'crossbows',
      },
    ],
  },
  {
    re: /^Your mount gains a \+(\d+) bonus to all defenses/i,
    build: (m) => [{ kind: 'scoped_modifier', target: 'mount_defenses', value: n(m[1]) }],
  },
  {
    re: /^You gain \+(\d+) bonus to your choice of your Brawn, Fortitude, Reflex, or Mental defense\./i,
    build: (m) => [{ kind: 'pending_choice', owner: '5g', choiceKind: `studied_defense:+${m[1]}` }],
  },
  {
    re: /^You gain a \+(\d+) bonus to Armor defense while you wield a shield\.?$/i,
    build: (m) => [
      { kind: 'derived_stat', stat: 'armor_defense', value: n(m[1]) },
      { kind: 'roll_rule', rule: 'action_economy', note: 'requires_shield' },
    ],
  },
  {
    re: /^You gain a \+(\d+) bonus to your Armor and Reflex defenses against creatures in your space or adjacent to you\.?$/i,
    build: (m) => [
      {
        kind: 'scoped_modifier',
        target: 'all_defenses',
        value: n(m[1]),
        note: 'armor_reflex_adjacent',
      },
    ],
  },
  {
    re: /^You gain a \+(\d+) bonus to your Armor defense as long as you wield a non-Projectile weapon/i,
    build: (m) => [
      { kind: 'derived_stat', stat: 'armor_defense', value: n(m[1]) },
      { kind: 'roll_rule', rule: 'action_economy', note: 'doubled_without_shield' },
    ],
  },
  {
    re: /^You gain a \+(\d+) bonus to your defenses when determining whether an attack gets a critical hit against you/i,
    build: (m) => [
      {
        kind: 'roll_rule',
        rule: 'crit_negation_pct',
        value: n(m[1]),
        note: 'crit_threshold_defense',
      },
    ],
  },
  {
    re: /^You gain a \+(\d+) bonus to Awareness\. In addition, you are never fully unaware/i,
    build: (m) => [
      { kind: 'roll_rule', rule: 'action_economy', note: `awareness:+${m[1]};never_fully_unaware` },
    ],
  },
  {
    re: /^You can add your Intelligence to your mundane power instead of your Strength/i,
    build: () => [
      { kind: 'roll_rule', rule: 'power_attr_override', note: 'int_for_mundane_power' },
    ],
  },
  {
    re: /^Your Constitution does not increase your injury point\.?$/i,
    build: () => [{ kind: 'roll_rule', rule: 'injury_con_suppression' }],
  },
  {
    re: /^Your injury point is set to 0/i,
    build: () => [
      { kind: 'roll_rule', rule: 'injury_con_suppression', value: 0, note: 'injury_point_zero' },
    ],
  },
  {
    re: /^You are immune to all magical abilities\.?$/i,
    build: () => [{ kind: 'tag_defense', mode: 'immune', tag: 'Magical' }],
  },
  {
    re: /^You are resistant to all attacks by incorporeal creatures\.?$/i,
    build: () => [{ kind: 'tag_defense', mode: 'resistant', tag: 'Incorporeal' }],
  },
  {
    re: /^You are immune to Compulsion and Emotion attacks\.?$/i,
    build: () => [
      { kind: 'tag_defense', mode: 'immune', tag: 'Compulsion' },
      { kind: 'tag_defense', mode: 'immune', tag: 'Emotion' },
    ],
  },
  {
    re: /^You are immune to being (dazed and confused|slowed|teleport)/i,
    build: (_, clean) => [{ kind: 'tag_defense', mode: 'immune', tag: clean }],
  },
  {
    re: /^Whenever you gain a vital wound, you can choose to be unaffected/i,
    build: () => [{ kind: 'roll_rule', rule: 'ignore_vital_wounds', value: 1 }],
  },
  {
    re: /^You take no damage when an area ability attacks and misses/i,
    build: (_, clean) => [{ kind: 'roll_rule', rule: 'evasion', note: clean }],
  },
  {
    re: /^While you wield a shield, you take no damage when an area ability attacks and misses/i,
    build: (_, clean) => [{ kind: 'roll_rule', rule: 'evasion', note: clean }],
  },
  {
    re: /^Crossbows that normally require a minor action for you to reload/i,
    build: () => [{ kind: 'roll_rule', rule: 'reload_speed', note: 'crossbow_minor_to_free' }],
  },
  {
    re: /^You gain an additional attunement point\.?$/i,
    build: () => [{ kind: 'derived_stat', stat: 'attunement_points', value: 1 }],
  },
  {
    re: /^You gain an additional archetype rank\.?$/i,
    build: () => [{ kind: 'pending_choice', owner: '5g', choiceKind: 'archetype_rank' }],
  },
  {
    re: /^You become proficient with using all shields/i,
    build: () => [{ kind: 'non_combat_access', note: 'shield_proficiency' }],
  },
  {
    re: /^Choose any (\d+) numbers from 1 to 9\. Those are your lucky numbers\.?$/i,
    build: (m) => [{ kind: 'roll_rule', rule: 'lucky_numbers', value: n(m[1]) }],
  },
  {
    re: /^Whenever you roll 1 of your lucky numbers on your first die/i,
    build: () => [{ kind: 'roll_rule', rule: 'lucky_numbers', note: 'explode_on_lucky' }],
  },
  {
    re: /^All targeted attacks against you have a (\d+)% miss chance/i,
    build: (m) => [
      { kind: 'roll_rule', rule: 'crit_negation_pct', value: n(m[1]), note: 'miss_chance' },
    ],
  },
  {
    re: /^You are unaffected by (\d+)% miss chances/i,
    build: (m) => [
      { kind: 'roll_rule', rule: 'action_economy', value: n(m[1]), note: 'ignore_miss_chance' },
    ],
  },
  {
    re: /^You are unaffected by all miss chances\.?$/i,
    build: () => [
      { kind: 'roll_rule', rule: 'action_economy', value: 100, note: 'ignore_all_miss_chances' },
    ],
  },
  // Specific conditional/action-economy/terrain/choice combat feat features.
  {
    re: /^You gain a \+(\d+) accuracy bonus against creatures that are (?:marked for execution|midair)\./i,
    build: (_, clean, name) => [
      {
        kind: 'pending_choice',
        owner: '5g',
        choiceKind: `feat_passive:${stripPlusSuffix(name).baseName.toLowerCase()}`,
      },
    ],
  },
  {
    re: /^You are immune to (?:teleport, push, and fling effects|being (?:dazed and confused|slowed))/i,
    build: (_, clean) => [{ kind: 'tag_defense', mode: 'immune', tag: clean }],
  },
  {
    re: /^You are unaffected by difficult terrain/i,
    build: () => [{ kind: 'tag_defense', mode: 'immune', tag: 'difficult_terrain' }],
  },
  {
    re: /^You choose (\d+) of the following benefits\./i,
    build: (_, __, name) => [
      {
        kind: 'pending_choice',
        owner: '5g',
        choiceKind: `feat_choice:${stripPlusSuffix(name).baseName.toLowerCase()}`,
      },
    ],
  },
  {
    re: /^You gain (\d+) additional equipment training abilities of your choice\.?$/i,
    build: (m, clean, name) => makeUpgrade(name, clean, undefined, n(m[1])),
  },
  {
    re: /^Choose (?:an additional|\d+) archetype/i,
    build: (_, clean, name) => {
      const { baseName, isUpgrade } = stripPlusSuffix(name);
      return isUpgrade
        ? makeUpgrade(name, clean)
        : [
            {
              kind: 'pending_choice',
              owner: '5g',
              choiceKind: `feat_choice:${baseName.toLowerCase()}`,
            },
          ];
    },
  },
  {
    re: /^Your maximum jumping height is equal to your maximum horizontal jump distance/i,
    build: () => [
      { kind: 'roll_rule', rule: 'action_economy', note: 'jump_height_equals_horizontal' },
    ],
  },
  {
    re: /^Once per turn,?\s*(?:you can |as a free action|when you )/i,
    build: (_, clean, name) => {
      const { baseName, isUpgrade } = stripPlusSuffix(name);
      return isUpgrade
        ? makeUpgrade(name, clean)
        : [
            {
              kind: 'pending_choice',
              owner: '5g',
              choiceKind: `feat_passive:${baseName.toLowerCase()}`,
            },
          ];
    },
  },
  {
    re: /^You can (?:store up to \d+ items|move through spaces|steady your aim|escape bindings|use this ability as a minor action|also escape bindings|choose a third lucky number)/i,
    build: (_, clean, name) => {
      const { baseName, isUpgrade } = stripPlusSuffix(name);
      return isUpgrade
        ? makeUpgrade(name, clean)
        : [{ kind: 'roll_rule', rule: 'action_economy', note: baseName.toLowerCase() }];
    },
  },
  {
    re: /^Whenever (?:you load a non-repeating|you deal damage to|you destroy a magical|you attune to this ability|you make a (?:melee )?strike|you miss with a strike|you gain a condition|an enemy within)/i,
    build: (_, clean, name) => {
      const { baseName, isUpgrade } = stripPlusSuffix(name);
      return isUpgrade
        ? makeUpgrade(name, clean)
        : [
            {
              kind: 'pending_choice',
              owner: '5g',
              choiceKind: `feat_passive:${baseName.toLowerCase()}`,
            },
          ];
    },
  },
  {
    re: /^(?:When (?:you (?:use (?:the (?:run or sprint|demoralize|recover|healing touch)|your healing touch|this ability)|take a short rest|grapple a target))|As a standard action, you can apply a consumable alchemical item)/i,
    build: (_, clean, name) => {
      const { baseName, isUpgrade } = stripPlusSuffix(name);
      return isUpgrade
        ? makeUpgrade(name, clean)
        : [
            {
              kind: 'pending_choice',
              owner: '5g',
              choiceKind: `feat_passive:${baseName.toLowerCase()}`,
            },
          ];
    },
  },
  {
    re: /^(?:Any clothing you wear|All of your natural weapons|Your punch\/kick natural weapon|Your attacks deal double damage|You consider living creatures|You do not suffer a cumulative penalty|You gain (?:blindsense|lifesense)|You are treated as \d+ size|As long as you are conscious|Sustaining your cyclone|You only reduce your stamina|Creatures that are frightened or panicked)/i,
    build: (_, clean, name) => {
      const { baseName, isUpgrade } = stripPlusSuffix(name);
      return isUpgrade
        ? makeUpgrade(name, clean)
        : [
            {
              kind: 'pending_choice',
              owner: '5g',
              choiceKind: `feat_passive:${baseName.toLowerCase()}`,
            },
          ];
    },
  },
  // Specific `\plus` / `+` rank-upgrade prose.
  {
    re: /^The ([\w\s]+?) increases? to \+?(\d+)(?:\s*feet)?/i,
    build: (m, clean, name) => {
      const val = n(m[2]);
      const statHint = /speed/i.test(m[1])
        ? 'speed'
        : /accuracy/i.test(m[1])
          ? 'accuracy'
          : /dice increment/i.test(m[1])
            ? 'weapon_dice_increment'
            : undefined;
      return makeUpgrade(name, clean, statHint, val);
    },
  },
  {
    re: /^(?:The (?:range of your blindsense|effects of your adaptive|number of secondary targets|accuracy and defense bonuses|bonus(?:es)? from your|defense bonus from your|maximum movement)|This ability also (?:causes|protects))/i,
    build: (_, clean, name) => makeUpgrade(name, clean),
  },
  // Stage 5g-2b: Sphere Focus:* parameterized metamagic, rank-upgrade, and sphere-rider rules.
  {
    re: /^You learn an additional (?:nondamaging )?(?:targeted |area )?spell[\s\S]*?(?:This is a metamagic effect|if you have no active ice crystals)/i,
    build: (_, clean, name) => {
      const { baseName } = stripPlusSuffix(name);
      return [
        {
          kind: 'pending_choice',
          owner: '5d',
          choiceKind: `metamagic:${baseName.toLowerCase()}`,
        },
      ];
    },
  },
  {
    re: /^You gain a \+(\d+) bonus to your ([A-Za-z ]+?) and ([A-Za-z ]+?) skills\. In addition, you gain a \+(\d+) bonus to your Reflex defense\.?$/i,
    build: (m) => [
      {
        kind: 'non_combat_access',
        note: `skill_bonus:${m[2].trim().toLowerCase()},${m[3].trim().toLowerCase()}`,
      },
      { kind: 'derived_stat', stat: 'reflex', value: n(m[4]) },
    ],
  },
  {
    re: /^You gain a \+(\d+) enhancement bonus to your Armor defense\.?$/i,
    build: (m) => [{ kind: 'derived_stat', stat: 'armor_defense', value: n(m[1]) }],
  },
  {
    re: /^You gain a \+(\d+) enhancement bonus to the ([A-Za-z ]+?) skill\. In addition, you gain a \+(\d+) bonus to your defenses when determining whether an attack gets a critical hit against you/i,
    build: (m) => [
      { kind: 'non_combat_access', note: `skill_bonus:${m[2].trim().toLowerCase()}` },
      {
        kind: 'roll_rule',
        rule: 'crit_negation_pct',
        value: n(m[3]),
        note: 'crit_threshold_defense',
      },
    ],
  },
  {
    re: /^You gain a \+(\d+) bonus to your accuracy, magical power, and mundane power\./i,
    build: (m) => [
      { kind: 'derived_stat', stat: 'accuracy', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'magical_power', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'mundane_power', value: n(m[1]) },
      { kind: 'roll_rule', rule: 'action_economy', note: 'no_resurrection_penalty' },
    ],
  },
  {
    re: /^You gain a \+(\d+) enhancement bonus to your mundane power, Strength-based skills, Dexterity-based skills, and Constitution-based skills\.?$/i,
    build: (m) => [
      { kind: 'derived_stat', stat: 'mundane_power', value: n(m[1]) },
      { kind: 'non_combat_access', note: 'skill_bonus:str_dex_con' },
    ],
  },
  {
    re: /^You are immune to ([A-Za-z]+) and ([A-Za-z]+) attacks\.?$/i,
    build: (m) => [
      { kind: 'tag_defense', mode: 'immune', tag: m[1] },
      { kind: 'tag_defense', mode: 'immune', tag: m[2] },
    ],
  },
  {
    re: /^You are immune to push, fling, teleport, and prone effects from attacks\.?$/i,
    build: () => [
      { kind: 'tag_defense', mode: 'immune', tag: 'push' },
      { kind: 'tag_defense', mode: 'immune', tag: 'fling' },
      { kind: 'tag_defense', mode: 'immune', tag: 'teleport' },
      { kind: 'tag_defense', mode: 'immune', tag: 'prone' },
    ],
  },
  {
    re: /^You gain a \+(\d+) foot bonus to your range with (?:ranged )?(?:spells|abilities) from the ([A-Za-z]+) mystic sphere/i,
    build: (m) => [
      {
        kind: 'roll_rule',
        rule: 'action_economy',
        value: n(m[1]),
        note: `sphere_range_bonus:${m[2].toLowerCase()}`,
      },
    ],
  },
  {
    re: /^Once per turn, after you make an attack with a spell from the ([A-Za-z]+) mystic sphere/i,
    build: (m, _, name) => [
      {
        kind: 'pending_choice',
        owner: '5g',
        choiceKind: `feat_passive:${stripPlusSuffix(name).baseName.toLowerCase()}`,
      },
    ],
  },
  {
    re: /^You gain a slow fly speed with a maximum height of (\d+) feet/i,
    build: (m) => [
      {
        kind: 'roll_rule',
        rule: 'action_economy',
        value: n(m[1]),
        note: 'slow_fly_speed_and_sphere_height_bonus',
      },
    ],
  },
  {
    re: /^You gain a \+(\d+) accuracy bonus with (?:spells from the ([A-Za-z]+) mystic sphere|strikes using weapons you created with spells from the ([A-Za-z]+) mystic sphere)/i,
    build: (m, _, name) => [
      {
        kind: 'pending_choice',
        owner: '5g',
        choiceKind: `feat_passive:${stripPlusSuffix(name).baseName.toLowerCase()}`,
      },
    ],
  },
  {
    re: /^While you are shadowed, you take no damage when an area ability attacks and misses/i,
    build: (_, clean) => [{ kind: 'roll_rule', rule: 'evasion', note: clean }],
  },
  {
    re: /^While you are shadowed, the distance you can teleport with spells from the ([A-Za-z]+) mystic sphere is doubled/i,
    build: (m) => [
      {
        kind: 'roll_rule',
        rule: 'action_economy',
        note: `shadowed_teleport_double:${m[1].toLowerCase()}`,
      },
    ],
  },
  {
    re: /^(?:Your Fire abilities cannot damage your allies|This ability functions once per short rest|You can use your oracle ability once per short rest|The accuracy bonus from your hidden influence ability|You no longer treat those creatures as being resistant|The extra damage increases to twice your character rank|You can replace the Attune tag with Sustain \(free\)|You can store up to \d+ poison doses)/i,
    build: (_, clean, name) => makeUpgrade(name, clean),
  },
  {
    re: /^(?:You learn how to transport creatures|Once per long rest, you can (?:use the desperate exertion|gain the benefit of the augury)|You can perform mental tasks more quickly|Whenever you (?:cast a spell from the (?:Chronomancy|Prayer)|would gain an ice crystal|use the run or sprint ability|attune to a spell from the Fabrication|make a vital roll|become poisoned by a contact or ingestion|injure a living creature with a Toxicology|are grounded, rocks rise up)|At the (?:end|start) of your turn, if you (?:have no ice crystals|are grounded)|The distance that your abilities can chain|All of your targeted [A-Za-z]+ spells chain|When you use (?:a magical ability that has the Emotion tag|the distant hand cantrip)|You can see through solid objects|Each creature that is attuned to at least 1 of your Prayer spells|Your speed is not reduced when moving in heavy undergrowth|Your allies who can see or hear you also gain the benefit|Your Life abilities from the [A-Za-z]+ mystic sphere affect)/i,
    build: (_, clean, name) => [
      {
        kind: 'pending_choice',
        owner: '5g',
        choiceKind: `feat_passive:${stripPlusSuffix(name).baseName.toLowerCase()}`,
      },
    ],
  },
  // Stage 5g-2b: 3 Ancestry + 13 other caster/magical feats.
  {
    re: /^You gain a \+(\d+) bonus to vital rolls and a \+(\d+) bonus to your durability\.?$/i,
    build: (m) => [
      { kind: 'roll_rule', rule: 'action_economy', value: n(m[1]), note: 'vital_roll_bonus' },
      { kind: 'derived_stat', stat: 'durability', value: n(m[2]) },
    ],
  },
  {
    re: /^You gain additional hit points equal to twice your durability\.?$/i,
    build: () => [
      {
        kind: 'roll_rule',
        rule: 'action_economy',
        value: 2,
        note: 'hp_bonus_durability_multiplier',
      },
    ],
  },
  {
    re: /^You gain a \+(\d+) enhancement bonus to your mundane power\.?$/i,
    build: (m) => [{ kind: 'derived_stat', stat: 'mundane_power', value: n(m[1]) }],
  },
  {
    re: /^You gain a \+(\d+) bonus to your power\. While you have a wealth item/i,
    build: (m) => [
      { kind: 'derived_stat', stat: 'mundane_power', value: n(m[1]) },
      { kind: 'derived_stat', stat: 'magical_power', value: n(m[1]) },
      { kind: 'pending_choice', owner: '5g', choiceKind: 'wealth_is_power_bonus' },
    ],
  },
  {
    re: /^Choose a type of dragon from among the dragons on Dragon Types\./i,
    build: () => [
      { kind: 'pending_choice', owner: '5d', choiceKind: 'draconic_ancestry_dragon_type' },
    ],
  },
  {
    re: /^You become a rank (\d+) spellcaster in your chosen mystic sphere\./i,
    build: (m) => [{ kind: 'pending_choice', owner: '5g', choiceKind: `spellwarped_rank:${m[1]}` }],
  },
  {
    re: /^Whenever you are hit by a critical hit, there is a (\d+)% chance that the attack is treated as a regular hit/i,
    build: (m) => [
      {
        kind: 'roll_rule',
        rule: 'crit_negation_pct',
        value: n(m[1]),
        note: 'entropic_defense',
      },
    ],
  },
  {
    re: /^Whenever you make an attack roll, your minimum attack result is equal to (\d+)/i,
    build: (m) => [
      { kind: 'roll_rule', rule: 'action_economy', value: n(m[1]), note: 'min_attack_roll' },
    ],
  },
  {
    re: /^Whenever you make a check, your minimum check result is equal to (\d+)/i,
    build: (m) => [
      { kind: 'roll_rule', rule: 'action_economy', value: n(m[1]), note: 'min_check_roll' },
    ],
  },
  {
    re: /^You can swear a blood oath to your allies in a ritual\./i,
    build: () => [{ kind: 'non_combat_access', note: 'ritual:blood_oath' }],
  },
  {
    re: /^Your ranged strikes with Projectile weapons are unaffected by all miss chances/i,
    build: () => [
      {
        kind: 'roll_rule',
        rule: 'action_economy',
        value: 100,
        note: 'ignore_miss_chance:projectile',
      },
    ],
  },
  {
    re: /^Your ranged strikes with Projectile weapons are unaffected by cover/i,
    build: () => [{ kind: 'roll_rule', rule: 'action_economy', note: 'ignore_cover:projectile' }],
  },
  {
    re: /^You connect to the magical essence of the universe differently from other spellcasters/i,
    build: () => [
      { kind: 'roll_rule', rule: 'action_economy', note: 'no_somatic_or_verbal_components' },
    ],
  },
  {
    re: /^You can cast spells using a non-Projectile weapon you hold in at least 1 hand/i,
    build: () => [{ kind: 'roll_rule', rule: 'action_economy', note: 'weapon_as_implement' }],
  },
  {
    re: /^(?:The ability's limit increases to \d+ spells|You take only half of the damage that the target takes|You become immune to attacks with your dragon's ability tag|You can also use your fractured mind ability|The accuracy penalty is removed|Your spellbook contains up to \d+ spells|You can learn any \d+ spells from your spellbook at once|You also apply any accuracy and damage from magic weapon properties)/i,
    build: (_, clean, name) => makeUpgrade(name, clean),
  },
  {
    re: /^(?:While you have at least 1 ghostly spirit active|The last ghostly spirit from your ancestral battlecry|Whenever you cast (?:a spell, you may use this ability|an Attune spell that is not a deep attunement|a damaging spell, you can choose 1 weapon)|You learn (?:additional spell\. The spell must have the Attune tag|a spell with the Barrier ability tag)|After you roll to determine a random effect on your turn|Whenever you roll for a random effect on your turn|You can always choose to use somatic components|Objects you create with Barrier abilities|You gain a \+\d+ accuracy bonus with Barrier abilities)/i,
    build: (_, __, name) => [
      {
        kind: 'pending_choice',
        owner: '5g',
        choiceKind: `feat_passive:${stripPlusSuffix(name).baseName.toLowerCase()}`,
      },
    ],
  },
];

/**
 * Extension hook for Stage 5g-1 feat-only choice-container / non-combat / passive rules.
 * Runs after shared `detectChoiceContainer` and `detectNonCombatAccess` in `passive_parser.ts`.
 */
export function classifyFeatPassive(
  name: string,
  text: string,
): readonly PassiveModPayload[] | undefined {
  const clean = text
    .replace(/\s*\(see [^)]+\)/gi, '')
    .replace(/\u2019/g, "'")
    .trim();

  for (const rule of FEAT_PATTERN_RULES) {
    const match = rule.re.exec(clean);
    if (match) {
      return rule.build(match, clean, name);
    }
  }

  return undefined;
}
