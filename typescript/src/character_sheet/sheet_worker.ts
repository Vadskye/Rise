import roll20shim from './roll20_shim';
const { on, getAttrs, setAttrs, getSectionIDs, generateRowID, removeRepeatingRow } = roll20shim;

// This file has to be a massive monolith to ensure compatibility with Roll20, which
// requires the sheet worker to be uploaded as a single JS file.
export type SimpleValue = boolean | number | string | null | undefined;
export interface EventInfo {
  newValue: SimpleValue | undefined;
  previousValue: SimpleValue | undefined;
  removedInfo: Record<string, string>;
  sourceAttribute: string;
  triggerName: string;
}
export type Attrs = Record<string, SimpleValue>;

type CustomModifierType = 'attuned' | 'legacy' | 'temporary' | 'permanent';
const CUSTOM_MODIFIER_TYPES: CustomModifierType[] = ['attuned', 'legacy', 'temporary', 'permanent'];

type CreatureSize =
  | 'fine'
  | 'diminutive'
  | 'tiny'
  | 'small'
  | 'medium'
  | 'large'
  | 'huge'
  | 'gargantuan'
  | 'colossal';
type MonsterIpMultiplier = 0.75 | 0.5 | 0.333;
type MonsterType = '' | 'normal' | 'elite'; // This is manually provided by the sheet

interface BaseClassModifier {
  armor_defense: number;
  armor_usage_class?: 'light' | 'medium' | 'heavy';
  injury_point_multiplier?: MonsterIpMultiplier;
  durability?: number;
  brawn: number;
  fortitude: number;
  reflex: number;
  mental: number;
  attunement_points?: number;
  class_skill_count?: number;
  maximum_stamina: number;
  insight_points?: number;
  proficiencies?: string;
  vital_rolls?: number;
}

// Treat roles as classes too.
// Most role modifiers are handled automatically in `handleCreationModifiers`.
// However, armor_usage_class needs custom handling in `handleArmorDefense`.
const BASE_CLASS_MODIFIERS: Record<string, BaseClassModifier> = {
  // ROLES
  // High durability, high IP, baseline defenses.
  brute: {
    armor_defense: 3,
    durability: 6,
    injury_point_multiplier: 0.75,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    maximum_stamina: 0,
  },
  // Well rounded; +1 to non-Armor defenses, +2 durability.
  leader: {
    armor_defense: 3,
    durability: 4,
    injury_point_multiplier: 0.5,
    brawn: 4,
    fortitude: 4,
    reflex: 4,
    mental: 4,
    maximum_stamina: 0,
  },
  // Agile; +2 Armor and Reflex, +1 to other defenses, -4 durability
  skirmisher: {
    armor_defense: 5,
    durability: -2,
    injury_point_multiplier: 0.5,
    brawn: 4,
    fortitude: 4,
    reflex: 5,
    mental: 4,
    maximum_stamina: 0,
  },
  // Fragile; baseline statistics.
  sniper: {
    armor_defense: 3,
    durability: 2,
    injury_point_multiplier: 0.75,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    maximum_stamina: 0,
  },
  // Tanky; +1 Armor and Fortitude, +2 durability.
  warrior: {
    armor_defense: 4,
    durability: 4,
    injury_point_multiplier: 0.333,
    brawn: 3,
    fortitude: 4,
    reflex: 3,
    mental: 3,
    maximum_stamina: 0,
  },

  // CLASSES
  barbarian: {
    armor_defense: 0,
    brawn: 4,
    fortitude: 4,
    reflex: 3,
    mental: 3,
    attunement_points: 4,
    insight_points: 1,
    class_skill_count: 4,
    maximum_stamina: 3,
    proficiencies: 'Light and medium armor, and non-exotic weapons',
  },
  cleric: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 2,
    class_skill_count: 3,
    proficiencies: 'Light and medium armor',
  },
  druid: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 1,
    class_skill_count: 4,
    proficiencies:
      "Light armor, leather lamellar armor, standard shields, shepherd's axe, and scythe",
  },
  fighter: {
    armor_defense: 1,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 4,
    maximum_stamina: 3,
    insight_points: 1,
    class_skill_count: 4,
    proficiencies: 'All armor and non-exotic weapons',
  },
  monk: {
    armor_defense: 1,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 4,
    maximum_stamina: 2,
    insight_points: 1,
    class_skill_count: 5,
    proficiencies: 'Light armor and monk weapons',
  },
  paladin: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 1,
    class_skill_count: 3,
    proficiencies: 'All armor and non-exotic weapons',
  },
  ranger: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 4,
    maximum_stamina: 3,
    insight_points: 1,
    class_skill_count: 5,
    proficiencies: 'Light and medium armor, and non-exotic weapons',
  },
  rogue: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 4,
    maximum_stamina: 2,
    insight_points: 2,
    class_skill_count: 6,
    proficiencies: 'Light armor, Compact weapons, and Light weapons',
  },
  sorcerer: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 4,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 3,
    insight_points: 1,
    class_skill_count: 3,
    proficiencies: 'None',
  },
  votive: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 1,
    class_skill_count: 3,
    proficiencies: 'Light and medium armor, and non-exotic weapons',
  },
  wizard: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 2,
    class_skill_count: 3,
    proficiencies: 'None',
  },

  // OPTIONAL CLASSES
  automaton: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 4,
    maximum_stamina: 5,
    insight_points: 1,
    class_skill_count: 4,
    proficiencies: 'All armor and non-exotic weapons',
  },
  dragon: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 3,
    insight_points: 1,
    class_skill_count: 4,
    proficiencies: 'Light armor',
  },
  dryad: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 2,
    class_skill_count: 4,
    proficiencies: 'Light armor',
  },
  harpy: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 1,
    class_skill_count: 5,
    proficiencies: 'Light armor',
  },
  incarnation: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 1,
    class_skill_count: 4,
    proficiencies: 'Light armor',
  },
  naiad: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 1,
    class_skill_count: 5,
    proficiencies: 'Light armor',
  },
  oozeborn: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 5,
    reflex: 3,
    mental: 3,
    attunement_points: 4,
    maximum_stamina: 3,
    insight_points: 1,
    class_skill_count: 4,
    proficiencies: 'Light armor',
    vital_rolls: 1,
  },
  treant: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 5,
    reflex: 3,
    mental: 4,
    attunement_points: 4,
    maximum_stamina: 3,
    insight_points: 1,
    class_skill_count: 3,
    proficiencies: 'All armor and club-like weapons',
  },
  troll: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 4,
    maximum_stamina: 4,
    insight_points: 1,
    class_skill_count: 3,
    proficiencies: 'Light and medium armor, and non-exotic weapons',
    vital_rolls: 1,
  },
  vampire: {
    armor_defense: 0,
    brawn: 3,
    fortitude: 3,
    reflex: 3,
    mental: 3,
    attunement_points: 5,
    maximum_stamina: 2,
    insight_points: 1,
    class_skill_count: 4,
    proficiencies: 'Light armor and non-exotic weapons',
  },
};

const ATTRIBUTE_SHORTHAND: Record<string, string> = {
  strength: 'Str',
  dexterity: 'Dex',
  constitution: 'Con',
  intelligence: 'Int',
  perception: 'Per',
  willpower: 'Wil',
  other: 'Other',
};

const supportedWeaponCount = 4;

type V = {
  // Mandatory fields we know exist
  eventInfo: EventInfo;
  misc: number;
  miscExplanation: string;
} & {
  elite?: boolean;
  monster_type?: MonsterType;
  size?: CreatureSize;
} & Record<string, SimpleValue | EventInfo>;

function roundToFiveFootIncrements(val: number): number {
  return Math.floor(Math.floor(val) / 5) * 5;
}

function sumCustomModifiers(v: V, prefix: string): number {
  let sum = 0;
  for (const name of customModifierNames(prefix)) {
    sum += Number(v[name]);
  }
  return sum;
}

const CUSTOM_MODIFIER_NAMES_CACHE: Record<string, string[]> = {};

function customModifierNames(prefix: string): string[] {
  const cached = CUSTOM_MODIFIER_NAMES_CACHE[prefix];
  if (cached !== undefined) {
    return cached;
  }
  const names = CUSTOM_MODIFIER_TYPES.map((t) => `${prefix}_${t}_modifier`);
  CUSTOM_MODIFIER_NAMES_CACHE[prefix] = names;
  return names;
}

// Define specific types for variables and options
interface OnGetVariables {
  boolean: string[];
  miscName?: string;
  numeric: string[];
  string: string[];
}

interface VariableNames<
  BoolKey extends string = string,
  NumKey extends string = string,
  StrKey extends string = string,
> {
  boolean?: readonly BoolKey[];
  miscName?: string;
  numeric?: readonly NumKey[];
  string?: readonly StrKey[];
}

interface OnGetOptions<
  BoolKey extends string = string,
  NumKey extends string = string,
  StrKey extends string = string,
> {
  includeLevel?: boolean;
  runOnSheetOpen?: boolean;
  variablesWithoutListen?: VariableNames<BoolKey, NumKey, StrKey>;
}

type OnGetValues<BoolKey extends string, NumKey extends string, StrKey extends string> = {
  eventInfo: EventInfo;
  misc: number;
  miscExplanation: string;
  level: number;
} & Record<BoolKey, boolean> &
  Record<NumKey, number> &
  Record<StrKey, string> &
  Record<string, SimpleValue | EventInfo>;

/**
 * Convenience function for setting up Roll20 sheet worker listeners and fetching their associated values.
 *
 * Under the hood, `onGet` performs three crucial tasks:
 * 1. It automatically builds `change:` event listeners for all properties provided in `variables`.
 * 2. By default, it also listens to `sheet:opened` and `change:level` events,
 *    since `level` is typically factored into most derived character statistics.
 * 3. When an event fires, it automatically calls `getAttrs` to fetch the values for all properties
 *    in `variables` AND `variablesWithoutListen`, supplying them nicely parsed to your `callback`.
 *
 * **WARNING: Using `onGet` with Repeating Sections**
 * Roll20 has special "contextual" behavior when calling `getAttrs` with generic, un-indexed repeating property names
 * (e.g. `repeating_strikeattacks_attack_accuracy`). If the event originated from a specific repeating row
 * (like `change:repeating_strikeattacks:attack_accuracy`), Roll20 automatically resolves the generic property name
 * to that specific row's value.
 *
 * However, if the event did NOT originate from a repeating row (such as `change:accuracy`, `change:level`,
 * or `sheet:opened`), Roll20 (and our local test simulator) cannot resolve generic repeating properties because
 * there is no row context. In this case, `getAttrs` will fail or throw an "ambiguous property definition" error.
 *
 * To safely calculate derived statistics for repeating rows, you must separate local triggers from global triggers:
 *
 * **Pattern 1: Local triggers (Row properties changing)**
 * When a repeating row property changes, you only want to recalculate for that specific row.
 * Put the local properties in `variables`, but put global dependencies in `variablesWithoutListen`.
 * Also be sure to set `includeLevel` and `runOnSheetOpen` to false. This ensures that global changes
 * do NOT trigger the local row callback without context.
 * ```typescript
 * onGet({
 *   variables: { numeric: ['repeating_strikeattacks_attack_accuracy'] },
 *   options: {
 *     includeLevel: false,
 *     runOnSheetOpen: false,
 *     variablesWithoutListen: { numeric: ['accuracy'] }
 *   },
 *   callback: (v) => { ... }
 * });
 * ```
 *
 * **Pattern 2: Global triggers (Global properties changing)**
 * When a global property like `level` or `accuracy` changes, you must recalculate for ALL rows.
 * Put the global properties in `variables`, and inside the callback, explicitly iterate over
 * the rows using `getSectionIDs` and fetch the fully-qualified row properties yourself.
 * ```typescript
 * onGet({
 *   variables: { numeric: ['accuracy'] },
 *   callback: (v) => {
 *     getSectionIDs('repeating_strikeattacks', (ids) => {
 *       // ... construct fully qualified keys and call getAttrs ...
 *     });
 *   }
 * });
 * ```
 */
function onGet<
  BoolKey extends string = never,
  NumKey extends string = never,
  StrKey extends string = never,
>(args: {
  variables: VariableNames<BoolKey, NumKey, StrKey>;
  options?: OnGetOptions<BoolKey, NumKey, StrKey>;
  callback: (v: OnGetValues<BoolKey, NumKey, StrKey>) => void;
}): void {
  const options = args.options ? args.options : { includeLevel: true, runOnSheetOpen: true };
  const callback = args.callback;
  const variables = normalizeVariables(args.variables);
  const variablesWithoutListen = normalizeVariables(options.variablesWithoutListen);
  if (options.includeLevel && !variables.numeric.includes('level')) {
    variables.numeric.push('level');
  }

  const miscVariables = generateMiscVariables(variables.miscName);

  const changeVariables = [
    ...variables.boolean,
    ...variables.numeric,
    ...variables.string,
    ...miscVariables.explanationVariables,
    ...miscVariables.numericVariables,
  ];

  let changeString = changeVariables.map(formatChangeString).join(' ');
  if (options.runOnSheetOpen) {
    changeString += ' sheet:opened';
  }
  const getVariables = [
    ...changeVariables,
    ...variablesWithoutListen.boolean,
    ...variablesWithoutListen.numeric,
    ...variablesWithoutListen.string,
  ];
  const allBooleans = variables.boolean.concat(variablesWithoutListen.boolean);
  const allNumerics = variables.numeric.concat(variablesWithoutListen.numeric);
  const allStrings = variables.string.concat(variablesWithoutListen.string);
  const miscNumericVariables = miscVariables.numericVariables;
  const miscExplanationVariables = miscVariables.explanationVariables;

  on(changeString, (eventInfo) => {
    getAttrs(getVariables, (attrs) => {
      const v: V = { eventInfo, misc: 0, miscExplanation: '' };
      for (let i = 0; i < allBooleans.length; i++) {
        const b = allBooleans[i];
        v[b] = boolifySheetValue(attrs[b]);
      }
      for (let i = 0; i < allNumerics.length; i++) {
        const n = allNumerics[i];
        v[n] = Number(attrs[n] || 0);
      }
      for (let i = 0; i < allStrings.length; i++) {
        const s = allStrings[i];
        v[s] = attrs[s];
      }
      let misc = 0;
      for (let i = 0; i < miscNumericVariables.length; i++) {
        misc += Number(attrs[miscNumericVariables[i]] || 0);
      }
      v.misc = misc;
      let miscExplanation = '';
      for (let i = 0; i < miscExplanationVariables.length; i++) {
        const val = attrs[miscExplanationVariables[i]];
        if (val) {
          miscExplanation = miscExplanation ? `${miscExplanation},${val}` : `${val}`;
        }
      }
      v.miscExplanation = miscExplanation;
      callback(v as OnGetValues<BoolKey, NumKey, StrKey>);
    });
  });
}

function normalizeVariables(vars?: VariableNames): OnGetVariables {
  return {
    boolean: [...(vars?.boolean ?? [])],
    miscName: vars?.miscName,
    numeric: [...(vars?.numeric ?? [])],
    string: [...(vars?.string ?? [])],
  };
}

function boolifySheetValue(val: SimpleValue): boolean {
  return Boolean(val === 'on' || val === '1' || val === 1 || val === true);
}

const SKILLS_BY_ATTRIBUTE: Record<string, string[]> = {
  strength: ['athletics', 'might'],
  dexterity: ['flexibility', 'poise', 'sleight_of_hand', 'stealth'],
  constitution: ['endurance'],
  intelligence: [
    'analysis',
    'craft_alchemy',
    'craft_bone',
    'craft_ceramics',
    'craft_leather',
    'craft_manuscripts',
    'craft_metal',
    'craft_poison',
    'craft_stone',
    'craft_textiles',
    'craft_traps',
    'craft_wood',
    'craft_untrained',
    'devices',
    'disguise',
    'knowledge_arcana',
    'knowledge_dungeoneering',
    'knowledge_engineering',
    'knowledge_items',
    'knowledge_local',
    'knowledge_nature',
    'knowledge_souls',
    'knowledge_untrained',
    'medicine',
  ],
  perception: [
    'awareness',
    'creature_handling',
    'deception',
    'persuasion',
    'social_insight',
    'survival',
  ],
  willpower: [],
  other: ['intimidate', 'perform', 'profession', 'profession_untrained'],
};

const ALL_SKILLS = Object.values(SKILLS_BY_ATTRIBUTE).flat();

const SKILLS_WITH_SUBSKILLS = ['craft', 'knowledge', 'profession'];

