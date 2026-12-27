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