const KNOWABLE_CONCEPTS = [
  'bardic_performances',
  'battle_tactics',
  'combat_styles',
  'hunting_styles',
  'ki_manifestations',
  'maneuvers',
  'metamagic',
  'mystic_spheres',
  'spells',
  'wild_aspects',
];

const VARIABLES_WITH_CUSTOM_MODIFIERS = new Set(
  [
    'accuracy',
    'accuracy_with_strikes',
    'all_checks',
    'all_defenses',
    'all_skills',
    'armor_defense',
    'attunement_points',
    'brawling_accuracy',
    'brawn',
    'constitution',
    'dexterity',
    'durability',
    'maximum_stamina',
    'fortitude',
    'hit_points',
    'horizontal_jump_distance',
    'initiative',
    'injury_point',
    'insight_points',
    'intelligence',
    'mental',
    'nonclass_skill_count',
    'perception',
    'magical_power',
    'mundane_power',
    'reflex',
    'speed',
    'strength',
    'vital_rolls',
    'weapon_dice_increment',
    'weight_limits',
    'willpower',
  ]
    .concat(ALL_SKILLS)
    .concat(KNOWABLE_CONCEPTS.map((c) => `${c}_known`)),
);

// Class and species, mostly
const VARIABLES_WITH_CREATION_MODIFIERS = new Set([
  'armor_defense',
  'attunement_points',
  'class_skill_count',
  'dexterity',
  'brawn',
  'fortitude',
  'insight_points',
  'intelligence',
  'mental',
  'perception',
  'reflex',
  'speed',
  'strength',
  'willpower',
]);

const VARIABLES_WITH_DEBUFF_MODIFIERS = new Set([
  'accuracy',
  'armor_defense',
  'brawling_accuracy',
  'brawn',
  'fortitude',
  'reflex',
  'mental',
]);

// Multipliers to resistances can't be incorporated into this simple handling
// because they are multipliers instead of modifiers.
const VARIABLES_WITH_VITAL_WOUND_MODIFIERS = new Set([
  'accuracy',
  'brawling_accuracy',
  'all_defenses',
  'maximum_stamina',
  'brawn',
  'fortitude',
  'reflex',
  'mental',
  'speed',
]);

function formatParseableSkillName(skillName: SimpleValue | undefined) {
  if (!skillName) {
    return null;
  }
  return skillName
    .toString()
    .toLowerCase()
    .replaceAll(' ', '_')
    .replaceAll('(', '')
    .replaceAll(')', '');
}

interface MiscVariables {
  explanationVariables: string[];
  numericVariables: string[];
}

function generateMiscVariables(name: string | undefined): MiscVariables {
  const explanationVariables: string[] = [];
  const numericVariables: string[] = [];
  if (!name) {
    return { explanationVariables, numericVariables };
  }
  if (VARIABLES_WITH_CUSTOM_MODIFIERS.has(name)) {
    for (const modifierType of CUSTOM_MODIFIER_TYPES) {
      explanationVariables.push(`${name}_${modifierType}_explanation`);
      numericVariables.push(`${name}_${modifierType}_modifier`);
    }
  }
  if (VARIABLES_WITH_CREATION_MODIFIERS.has(name)) {
    explanationVariables.push(`${name}_creation_explanation`);
    numericVariables.push(`${name}_creation_modifier`);
  }
  if (VARIABLES_WITH_DEBUFF_MODIFIERS.has(name)) {
    explanationVariables.push(`${name}_debuff_explanation`);
    numericVariables.push(`${name}_debuff_modifier`);
  }
  if (VARIABLES_WITH_VITAL_WOUND_MODIFIERS.has(name)) {
    explanationVariables.push(`${name}_vital_wound_explanation`);
    numericVariables.push(`${name}_vital_wound_modifier`);
  }
  return { explanationVariables, numericVariables };
}

function formatChangeString(varName: string): string {
  if (varName.includes('repeating_')) {
    return varName.replace(/repeating_([^_]+)_(.*)/, 'change:repeating_$1:$2');
  } else {
    return 'change:' + varName;
  }
}

export function handleEverything() {
  handleAbilitiesKnown();
  handleAttackHeaders();
  handleAttackTargeting();
  handleAttunedEffects();
  handleAttributes();
  handleCoreStatistics();
  handleCreationModifiers();
  handleCustomModifiers();
  handleDebuffs();
  handleMonsterToggles();
  handleResources();
  handleSize();
  handleSkills();
  handleSpecialDefenses();
  handleVitalWounds();
  handleBuildExport();
}

function handleCoreStatistics() {
  handleAccuracy();
  handleAccuracyWithStrikes();
  handleActiveAbilitiesAccuracy();
  handleBrawlingAccuracy();
  handleCharacterNameSanitization();
  handleDefenses();
  handleDamageDice();
  handleArmorDexCheckModifier();
  handleCharacterRank();
  handleDurability();
  handleStaminaPenalty();
  handleHitPoints();
  handleInitiative();
  handleInjuryPoint();
  handleJumpDistance();
  handleMagicalPower();
  handleMundanePower();
  handleSpeed();
  handleUniversalAbilities();
  handleUnknownStatistic();
  handleVitalRolls();
  handleWeaponDiceIncrement();
  handleWeaponDamageDice();
  handleWeightLimits();
}

function handleDefenses() {
  handleArmorDefense();
  handleNonArmorDefense('brawn', 'strength');
  handleNonArmorDefense('fortitude', 'constitution');
  handleNonArmorDefense('reflex', 'dexterity');
  handleNonArmorDefense('mental', 'willpower');
}

function handleResources() {
  handleAttunementPoints();
  handleStaminaMax();
  handleInsightPoints();
  handleSkillPoints();
  handleTrainedSkills();
}

function calcAccuracyCrScaling(level: number, _elite?: boolean) {
  let levelScaling = 0;
  const levels_with_accuracy_bonuses = [9, 21];
  for (const bonus_level of levels_with_accuracy_bonuses) {
    if (level >= bonus_level) {
      levelScaling += 1;
    }
  }

  return levelScaling;
}

function calcDefenseMonsterScaling(_level: number, isMonster: boolean, elite: boolean) {
  if (!isMonster) {
    return 0;
  }
  let levelScaling = 0;
  if (elite) {
    levelScaling += 1;
  }
  return levelScaling;
}

function handleAbilitiesKnown() {
  for (const knowable of KNOWABLE_CONCEPTS) {
    handleAbilityKnown(knowable);
  }
}

function handleAbilityKnown(abilityName: string) {
  onGet({
    variables: {
      miscName: `${abilityName}_known`,
    },
    callback: (v) => {
      const totalValue = v.misc;
      setAttrs({
        [`has_${abilityName}_known`]: totalValue > 0 ? '1' : '0',
        [`${abilityName}_known_explanation`]: formatCombinedExplanation(v.miscExplanation),
        [`${abilityName}_known`]: totalValue,
      });
    },
  });
}

function handleAccuracy() {
  onGet({
    variables: {
      miscName: 'accuracy',
      numeric: [
        'level',
        'stamina_penalty',
        'perception',
        'strength',
        'dexterity',
        'constitution',
        'intelligence',
        'willpower',
      ],
      string: ['accuracy_attribute'],
      boolean: ['elite', 'is_monster'],
    },
    callback: (v) => {
      const attribute = v.accuracy_attribute || 'perception';
      const attributeVal = Number(v[attribute]) || 0;
      const levelModifier = v.level / 2;
      const attributeModifier = attributeVal / 2;
      const levelishModifier = Math.floor(levelModifier + attributeModifier);
      const crModifier = v.is_monster ? calcAccuracyCrScaling(v.level, v.elite) : 0;
      const accuracy = v.misc + levelishModifier + crModifier - v.stamina_penalty;
      setAttrs({
        accuracy,
        accuracy_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'level', value: levelModifier },
          { name: ATTRIBUTE_SHORTHAND[attribute] || attribute, value: attributeModifier },
          { name: 'stamina penalty', value: -v.stamina_penalty },
          { name: 'Monster', value: crModifier },
        ]),
      });
    },
  });
}

function handleInitiative() {
  onGet({
    variables: {
      miscName: 'initiative',
      numeric: ['dexterity', 'perception', 'intelligence'],
    },
    callback: (v) => {
      const initiative = v.misc;

      setAttrs({
        initiative,
        initiative_explanation: formatCombinedExplanation(v.miscExplanation),
      });
    },
  });
}

function handleAccuracyWithStrikes() {
  onGet({
    variables: {
      miscName: 'accuracy_with_strikes',
    },
    callback: (v) => {
      setAttrs({
        accuracy_with_strikes: v.misc,
        accuracy_with_strikes_explanation: formatCombinedExplanation(v.miscExplanation),
      });
    },
  });
}

function handleActiveAbilitiesAccuracy() {
  function formatAccuracyValue(val: number) {
    return val >= 0 ? `+${val}` : `${val}`;
  }
  const strikeGlobals = ['accuracy', 'accuracy_with_strikes'];
  for (let i = 0; i < supportedWeaponCount; i++) {
    strikeGlobals.push(`weapon_${i}_accuracy`);
  }

  onGet({
    variables: { numeric: strikeGlobals },
    callback: (v) => {
      getSectionIDs('repeating_strikeattacks', (ids) => {
        if (!ids.length) {
          return;
        }
        const keys = ids.map((id) => `repeating_strikeattacks_${id}_attack_accuracy`);
        getAttrs(keys, (localAttrs) => {
          const attrs: Attrs = {};
          for (const id of ids) {
            const attackAcc = Number(
              localAttrs[`repeating_strikeattacks_${id}_attack_accuracy`] || 0,
            );
            for (let i = 0; i < supportedWeaponCount; i++) {
              attrs[`repeating_strikeattacks_${id}_weapon_${i}_total_accuracy`] =
                formatAccuracyValue(
                  v.accuracy + v.accuracy_with_strikes + attackAcc + v[`weapon_${i}_accuracy`],
                );
            }
          }
          setAttrs(attrs);
        });
      });

      for (const section of ['repeating_otherdamagingattacks', 'repeating_nondamagingattacks']) {
        getSectionIDs(section, (ids) => {
          if (!ids.length) {
            return;
          }
          const keys = ids.map((id) => `${section}_${id}_attack_accuracy`);
          getAttrs(keys, (localAttrs) => {
            const attrs: Attrs = {};
            for (const id of ids) {
              const attackAcc = Number(localAttrs[`${section}_${id}_attack_accuracy`] || 0);
              attrs[`${section}_${id}_calculated_accuracy`] = formatAccuracyValue(
                v.accuracy + attackAcc,
              );
            }
            setAttrs(attrs);
          });
        });
      }
    },
  });

  // Local changes for strike attacks
  onGet({
    variables: { numeric: ['repeating_strikeattacks_attack_accuracy'] },
    options: {
      includeLevel: false,
      runOnSheetOpen: false,
      variablesWithoutListen: { numeric: strikeGlobals },
    },
    callback: (v) => {
      const triggerParts = v.eventInfo.triggerName.split('_');
      const sectionId = triggerParts.length >= 3 ? triggerParts[2] : '';
      if (!sectionId) {
        return;
      }

      const attrs: Attrs = {};
      for (let i = 0; i < supportedWeaponCount; i++) {
        attrs[`repeating_strikeattacks_${sectionId}_weapon_${i}_total_accuracy`] =
          formatAccuracyValue(
            v.accuracy +
              v.accuracy_with_strikes +
              v.repeating_strikeattacks_attack_accuracy +
              v[`weapon_${i}_accuracy`],
          );
      }
      setAttrs(attrs);
    },
  });

  // Local changes for other sections
  for (const section of ['repeating_otherdamagingattacks', 'repeating_nondamagingattacks']) {
    onGet({
      variables: { numeric: [`${section}_attack_accuracy`] },
      options: {
        includeLevel: false,
        runOnSheetOpen: false,
        variablesWithoutListen: { numeric: ['accuracy'] },
      },
      callback: (v) => {
        const triggerParts = v.eventInfo.triggerName.split('_');
        const sectionId = triggerParts.length >= 3 ? triggerParts[2] : '';
        if (!sectionId) {
          return;
        }

        setAttrs({
          [`${section}_${sectionId}_calculated_accuracy`]: formatAccuracyValue(
            v.accuracy + v[`${section}_attack_accuracy`],
          ),
        });
      },
    });
  }
}

function handleAttackHeaders() {
  const stringVars = ['debuff_headers'];
  for (const customModifierType of CUSTOM_MODIFIER_TYPES) {
    stringVars.push(`attack_headers_${customModifierType}_modifier`);
  }
  onGet({
    variables: {
      string: stringVars,
    },
    callback: (v) => {
      const allHeaders = [v.debuff_headers];
      for (const varName of stringVars) {
        allHeaders.push(v[varName]);
      }
      const unsorted = allHeaders.filter(Boolean).join(';');
      const sorted = unsorted
        .split(';')
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
        .join(' ');
      setAttrs({ attack_headers: sorted });
    },
  });
}

function handleBrawlingAccuracy() {
  const accuracyMiscVariables = generateMiscVariables('accuracy').numericVariables;
  onGet({
    variables: {
      miscName: 'brawling_accuracy',
      numeric: ['level', 'strength', 'stamina_penalty', ...accuracyMiscVariables],
      boolean: ['elite', 'is_monster'],
    },
    callback: (v) => {
      const levelModifier = v.level / 2;
      const strengthModifier = v.strength / 2;
      const levelishModifier = levelModifier + strengthModifier;
      const monsterModifier = v.is_monster ? calcAccuracyCrScaling(v.level, v.elite) : 0;

      let accuracyMiscModifier = 0;
      for (const varName of accuracyMiscVariables) {
        accuracyMiscModifier += v[varName];
      }

      const brawling_accuracy = Math.floor(
        v.misc + levelishModifier + accuracyMiscModifier + monsterModifier - v.stamina_penalty,
      );
      setAttrs({
        brawling_accuracy,
        brawling_accuracy_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'level', value: levelModifier },
          { name: 'Str', value: strengthModifier },
          { name: 'general accuracy', value: accuracyMiscModifier },
          { name: 'stamina penalty', value: -v.stamina_penalty },
          { name: 'Monster', value: monsterModifier },
        ]),
      });
    },
  });
}

function handleActiveAbilityDice() {
  function getAbilityDicePoolAttrs(keyPrefix: string, callback: (pool: DicePool) => void) {
    return getDicePoolAttrs(keyPrefix, 'dice_pool', callback);
  }

  // Local change
  on(
    'change:repeating_abilities:dice_pool' + ' change:repeating_abilities:is_magical',
    function () {
      const keyPrefix = 'repeating_abilities';
      getAbilityDicePoolAttrs(keyPrefix, (parsed) => {
        const diceText = parsed.dicePool ? '{{Value=[[@{calculated_dice_pool}]]}}' : '';
        setAttrs({
          [`${keyPrefix}_calculated_dice_pool`]: parsed.dicePool,
          [`${keyPrefix}_dice_text`]: diceText,
        });
      });
    },
  );
}

function handleArmorDefense() {
  onGet({
    variables: {
      miscName: 'armor_defense',
      numeric: [
        'level',
        'dexterity',
        'body_armor_defense',
        'shield_defense',
        'all_defenses_vital_wound_modifier',
      ],
      string: ['body_armor_usage_class', 'shield_usage_class', 'base_class', 'monster_type'],
      boolean: ['elite'],
    },
    callback: (v) => {
      const isMonster = Boolean(v.monster_type);
      // calculate attributeModifier
      let attributeModifier = 0;
      const all_usage_classes = [v.body_armor_usage_class, v.shield_usage_class];
      // Monsters only add half dex. They could still get set to zero dex by heavy armor.
      if (isMonster) {
        all_usage_classes.push('medium');
      }
      const worstUsageClass =
        all_usage_classes.find((u) => u === 'heavy') ||
        all_usage_classes.find((u) => u === 'medium') ||
        'light';
      if (worstUsageClass === 'medium' || worstUsageClass === 'heavy') {
        attributeModifier += Math.floor(v.dexterity / 2);
      } else if (worstUsageClass === 'light') {
        attributeModifier += v.dexterity;
      }

      const levelModifier = Math.floor(v.level / 2);
      const monsterModifier = calcDefenseMonsterScaling(
        v.level,
        Boolean(v.monster_type),
        Boolean(v.elite),
      );

      const beforeEquipment = attributeModifier + levelModifier + monsterModifier;
      const totalValue = Math.max(
        0,
        beforeEquipment +
          v.body_armor_defense +
          v.shield_defense +
          v.misc +
          v.all_defenses_vital_wound_modifier,
      );

      setAttrs({
        armor_defense: totalValue,
        armor_defense_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'level', value: levelModifier },
          // Technically inaccurate for monsters, but not really important.
          { name: 'Dex', value: attributeModifier },
          { name: 'body armor', value: v.body_armor_defense },
          { name: 'shield', value: v.shield_defense },
          { name: 'vital', value: v.all_defenses_vital_wound_modifier },
          { name: 'Monster', value: monsterModifier },
        ]),
      });
    },
  });
}

function handleAttackTargeting() {
  for (const repeatingSection of [
    'repeating_strikeattacks',
    'repeating_otherdamagingattacks',
    'repeating_nondamagingattacks',
    'repeating_abilities',
  ]) {
    onGet({
      variables: {
        boolean: [`${repeatingSection}_is_targeted`],
        string: [`${repeatingSection}_attack_defense`, `${repeatingSection}_tags`],
      },
      options: { includeLevel: false },
      callback: (v) => {
        setAttackTargeting(repeatingSection, v as Attrs);
      },
    });
    on('change:level', () => {
      getSectionIDs(repeatingSection, (repeatingSectionIds) => {
        for (const sectionId of repeatingSectionIds) {
          const sectionPrefix = `${repeatingSection}_${sectionId}`;
          getAttrs(
            [
              `${sectionPrefix}_is_targeted`,
              `${sectionPrefix}_attack_defense`,
              `${sectionPrefix}_tags`,
            ],
            (v) => {
              v[`${sectionPrefix}_is_targeted`] = boolifySheetValue(
                v[`${sectionPrefix}_is_targeted`],
              );
              setAttackTargeting(sectionPrefix, v);
            },
          );
        }
      });
    });
  }
}

function setAttackTargeting(sectionPrefix: string, attrs: Attrs) {
  const { defenseText, tagsText, targetText } = calcAttackTargeting(
    Boolean(attrs[`${sectionPrefix}_is_targeted`]),
    String(attrs[`${sectionPrefix}_attack_defense`] ?? ''),
    String(attrs[`${sectionPrefix}_tags`] ?? ''),
  );
  setAttrs({
    [`${sectionPrefix}_targeting_text`]: targetText,
    [`${sectionPrefix}_attack_defense_text`]: defenseText,
    [`${sectionPrefix}_tags_text`]: tagsText,
  });
}

function calcAttackTargeting(isTargeted: boolean, rawDefense: string, tags: string) {
  rawDefense = (rawDefense || '').toLowerCase().trim();
  const targetText = isTargeted ? '{{Target=@{target|Defender|token_name}}}' : '';
  const tagsText = tags ? `{{Tags=${tags}}}` : '';

  let actualDefenseText = '';
  if (isTargeted && rawDefense) {
    let actualDefense = null;
    // Try to guess the actual defense based on whatever freeform text was typed
    // in
    if (['armor', 'a'].includes(rawDefense)) {
      actualDefense = 'armor_defense';
    } else if (['brawn', 'brn', 'bra', 'b'].includes(rawDefense)) {
      actualDefense = 'brawn';
    } else if (['fortitude', 'fort', 'f'].includes(rawDefense)) {
      actualDefense = 'fortitude';
    } else if (['reflex', 'ref', 'r'].includes(rawDefense)) {
      actualDefense = 'reflex';
    } else if (['mental', 'ment', 'm'].includes(rawDefense)) {
      actualDefense = 'mental';
    }
    if (actualDefense) {
      // TODO: find a way to hide defenses of high CR enemies
      actualDefenseText = ' (**@{target|Defender|' + actualDefense + '}**)';
    }
  }
  const defenseText = '@{attack_defense}' + actualDefenseText;
  return {
    defenseText,
    tagsText,
    targetText,
  };
}

function handleAttributes() {
  for (const attributeName of [
    'strength',
    'dexterity',
    'constitution',
    'intelligence',
    'perception',
    'willpower',
  ]) {
    onGet({
      variables: {
        miscName: attributeName,
        numeric: [`${attributeName}_at_creation`, `${attributeName}_level_scaling`],
      },
      callback: (v) => {
        const totalValue =
          v[`${attributeName}_at_creation`] + v[`${attributeName}_level_scaling`] + v.misc;
        setAttrs({
          [attributeName]: totalValue,
        });
      },
    });
  }
}

function handleAttunedEffects() {
  on(
    'change:repeating_attunedmodifiers remove:repeating_attunedmodifiers sheet:opened',
    function () {
      getSectionIDs('repeating_attunedmodifiers', (repeatingSectionIds) => {
        const isActiveIds = repeatingSectionIds.map(
          (id) => `repeating_attunedmodifiers_${id}_is_active`,
        );
        const isDeepIds = repeatingSectionIds.map(
          (id) => `repeating_attunedmodifiers_${id}_is_deep`,
        );
        getAttrs(isActiveIds.concat(isDeepIds), (values) => {
          let attunedCount = 0;
          for (const id of repeatingSectionIds) {
            if (values[`repeating_attunedmodifiers_${id}_is_active`] === '1') {
              const attuneCost = values[`repeating_attunedmodifiers_${id}_is_deep`] === '1' ? 2 : 1;
              attunedCount += attuneCost;
            }
          }
          setAttrs({
            active_attunement_count: attunedCount,
          });
        });
      });
    },
  );
}

function handleAttunementPoints() {
  onGet({
    variables: {
      miscName: 'attunement_points',
      numeric: ['level'],
    },
    callback: (v) => {
      // Base class bonuses are bundled with v.misc.
      const ap = v.misc;
      setAttrs({
        attunement_points: ap,
        attunement_points_explanation: formatCombinedExplanation(v.miscExplanation, []),
        attunement_points_max: ap,
        attunement_points_maximum: ap,
      });
    },
  });
}

function handleCreationModifiers() {
  onGet({
    variables: {
      numeric: ['archetype_rank_0', 'archetype_rank_1', 'archetype_rank_2'],
      string: ['base_class', 'species'],
    },
    callback: (v) => {
      const classModifiers = BASE_CLASS_MODIFIERS[v.base_class] || {};

      // Class proficiencies and class skill count aren't modifiers. They are simply
      // directly set, since nothing else can modify them.
      const attrs: Attrs = {
        base_class_proficiencies: classModifiers.proficiencies || '',
        class_skill_count: classModifiers.class_skill_count || 0,
      };
      // The simple modifier keys can simply be directly translated
      for (const modifierKey of [
        'armor_defense' as const,
        'brawn' as const,
        'fortitude' as const,
        'reflex' as const,
        'mental' as const,
        'attunement_points' as const,
        'insight_points' as const,
      ]) {
        const modifierValue = classModifiers[modifierKey] || 0;
        attrs[`${modifierKey}_creation_explanation`] = formatNamedModifierExplanation({
          name: v.base_class,
          value: modifierValue,
        });
        attrs[`${modifierKey}_creation_modifier`] = modifierValue;
      }

      // const speciesModifiers = SPECIES_MODIFIERS[v.species];

      setAttrs(attrs);
    },
  });
}

function handleCustomModifiers() {
  for (const modifierType of CUSTOM_MODIFIER_TYPES) {
    on(
      `change:repeating_${modifierType}modifiers remove:repeating_${modifierType}modifiers`,
      function () {
        const nestedCustomStatisticCount = 3;
        const formatStatisticId = (id: string, i: number) =>
          `repeating_${modifierType}modifiers_${id}_statistic${i}`;
        const formatNameId = (id: string) => `repeating_${modifierType}modifiers_${id}_name`;

        const formatImmuneId = (id: string) => `repeating_${modifierType}modifiers_${id}_immune`;
        const formatResistantId = (id: string) =>
          `repeating_${modifierType}modifiers_${id}_resistant`;
        const formatVulnerableId = (id: string) =>
          `repeating_${modifierType}modifiers_${id}_vulnerable`;

        const formatAttackHeaderId = (id: string) =>
          `repeating_${modifierType}modifiers_${id}_attack_header`;

        const formatValueId = (id: string, i: number) =>
          `repeating_${modifierType}modifiers_${id}_value${i}`;
        const formatIsActiveId = (id: string) =>
          `repeating_${modifierType}modifiers_${id}_is_active`;
        const formatModifierKey = (modifierName: string) =>
          `${modifierName}_${modifierType}_modifier`;
        const formatExplanationKey = (modifierName: string) =>
          `${modifierName}_${modifierType}_explanation`;

        getSectionIDs(`repeating_${modifierType}modifiers`, (repeatingSectionIds) => {
          const fullAttributeIds = ['legacy_item_name'];
          for (const id of repeatingSectionIds) {
            fullAttributeIds.push(formatIsActiveId(id));
            fullAttributeIds.push(formatNameId(id));
            fullAttributeIds.push(formatImmuneId(id));
            fullAttributeIds.push(formatResistantId(id));
            fullAttributeIds.push(formatVulnerableId(id));
            fullAttributeIds.push(formatAttackHeaderId(id));
            for (let i = 0; i < nestedCustomStatisticCount; i++) {
              fullAttributeIds.push(formatStatisticId(id, i));
              fullAttributeIds.push(formatValueId(id, i));
            }
          }
          getAttrs(fullAttributeIds, (values) => {
            // At this point, we have N modifier rows that can have up to 3 independent
            // modifiers each. We need to group modifiers that affect the same
            // statistic. This is made slightly more complicated by the fact that some
            // modifiers, such as "all_defenses", can affect multiple statistics.
            const namedModifierMap = new NamedModifierMap();
            const immuneTo: string[] = [];
            const resistantTo: string[] = [];
            const vulnerableTo: string[] = [];
            const attackHeaders: string[] = [];

            for (const id of repeatingSectionIds) {
              // Permanent and legacy modifiers are always active; for temporary and attuned
              // modifiers, we have to check the value from the checkbox.
              const isActive = ['permanent', 'legacy'].includes(modifierType)
                ? '1'
                : values[formatIsActiveId(id)];
              if (boolifySheetValue(isActive)) {
                const modifierName = String(
                  modifierType === 'legacy'
                    ? values.legacy_item_name
                    : values[formatNameId(id)] || 'Unknown',
                );
                // Handle numeric statistic modifiers
                for (let i = 0; i < nestedCustomStatisticCount; i++) {
                  const modifiedStatistic = String(values[formatStatisticId(id, i)] ?? '');
                  const value = Number(values[formatValueId(id, i)]) || 0;
                  namedModifierMap.addNamedModifier(modifiedStatistic, modifierName, value);
                }

                // Handle special defenses
                if (values[formatImmuneId(id)]) {
                  immuneTo.push(String(values[formatImmuneId(id)]));
                }
                if (values[formatResistantId(id)]) {
                  resistantTo.push(String(values[formatResistantId(id)]));
                }
                if (values[formatVulnerableId(id)]) {
                  vulnerableTo.push(String(values[formatVulnerableId(id)]));
                }

                // Handle attack header
                if (values[formatAttackHeaderId(id)]) {
                  const headerText = String(values[formatAttackHeaderId(id)]).trim();
                  attackHeaders.push(`{{${modifierName}=${headerText}}}`);
                }
              }
            }
            const attrs: Attrs = {
              [formatModifierKey('immune')]: immuneTo.join(', '),
              [formatModifierKey('resistant')]: resistantTo.join(', '),
              [formatModifierKey('vulnerable')]: vulnerableTo.join(', '),
              // This semicolon gets replaced in handleAttackHeaders()
              [formatModifierKey('attack_headers')]: attackHeaders.join(';'),
            };
            for (const statisticKey of VARIABLES_WITH_CUSTOM_MODIFIERS) {
              attrs[formatModifierKey(statisticKey)] =
                namedModifierMap.calculateModifierValue(statisticKey);
              attrs[formatExplanationKey(statisticKey)] =
                namedModifierMap.generateExplanation(statisticKey);
            }

            setAttrs(attrs);
          });
        });
      },
    );
  }
}

class NamedModifierMap {
  namedModifiersByStatistic: Record<string, NamedModifier[]>;

  constructor() {
    this.namedModifiersByStatistic = {};
  }

  addNamedModifier(statisticKey: string, name: string, value: number) {
    if (statisticKey === 'all_defenses') {
      for (const defenseKey of ['armor_defense', 'brawn', 'fortitude', 'reflex', 'mental']) {
        this.addNamedModifier(defenseKey, name, value);
      }
    } else if (statisticKey === 'knowledge_all') {
      for (const knowledgeKey of [
        'knowledge_arcana',
        'knowledge_dungeoneering',
        'knowledge_engineering',
        'knowledge_items',
        'knowledge_local',
        'knowledge_nature',
        'knowledge_souls',
        'knowledge_untrained',
      ]) {
        this.addNamedModifier(knowledgeKey, name, value);
      }
    } else if (statisticKey === 'craft_all') {
      for (const craftKey of [
        'craft_alchemy',
        'craft_bone',
        'craft_ceramics',
        'craft_leather',
        'craft_manuscripts',
        'craft_metal',
        'craft_poison',
        'craft_stone',
        'craft_textiles',
        'craft_wood',
        'craft_untrained',
      ]) {
        this.addNamedModifier(craftKey, name, value);
      }
    }

    this.namedModifiersByStatistic[statisticKey] = (
      this.namedModifiersByStatistic[statisticKey] || []
    ).concat({ name, value });
  }

  calculateModifierValue(statisticKey: string) {
    if (!this.namedModifiersByStatistic[statisticKey]) {
      return 0;
    }
    let total = 0;
    for (const namedModifier of this.namedModifiersByStatistic[statisticKey]) {
      total += namedModifier.value;
    }
    return total;
  }

  generateExplanation(statisticKey: string, sorted = false) {
    if (!this.namedModifiersByStatistic[statisticKey]) {
      return '';
    }
    if (sorted) {
      const modifiers = [...this.namedModifiersByStatistic[statisticKey]];
      modifiers.sort((a, b) => {
        if (a.name < b.name) {
          return -1;
        } else if (a.name > b.name) {
          return 1;
        }
        return 0;
      });
      return collectNamedModifierExplanations(modifiers);
    } else {
      return collectNamedModifierExplanations(this.namedModifiersByStatistic[statisticKey]);
    }
  }
}

function handleDamageDice() {
  handleActiveAbilityDice();
  handleOtherDamagingAttacks();
  handleStrikeAttacks();
}

function sanitizeText(text: string) {
  if (!text) {
    return text;
  }
  return text.replaceAll(',', '&#44;').replaceAll('/', '&#47;');
}

function handleCharacterNameSanitization() {
  onGet({
    variables: {
      string: ['character_name'],
    },
    callback: (v) => {
      setAttrs({ character_name_sanitized: sanitizeText(v.character_name) });
    },
  });
}

function handleDebuffs() {
  onGet({
    variables: {
      boolean: [
        'blinded',
        'confused',
        'dazed',
        'dazzled',
        'frightened',
        'goaded',
        'grappled',
        'helpless',
        'midair',
        'panicked',
        'partially_unaware',
        'prone',
        'sickened',
        'slowed',
        'squeezing',
        'unaware',
        'unsteady',
      ],
    },
    callback: (v) => {
      const debuffHeaders = [];

      const namedModifierMap = new NamedModifierMap();

      const minus2 = (cause: string, statistic: string) =>
        namedModifierMap.addNamedModifier(statistic, cause, -2);
      const minus4 = (cause: string, statistic: string) =>
        namedModifierMap.addNamedModifier(statistic, cause, -4);
      const minus8 = (cause: string, statistic: string) =>
        namedModifierMap.addNamedModifier(statistic, cause, -8);

      // Constrained
      if (v.grappled) {
        minus2('grappled', 'armor_defense');
        minus2('grappled', 'reflex');
      }
      if (v.midair) {
        minus4('midair', 'armor_defense');
        minus4('midair', 'reflex');
      }
      // TODO: figure out how to add "half speed" modifier
      if (v.squeezing) {
        minus2('squeezing', 'armor_defense');
        minus2('squeezing', 'reflex');
      }
      if (v.prone) {
        minus2('prone', 'armor_defense');
        minus2('prone', 'reflex');
      }

      // Unsteady / unaware / helpless
      if (v.helpless) {
        minus8('helpless', 'armor_defense');
        minus8('helpless', 'brawn');
        minus8('helpless', 'reflex');
      } else if (v.unaware) {
        minus4('unaware', 'all_defenses');
      } else if (v.partially_unaware) {
        // For a creature that is both partially unaware and unsteady, they will only show
        // the partially unaware modifier. That's arbitrary, but also irrelevant.
        minus2('partially unaware', 'all_defenses');
      } else if (v.blinded) {
        // Blinded causes partially unaware; we label them separately here, but they're
        // conceptually the same.
        minus2('blinded', 'all_defenses');
      } else if (v.unsteady) {
        minus2('unsteady', 'armor_defense');
        minus2('unsteady', 'brawn');
        minus2('unsteady', 'reflex');
      }
      // The accuracy penalty is separate from the chain above
      if (v.unsteady) {
        minus2('unsteady', 'accuracy');
      }

      // Visual issues
      if (v.blinded) {
        debuffHeaders.push('{{Miss chance=Miss on 1: [[d2]]}}');
      } else if (v.dazzled) {
        debuffHeaders.push('{{Miss chance=Miss on 1: [[d5]]}}');
      }

      // Sickened
      if (v.sickened) {
        debuffHeaders.push("{{Sickened=[[-@{character_rank}]] damage penalty, can't explode}}");
      }

      // Other?
      if (v.goaded) {
        debuffHeaders.push('{{Goaded=+2 accuracy vs source}}');
        minus2('goaded', 'accuracy');
      }
      if (v.slowed) {
        namedModifierMap.addNamedModifier('speed', 'slowed', -10);
        minus2('slowed', 'armor_defense');
        minus2('slowed', 'reflex');
      }

      // Fear
      if (v.panicked) {
        debuffHeaders.push('{{Panicked=Cannot attack source}}');
        minus4('panicked', 'mental');
      } else if (v.frightened) {
        debuffHeaders.push('{{Frightened=-2 accuracy vs source}}');
        minus2('frightened', 'mental');
      }

      if (v.confused) {
        minus2('confused', 'all_defenses');
      } else if (v.dazed) {
        minus2('dazed', 'all_defenses');
      }

      // The semicolon is replaced in handleAttackHeaders()
      const attrs: Attrs = { debuff_headers: debuffHeaders.join(';') };
      for (const statistic of [
        'accuracy',
        'armor_defense',
        'brawn',
        'fortitude',
        'mental',
        'reflex',
      ]) {
        attrs[`${statistic}_debuff_explanation`] = namedModifierMap.generateExplanation(
          statistic,
          true,
        );
        attrs[`${statistic}_debuff_modifier`] = namedModifierMap.calculateModifierValue(statistic);
      }

      setAttrs(attrs);
    },
  });
}

function handleArmorDexCheckModifier() {
  onGet({
    variables: {
      numeric: ['body_armor_dex_skill_modifier', 'shield_dex_skill_modifier'],
    },
    callback: (v) => {
      const totalValue = v.body_armor_dex_skill_modifier + v.shield_dex_skill_modifier;
      setAttrs({
        armor_dex_skill_modifier: totalValue,
      });
    },
  });
}

function handleCharacterRank() {
  onGet({
    variables: {
      numeric: ['level'],
    },
    callback: (v) => {
      const rank = Math.floor((v.level + 2) / 3);
      setAttrs({
        character_rank: rank,
      });
    },
  });
}

function handleDurability() {
  onGet({
    variables: {
      miscName: 'durability',
      numeric: ['level', 'constitution', 'body_armor_durability'],
      string: ['base_class'],
    },
    callback: (v) => {
      const durabilityFromLevel = v.level - calculateStandardRank(v.level);
      const durabilityFromClass = BASE_CLASS_MODIFIERS[v.base_class]?.durability || 0;
      const durability =
        durabilityFromLevel +
        durabilityFromClass +
        v.constitution +
        v.body_armor_durability +
        v.misc;

      setAttrs({
        durability: durability,
        durability_base_class: durabilityFromClass,
        durability_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'level scaling', value: durabilityFromLevel },
          { name: v.base_class, value: durabilityFromClass },
          { name: 'Con', value: v.constitution },
          { name: 'body armor', value: v.body_armor_durability },
        ]),
      });
    },
  });
}

function handleStaminaPenalty() {
  onGet({
    variables: {
      numeric: ['stamina'],
    },
    callback: (v) => {
      const totalValue = Math.max(0, -v.stamina);
      setAttrs({
        stamina_penalty: totalValue,
      });
    },
  });
}

function handleStaminaMax() {
  onGet({
    variables: {
      miscName: 'maximum_stamina',
      numeric: ['constitution'],
      string: ['base_class'],
    },
    callback: (v) => {
      const fromClass = BASE_CLASS_MODIFIERS[v.base_class]?.maximum_stamina || 0;
      const totalValue = Math.max(0, fromClass + v.constitution + v.misc);
      setAttrs({
        maximum_stamina_attributes: v.constitution,
        maximum_stamina: totalValue,
        maximum_stamina_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: v.base_class, value: fromClass },
          { name: 'Con', value: v.constitution },
        ]),
      });
    },
  });
}

function handleHitPoints() {
  onGet({
    variables: {
      miscName: 'hit_points',
      numeric: ['level', 'durability'],
      boolean: ['elite'],
    },
    options: {
      variablesWithoutListen: {
        numeric: ['hit_points', 'hit_points_maximum'],
      },
    },
    callback: (v) => {
      const rank = calculateStandardRank(v.level);
      const hpFromDurability = v.durability * rank;

      const crMultiplier = v.elite ? 3 : 1;

      const flatHp = 10;
      const playerTotalHp = flatHp + hpFromDurability + v.misc;
      const monsterTotalHp = Math.floor(playerTotalHp * crMultiplier);

      const attrs: Attrs = {
        hit_points: undefined,
        hit_points_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'base', value: flatHp },
          { name: rank + ' * durability', value: hpFromDurability },
          { name: 'CR', value: monsterTotalHp - playerTotalHp },
        ]),
        hit_points_max: monsterTotalHp,
        hit_points_maximum: monsterTotalHp,
      };
      const shouldSetCurrentHp =
        monsterTotalHp < v.hit_points ||
        v.hit_points === v.hit_points_maximum ||
        !v.hit_points_maximum;
      if (shouldSetCurrentHp) {
        attrs.hit_points = monsterTotalHp;
      }
      setAttrs(attrs);
    },
  });
}

function handleInjuryPoint() {
  // This is used for players
  onGet({
    variables: {
      miscName: 'injury_point',
      numeric: ['level', 'constitution'],
      boolean: ['is_monster'],
    },
    callback: (v) => {
      if (v.is_monster) {
        return;
      }
      const rank = calculateStandardRank(v.level);
      const flatIp = 5;
      const ipFromLevel = Math.floor((rank * v.level) / 2);
      const injury_point = flatIp + ipFromLevel + v.misc;

      setAttrs({
        injury_point: injury_point,
        injury_point_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'base', value: flatIp },
          { name: `half (${rank} * level)`, value: ipFromLevel },
        ]),
      });
    },
  });

  // This is used for monsters
  onGet({
    variables: {
      miscName: 'injury_point',
      numeric: ['hit_points_maximum'],
      string: ['base_class'],
      boolean: ['is_monster'],
    },
    callback: (v) => {
      if (!v.is_monster) {
        return;
      }
      const classMultiplier = BASE_CLASS_MODIFIERS[v.base_class]?.injury_point_multiplier || 0;
      const injuryPoint = Math.floor(v.hit_points_maximum * classMultiplier);

      setAttrs({
        injury_point: injuryPoint,
        injury_point_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'HP', value: v.hit_points_maximum },
          // This will be formatted weirdly, but it's clear enough. In the future we could
          // replace `formatCombinedExplanation` to make this more clear.
          { name: '* class mult', value: classMultiplier },
        ]),
      });
    },
  });
}

function handleInsightPoints() {
  onGet({
    variables: {
      miscName: 'insight_points',
      numeric: ['intelligence', 'level'],
    },
    callback: (v) => {
      const totalValue = v.intelligence + v.misc;
      setAttrs({
        insight_points: totalValue,
        insight_points_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'Int', value: v.intelligence },
        ]),
      });
    },
  });
}

function handleJumpDistance() {
  onGet({
    variables: {
      miscName: 'horizontal_jump_distance',
      numeric: ['speed', 'strength', 'athletics_is_trained'],
    },
    callback: (v) => {
      // In case people don't bother to set their size to Medium explicitly
      const speed = v.speed || 30;
      const base_speed_modifier = roundToFiveFootIncrements(speed / 4);
      const strength_modifier =
        v.athletics_is_trained > 0
          ? Math.max(5, v.strength * 5)
          : Math.max(0, Math.floor(v.strength / 2) * 5);
      const horizontalDistance = Math.max(0, base_speed_modifier + strength_modifier + v.misc);
      // TODO: add support for float like air
      const verticalDistance = roundToFiveFootIncrements(horizontalDistance / 2);
      setAttrs({
        combined_jump_distance: `${horizontalDistance}/${verticalDistance}`,
        horizontal_jump_distance: horizontalDistance,
        horizontal_jump_distance_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'base speed / 4', value: base_speed_modifier },
          { name: 'strength', value: strength_modifier },
        ]),
        vertical_jump_distance: verticalDistance,
      });
    },
  });
}

function handleSpeed() {
  onGet({
    variables: {
      miscName: 'speed',
      numeric: ['base_speed', 'body_armor_speed'],
    },
    callback: (v) => {
      // In case people don't bother to set their size to Medium explicitly
      const base_speed = v.base_speed || 30;
      const totalValue = base_speed + v.body_armor_speed + v.misc;
      setAttrs({
        speed: totalValue,
        speed_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'base speed', value: v.base_speed },
          { name: 'body armor', value: v.body_armor_speed },
        ]),
      });
    },
  });
}

export type MonsterAttackAccuracy = 'low_accuracy' | 'high_accuracy' | 'normal' | '' | undefined;
export type MonsterAttackTargeting = MonsterAttackTargeted | MonsterAttackArea;
export type MonsterAttackAreaShape =
  | 'default'
  | 'cone'
  | 'line'
  | 'radius_from_self'
  | 'radius_at_range';
export type MonsterAttackTargeted =
  | 'targeted_medium'
  | 'targeted_touch'
  | 'targeted_short'
  | 'targeted_long';
export type MonsterAttackArea = 'small_area' | 'large_area';
export type MonsterAttackUsageTime = 'standard' | 'elite' | 'minor' | 'triggered';

function calcTargetedText(targeting: MonsterAttackTargeting) {
  if (targetingIsTargeted(targeting)) {
    return {
      targeted_touch: 'adjacent',
      targeted_short: 'within 30 feet',
      targeted_medium: 'within 60 feet',
      targeted_long: 'within 90 feet',
    }[targeting];
  } else {
    throw new Error(`Can't get targeted text for targeting '${targeting}'.`);
  }
}

export function createDamagingMonsterAttack({
  accuracyModifier,
  areaShape,
  isMagical,
  name,
  power,
  rank,
  targeting,
  usageTime,
}: {
  accuracyModifier: number;
  areaShape: MonsterAttackAreaShape;
  name: string;
  power: number;
  rank: number;
  isMagical: boolean;
  targeting: MonsterAttackTargeting;
  usageTime: MonsterAttackUsageTime;
}) {
  const damageRank = rank + calculateEffectRankModifier(targeting);
  const halfPower = Math.floor(power / 2);
  const damageDice =
    {
      '-1': `${halfPower}`,
      0: `1d4+${halfPower}`,
      1: `1d6+${halfPower}`,
      2: `1d10+${halfPower}`,
      3: `1d8+${power}`,
      4: `${halfPower}d6`,
      5: `${halfPower + 1}d6`,
      6: `${halfPower + 1}d8`,
      7: `${halfPower + 1}d10`,
      8: `${power + 1}d6`,
      9: `${power + 2}d8`,
      10: `${power + 2}d10`, // Not tested; may be too low
    }[damageRank] || `Rank ${damageRank} is not supported`;

  const accuracyText = calcMonsterAccuracyText(accuracyModifier);
  const isTargeted = targetingIsTargeted(targeting);
  let effect = '';
  let latexEffect = '';
  if (isTargeted) {
    const range = calcTargetedText(targeting);
    effect = `Make an attack against something ${range}.`;
    latexEffect = `The $name makes a ${accuracyText} attack vs. $defense against something ${range}.
\\hit ${damageDice} damage.`;
  } else {
    const area = calcAttackArea({ areaShape, rank, targeting });
    effect = `Make an attack against everything in a ${area}.
Miss: Half damage.`;
    latexEffect = `The $name makes a ${accuracyText} attack vs. $defense against everything in a ${area}.
\\hit ${damageDice} damage.
\\miss Half damage.`;
  }

  const rowId = generateRowID();
  const prefix = `repeating_otherdamagingattacks_${rowId}`;

  setAttrs({
    monster_attack_name: 'Success!',
    monster_attack_can_undo: '1',
    monster_attack_undo_name: prefix,
    [`${prefix}_attack_accuracy`]: accuracyModifier,
    [`${prefix}_attack_damage_dice`]: damageDice,
    [`${prefix}_attack_effect`]: effect,
    [`${prefix}_attack_name`]: name,
    [`${prefix}_is_magical`]: isMagical,
    [`${prefix}_is_targeted`]: isTargeted,
    // This is only used for generating LaTeX outside of Roll20.
    [`${prefix}_latex_effect`]: latexEffect,
    [`${prefix}_usage_time`]: usageTime,
  });
}

function calcMonsterAccuracyText(accuracyModifier: number) {
  if (accuracyModifier < 0) {
    return `$accuracy${accuracyModifier}`;
  } else if (accuracyModifier > 0) {
    return `$accuracy+${accuracyModifier}`;
  } else {
    return '$accuracy';
  }
}

function targetingIsTargeted(targeting: MonsterAttackTargeting) {
  return targeting !== 'small_area' && targeting !== 'large_area';
}

function calculateEffectRankModifier(targeting: MonsterAttackTargeting) {
  return {
    targeted_medium: 0,
    targeted_touch: 2,
    targeted_short: 1,
    targeted_long: -1,
    small_area: -1,
    large_area: -2,
  }[targeting];
}

function calcAttackArea({
  areaShape,
  rank,
  targeting,
}: {
  areaShape: MonsterAttackAreaShape;
  rank: number;
  targeting: MonsterAttackTargeting;
}) {
  const areaRank = targeting === 'small_area' ? Math.floor(rank / 2) : rank;

  if (areaShape === 'cone' || areaShape === 'default') {
    return {
      1: '15 foot cone',
      2: '30 foot cone',
      3: '60 foot cone',
      4: '60 foot cone',
      5: '90 foot cone',
      6: '90 foot cone',
      7: '120 foot cone',
      8: '120 foot cone',
      9: '180 foot cone',
    }[areaRank];
  } else if (areaShape === 'line') {
    return {
      0: '15 foot long, 5 foot wide line',
      1: '30 foot long, 5 foot wide line',
      2: '60 foot long, 5 foot wide line',
      3: '60 foot long, 10 foot wide line',
      4: '60 foot long, 15 foot wide line',
      5: '90 foot long, 15 foot wide line',
      6: '120 foot long, 15 foot wide line',
      7: '180 foot long, 15 foot wide line',
      8: '180 foot long, 15 foot wide line',
    }[areaRank];
  } else if (areaShape === 'radius_from_self') {
    return {
      0: '5 foot radius',
      // This is cheating a bit; normally, radius scaling is stronger at low ranks.
      // However, monsters benefit more from "radius from self" effects than players do.
      1: '10 foot radius',
      2: '15 foot radius',
      3: '30 foot radius',
      4: '60 foot radius',
      5: '90 foot radius',
      6: '90 foot radius',
      7: '120 foot radius',
      8: '180 foot radius',
    }[areaRank];
  } else if (areaShape === 'radius_at_range') {
    return {
      1: '5 foot radius within 30 feet',
      2: '15 foot radius within 30 feet',
      3: '15 foot radius within 60 feet',
      4: '30 foot radius within 60 feet',
      5: '30 foot radius within 90 feet',
      6: '30 foot radius within 120 feet',
      7: '60 foot radius within 120 feet',
      8: '60 foot radius within 180 feet',
      9: '60 foot radius within 180 feet',
    }[areaRank];
  }
}

function handleMonsterToggles() {
  onGet({
    variables: {
      string: ['base_class', 'monster_type'],
    },
    options: {
      variablesWithoutListen: {
        string: ['chat_color', 'player_chat_color'],
      },
    },
    callback: (v) => {
      if (v.monster_type) {
        setAttrs({
          chat_color: 'monster',
          elite: v.monster_type === 'elite',
          is_monster: true,
          player_chat_color: v.chat_color,
        });
      } else {
        setAttrs({
          chat_color: v.player_chat_color || 'black',
          is_monster: false,
          elite: false,
        });
      }
    },
  });
}

function handleNonArmorDefense(defense: string, attribute: string) {
  onGet({
    variables: {
      miscName: defense,
      numeric: ['level', attribute, 'all_defenses_vital_wound_modifier', 'size_reflex_modifier'],
      string: ['monster_type'],
      boolean: ['elite'],
    },
    callback: (v) => {
      const isMonster = Boolean(v.monster_type);
      const levelModifier = Math.floor(v.level / 2);
      const monsterModifier = calcDefenseMonsterScaling(v.level, isMonster, Boolean(v.elite));
      let sizeModifier = 0;
      if (defense === 'reflex') {
        sizeModifier = v.size_reflex_modifier;
      } else if (defense === 'brawn') {
        sizeModifier = -v.size_reflex_modifier;
      }
      // Monsters only apply half attribute modifier
      const attributeModifier = isMonster ? Math.floor(v[attribute] / 2) : v[attribute];
      const totalValue = Math.max(
        0,
        levelModifier +
          monsterModifier +
          sizeModifier +
          attributeModifier +
          v.misc +
          v.all_defenses_vital_wound_modifier,
      );

      setAttrs({
        [defense]: totalValue,
        [`${defense}_explanation`]: formatCombinedExplanation(v.miscExplanation, [
          { name: 'level', value: levelModifier },
          { name: ATTRIBUTE_SHORTHAND[attribute], value: attributeModifier },
          { name: 'size', value: sizeModifier },
          { name: 'vital', value: v.all_defenses_vital_wound_modifier },
          { name: 'Monster', value: monsterModifier },
        ]),
      });
    },
  });
}

function handleMagicalPower() {
  onGet({
    variables: {
      miscName: 'magical_power',
      numeric: ['level', 'willpower'],
      boolean: ['elite', 'is_monster'],
    },
    callback: (v) => {
      const monsterBonus = v.is_monster ? calcMonsterPowerBonus(v.level) : 0;
      const eliteModifier = v.elite ? 2 : 0;
      const totalValue = Math.max(
        0,
        Math.floor(v.level / 2) + v.willpower + monsterBonus + v.misc + eliteModifier,
      );

      setAttrs({
        half_magical_power: Math.floor(totalValue / 2),
        magical_power: totalValue,
        magical_power_explanation: formatCombinedExplanation(v.miscExplanation, [
          {
            name: `half level`,
            value: Math.floor(v.level / 2),
          },
          {
            name: `Wil`,
            value: v.willpower,
          },
          {
            name: `Monster`,
            value: monsterBonus,
          },
          {
            name: `Elite`,
            value: eliteModifier,
          },
        ]),
      });
    },
  });
}

function handleMundanePower() {
  onGet({
    variables: {
      miscName: 'mundane_power',
      numeric: [
        'level',
        'strength',
        'dexterity',
        'constitution',
        'intelligence',
        'perception',
        'willpower',
      ],
      string: ['mundane_power_attribute'],
      boolean: ['elite', 'is_monster'],
    },
    callback: (v) => {
      const attribute = v.mundane_power_attribute || 'strength';
      const attributeVal = Number(v[attribute]) || 0;
      const monsterBonus = v.is_monster ? calcMonsterPowerBonus(v.level) : 0;
      const eliteModifier = v.elite ? 2 : 0;
      const totalValue = Math.max(
        0,
        Math.floor(v.level / 2) + attributeVal + monsterBonus + v.misc + eliteModifier,
      );

      setAttrs({
        half_mundane_power: Math.floor(totalValue / 2),
        mundane_power: totalValue,
        mundane_power_explanation: formatCombinedExplanation(v.miscExplanation, [
          {
            name: `half level`,
            value: Math.floor(v.level / 2),
          },
          {
            name: ATTRIBUTE_SHORTHAND[attribute] || attribute,
            value: attributeVal,
          },
          {
            name: `Monster`,
            value: monsterBonus,
          },
          {
            name: `Elite`,
            value: eliteModifier,
          },
        ]),
      });
    },
  });
}

function calcMonsterPowerBonus(level: number) {
  if (level >= 17) {
    return 3;
  } else if (level >= 11) {
    return 2;
  } else if (level >= 5) {
    return 1;
  }
  return 0;
}

function handleSize() {
  onGet({
    variables: {
      string: ['size'],
    },
    callback: (v) => {
      // Size modifiers are repetitive, so multiplying this value is easier.
      const stepsFromMedium =
        {
          fine: -4,
          diminutive: -3,
          tiny: -2,
          small: -1,
          medium: 0,
          large: 1,
          huge: 2,
          gargantuan: 3,
          colossal: 4,
        }[v.size!] || 0;

      let baseSpeed = 0;
      if (stepsFromMedium === 4) {
        // Colossal is a special case
        baseSpeed = 80;
      } else if (stepsFromMedium >= 0) {
        baseSpeed = 30 + stepsFromMedium * 10;
      } else if (stepsFromMedium >= -2) {
        baseSpeed = 20;
      } else {
        baseSpeed = 10;
      }

      const reflexDefense = -stepsFromMedium;
      const stealth = -stepsFromMedium * 4;

      setAttrs({
        base_speed: baseSpeed,
        size_reflex_modifier: reflexDefense,
        size_stealth_modifier: stealth,
        size_weight_modifier: stepsFromMedium,
      });
    },
  });
}

function handleSkillPoints() {
  onGet({
    variables: {
      miscName: 'nonclass_skill_count',
      numeric: ['class_skill_count', 'intelligence'],
      string: ['base_class'],
    },
    callback: (v) => {
      const fromInt = Math.max(0, v.intelligence);
      setAttrs({
        nonclass_skill_count: fromInt + v.misc,
        trained_skills: fromInt + v.misc + v.class_skill_count,
        trained_skills_explanation: formatCombinedExplanation(v.miscExplanation, [
          {
            name: v.base_class + ' class skills',
            value: v.class_skill_count,
          },
          { name: 'Int', value: v.intelligence },
        ]),
      });
    },
  });
}

function handleTrainedSkills() {
  on(
    `change:repeating_trainedskills:trained_skill change:repeating_trainedskills:subskill_name`,
    function (eventInfo) {
      const triggerParts = eventInfo.triggerName.split('_');
      const rowPrefix =
        triggerParts.length >= 3 ? triggerParts.slice(0, 3).join('_') : eventInfo.triggerName;
      const rowIdKey = `${rowPrefix}_front_rowid`;
      const lastSkillKey = `${rowPrefix}_last_trained_skill`;

      getAttrs(
        [`${rowPrefix}_trained_skill`, `${rowPrefix}_subskill_name`, rowIdKey, lastSkillKey],
        (v) => {
          let trainedSkillRaw = v[`${rowPrefix}_trained_skill`];
          const subskillName = v[`${rowPrefix}_subskill_name`];
          const oldTrainedSkill = String(v[lastSkillKey] ?? '');

          if (
            subskillName &&
            (trainedSkillRaw === 'Profession' ||
              trainedSkillRaw === 'Craft' ||
              trainedSkillRaw === 'Knowledge')
          ) {
            if (!trainedSkillRaw.includes('(')) {
              trainedSkillRaw = `${trainedSkillRaw} (${subskillName})`;
            }
          }

          const trainedSkill = formatParseableSkillName(trainedSkillRaw);
          if (trainedSkill === oldTrainedSkill) {
            return;
          }

          const attrs: Attrs = {};
          attrs[lastSkillKey] = trainedSkill || '';

          const baseSkill = trainedSkillRaw ? String(trainedSkillRaw).split(' ')[0] : '';
          attrs[`${rowPrefix}_has_subskill`] = baseSkill === 'Profession' ? '1' : '0';

          if (trainedSkill) {
            attrs[`${trainedSkill}_is_trained`] = '1';
          }
          if (oldTrainedSkill && oldTrainedSkill !== trainedSkill) {
            attrs[`${oldTrainedSkill}_is_trained`] = '0';
          }

          let untrainedFromRootSkill = null;
          for (const skillWithSubskill of SKILLS_WITH_SUBSKILLS) {
            if (trainedSkill && trainedSkill.startsWith(skillWithSubskill)) {
              const modifierAttrName = trainedSkill.startsWith('profession')
                ? 'subskill_modifier'
                : trainedSkill;
              const manualAttributeReminder = trainedSkill.startsWith('profession')
                ? ' + a relevant attribute'
                : '';
              const subskill = trainedSkill.replace(skillWithSubskill + '_', '');
              const rowId = generateRowID();
              const prefix = `repeating_${skillWithSubskill}subskills_${rowId}`;
              attrs[`${trainedSkill}_subskill_rowid`] = rowId;
              const fullSkillDescriptor =
                uppercaseFirstLetter(skillWithSubskill) + ` (${subskill})`;
              attrs[`${prefix}_subskill_button`] =
                `@{character_name} uses ${fullSkillDescriptor}:` +
                ` [[@{check_die} + @{${modifierAttrName}}]]${manualAttributeReminder}`;
              attrs[`${prefix}_subskill_name`] = `(${subskill})`;
              attrs[`${prefix}_subskill_modifier_name`] = `${skillWithSubskill}_${subskill}`;
              attrs[rowIdKey] = rowId;
            }

            if (
              oldTrainedSkill &&
              oldTrainedSkill !== trainedSkill &&
              oldTrainedSkill.startsWith(skillWithSubskill)
            ) {
              untrainedFromRootSkill = skillWithSubskill;
            }
          }

          // Need to resolve the whole getAttrs flow before calling setAttrs
          if (untrainedFromRootSkill) {
            const rowId = v[rowIdKey];
            if (rowId) {
              removeRepeatingRow(`repeating_${untrainedFromRootSkill}subskills_${rowId}`);
            }
            attrs[`${oldTrainedSkill}_subskill_rowid`] = '';
            setAttrs(attrs);
          } else {
            setAttrs(attrs);
          }
        },
      );
    },
  );

  on(`remove:repeating_trainedskills`, function (eventInfo) {
    const removed = eventInfo.removedInfo;
    const skillNameKey = Object.keys(removed).find((k) => k.endsWith('trained_skill'));
    const subskillNameKey = Object.keys(removed).find((k) => k.endsWith('subskill_name'));

    if (!skillNameKey) {
      throw new Error('Could not find skillNameKey for trained skill removal');
    }

    let trainedSkillRaw = removed[skillNameKey];
    const subskillName = subskillNameKey ? removed[subskillNameKey] : '';

    if (
      subskillName &&
      (trainedSkillRaw === 'Profession' ||
        trainedSkillRaw === 'Craft' ||
        trainedSkillRaw === 'Knowledge')
    ) {
      if (!trainedSkillRaw.includes('(')) {
        trainedSkillRaw = `${trainedSkillRaw} (${subskillName})`;
      }
    }

    const untrainedSkill = formatParseableSkillName(trainedSkillRaw);
    if (!untrainedSkill) {
      return;
    }

    const attrs = {
      [`${untrainedSkill}_is_trained`]: '0',
    };
    for (const skillWithSubskill of SKILLS_WITH_SUBSKILLS) {
      if (untrainedSkill.startsWith(skillWithSubskill)) {
        const rowIdKey = Object.keys(removed).find((k) => k.endsWith('front_rowid') && removed[k]);
        if (rowIdKey) {
          const rowId = removed[rowIdKey];
          removeRepeatingRow(`repeating_${skillWithSubskill}subskills_${rowId}`);
        }
        attrs[`${untrainedSkill}_subskill_rowid`] = '';
      }
    }
    setAttrs(attrs);
  });

  on('sheet:opened', () => {
    getSectionIDs('repeating_trainedskills', (ids) => {
      const keys = ids.map((id) => `repeating_trainedskills_${id}_trained_skill`);
      getAttrs(keys, (attrs) => {
        const setValues: Attrs = {};
        for (const skill of ALL_SKILLS) {
          setValues[`${skill}_is_trained`] = '0';
        }
        for (const id of ids) {
          const rawName = attrs[`repeating_trainedskills_${id}_trained_skill`];
          const skillName = formatParseableSkillName(rawName);
          if (skillName) {
            setValues[`${skillName}_is_trained`] = '1';
          }
          const baseSkill = rawName ? String(rawName).split(' ')[0] : '';
          setValues[`repeating_trainedskills_${id}_has_subskill`] =
            baseSkill === 'Profession' ? '1' : '0';
        }
        setAttrs(setValues);
      });
    });
  });

  const skillsAreTrained = ALL_SKILLS.map(
    (s) => s.toLowerCase().replaceAll(' ', '_') + '_is_trained',
  );

  onGet({
    variables: {
      boolean: skillsAreTrained,
    },
    callback: (v) => {
      let skillPointsSpent = 0;
      for (const skillIsTrained of skillsAreTrained) {
        if (v[skillIsTrained]) {
          skillPointsSpent += 1;
        }
      }
      setAttrs({
        skill_points_spent: skillPointsSpent,
      });
    },
  });
}

function handleSkills() {
  for (const attribute of Object.keys(SKILLS_BY_ATTRIBUTE)) {
    for (const skill of SKILLS_BY_ATTRIBUTE[attribute]) {
      const numeric = [
        'stamina_penalty',
        'level',
        'size_stealth_modifier',
        ...customModifierNames('all_skills'),
        ...customModifierNames('all_checks'),
      ];
      const shouldAddAttribute = attribute !== 'other';
      const shouldApplyArmorDexModifier = attribute === 'dexterity';
      if (shouldAddAttribute) {
        numeric.push(attribute);
      }
      if (shouldApplyArmorDexModifier) {
        numeric.push('armor_dex_skill_modifier');
      }
      onGet({
        variables: {
          boolean: [`${skill}_is_trained`],
          miscName: skill === 'profession_untrained' ? 'profession' : skill,
          numeric,
          string: [`${skill}_subskill_rowid`],
        },
        callback: (v) => {
          const isTrained = v[`${skill}_is_trained`];
          const fromTraining = isTrained ? 3 + Math.floor(v.level / 2) : 0;
          const armorModifier = v.armor_dex_skill_modifier || 0;
          const attributeModifier = v[attribute] || 0;
          let skillValue =
            fromTraining +
            attributeModifier +
            v.misc +
            sumCustomModifiers(v, 'all_skills') +
            sumCustomModifiers(v, 'all_checks') -
            v.stamina_penalty +
            armorModifier;

          if (skill === 'stealth') {
            skillValue += v.size_stealth_modifier;
          }

          const attrs = {
            [`${skill}_attribute`]: attributeModifier,
            [`${skill}_level`]: fromTraining,
            [`${skill}_total`]: skillValue,
            [skill]: skillValue,
          };

          const rowId = v[`${skill}_subskill_rowid`];
          if (rowId) {
            // This is fragile - if either the base skill could contain
            // multiple words, we'd need more clever handling
            const [baseSkill] = skill.split('_');
            attrs[`repeating_${baseSkill}subskills_${rowId}_subskill_modifier`] = skillValue;
          }

          setAttrs(attrs);
        },
      });
    }
  }

  handleSubskillValue('craft', 'intelligence');
  handleSubskillValue('knowledge', 'intelligence');
  handleSubskillValue('profession', 'other');
}

function handleSubskillValue(section: string, attribute: string) {
  const numeric = [
    'level',
    'stamina_penalty',
    ...customModifierNames('all_skills'),
    ...customModifierNames('all_checks'),
  ];
  if (attribute !== 'other') {
    numeric.push(attribute);
  }
  if (attribute === 'dexterity') {
    numeric.push('armor_dex_skill_modifier');
  }

  onGet({
    variables: {
      miscName: section,
      numeric,
    },
    callback: (v) => {
      getSectionIDs(`repeating_${section}subskills`, (ids) => {
        const attrs: Attrs = {};
        const fromTraining = 3 + Math.floor(v.level / 2);
        const armorModifier = v.armor_dex_skill_modifier || 0;
        const attributeModifier = attribute === 'other' ? 0 : v[attribute] || 0;

        const skillValue =
          fromTraining +
          attributeModifier +
          v.misc +
          sumCustomModifiers(v, 'all_skills') +
          sumCustomModifiers(v, 'all_checks') -
          v.stamina_penalty +
          armorModifier;

        for (const id of ids) {
          attrs[`repeating_${section}subskills_${id}_subskill_modifier`] = skillValue;
        }
        setAttrs(attrs);
      });
    },
  });
}

function handleSpecialDefenses() {
  const specialDefenses = ['immune', 'resistant', 'vulnerable'];
  const stringVars = [];
  for (const specialDefense of specialDefenses) {
    for (const customModifierType of CUSTOM_MODIFIER_TYPES) {
      stringVars.push(`${specialDefense}_${customModifierType}_modifier`);
    }
  }
  onGet({
    variables: {
      string: stringVars,
    },
    callback: (v) => {
      const attrs: Record<string, string> = {};
      for (const specialDefense of specialDefenses) {
        const unsorted = CUSTOM_MODIFIER_TYPES.map((m) => v[`${specialDefense}_${m}_modifier`])
          .filter(Boolean)
          .join(', ');
        const sorted = unsorted
          .split(', ')
          .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        attrs[specialDefense] = sorted.join(', ');
      }
      setAttrs(attrs);
    },
  });
}

function uppercaseFirstLetter(str: string) {
  return str[0].toUpperCase() + str.slice(1);
}

function getDicePoolAttrs(keyPrefix: string, dicePoolKey: string, callback: DicePoolCallback) {
  dicePoolKey = `${keyPrefix}_${dicePoolKey}`;
  const isMagicalKey = `${keyPrefix}_is_magical`;
  getAttrs(['mundane_power', 'magical_power', dicePoolKey, isMagicalKey], function (attrs) {
    callback(
      calculateDicePoolModifier({
        dicePool: String(attrs[dicePoolKey] ?? ''),
        power: String((attrs[isMagicalKey] ? attrs.magical_power : attrs.mundane_power) ?? ''),
      }),
    );
  });
}

function setCalculatedDicePool(keyPrefix: string, { dicePool }: DicePool) {
  setAttrs({
    [`${keyPrefix}_calculated_dice_pool`]: dicePool,
  });
}

type DicePoolCallback = (dicePool: DicePool) => void;
// TODO: this is weirdly named and conflicts with the more useful DicePool defined in
// `weapons.ts`.
export interface DicePool {
  dicePool: string;
}

// In the past, we used power to calculate the real dice pool.
// TODO: clean this up so we don't pretend to calculate anything here.
function calculateDicePoolModifier(arg: { dicePool: string; power: string }): DicePool {
  return {
    dicePool: arg.dicePool,
  };
}

function handleOtherDamagingAttacks() {
  // We need two functions here! One updates a specific attack when that
  // specific attack changes, and one updates *all* attacks when general
  // character changes happen.
  function getOdaDamageDiceAttrs(keyPrefix: string, callback: DicePoolCallback) {
    return getDicePoolAttrs(keyPrefix, 'attack_damage_dice', callback);
  }

  // Local other damaging attack change
  on(
    'change:repeating_otherdamagingattacks:attack_damage_dice' +
      ' change:repeating_otherdamagingattacks:is_magical',
    function () {
      getOdaDamageDiceAttrs('repeating_otherdamagingattacks', (parsed) => {
        setCalculatedDicePool('repeating_otherdamagingattacks', parsed);
      });
    },
  );

  // Global other damaging attack change
  on('change:magical_power change:mundane_power change:level', function () {
    getSectionIDs('repeating_otherdamagingattacks', (repeatingSectionIds) => {
      for (const sectionId of repeatingSectionIds) {
        getOdaDamageDiceAttrs(`repeating_otherdamagingattacks_${sectionId}`, (parsed) => {
          setCalculatedDicePool(`repeating_otherdamagingattacks_${sectionId}`, parsed);
        });
      }
    });
  });
}

interface StrikeAttackAttrs {
  extraDamage: string;
  weaponDamageMultiplier: number;
  damageMultiplier: number;
  weaponDice: string[];
  weaponExistence: Record<string, boolean>;
  weaponExtraDamage: string[];
  weaponPowerDamage: number[];
}

function handleStrikeAttacks() {
  function getStrikeAttrs(sectionId: string, callback: (attrs: StrikeAttackAttrs) => void) {
    if (sectionId) {
      sectionId = sectionId + '_';
    }
    const extra_damage_key = `repeating_strikeattacks_${sectionId}attack_extra_damage`;
    const is_magical_key = `repeating_strikeattacks_${sectionId}is_magical`;
    const multiplier_key = `repeating_strikeattacks_${sectionId}weapon_damage_multiplier`;
    const damage_multiplier_key = `repeating_strikeattacks_${sectionId}damage_multiplier`;
    const weapon_keys = [];
    for (let i = 0; i < supportedWeaponCount; i++) {
      weapon_keys.push(`weapon_${i}_effective_damage_dice`);
      weapon_keys.push(`weapon_${i}_damage_dice`);
      weapon_keys.push(`weapon_${i}_extra_damage`);
      weapon_keys.push(`weapon_${i}_exists`);
      weapon_keys.push(`weapon_${i}_magical_power_damage`);
      weapon_keys.push(`weapon_${i}_mundane_power_damage`);
    }
    getAttrs(
      [
        extra_damage_key,
        is_magical_key,
        multiplier_key,
        damage_multiplier_key,
        ...weapon_keys,
        // These aren't used as variables, but we need to listen to them
        'magical_power',
        'mundane_power',
      ],
      function (v) {
        const dice_type = v[is_magical_key] === '1' ? 'magical' : 'mundane';
        // We need to copy the weapon_exists keys into the local repeating section.
        const weaponExistence: Record<string, boolean> = {};
        const weaponDice: string[] = [];
        const weaponPowerDamage: number[] = [];
        const weaponExtraDamage: string[] = [];
        for (let i = 0; i < supportedWeaponCount; i++) {
          weaponDice.push(
            String(v[`weapon_${i}_effective_damage_dice`] || v[`weapon_${i}_damage_dice`] || ''),
          );
          weaponPowerDamage.push(Number(v[`weapon_${i}_${dice_type}_power_damage`] || 0));
          weaponExtraDamage.push(String(v[`weapon_${i}_extra_damage`] ?? ''));
          weaponExistence[`repeating_strikeattacks_${sectionId}weapon_${i}_exists_local`] = Boolean(
            v[`weapon_${i}_exists`],
          );
        }

        callback({
          extraDamage: String(v[extra_damage_key] ?? ''),
          weaponDamageMultiplier: v[multiplier_key] ? Number(v[multiplier_key]) : 1,
          damageMultiplier: v[damage_multiplier_key] ? Number(v[damage_multiplier_key]) : 1,
          weaponDice,
          weaponExtraDamage,
          weaponExistence,
          weaponPowerDamage,
        });
      },
    );
  }

  function setStrikeTotalDamage(sectionId: string, parsed: StrikeAttackAttrs) {
    if (sectionId) {
      sectionId += '_';
    }
    const attrs: Attrs = parsed.weaponExistence;
    for (let i = 0; i < supportedWeaponCount; i++) {
      const weapon_prefix = `repeating_strikeattacks_${sectionId}weapon_${i}_`;
      const multipliedWeaponDamage =
        parsed.weaponDamageMultiplier === 1
          ? parsed.weaponDice[i]
          : `${parsed.weaponDamageMultiplier}*(${parsed.weaponDice[i]})`;
      const damageComponents = [
        multipliedWeaponDamage,
        parsed.weaponPowerDamage[i],
        parsed.weaponExtraDamage[i],
        parsed.extraDamage,
      ];
      const totalDamage = damageComponents.filter(Boolean).join('+');
      attrs[weapon_prefix + 'total_damage'] =
        parsed.damageMultiplier === 1 ? totalDamage : `${parsed.damageMultiplier}*(${totalDamage})`;
    }
    setAttrs(attrs);
  }

  // Local strike attack change
  on(
    'change:repeating_strikeattacks:attack_name change:repeating_strikeattacks:is_magical change:repeating_strikeattacks:attack_extra_damage change:repeating_strikeattacks:weapon_damage_multiplier change:repeating_strikeattacks:damage_multiplier',
    function (eventInfo) {
      const triggerParts = eventInfo.triggerName.split('_');
      // For a trigger like "repeating_strikeattacks_-1_attack_extra_damage", we want the section ID "-1"
      const sectionId = triggerParts.length >= 3 ? triggerParts[2] : '';
      getStrikeAttrs(sectionId, (parsed: StrikeAttackAttrs) => {
        setStrikeTotalDamage(sectionId, parsed);
      });
    },
  );

  const weaponChangeKeys = [];
  for (let i = 0; i < supportedWeaponCount; i++) {
    weaponChangeKeys.push(`change:weapon_${i}_magical_damage_total`);
    weaponChangeKeys.push(`change:weapon_${i}_mundane_damage_total`);
    weaponChangeKeys.push(`change:weapon_${i}_extra_damage`);
  }

  // Global strike attack change
  on(
    weaponChangeKeys.join(' ') +
      ' change:level change:magical_power change:mundane_power change:weapon_dice_increment',
    function () {
      getSectionIDs('repeating_strikeattacks', (repeatingSectionIds) => {
        for (const sectionId of repeatingSectionIds) {
          getStrikeAttrs(sectionId, (parsed: StrikeAttackAttrs) => {
            setStrikeTotalDamage(sectionId, parsed);
          });
        }
      });
    },
  );

  // Weapon change
  // for (let i = 0; i < 3; i++) {
  //   on(
  //     `change:weapon_${i}_damage_dice` +
  //       " change:feat_name_0 change:feat_name_1 change:feat_name_2 change:feat_name_3" +
  //       " change:level change:weapon_damage_dice" +
  //       " change:strength change:intelligence change:willpower",
  //     function () {
  //       getWeaponDamageDiceAttrs(i, (parsed) => {
  //         const { magical, mundane } = calcWeaponDamageStrings(parsed);
  //         setAttrs({
  //           [`weapon_${i}_magical_dice`]: magical,
  //           [`weapon_${i}_mundane_dice`]: mundane,
  //         });
  //       });
  //     }
  //   );
  // }

  // Changing whether a strike is targeted
}

function handleUniversalAbilities() {
  onGet({
    variables: { numeric: ['strength', 'level', 'accuracy', 'flexibility'] },
    callback: (v) => {
      setAttrs({
        escape_grapple_accuracy: Math.max(
          v.accuracy,
          Math.floor(v.level / 2) + v.strength,
          Number(v.flexibility_total),
        ),
        maintain_grapple_accuracy: Math.max(v.accuracy, Math.floor(v.level / 2) + v.strength),
      });
    },
  });
}

function handleUnknownStatistic() {
  onGet({
    variables: { miscName: 'unknown_statistic' },
    callback: (v) => {
      setAttrs({
        unknown_statistic: v.misc,
      });
    },
  });
}

function handleVitalRolls() {
  onGet({
    variables: {
      miscName: 'vital_rolls',
      numeric: ['vital_wound_count', 'body_armor_vital_rolls'],
      string: ['base_class'],
    },
    callback: (v) => {
      const classBonus = BASE_CLASS_MODIFIERS[v.base_class]?.vital_rolls || 0;
      const totalValue = classBonus + v.misc + v.body_armor_vital_rolls - v.vital_wound_count * 2;
      setAttrs({
        vital_rolls: totalValue,
        vital_rolls_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: v.base_class, value: classBonus },
          { name: 'body armor', value: v.body_armor_vital_rolls },
          { name: '2x vital wound count', value: -v.vital_wound_count * 2 },
        ]),
      });
    },
  });
}

// See https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/random
// Returns an integer between 1 and dieSize, inclusive.
function rollDie(dieSize: number) {
  return Math.floor(Math.random() * dieSize) + 1;
}

function handleVitalWounds() {
  function calcVitalWoundEffect(roll: number) {
    if (roll <= -6) {
      return 'Immediately die';
    } else if (roll <= 0) {
      return 'Unconscious, die after a minute';
    } else if (roll >= 10) {
      return 'No effect';
    }
    return {
      1: 'Unconscious while injured',
      2: '-1 accuracy',
      3: '-5 foot speed',
      4: '-2 maximum stamina',
      5: '-1 all defenses',
      6: '-2 Brawn',
      7: '-2 Fortitude',
      8: '-2 Reflex',
      9: '-2 Mental',
    }[roll];
  }

  function countRolls(rolls: number[], value: number) {
    return rolls.filter((r) => r == value).length;
  }

  on('clicked:gainvitalwound', () => {
    getAttrs(['vital_rolls'], (rawAttrs: Attrs) => {
      const rowId = generateRowID();
      const vitalRollResult = rollDie(10) + Number(rawAttrs.vital_rolls || 0);
      setAttrs({
        [`repeating_vitalwounds_${rowId}_vital_wound_roll`]: vitalRollResult,
      });
    });
  });

  on(
    'change:repeating_vitalwounds:vital_wound_roll remove:repeating_vitalwounds sheet:opened',
    function (eventInfo) {
      getSectionIDs('repeating_vitalwounds', (repeatingSectionIds) => {
        // Not sure if this is necessary
        repeatingSectionIds = repeatingSectionIds || [];

        const vitalWoundRollIds = repeatingSectionIds.map(
          (id) => `repeating_vitalwounds_${id}_vital_wound_roll`,
        );
        getAttrs(vitalWoundRollIds, (values) => {
          const rolls = Object.values(values).map(Number);
          const accuracy_penalty = -countRolls(rolls, 2);
          const speed_penalty = countRolls(rolls, 3) * -5;
          const maximum_stamina_penalty = -countRolls(rolls, 4) * 2;
          const all_defenses_penalty = -countRolls(rolls, 5);
          const brawn_penalty = -countRolls(rolls, 6) * 2;
          const fortitude_penalty = -countRolls(rolls, 7) * 2;
          const reflex_penalty = -countRolls(rolls, 8) * 2;
          const mental_penalty = -countRolls(rolls, 9) * 2;

          const attrs: Attrs = {
            vital_wound_count: repeatingSectionIds.length,

            // accuracy - applies to both regular and brawling accuracy
            accuracy_vital_wound_explanation: formatNamedModifierExplanation({
              name: 'vital',
              value: accuracy_penalty,
            }),
            accuracy_vital_wound_modifier: accuracy_penalty,
            brawling_accuracy_vital_wound_explanation: formatNamedModifierExplanation({
              name: 'vital',
              value: accuracy_penalty,
            }),
            brawling_accuracy_vital_wound_modifier: accuracy_penalty,

            // all defenses - no vital explanation here because all_defenses requires special handling
            all_defenses_vital_wound_modifier: all_defenses_penalty,

            // maximum_stamina
            maximum_stamina_vital_wound_modifier: maximum_stamina_penalty,
            maximum_stamina_vital_wound_explanation: formatNamedModifierExplanation({
              name: 'vital',
              value: maximum_stamina_penalty,
            }),

            brawn_vital_wound_modifier: brawn_penalty,
            brawn_vital_wound_explanation: formatNamedModifierExplanation({
              name: 'vital',
              value: brawn_penalty,
            }),

            // fortitude
            fortitude_vital_wound_modifier: fortitude_penalty,
            fortitude_vital_wound_explanation: formatNamedModifierExplanation({
              name: 'vital',
              value: fortitude_penalty,
            }),

            // mental
            mental_vital_wound_modifier: mental_penalty,
            mental_vital_wound_explanation: formatNamedModifierExplanation({
              name: 'vital',
              value: mental_penalty,
            }),

            // reflex
            reflex_vital_wound_modifier: reflex_penalty,
            reflex_vital_wound_explanation: formatNamedModifierExplanation({
              name: 'vital',
              value: reflex_penalty,
            }),

            // speed
            speed_vital_wound_modifier: speed_penalty,
            speed_vital_wound_explanation: formatNamedModifierExplanation({
              name: 'vital',
              value: speed_penalty,
            }),
          };
          // Sheet:opened and remove events don't include this
          if (eventInfo.triggerName.includes('vital_wound_roll')) {
            const effect_id = eventInfo.sourceAttribute.replaceAll('_roll', '_effect');
            attrs[effect_id] = calcVitalWoundEffect(Number(eventInfo.newValue));
          }
          setAttrs(attrs);
        });
      });
    },
  );
}

const STANDARD_DICE_INCREMENT_ORDER = [
  '1d2',
  '1d3',
  '1d4',
  '1d6',
  '1d8',
  '1d10',
  '2d6',
  '2d8',
  '2d10',
  '4d6',
  '4d8',
  '4d10',
];

const DUAL_WIELD_DICE_INCREMENT_ORDER = [
  '2d2',
  '2d3',
  '2d4',
  '2d6',
  '2d8',
  '2d10',
  '4d6',
  '4d8',
  '4d10',
  '8d6',
  '8d8',
  '8d10',
];

function addDiceIncrementString(diceStr: string, increments: number): string {
  if (increments === 0 || !diceStr) {
    return diceStr;
  }
  const match = diceStr.trim().match(/^(\d+)?d(\d+)(.*)$/);
  if (!match) {
    return diceStr;
  }
  const count = Number(match[1] || 1);
  const size = Number(match[2]);
  const rest = match[3] || '';
  const key = `${count}d${size}`;

  let incrementPattern = null;
  if (STANDARD_DICE_INCREMENT_ORDER.includes(key)) {
    incrementPattern = STANDARD_DICE_INCREMENT_ORDER;
  } else if (DUAL_WIELD_DICE_INCREMENT_ORDER.includes(key)) {
    incrementPattern = DUAL_WIELD_DICE_INCREMENT_ORDER;
  } else {
    console.warn(`Couldn't match dice increment string ${diceStr}`);
    return diceStr;
  }
  const currentIndex = incrementPattern.indexOf(key);
  let targetIndex = currentIndex + increments;
  if (targetIndex < 0) {
    targetIndex = 0;
  } else if (targetIndex >= incrementPattern.length) {
    targetIndex = incrementPattern.length - 1;
  }
  return `${incrementPattern[targetIndex]}${rest}`;
}

function calcMonsterWeaponDiceIncrementBonus(level: number): number {
  if (level >= 19) {
    return 3;
  } else if (level >= 13) {
    return 2;
  } else if (level >= 7) {
    return 1;
  }
  return 0;
}

function handleWeaponDiceIncrement() {
  onGet({
    variables: {
      miscName: 'weapon_dice_increment',
      numeric: ['level'],
      boolean: ['is_monster'],
    },
    callback: (v) => {
      const monsterBonus = v.is_monster ? calcMonsterWeaponDiceIncrementBonus(v.level) : 0;
      const totalValue = v.misc + monsterBonus;

      const explanations = [];
      if (monsterBonus > 0) {
        explanations.push({ name: 'monster level', value: monsterBonus });
      }

      setAttrs({
        weapon_dice_increment: totalValue,
        weapon_dice_increment_explanation: formatCombinedExplanation(
          v.miscExplanation,
          explanations,
        ),
      });
    },
  });
}

function handleWeaponDamageDice() {
  for (const weaponIndex of Array(supportedWeaponCount).keys()) {
    const heavyKey = `weapon_${weaponIndex}_heavy`;
    const ignorePowerKey = `weapon_${weaponIndex}_ignore_power`;
    const damageDiceKey = `weapon_${weaponIndex}_damage_dice`;
    const effectiveDamageDiceKey = `weapon_${weaponIndex}_effective_damage_dice`;
    const nameKey = `weapon_${weaponIndex}_name`;
    const magicalTotalKey = `weapon_${weaponIndex}_magical_damage_total`;
    const magicalPowerDamageKey = `weapon_${weaponIndex}_magical_power_damage`;
    const mundaneTotalKey = `weapon_${weaponIndex}_mundane_damage_total`;
    const mundanePowerDamageKey = `weapon_${weaponIndex}_mundane_power_damage`;
    const weaponExistsKey = `weapon_${weaponIndex}_exists`;

    onGet({
      variables: {
        boolean: [heavyKey, ignorePowerKey],
        numeric: [
          'strength',
          'willpower',
          'mundane_power',
          'magical_power',
          'weapon_dice_increment',
        ],
        string: [damageDiceKey, nameKey],
      },
      callback: (v) => {
        if (!v[nameKey]) {
          setAttrs({
            [effectiveDamageDiceKey]: '',
            [magicalTotalKey]: '',
            [mundaneTotalKey]: '',
            [magicalPowerDamageKey]: '',
            [mundanePowerDamageKey]: '',
            [weaponExistsKey]: 0,
          });

          return;
        }

        let magicalPowerBonus = v[heavyKey] ? v.magical_power : Math.floor(v.magical_power / 2);
        let mundanePowerBonus = v[heavyKey] ? v.mundane_power : Math.floor(v.mundane_power / 2);

        const effectiveDice = addDiceIncrementString(
          v[damageDiceKey],
          v.weapon_dice_increment || 0,
        );
        let magicalTotal = effectiveDice;
        let mundaneTotal = effectiveDice;
        if (v[ignorePowerKey]) {
          magicalPowerBonus = 0;
          mundanePowerBonus = 0;
        } else {
          if (magicalPowerBonus > 0) {
            magicalTotal += `+${magicalPowerBonus}`;
          } else if (magicalPowerBonus < 0) {
            magicalTotal += `${magicalPowerBonus}`;
          }
          if (mundanePowerBonus > 0) {
            mundaneTotal += `+${mundanePowerBonus}`;
          } else if (mundanePowerBonus < 0) {
            mundaneTotal += `${mundanePowerBonus}`;
          }
        }

        setAttrs({
          [effectiveDamageDiceKey]: effectiveDice,
          [magicalPowerDamageKey]: magicalPowerBonus,
          [magicalTotalKey]: magicalTotal,
          [mundanePowerDamageKey]: mundanePowerBonus,
          [mundaneTotalKey]: mundaneTotal,
          [weaponExistsKey]: magicalTotal !== '' || mundaneTotal !== '',
        });
      },
    });
  }
}

function handleWeightLimits() {
  onGet({
    variables: {
      miscName: 'weight_limits',
      numeric: ['strength', 'size_weight_modifier'],
    },
    callback: (v) => {
      const effectiveStrength = v.strength + v.size_weight_modifier + v.misc;
      const carrying = calcWeightLimitCategory(effectiveStrength);
      const pushDrag = calcWeightLimitCategory(effectiveStrength + 3);

      setAttrs({
        carrying_weight_limit_category: carrying,
        push_drag_weight_limit_category: pushDrag,
        // This is a numeric value shown on the Calcs page
        carrying_strength: effectiveStrength,
        carrying_strength_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'strength', value: v.strength },
          { name: 'size', value: v.size_weight_modifier },
        ]),
        push_drag_strength: effectiveStrength + 3,
        push_drag_strength_explanation: formatCombinedExplanation(v.miscExplanation, [
          { name: 'push/drag', value: 3 },
          { name: 'strength', value: v.strength },
          { name: 'size', value: v.size_weight_modifier },
        ]),
      });
    },
  });
}

function calcWeightLimitCategory(effectiveStrength: number) {
  if (effectiveStrength > 15) {
    return 'Colossal (any)';
  }

  const weightCategory = {
    '-9': 'Fine x4',
    '-8': 'Fine x8',
    '-7': 'Diminutive x2',
    '-6': 'Diminutive x4',
    '-5': 'Diminutive x8',
    '-4': 'Tiny x2',
    '-3': 'Tiny x4',
    '-2': 'Tiny x8',
    '-1': 'Small x2',
    '0': 'Small x4',
    '1': 'Small x8',
    '2': 'Medium x2',
    '3': 'Medium x4',
    '4': 'Medium x8',
    '5': 'Large x2',
    '6': 'Large x4',
    '7': 'Large x8',
    '8': 'Huge x2',
    '9': 'Huge x4',
    '10': 'Huge x8',
    '11': 'Gargantuan x2',
    '12': 'Gargantuan x4',
    '13': 'Gargantuan x8',
    '14': 'Colossal x2',
    '15': 'Colossal x4',
    '16': 'Colossal x8',
  }[effectiveStrength];
  if (weightCategory) {
    return weightCategory;
  }
  throw new Error(`No match for effective strength '${effectiveStrength}'.`);
}

function collectNamedModifierExplanations(namedModifiers: NamedModifier[]) {
  return namedModifiers.map(formatNamedModifierExplanation).filter(Boolean).join(',');
}

function formatNamedModifierExplanation({ name, value }: NamedModifier) {
  if (value === 0) {
    return '';
  }
  const prefix = value >= 0 ? '+' : '';
  return `${prefix}${value} (${name})`;
}

interface NamedModifier {
  name: string;
  value: number;
}

function formatCombinedExplanation(miscExplanation: string, localNamedModifiers?: NamedModifier[]) {
  // miscExplanation is comma-separated because we can't save lists as attributes, so we
  // need to split it and reformat the whole thing together. First, put the local
  // explanation in an identical format.
  const localExplanation = collectNamedModifierExplanations(localNamedModifiers || []);
  // Smash them all together into a single explanation, putting the local modifiers
  // first. We used comma separation so we can do fancier formatting if necessary, but a
  // simple space-separated list might work fine.
  return [localExplanation, miscExplanation].filter(Boolean).join(',').replaceAll(',', '  ');
}

function calculateStandardRank(level: number) {
  return Math.floor((level + 2) / 3);
}

function collectRepeatingSectionIds(
  sectionNames: readonly string[],
  callback: (idsBySection: Record<string, string[]>) => void,
) {
  const idsBySection: Record<string, string[]> = {};
  let remaining = sectionNames.length;
  if (remaining === 0) {
    callback(idsBySection);
    return;
  }
  for (const sectionName of sectionNames) {
    getSectionIDs(`repeating_${sectionName}`, (ids) => {
      idsBySection[sectionName] = ids;
      remaining -= 1;
      if (remaining === 0) {
        callback(idsBySection);
      }
    });
  }
}

function asTrimmedString(val: SimpleValue): string {
  if (val === undefined || val === null) {
    return '';
  }
  return String(val).trim();
}

function handleBuildExport() {
  const exportAttributes = [
    'strength',
    'dexterity',
    'constitution',
    'intelligence',
    'perception',
    'willpower',
  ] as const;

  const derivedStatKeys = [
    'hit_points_max',
    'injury_point',
    'maximum_stamina',
    'attunement_points',
    'armor_defense',
    'brawn',
    'fortitude',
    'reflex',
    'mental',
    'accuracy',
    'brawling_accuracy',
    'accuracy_with_strikes',
    'mundane_power',
    'magical_power',
    'speed',
    'vital_rolls',
    'weapon_dice_increment',
    'durability',
  ] as const;

  const calculationRows: ReadonlyArray<{
    key: string;
    explanationKey?: string;
    hideWhenZero?: boolean;
  }> = [
    ...KNOWABLE_CONCEPTS.map((c) => ({ key: `${c}_known`, hideWhenZero: true })),
    // Non-Attribute Statistics
    { key: 'attunement_points' },
    { key: 'initiative' },
    { key: 'speed' },
    { key: 'vital_rolls' },
    { key: 'weapon_dice_increment' },
    // Strength-Based
    { key: 'brawling_accuracy' },
    { key: 'brawn' },
    { key: 'mundane_power' },
    { key: 'horizontal_jump_distance' },
    { key: 'carrying_strength' },
    { key: 'push_drag_strength' },
    // Dexterity-Based
    { key: 'armor_defense' },
    { key: 'reflex' },
    // Constitution-Based
    { key: 'durability' },
    { key: 'maximum_stamina' },
    { key: 'fortitude' },
    { key: 'injury_point' },
    { key: 'hit_points_max', explanationKey: 'hit_points_explanation' },
    // Intelligence-Based
    { key: 'insight_points' },
    { key: 'trained_skills' },
    // Perception-Based
    { key: 'accuracy' },
    { key: 'accuracy_with_strikes' },
    // Willpower-Based
    { key: 'mental' },
    { key: 'magical_power' },
  ];

  const abilitySections: ReadonlyArray<{
    section:
      | 'strikeattacks'
      | 'otherdamagingattacks'
      | 'nondamagingattacks'
      | 'abilities'
      | 'passiveabilities';
    nameField: string;
  }> = [
    { section: 'strikeattacks', nameField: 'attack_name' },
    { section: 'otherdamagingattacks', nameField: 'attack_name' },
    { section: 'nondamagingattacks', nameField: 'attack_name' },
    { section: 'abilities', nameField: 'active_ability0_name' },
    { section: 'passiveabilities', nameField: 'ability_name' },
  ];

  const allSectionNames = [
    'feats',
    'strikeattacks',
    'otherdamagingattacks',
    'nondamagingattacks',
    'abilities',
    'passiveabilities',
    'permanentmodifiers',
    'legacymodifiers',
    'temporarymodifiers',
    'attunedmodifiers',
  ] as const;

  const archetypeSlotCount = 4;
  const weaponSlotCount = 4;
  const nestedModifierStatCount = 3;

  on('clicked:export_build', () => {
    collectRepeatingSectionIds(allSectionNames, (idsBySection) => {
      const attrNames: string[] = [
        'character_name',
        'base_class',
        'species',
        'alignment',
        'creature_origin',
        'level',
        'size',
        'monster_type',
        'legacy_item_name',
        'body_armor_name',
        'shield_name',
        'attack_die',
        'check_die',
        ...derivedStatKeys,
      ];

      for (const row of calculationRows) {
        const explanationKey = row.explanationKey || `${row.key}_explanation`;
        attrNames.push(row.key, explanationKey);
      }

      for (const attr of exportAttributes) {
        attrNames.push(`${attr}_at_creation`, `${attr}_level_scaling`);
      }
      for (let i = 0; i < archetypeSlotCount; i++) {
        attrNames.push(`archetype_name_${i}`, `archetype_rank_${i}`);
      }
      for (let i = 0; i < weaponSlotCount; i++) {
        attrNames.push(`weapon_${i}_name`);
      }

      for (const id of idsBySection.feats || []) {
        attrNames.push(`repeating_feats_${id}_feat_name`);
      }
      for (const { section } of abilitySections) {
        for (const id of idsBySection[section] || []) {
          const prefix = `repeating_${section}_${id}_`;
          if (section === 'strikeattacks') {
            attrNames.push(
              `${prefix}attack_name`,
              `${prefix}attack_accuracy`,
              `${prefix}attack_defense`,
              `${prefix}attack_extra_damage`,
              `${prefix}weapon_damage_multiplier`,
              `${prefix}damage_multiplier`,
              `${prefix}is_magical`,
              `${prefix}is_targeted`,
              `${prefix}attack_effect`,
            );
            for (let i = 0; i < weaponSlotCount; i++) {
              attrNames.push(
                `${prefix}weapon_${i}_exists_local`,
                `${prefix}weapon_${i}_total_accuracy`,
                `${prefix}weapon_${i}_total_damage`,
              );
            }
          } else if (section === 'otherdamagingattacks') {
            attrNames.push(
              `${prefix}attack_name`,
              `${prefix}attack_accuracy`,
              `${prefix}attack_defense`,
              `${prefix}attack_damage_dice`,
              `${prefix}tags`,
              `${prefix}is_targeted`,
              `${prefix}attack_effect`,
              `${prefix}calculated_accuracy`,
              `${prefix}calculated_dice_pool`,
            );
          } else if (section === 'nondamagingattacks') {
            attrNames.push(
              `${prefix}attack_name`,
              `${prefix}attack_accuracy`,
              `${prefix}attack_defense`,
              `${prefix}tags`,
              `${prefix}is_targeted`,
              `${prefix}attack_effect`,
              `${prefix}calculated_accuracy`,
            );
          } else if (section === 'abilities') {
            attrNames.push(
              `${prefix}active_ability0_name`,
              `${prefix}dice_pool`,
              `${prefix}is_magical`,
              `${prefix}is_targeted`,
              `${prefix}tags`,
              `${prefix}active_ability0_effect`,
              `${prefix}calculated_dice_pool`,
            );
          } else {
            attrNames.push(
              `${prefix}ability_name`,
              `${prefix}ability_effects`,
              `${prefix}is_magical`,
            );
          }
        }
      }
      for (const modifierType of CUSTOM_MODIFIER_TYPES) {
        const sectionName = `${modifierType}modifiers`;
        for (const id of idsBySection[sectionName] || []) {
          const prefix = `repeating_${sectionName}_${id}_`;
          attrNames.push(
            `${prefix}name`,
            `${prefix}immune`,
            `${prefix}resistant`,
            `${prefix}vulnerable`,
            `${prefix}attack_header`,
          );
          if (modifierType === 'temporary' || modifierType === 'attuned') {
            attrNames.push(`${prefix}is_active`);
          }
          if (modifierType === 'attuned') {
            attrNames.push(`${prefix}is_deep`, `${prefix}effect`);
          }
          for (let i = 0; i < nestedModifierStatCount; i++) {
            attrNames.push(`${prefix}statistic${i}`, `${prefix}value${i}`);
          }
        }
      }

      getAttrs(Array.from(new Set(attrNames)), (values) => {
        const species = asTrimmedString(values.species);
        const alignment = asTrimmedString(values.alignment);
        const origin = asTrimmedString(values.creature_origin);
        const isElite = asTrimmedString(values.monster_type) === 'elite';

        const identity: Record<string, unknown> = {
          baseClass: asTrimmedString(values.base_class),
          level: Number(values.level) || 1,
          size: asTrimmedString(values.size) || 'medium',
        };
        if (species) {
          identity.species = species;
        }
        if (alignment) {
          identity.alignment = alignment;
        }
        if (origin) {
          identity.origin = origin;
        }
        if (isElite) {
          identity.elite = true;
        }

        const baseAttributes: Record<string, number> = {};
        const attributeScaling: Record<string, number> = {};
        for (const attr of exportAttributes) {
          baseAttributes[attr] = Number(values[`${attr}_at_creation`]) || 0;
          const scaling = Number(values[`${attr}_level_scaling`]) || 0;
          if (scaling !== 0) {
            attributeScaling[attr] = scaling;
          }
        }

        const rawArchetypes: Array<{ field: string; rawValue: string; rank: number }> = [];
        for (let i = 0; i < archetypeSlotCount; i++) {
          const field = `archetype_name_${i}`;
          const rawValue = asTrimmedString(values[field]);
          if (rawValue) {
            rawArchetypes.push({
              field,
              rawValue,
              rank: Number(values[`archetype_rank_${i}`]) || 0,
            });
          }
        }

        // Mirrors splitFeatSubChoice in src/builds/build_normalizer.ts (inlined for Roll20 bundle isolation).
        const splitFeatSubChoice = (rawName: string): { name: string; subChoice?: string } => {
          const match = rawName.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
          if (!match) {
            return { name: rawName };
          }
          const base = match[1].trim();
          const sub = match[2].trim();
          return base && sub ? { name: base, subChoice: sub } : { name: rawName };
        };
        const feats: Array<{ name: string; subChoice?: string }> = [];
        for (const id of idsBySection.feats || []) {
          const featName = asTrimmedString(values[`repeating_feats_${id}_feat_name`]);
          if (featName) {
            const parsed = splitFeatSubChoice(featName);
            feats.push(
              parsed.subChoice
                ? { name: parsed.name, subChoice: parsed.subChoice }
                : { name: parsed.name },
            );
          }
        }

        const bodyArmor = asTrimmedString(values.body_armor_name);
        const shield = asTrimmedString(values.shield_name);
        const weapons: string[] = [];
        for (let i = 0; i < weaponSlotCount; i++) {
          const weaponName = asTrimmedString(values[`weapon_${i}_name`]);
          if (weaponName) {
            weapons.push(weaponName);
          }
        }
        const equipment: Record<string, unknown> = { weapons };
        if (bodyArmor) {
          equipment.bodyArmor = bodyArmor;
        }
        if (shield) {
          equipment.shield = shield;
        }

        const unmappedRaw: string[] = [];
        const abilityRows: Array<Record<string, unknown>> = [];
        const weaponNames: string[] = [];
        for (let i = 0; i < weaponSlotCount; i++) {
          weaponNames.push(asTrimmedString(values[`weapon_${i}_name`]));
        }

        const setIfNonEmpty = (target: Record<string, unknown>, key: string, raw: SimpleValue) => {
          const text = asTrimmedString(raw);
          if (text) {
            target[key] = text;
          }
        };

        for (const { section, nameField } of abilitySections) {
          for (const id of idsBySection[section] || []) {
            const prefix = `repeating_${section}_${id}_`;
            const abilityName = asTrimmedString(values[`${prefix}${nameField}`]);
            if (abilityName) {
              unmappedRaw.push(abilityName);
            }

            const effectField =
              section === 'abilities'
                ? 'active_ability0_effect'
                : section === 'passiveabilities'
                  ? 'ability_effects'
                  : 'attack_effect';
            const effect = asTrimmedString(values[`${prefix}${effectField}`]);
            if (!abilityName && !effect) {
              continue;
            }

            const row: Record<string, unknown> = {
              section,
              name: abilityName,
            };
            if (effect) {
              row.effect = effect;
            }

            if (section === 'strikeattacks') {
              const rawAcc = asTrimmedString(values[`${prefix}attack_accuracy`]);
              if (rawAcc !== '') {
                const numericAcc = Number(rawAcc);
                if (Number.isFinite(numericAcc) && numericAcc !== 0) {
                  row.attackAccuracy = numericAcc;
                }
              }
              setIfNonEmpty(row, 'attackDefense', values[`${prefix}attack_defense`]);
              setIfNonEmpty(row, 'attackExtraDamage', values[`${prefix}attack_extra_damage`]);
              setIfNonEmpty(
                row,
                'weaponDamageMultiplier',
                values[`${prefix}weapon_damage_multiplier`],
              );
              setIfNonEmpty(row, 'damageMultiplier', values[`${prefix}damage_multiplier`]);
              if (boolifySheetValue(values[`${prefix}is_magical`])) {
                row.isMagical = true;
              }
              if (boolifySheetValue(values[`${prefix}is_targeted`])) {
                row.isTargeted = true;
              }

              const weaponResults: Array<Record<string, unknown>> = [];
              for (let i = 0; i < weaponSlotCount; i++) {
                const exists = boolifySheetValue(values[`${prefix}weapon_${i}_exists_local`]);
                const weaponName = weaponNames[i];
                const totalAccuracy = asTrimmedString(
                  values[`${prefix}weapon_${i}_total_accuracy`],
                );
                const totalDamage = asTrimmedString(values[`${prefix}weapon_${i}_total_damage`]);
                if (exists || (weaponName && (totalAccuracy || totalDamage))) {
                  const result: Record<string, unknown> = { slot: i };
                  if (weaponName) {
                    result.name = weaponName;
                  }
                  if (totalAccuracy) {
                    result.totalAccuracy = totalAccuracy;
                  }
                  if (totalDamage) {
                    result.totalDamage = totalDamage;
                  }
                  weaponResults.push(result);
                }
              }
              if (weaponResults.length > 0) {
                row.weaponResults = weaponResults;
              }
            } else if (section === 'otherdamagingattacks' || section === 'nondamagingattacks') {
              const rawAcc = asTrimmedString(values[`${prefix}attack_accuracy`]);
              if (rawAcc !== '') {
                const numericAcc = Number(rawAcc);
                if (Number.isFinite(numericAcc) && numericAcc !== 0) {
                  row.attackAccuracy = numericAcc;
                }
              }
              setIfNonEmpty(row, 'attackDefense', values[`${prefix}attack_defense`]);
              if (section === 'otherdamagingattacks') {
                setIfNonEmpty(row, 'attackDamageDice', values[`${prefix}attack_damage_dice`]);
              }
              setIfNonEmpty(row, 'tags', values[`${prefix}tags`]);
              if (boolifySheetValue(values[`${prefix}is_targeted`])) {
                row.isTargeted = true;
              }
              setIfNonEmpty(row, 'calculatedAccuracy', values[`${prefix}calculated_accuracy`]);
              if (section === 'otherdamagingattacks') {
                setIfNonEmpty(row, 'calculatedDicePool', values[`${prefix}calculated_dice_pool`]);
              }
            } else if (section === 'abilities') {
              setIfNonEmpty(row, 'dicePool', values[`${prefix}dice_pool`]);
              if (boolifySheetValue(values[`${prefix}is_magical`])) {
                row.isMagical = true;
              }
              if (boolifySheetValue(values[`${prefix}is_targeted`])) {
                row.isTargeted = true;
              }
              setIfNonEmpty(row, 'tags', values[`${prefix}tags`]);
              setIfNonEmpty(row, 'calculatedDicePool', values[`${prefix}calculated_dice_pool`]);
            } else {
              if (boolifySheetValue(values[`${prefix}is_magical`])) {
                row.isMagical = true;
              }
            }

            abilityRows.push(row);
          }
        }

        const derivedStats: Record<string, number> = {};
        for (const key of derivedStatKeys) {
          const raw = asTrimmedString(values[key]);
          if (raw !== '') {
            const numeric = Number(raw);
            if (Number.isFinite(numeric)) {
              derivedStats[key] = numeric;
            }
          }
        }

        const calculations: Record<string, { value?: number; explanation?: string }> = {};
        for (const row of calculationRows) {
          const explanationKey = row.explanationKey || `${row.key}_explanation`;
          const raw = asTrimmedString(values[row.key]);
          const explanation = asTrimmedString(values[explanationKey]);
          const hasNumeric = raw !== '' && Number.isFinite(Number(raw));
          const numeric = hasNumeric ? Number(raw) : undefined;
          if (!hasNumeric && !explanation) {
            continue;
          }
          if (row.hideWhenZero && numeric === 0 && !explanation) {
            continue;
          }
          const entry: { value?: number; explanation?: string } = {};
          if (numeric !== undefined) {
            entry.value = numeric;
          }
          if (explanation) {
            entry.explanation = explanation;
          }
          calculations[row.key] = entry;
        }

        const legacyItemName = asTrimmedString(values.legacy_item_name);
        const modifiers: Array<Record<string, unknown>> = [];
        const attunements: Array<{ name: string; deep: boolean; active: boolean }> = [];
        for (const modifierType of CUSTOM_MODIFIER_TYPES) {
          const sectionName = `${modifierType}modifiers`;
          for (const id of idsBySection[sectionName] || []) {
            const prefix = `repeating_${sectionName}_${id}_`;
            const isActive =
              modifierType === 'permanent' || modifierType === 'legacy'
                ? true
                : boolifySheetValue(values[`${prefix}is_active`]);
            const name =
              modifierType === 'legacy' ? legacyItemName : asTrimmedString(values[`${prefix}name`]);

            const stats: Array<{ statistic: string; value: number }> = [];
            for (let i = 0; i < nestedModifierStatCount; i++) {
              const statistic = asTrimmedString(values[`${prefix}statistic${i}`]);
              if (statistic && statistic.toLowerCase() !== 'none') {
                stats.push({
                  statistic,
                  value: Number(values[`${prefix}value${i}`]) || 0,
                });
              }
            }

            const row: Record<string, unknown> = {
              section: modifierType,
              isActive,
              name,
              stats,
            };
            if (modifierType === 'attuned') {
              const isDeep = boolifySheetValue(values[`${prefix}is_deep`]);
              row.isDeep = isDeep;
              const effect = asTrimmedString(values[`${prefix}effect`]);
              if (effect) {
                row.effect = effect;
              }
              if (name) {
                attunements.push({
                  name,
                  deep: isDeep,
                  active: isActive,
                });
              }
            }

            const immune = asTrimmedString(values[`${prefix}immune`]);
            const resistant = asTrimmedString(values[`${prefix}resistant`]);
            const vulnerable = asTrimmedString(values[`${prefix}vulnerable`]);
            const attackHeader = asTrimmedString(values[`${prefix}attack_header`]);
            if (immune) {
              row.immune = immune;
            }
            if (resistant) {
              row.resistant = resistant;
            }
            if (vulnerable) {
              row.vulnerable = vulnerable;
            }
            if (attackHeader) {
              row.attackHeader = attackHeader;
            }

            modifiers.push(row);
          }
        }

        // Mirrors SPECIES_REGISTRY choice rules in src/builds/species_registry.ts (inlined for Roll20 bundle isolation).
        const inferSpeciesAttributeChoices = (
          rawSpecies: unknown,
          allModifiers: Array<Record<string, unknown>>,
        ): Record<string, number> | undefined => {
          if (typeof rawSpecies !== 'string') {
            return undefined;
          }
          const speciesKey = rawSpecies.trim().toLowerCase();
          const fixedBySpecies: Record<string, Record<string, number>> = {
            human: {},
            elf: { constitution: -1 },
            halfling: { strength: -1 },
            kobold: { strength: -1 },
            mixed: {},
            orc: { strength: 1 },
            automaton: { dexterity: -1 },
            catfolk: { dexterity: 1 },
            dragon: { strength: -1 },
            eladrin: { constitution: -1 },
            incarnation: {},
            'untethered incarnation': {},
          };
          const ruleBySpecies: Record<
            string,
            Array<{ count: number; delta: 1 | -1; options: readonly string[] | 'any' }>
          > = {
            human: [{ count: 2, delta: 1, options: 'any' }],
            elf: [{ count: 1, delta: 1, options: ['dexterity', 'perception'] }],
            halfling: [{ count: 1, delta: 1, options: ['dexterity', 'willpower'] }],
            kobold: [{ count: 1, delta: 1, options: ['dexterity', 'intelligence'] }],
            mixed: [
              { count: 1, delta: 1, options: 'any' },
              { count: 1, delta: -1, options: 'any' },
            ],
            orc: [{ count: 1, delta: -1, options: ['dexterity', 'intelligence'] }],
            automaton: [{ count: 1, delta: 1, options: ['constitution', 'intelligence'] }],
            catfolk: [{ count: 1, delta: -1, options: ['strength', 'constitution'] }],
            dragon: [
              { count: 1, delta: 1, options: ['constitution', 'intelligence', 'willpower'] },
            ],
            eladrin: [{ count: 1, delta: 1, options: ['dexterity', 'willpower'] }],
            incarnation: [
              { count: 1, delta: 1, options: 'any' },
              { count: 1, delta: -1, options: 'any' },
            ],
            'untethered incarnation': [
              { count: 1, delta: 1, options: 'any' },
              { count: 1, delta: -1, options: 'any' },
            ],
          };
          if (!(speciesKey in ruleBySpecies)) {
            return undefined;
          }
          const prefixes = speciesKey === 'mixed' ? ['mixed species', 'mixed'] : [speciesKey];
          const matchesSpeciesRow = (rowName: unknown): boolean => {
            if (typeof rowName !== 'string') {
              return false;
            }
            const lower = rowName.trim().toLowerCase();
            for (const prefix of prefixes) {
              if (
                lower === prefix ||
                (lower.startsWith(prefix) && !/[a-z0-9]/.test(lower.charAt(prefix.length)))
              ) {
                return true;
              }
            }
            return false;
          };
          const attrSet = new Set(exportAttributes);
          const totals: Record<string, number> = {};
          let matchedRow = false;
          for (const mod of allModifiers) {
            if (mod.section !== 'permanent' || !matchesSpeciesRow(mod.name)) {
              continue;
            }
            matchedRow = true;
            const modStats = Array.isArray(mod.stats) ? mod.stats : [];
            for (const statEntry of modStats) {
              if (
                statEntry &&
                typeof statEntry === 'object' &&
                typeof (statEntry as { statistic?: unknown }).statistic === 'string'
              ) {
                const statName = (statEntry as { statistic: string }).statistic
                  .trim()
                  .toLowerCase();
                if (attrSet.has(statName as (typeof exportAttributes)[number])) {
                  const val = Number((statEntry as { value?: unknown }).value) || 0;
                  totals[statName] = (totals[statName] || 0) + val;
                }
              }
            }
          }
          if (!matchedRow) {
            return undefined;
          }
          const fixed = fixedBySpecies[speciesKey];
          const residual: Record<string, number> = {};
          for (const attr of exportAttributes) {
            const diff = (totals[attr] || 0) - (fixed[attr] || 0);
            if (diff !== 0) {
              residual[attr] = diff;
            }
          }
          const residualKeys = Object.keys(residual);
          const rules = ruleBySpecies[speciesKey];
          const expectedCount = rules.reduce((sum, r) => sum + r.count, 0);
          if (residualKeys.length !== expectedCount) {
            return undefined;
          }
          const remaining = new Set(residualKeys);
          for (const rule of rules) {
            let matched = 0;
            for (const key of [...remaining]) {
              const allowed = rule.options === 'any' || rule.options.includes(key);
              if (allowed && residual[key] === rule.delta) {
                remaining.delete(key);
                matched += 1;
                if (matched === rule.count) {
                  break;
                }
              }
            }
            if (matched !== rule.count) {
              return undefined;
            }
          }
          return remaining.size === 0 ? residual : undefined;
        };

        const inferredSpeciesChoices = inferSpeciesAttributeChoices(identity.species, modifiers);
        if (inferredSpeciesChoices) {
          identity.speciesAttributeChoices = inferredSpeciesChoices;
        }

        if (attunements.length > 0) {
          equipment.attunements = attunements;
        }

        const sheetSnapshot: Record<string, unknown> = {
          derivedStats,
          modifiers,
        };
        if (Object.keys(calculations).length > 0) {
          sheetSnapshot.calculations = calculations;
        }
        if (abilityRows.length > 0) {
          sheetSnapshot.abilityRows = abilityRows;
        }
        const attackDie = asTrimmedString(values.attack_die);
        const checkDie = asTrimmedString(values.check_die);
        if (attackDie) {
          sheetSnapshot.attackDie = attackDie;
        }
        if (checkDie) {
          sheetSnapshot.checkDie = checkDie;
        }

        const spec = {
          schemaVersion: 1,
          name: asTrimmedString(values.character_name),
          source: 'roll20',
          identity,
          baseAttributes,
          attributeScaling,
          archetypes: [],
          rawArchetypes,
          feats,
          equipment,
          abilities: {
            maneuvers: [],
            spells: [],
            unmappedRaw,
          },
          sheetSnapshot,
        };

        setAttrs({ build_spec_json: JSON.stringify(spec, null, 2) });
      });
    });
  });
}
