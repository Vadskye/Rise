import type { CompiledActionIR } from '@src/compiler/lower/ir';
import type { BuildArchetypeChoice, BuildAugmentEntry } from '@src/builds/build_spec_types';
import { CharacterSheet } from '@src/character_sheet/character_sheet';
import {
  getCurrentCharacterSheet,
  setCurrentCharacterSheet,
  resetDefaultCharacterSheet,
  createCharacterSheetFromSnapshot,
} from '@src/character_sheet/current_character_sheet';
import { MonsterAttackUsageTime, SimpleValue } from '@src/character_sheet/sheet_worker';
import {
  RiseAlignment,
  RiseBaseClass,
  RiseCreatureOrigin,
  RiseCreatureType,
  RiseDebuff,
  RiseRole,
  RiseSize,
  RiseSpecialDefense,
  RiseWeaponTag,
  RiseTrait,
  isTrait,
  RiseAbilityDefinitionTag,
  RISE_DEFAULT_TRAITS,
  isMonsterRole,
} from '@src/character_sheet/rise_data';
import {
  RiseCraftSkill,
  RiseJumpDistance,
  RiseKnowledgeSkill,
  RiseSkill,
  isCraftSkill,
  isKnowledgeSkill,
} from '@src/core_mechanics/skills';
import { RiseAttribute, RiseAttributeModifier, RiseDefense } from '@src/core_mechanics/attributes';
import { getManeuverByName, getWeaponMultByRank } from '@src/abilities/combat_styles';
import { getSpellByName, SphereName } from '@src/abilities/mystic_spheres';
import { MonsterWeapon, isManufactured, getWeaponTags } from '@src/monsters/weapons';
import {
  ActiveAbility,
  ActiveAbilityRank,
  PassiveAbility,
  ActiveAbilityScaling,
  SimulatorReadyAttack,
  isStrikeAbility,
} from '@src/abilities';
import { DamageScaling } from '@src/core_mechanics/damage_scaling';
import { DicePool } from '@src/core_mechanics/dice_pool';
import * as format from '@src/latex/format';
import { KNOWLEDGE_BY_ORIGIN, KNOWLEDGE_BY_TYPE } from './knowledge';
import {
  getArmorBaseDefinition,
  isBodyArmor,
  isShield,
  BodyArmor,
  Shield,
  getShieldDefense,
  lookupArmorKindByName,
} from '@src/equipment/armor';
import { alchemicalItems } from '@src/equipment/data/consumables/alchemical_items';
import { getPoisonByName } from '@src/equipment/poison';
import { EquippedItem, getUpgradeItems } from '@src/equipment/types';
import {
  combineDescriptions,
  parseConsumableDescription,
} from '@src/equipment/equipment_abilities';

export type TargetSelectionLogic = 'Random' | 'Ordered' | 'Vulnerable';

// TODO: this should probably be in a `knowledge.ts` file
export interface KnowledgeResultConfig {
  easy?: string;
  normal?: string;
  hard?: string;
  legendary?: string;
  monsterLevel: number;
  monsterRank?: number;
  monsterName: string;
  relevantKnowledges: RiseSkill[];
}

// These have unique typedefs beyond the standard string/number/bool
type CustomCreatureProperty =
  | 'base_class'
  | 'creature_origin'
  | 'creature_type'
  | 'creature_types'
  | 'role'
  | 'size';

type NumericCreatureProperty =
  | 'accuracy'
  | 'accuracy_with_strikes'
  | 'brawling_accuracy'
  | 'character_rank'
  | 'land_speed'
  | 'level'
  | 'hit_points'
  | 'durability'
  | 'injury_point'
  | 'magical_power'
  | 'magical_power_permanent_modifier'
  | 'magical_power_attuned_modifier'
  | 'mundane_power'
  | 'mundane_power_permanent_modifier'
  | 'mundane_power_attuned_modifier'
  | 'speed'
  | 'vital_rolls'
  | 'weapon_dice_increment'
  | 'maximum_stamina'
  | 'attunement_points'
  | 'initiative'
  | 'all_checks'
  | 'all_defenses'
  | 'all_skills'
  | 'body_armor_defense'
  | 'body_armor_durability'
  | 'body_armor_speed'
  | 'body_armor_vital_rolls'
  | 'body_armor_dex_skill_modifier'
  | 'shield_defense'
  | RiseAttribute
  | RiseAttributeModifier
  | RiseDefense
  | RiseSkill
  | RiseJumpDistance;
type StringCreatureProperty =
  | 'body_armor_name'
  | 'description'
  | 'monster_type'
  | 'name'
  | 'shield_name'
  | 'weapon_0_name'
  | 'weapon_1_name'
  | 'weapon_2_name'
  | 'weapon_3_name'
  | 'body_armor_usage_class'
  | CreatureKnowledgeResult
  | CalcExplanation
  | RiseSpecialDefense
  | CustomMovementSpeed
  | CustomSense;
type BooleanCreatureProperty = 'has_art' | 'elite' | 'is_monster' | RiseDebuff;
type CalcExplanation =
  | 'armor_defense_explanation'
  | 'brawn_explanation'
  | 'fortitude_explanation'
  | 'magical_power_explanation'
  | 'mental_explanation'
  | 'mundane_power_explanation'
  | 'reflex_explanation'
  | 'speed_explanation';

// TODO: this is poorly organized in the sheet. Senses and speeds are both
// grouped under the `movement_speed_i_name` bucket.
export type CustomMovementSpeed =
  | 'movement_speed_0_name'
  | 'movement_speed_1_name'
  | 'movement_speed_2_name'
  | 'movement_speed_3_name';
export type CustomSense = 'sense_0_name' | 'sense_1_name' | 'sense_2_name' | 'sense_3_name';

export type CreatureKnowledgeResult =
  | 'knowledge_result_easy'
  | 'knowledge_result_normal'
  | 'knowledge_result_hard'
  | 'knowledge_result_legendary';
export interface KnowledgeResultsConfig {
  easy?: string;
  normal?: string;
  hard?: string;
  legendary?: string;
}

export type CreaturePropertyMap = {
  alignment: RiseAlignment;
  base_class: RiseBaseClass;
  creature_origin: RiseCreatureOrigin;
  creature_types: RiseCreatureType[];
  role: RiseRole;
  size: RiseSize;
} & Record<NumericCreatureProperty, number> &
  Record<StringCreatureProperty, string> &
  Record<BooleanCreatureProperty, boolean>;

export type CreatureRequiredProperties =
  | 'alignment'
  | 'base_class'
  | 'elite'
  | 'creature_origin'
  | 'creature_types'
  | 'size'
  | 'level';

export type CreatureRequiredPropertyMap = Pick<CreaturePropertyMap, CreatureRequiredProperties>;

type CreatureProperty =
  | CustomCreatureProperty
  | BooleanCreatureProperty
  | NumericCreatureProperty
  | StringCreatureProperty;

// These are the defenses as displayed in attacks, not the defense statistics on
// characters
export type RiseDefenseHumanReadable = 'Armor' | 'Brawn' | 'Fortitude' | 'Reflex' | 'Mental';

export type ModifierSectionType = 'permanent' | 'attuned' | 'legacy' | 'temporary';

export interface ModifierRowEffect {
  statistic: string;
  value: number;
}

export interface ModifierRow {
  rowId: string;
  name: string;
  isActive?: SimpleValue;
  effects: ModifierRowEffect[];
}

export interface CustomModifierConfig {
  immune?: string;
  resistant?: string;
  name?: string;
  numericEffects?: CustomModifierNumericEffect[];
  vulnerable?: string;
}

export interface SimpleModifierConfig {
  name: string;
  statistic: NumericCreatureProperty;
  value: number;
}

export interface CustomModifierNumericEffect {
  modifier: number;
  statistic: NumericCreatureProperty;
}

// TODO: Does this need a `type`?
export type MonsterAbilityOptions = MonsterNonweaponAbilityOptions & {
  weapon?: MonsterWeapon;
};

export type AddManeuverOptions = MonsterAbilityOptions & {
  /** When false, omit implicit Mighty Maneuver `scaling: 'damage'` inference. Defaults to true. */
  defaultScaling?: boolean;
};

export interface MonsterNonweaponAbilityOptions {
  displayName?: string;
  isMagical?: boolean; // Spells default to true, maneuvers default to false
  tags?: RiseAbilityDefinitionTag[];
  usageTime?: MonsterAttackUsageTime;
}

interface NonScaledCustomMonsterAbility extends Omit<
  ActiveAbility,
  'isMagical' | 'kind' | 'rank' | 'roles' | 'scaling'
> {
  isMagical?: boolean;
  usageTime?: MonsterAttackUsageTime;
}

// If you provide `scaling`, you must also provide `rank`. Most monster abilities will
// provide neither.
interface ScaledCustomMonsterAbility extends NonScaledCustomMonsterAbility {
  rank: ActiveAbilityRank;
  scaling: ActiveAbilityScaling;
}

export type CustomMonsterAbility = NonScaledCustomMonsterAbility | ScaledCustomMonsterAbility;

export interface PoisonDefinition {
  accuracyModifier?: number;
  injury: boolean;
  it: string;
  name: string;
}

// A creature wraps a CharacterSheet, exposing only more user-friendly functions.
// This means that "normal" typescript code shouldn't have to grapple with the complexity
// of, say, repeating abilities in Roll20.
export class Creature implements CreaturePropertyMap {
  private sheet: CharacterSheet;
  private activeAbilities: Record<string, ActiveAbility>;
  // Only used by CombatScenario
  public targetPreference: TargetSelectionLogic = 'Ordered';
  public simulatorAttacks?: SimulatorReadyAttack[];
  public compiledArchetypeActions?: readonly CompiledActionIR[];
  private archetypes: BuildArchetypeChoice[] = [];
  private augments: BuildAugmentEntry[] = [];
  private cachedProperties: Partial<CreaturePropertyMap> = {};

  constructor(sheet: CharacterSheet) {
    this.sheet = sheet;
    this.activeAbilities = {};
  }

  private clearCache() {
    this.cachedProperties = {};
  }

  public clone(newName: string): Creature {
    const newSheet = createCharacterSheetFromSnapshot(newName, this.sheet);
    const newCreature = new Creature(newSheet);
    newCreature.activeAbilities = { ...this.activeAbilities };
    newCreature.targetPreference = this.targetPreference;
    if (this.compiledArchetypeActions) {
      newCreature.compiledArchetypeActions = [...this.compiledArchetypeActions];
    }
    newCreature.archetypes = this.archetypes.map((entry) => ({ ...entry }));
    newCreature.augments = this.augments.map((entry) => ({ ...entry }));
    return newCreature;
  }

  public getAugments(): readonly BuildAugmentEntry[] {
    return this.augments.map((entry) => ({ ...entry }));
  }

  public setAugments(augments: readonly BuildAugmentEntry[]): void {
    this.augments = augments.map((entry) => ({ ...entry }));
  }

  public getArchetypes(): readonly BuildArchetypeChoice[] {
    return this.archetypes.map((entry) => ({ ...entry }));
  }

  public setArchetypes(archetypes: readonly BuildArchetypeChoice[]): void {
    this.archetypes = archetypes.map((entry) => ({ ...entry }));
    const slotCount = 4;
    const sheetProps: Record<string, SimpleValue> = {};
    for (let i = 0; i < slotCount; i++) {
      const entry = this.archetypes[i];
      sheetProps[`archetype_name_${i}`] = entry ? entry.archetype : '';
      sheetProps[`archetype_rank_${i}`] = entry ? entry.rank : 0;
    }
    this.sheet.setProperties(sheetProps);
  }

  public autoClone(): Creature {
    return this.clone(`${this.name}_clone_${Math.random().toString(36).substring(7)}`);
  }

  get id(): string {
    return this.sheet.characterName;
  }

  static new() {
    const sheet = resetDefaultCharacterSheet();
    return new this(sheet);
  }

  // If a sheet with this name already exists, it will use the existing sheet with that
  // name.
  static fromName(name: string): Creature {
    setCurrentCharacterSheet(name);
    const sheet = getCurrentCharacterSheet();
    return new this(sheet);
  }

  getRelevantPower(isMagical: boolean) {
    return isMagical ? this.magical_power : this.mundane_power;
  }

  // This is the Knowledge skill used to learn more about the creature, not the creature's
  // own knowledge skills.
  // TODO: redesign creature types and tags; plants should use knowledge (nature), etc.
  getRelevantKnowledge(): RiseKnowledgeSkill {
    const knowledgeFromOrigin = KNOWLEDGE_BY_ORIGIN[this.creature_origin];
    let knowledgeFromType: RiseKnowledgeSkill | undefined;
    for (const type of this.creature_types) {
      if (KNOWLEDGE_BY_TYPE[type]) {
        knowledgeFromType = KNOWLEDGE_BY_TYPE[type];
        break;
      }
    }
    const defaultKnowledge = knowledgeFromType || knowledgeFromOrigin;

    if (!defaultKnowledge) {
      throw new Error(
        `Unable to get relevant knowledge for creature ${this.name} with origin ${this.creature_origin} and types ${this.creature_types.join(', ')}.`,
      );
    }
    // TODO: return more than one valid knowledge skill. For now, just return the first
    // that matches, which is dumb.

    return defaultKnowledge;
  }

  getTrainedSkillNames(): RiseSkill[] {
    return this.sheet.getRepeatingSectionValues('trainedskills', 'trained_skill') as RiseSkill[];
  }

  getTrainedCraftSkillNames(): RiseCraftSkill[] {
    return this.getTrainedSkillNames().filter(isCraftSkill);
  }

  getTrainedKnowledgeSkillNames(): RiseKnowledgeSkill[] {
    return this.getTrainedSkillNames().filter(isKnowledgeSkill);
  }

  hasTrainedSkill(skillName: RiseSkill): boolean {
    return this.getTrainedSkillNames().includes(skillName);
  }

  // TODO: Is there a way to make the return type only match the keys provided in
  // propertyNames?
  getPropertyValues(propertyNames: readonly CreatureProperty[]): Partial<CreaturePropertyMap> {
    // We can't make these types match neatly. That's the point of this wrapper.
    return this.sheet.getPropertyValues(propertyNames) as Partial<CreaturePropertyMap>;
  }

  private getPropertyValue<T extends keyof CreaturePropertyMap>(
    propertyName: T,
  ): CreaturePropertyMap[T] {
    if (this.cachedProperties[propertyName] !== undefined) {
      return this.cachedProperties[propertyName] as CreaturePropertyMap[T];
    }
    const value = this.sheet.getPropertyValues([propertyName])[propertyName];
    this.cachedProperties[propertyName] = value as CreaturePropertyMap[T];
    return value as CreaturePropertyMap[T];
  }

  getSheetForTesting(): CharacterSheet {
    return this.sheet;
  }

  // This is "set" instead of "add" because it overwrites any existing equipment.
  // By default, any manufactured weapons specified in maneuvers are automatically
  // included in the creature's equipment using `addWeapon`, and armor can be set with
  // `setEquippedArmorName`, so you don't normally need to use this.
  // This function is primarily useful for defining creatures that have equipment that
  // doesn't match their maneuvers for some weird reason.
  setEquipment(items: EquippedItem[]) {
    let weaponIndex = 0;
    let foundShield = false;
    for (const item of items) {
      if (isBodyArmor(item)) {
        this.setProperties({ body_armor_name: item });
      } else if (isShield(item)) {
        foundShield = true;
        this.setProperties({
          shield_name: item,
          shield_defense: getShieldDefense(item),
        });
      } else {
        const key = `weapon_${weaponIndex}_name`;
        this.setProperties({ [key]: item });
        weaponIndex += 1;
      }
    }
    if (!foundShield) {
      this.setProperties({ shield_name: '', shield_defense: 0 });
    }
    // Clear any remaining weapons
    while (weaponIndex <= 3) {
      this.setProperties({ [`weapon_${weaponIndex}_name`]: '' });
      weaponIndex += 1;
    }
  }

  setEquippedArmorName({ bodyArmor, shield }: { bodyArmor?: BodyArmor; shield?: Shield }) {
    if (bodyArmor) {
      this.setProperties({ body_armor_name: bodyArmor });
    }
    if (shield) {
      this.setProperties({
        shield_name: shield,
        shield_defense: getShieldDefense(shield),
      });
    }
  }

  setEquippedArmorEffects({ bodyArmor, shield }: { bodyArmor?: BodyArmor; shield?: Shield }) {
    if (bodyArmor) {
      const kind = lookupArmorKindByName(bodyArmor);
      if (kind) {
        const def = getArmorBaseDefinition(kind);
        this.setProperties({
          body_armor_defense: def.defense,
          body_armor_durability: def.durability,
          body_armor_speed: def.speedModifier,
          body_armor_vital_rolls: def.vitalRolls,
          body_armor_usage_class: def.usageClass,
          body_armor_dex_skill_modifier: def.dexSkillModifier,
        });
      }
    }
    if (shield) {
      const kind = lookupArmorKindByName(shield);
      if (kind) {
        const def = getArmorBaseDefinition(kind);
        this.setProperties({
          shield_defense: def.defense,
        });
      }
    }
  }

  // This skips over existing weapons to make sure it's an additive process.
  // Adding a copy of an existing weapon is a no-op unless `allowDuplicate` is true.
  addWeapon(weapon: MonsterWeapon, options?: { allowDuplicate?: boolean }) {
    for (let weaponIndex = 0; weaponIndex <= 20; weaponIndex++) {
      const key = `weapon_${weaponIndex}_name`;
      const existingWeapon = this.sheet.getPropertyValue(key);
      if (existingWeapon === weapon && !options?.allowDuplicate) {
        return;
      } else if (!existingWeapon) {
        this.setProperties({ [key]: weapon });
        return;
      }
    }
    throw new Error(`Creature ${this.name}: Creatures shouldn't have more than 20 weapons.`);
  }

  getEquipment(): EquippedItem[] {
    // We use this as the return ordering
    const keys = [
      'body_armor_name',
      'shield_name',
      'weapon_0_name',
      'weapon_1_name',
      'weapon_2_name',
      'weapon_3_name',
    ];
    const equippedItemMap = this.sheet.getPropertyValues(keys);
    return keys.map((key) => equippedItemMap[key]).filter(Boolean) as EquippedItem[];
  }

  explainProperty(propertyName: keyof CreaturePropertyMap) {
    const propertyValue = this.getPropertyValue(propertyName);
    if (propertyValue === undefined) {
      throw new Error(`Cannot explain nonexistant property: ${propertyName}`);
    }

    const explanationName = ({
      armor: 'armor_defense_explanation',
    }[propertyName as string] || `${propertyName}_explanation`) as keyof CreaturePropertyMap;
    const explanationValue = this.getPropertyValue(explanationName);
    if (explanationValue === undefined) {
      throw new Error(
        `Cannot explain nonexistant property or explanation: ${propertyName} ${explanationName}`,
      );
    }

    return `${propertyValue} =  ${explanationValue}`;
  }

  getCommonExplanations() {
    return {
      armor: this.explainProperty('armor_defense'),
      brawn: this.explainProperty('brawn'),
      fortitude: this.explainProperty('fortitude'),
      mental: this.explainProperty('mental'),
      reflex: this.explainProperty('reflex'),
      speed: this.explainProperty('speed'),
    };
  }

  // Use this instead of directly setting `this.activeAbilities` to get some standard
  // logic.
  addActiveAbility(ability: ActiveAbility) {
    if (ability.weapon && isManufactured(ability.weapon)) {
      this.addWeapon(ability.weapon);
    }
    if (this.activeAbilities[ability.name]) {
      console.warn(`Creature ${this.name}: Overwriting existing ability '${ability.name}'`);
    }
    // Monsters ignore personal stamina
    if (ability.cost && /^One \\glossterm\{stamina\}(?!\s+from\b)/i.test(ability.cost)) {
      delete ability.cost;
    }
    this.activeAbilities[ability.name] = ability;
  }

  // `displayName` is used if we want to use the mechanical effects of an existing
  // maneuver, but to display it in the book with a different name.
  addManeuver(
    maneuverName: string,
    {
      displayName,
      isMagical,
      tags,
      usageTime,
      weapon,
      defaultScaling = true,
    }: AddManeuverOptions = {},
  ) {
    const baseManeuver = getManeuverByName(maneuverName);

    // Maneuvers almost never have defined scaling in their base definitions.
    // In the character calculation engine, we assume strike maneuvers scale with rank
    // (+2 extra damage per excess rank). This is equivalent to assuming every maneuver
    // uses the Mighty Maneuver augment, because choosing specific archetype augments
    // is outside the scope of the calculation engine.
    let scaling: ActiveAbilityScaling | null = baseManeuver.scaling ?? null;
    if (defaultScaling && !scaling) {
      if (isStrikeAbility({ weapon, effect: baseManeuver.effect })) {
        scaling = 'strike_damage';
      } else if (/damagerank/.test(baseManeuver.effect || '')) {
        // Maneuvers that deal fixed damage should scale that.
        scaling = 'damage';
      }
    }
    this.addActiveAbility({
      kind: 'maneuver',
      ...(scaling ? { scaling } : {}),
      tags,
      ...baseManeuver,
      name: displayName || maneuverName,
      isMagical: Boolean(isMagical),
      weapon,
      // We don't want to override the original maneuver's usage time
      ...(usageTime ? { usageTime } : {}),
    });
  }

  addGrapplingStrike(
    weapon: MonsterWeapon,
    { displayName, isMagical, tags, usageTime }: MonsterNonweaponAbilityOptions = {},
  ) {
    displayName = displayName || `Grappling ${format.titleCase(weapon)}`;

    // TODO: what is the correct effective rank for this? It should do less damage than
    // a normal strike, but how much?
    const effectiveRank = Math.max(1, this.calculateRank() - 1);
    const maneuver = getWeaponMultByRank(effectiveRank);
    maneuver.effect += `
        \\hit If your attack result also hits the target's Brawn defense, it is \\grappled.
        \\crit If your attack result is also a critical hit against the target's Brawn defense, you control the grapple.
      `;
    maneuver.tags = maneuver.tags || [];
    if (tags) {
      maneuver.tags = maneuver.tags.concat(tags);
    }
    maneuver.tags.push('Size-Based');

    this.addActiveAbility({
      kind: 'maneuver',
      ...maneuver,
      name: displayName,
      isMagical: Boolean(isMagical),
      usageTime,
      weapon,
    });
  }

  addPoisonousStrike(
    weapon: MonsterWeapon,
    poison: PoisonDefinition,
    { displayName, isMagical, tags, usageTime }: MonsterNonweaponAbilityOptions = {},
  ) {
    displayName = displayName || `Venomous ${format.titleCase(weapon)}`;

    // TODO: what is the correct effective rank for this? It should do less damage than
    // a normal strike, but how much?
    const effectiveRank = Math.max(1, this.calculateRank() - 1);
    const maneuver = getWeaponMultByRank(effectiveRank);
    const poisonTrigger = poison.injury ? '\\injury' : '\\hit';
    if (poison.it.trimEnd().slice(-1) !== '.') {
      console.warn(`Ability ${this.name}.${displayName}: poison.it should end with a period`);
    }
    const cleanPoisonName = poison.name.replace(/^Poison,\s*/i, '').toLowerCase();
    maneuver.effect += `
        ${poisonTrigger} The target becomes \\glossterm{poisoned} by ${cleanPoisonName}.
          The poison's accuracy is $accuracy${formatNumericModifier(poison.accuracyModifier)}.
          It ${poison.it}
      `;

    this.addActiveAbility({
      kind: 'maneuver',
      tags,
      ...maneuver,
      name: displayName,
      isMagical: Boolean(isMagical),
      usageTime,
      weapon,
    });
  }

  addStandardPoisonousStrike(
    weapon: MonsterWeapon,
    poisonName: string,
    options: MonsterNonweaponAbilityOptions = {},
  ) {
    const poisonDef = getPoisonByName(poisonName);
    if (!poisonDef) {
      this.throwError(`Could not find poison '${poisonName}'`);
      return;
    }
    const cleanPoisonName = poisonDef.name.replace(/^Poison,\s*/i, '');
    const displayName = options.displayName || cleanPoisonName;

    this.addPoisonousStrike(weapon, poisonDef, {
      ...options,
      displayName,
    });
  }

  addWeaponMult(
    weapon: MonsterWeapon,
    { displayName, isMagical, tags, usageTime }: MonsterNonweaponAbilityOptions = {},
  ) {
    displayName = displayName || format.titleCase(weapon);
    this.addActiveAbility({
      kind: 'maneuver',
      tags,
      ...getWeaponMultByRank(this.calculateRank()),
      name: displayName,
      isMagical: Boolean(isMagical),
      usageTime,
      weapon,
    });
  }

  addLatchOn(
    weapon: MonsterWeapon,
    { displayName, isMagical, tags, usageTime }: MonsterNonweaponAbilityOptions = {},
  ) {
    displayName = displayName || format.titleCase(weapon);
    const maneuver = getWeaponMultByRank(this.calculateRank());
    const dv = 10 + this.strength;
    maneuver.effect += `
      \\hit The $name becomes \\glossterm{attached} to the target.
      It can be removed forcibly with a \\glossterm{difficulty value} ${dv} Might check as a \\glossterm{minor action}.
    `;
    this.addActiveAbility({
      kind: 'maneuver',
      tags,
      ...getWeaponMultByRank(this.calculateRank()),
      name: displayName,
      isMagical: Boolean(isMagical),
      usageTime,
      weapon,
    });
  }

  addSneakAttack(
    weapon: MonsterWeapon,
    { displayName, isMagical, tags, usageTime }: MonsterNonweaponAbilityOptions = {},
  ) {
    const maybeRanged = getWeaponTags(weapon).some((tag) => /(Projectile|Thrown)/.test(tag))
      ? 'Ranged '
      : '';
    displayName = displayName || 'Sneak Attack';
    this.addActiveAbility({
      kind: 'maneuver',
      tags,
      ...getManeuverByName(`${maybeRanged}Sneak Attack ${this.calculateRank()}`),
      name: displayName,
      isMagical: Boolean(isMagical),
      usageTime,
      weapon,
    });
  }

  addSpell(
    spellName: string,
    { displayName, isMagical, tags, usageTime, weapon }: MonsterAbilityOptions = {},
  ) {
    const spell = getSpellByName(spellName);
    this.addActiveAbility({
      kind: 'spell',
      tags,
      ...spell,
      rank: spell.rank ?? 0,
      name: displayName || spellName,
      isMagical: isMagical === undefined ? true : isMagical,
      weapon,
      // We don't want to override the original spell's usage time
      ...(usageTime ? { usageTime } : {}),
    });
  }

  addCustomManeuver(maneuver: CustomMonsterAbility) {
    this.addActiveAbility({
      rank: this.calculateRank(),
      ...maneuver,
      kind: 'maneuver',
      isMagical: maneuver.isMagical === undefined ? false : maneuver.isMagical,
      roles: [],
    });
  }

  addCustomSpell(spell: CustomMonsterAbility) {
    this.addActiveAbility({
      rank: this.calculateRank(),
      ...spell,
      kind: 'spell',
      isMagical: spell.isMagical === undefined ? true : spell.isMagical,
      roles: [],
    });
  }

  addThrowItem(itemName: string, options: MonsterNonweaponAbilityOptions = {}) {
    const baseTool = alchemicalItems().find(
      (tool) => tool.item.name.toLowerCase() === itemName.toLowerCase(),
    );
    if (!baseTool) {
      this.throwError(`Could not find alchemical item '${itemName}'`);
      return;
    }

    const baseItem = baseTool.item;
    const itemRank = (this.calculateRank() - 1) as ActiveAbilityRank;

    const upgrades = getUpgradeItems(baseItem);
    const eligibleUpgrades = upgrades.filter((up) => up.rank <= itemRank);

    const activeItem =
      eligibleUpgrades.length > 0 ? eligibleUpgrades[eligibleUpgrades.length - 1] : baseItem;

    const name = options.displayName || baseItem.name;
    const itemTags = activeItem.tags || [];
    const mergedTags = Array.from(
      new Set([...itemTags, ...(options.tags || [])]),
    ) as RiseAbilityDefinitionTag[];

    let description = baseItem.description.trim();
    if (activeItem !== baseItem) {
      description = combineDescriptions(description, activeItem.description.trim());
    }

    const parsed = parseConsumableDescription(description);

    const isHalfOnMiss =
      parsed.miss?.toLowerCase().replace(/\s+/g, ' ').trim().replace(/\.$/, '') === 'half damage';

    const maneuver: ActiveAbility = {
      kind: 'maneuver',
      name,
      isMagical: options.isMagical !== undefined ? options.isMagical : false,
      rank: itemRank,
      roles: [],
      tags: mergedTags,
      attack: {
        targeting: parsed.targeting,
        hit: parsed.hit || '',
        ...(parsed.injury ? { injury: parsed.injury } : {}),
        ...(parsed.crit ? { crit: parsed.crit } : {}),
        ...(isHalfOnMiss ? { halfOnMiss: true } : parsed.miss ? { miss: parsed.miss } : {}),
      },
    };

    if (options.usageTime) {
      maneuver.usageTime = options.usageTime;
    }

    this.addActiveAbility(maneuver);
  }

  // Arbitrary names are ignored when generating LaTeX. However, names that match standard
  // trait definitions are displayed.
  addCustomModifier(config: CustomModifierConfig) {
    if (config.numericEffects && config.numericEffects.length > 3) {
      throw new Error(
        `We only support a maximum of three numeric effects per custom modifier (${config.name}).`,
      );
    }

    const prefix = `repeating_permanentmodifiers_${this.sheet.generateRowId()}`;
    const attrs: Record<string, string | number | undefined> = {
      [`${prefix}_immune`]: config.immune,
      [`${prefix}_resistant`]: config.resistant,
      [`${prefix}_vulnerable`]: config.vulnerable,
      [`${prefix}_name`]: config.name || 'Invisible',
    };
    if (config.numericEffects) {
      for (let i = 0; i < config.numericEffects.length; i++) {
        attrs[`${prefix}_statistic${i}`] = config.numericEffects[i].statistic;
        attrs[`${prefix}_value${i}`] = config.numericEffects[i].modifier;
      }
    }
    this.setProperties(attrs);
  }

  addSimpleModifier(config: SimpleModifierConfig) {
    this.addCustomModifier({
      name: config.name,
      numericEffects: [
        {
          modifier: config.value,
          statistic: config.statistic,
        },
      ],
    });
  }

  addPassiveAbility({ name, effect, isMagical }: PassiveAbility) {
    const prefix = `repeating_passiveabilities_${this.sheet.generateRowId()}`;
    this.setProperties({
      [`${prefix}_ability_name`]: name,
      [`${prefix}_is_magical`]: Boolean(isMagical),
      [`${prefix}_ability_effects`]: effect,
    });
  }

  getPassiveAbilities(): PassiveAbility[] {
    return this.sheet
      .getRepeatingSection('passiveabilities')
      .getValuesFromAllRows(['ability_name', 'ability_effects', 'is_magical'])
      .map((ability) => {
        return {
          name: ability.ability_name as string,
          isMagical: Boolean(ability.is_magical),
          effect: ability.ability_effects as string,
        };
      });
  }

  addRituals(spheres: SphereName[], displayName?: string) {
    const sphereNames = format.joinStringList(spheres.map((s) => `\\sphere{${s.toLowerCase()}}`));
    this.addPassiveAbility({
      name: displayName || 'Rituals',
      effect: `
        The $name can perform any ritual of rank ${this.calculateRank()} or lower from the ${sphereNames} mystic spheres.
        It does not need to reduce its \\glossterm{stamina} to perform those rituals.
      `,
      isMagical: true,
    });
  }

  getModifierNames(): string[] {
    return this.sheet.getRepeatingSectionValues('permanentmodifiers', 'name') as string[];
  }

  getModifierRows(modType: ModifierSectionType): ModifierRow[] {
    const repSection = this.sheet.getRepeatingSection(`repeating_${modType}modifiers`);
    return repSection.getRowIds().map((rowId) => {
      const effects: ModifierRowEffect[] = [];
      for (let i = 0; i < 3; i++) {
        const stat = repSection.getRowValue(rowId, `statistic${i}`);
        const val = repSection.getRowValue(rowId, `value${i}`);
        if (stat) {
          effects.push({ statistic: String(stat), value: Number(val) });
        }
      }
      return {
        rowId,
        name: String(repSection.getRowValue(rowId, 'name') ?? ''),
        isActive: repSection.getRowValue(rowId, 'is_active'),
        effects,
      };
    });
  }

  getStandardTraits(): RiseTrait[] {
    return this.getModifierNames().filter(isTrait);
  }

  addImmunity(immuneTo: string) {
    this.addCustomModifier({
      immune: immuneTo,
    });
  }

  addResistant(resistantTo: string) {
    this.addCustomModifier({
      resistant: resistantTo,
    });
  }

  addVulnerability(vulnerableTo: string) {
    this.addCustomModifier({
      vulnerable: vulnerableTo,
    });
  }

  // TODO: This isn't currently very structured in the sheet.
  addCustomMovementSpeed(speed: string) {
    // TODO: add a regex to validate that speeds look reasonable
    for (let i = 0; i < 4; i++) {
      const key = `movement_speed_${i}_name` as CustomMovementSpeed;
      if (!this.getPropertyValues([key])[key]) {
        this.setProperties({
          [key]: speed,
        });
        return;
      }
    }
  }

  getCustomMovementSpeeds(): string[] {
    return [
      this.movement_speed_0_name,
      this.movement_speed_1_name,
      this.movement_speed_2_name,
      this.movement_speed_3_name,
    ].filter((val) => val !== undefined);
  }

  // TODO: This isn't currently very structured in the sheet.
  addCustomSense(sense: string) {
    // TODO: add a regex to validate that senses look reasonable
    for (let i = 0; i < 4; i++) {
      const key = `sense_${i}_name` as CustomSense;
      if (!this.getPropertyValues([key])[key]) {
        this.setProperties({
          [key]: sense,
        });
        return;
      }
    }
  }

  getCustomSenses(): string[] {
    return [this.sense_0_name, this.sense_1_name, this.sense_2_name, this.sense_3_name].filter(
      (val) => val !== undefined,
    );
  }

  getKnowledgeResultConfig(): KnowledgeResultConfig {
    return {
      easy: this.knowledge_result_easy,
      normal: this.knowledge_result_normal,
      hard: this.knowledge_result_hard,
      legendary: this.knowledge_result_legendary,
      monsterLevel: this.level,
      monsterRank: this.calculateRank(),
      monsterName: this.name,
      // TODO: calculate multiple relevant knowledges based on traits
      relevantKnowledges: [this.getRelevantKnowledge()],
    };
  }

  hasKnowledgeResults(): boolean {
    return Boolean(
      this.knowledge_result_easy ||
      this.knowledge_result_normal ||
      this.knowledge_result_hard ||
      this.knowledge_result_legendary,
    );
  }

  addTrait(traitName: RiseTrait) {
    const modifier: CustomModifierConfig = { name: traitName };

    if (this.hasTrait(traitName)) {
      console.warn(`${this.name}: Adding trait '${traitName}' that already exists.`);
      return;
    }

    switch (traitName) {
      case 'incorporeal':
        this.addTrait('floating');
        modifier.immune = '\\atCreation, \\atManifestation, \\glossterm{mundane}';
        modifier.numericEffects = [{ modifier: 5, statistic: 'stealth' }];
        break;
      case 'mindless':
        modifier.immune = '\\atCompulsion, \\atEmotion';
        break;
      case 'multipedal':
        modifier.numericEffects = [
          { modifier: 5, statistic: 'poise' },
          { modifier: 10, statistic: 'speed' },
        ];
        modifier.immune = 'Trip';
        break;
      case 'legless':
        // `getMovementComponents` also prevents jump distance from showing up.
        modifier.immune = 'Prone';
        break;
      case 'nonliving':
        modifier.immune = 'Life, Poison';
        break;
      case 'quadrupedal':
        modifier.numericEffects = [{ modifier: 10, statistic: 'speed' }];
        modifier.resistant = 'Trip';
        break;
      case 'swarm':
        // Swarm effects are too complicated to just use a modifier; we need a whole passive ability.
        this.addPassiveAbility({
          name: 'Swarm',
          isMagical: false,
          effect: `
            The ${this.name.toLowerCase()} can freely share space with non-swarm creatures.
            It gains a +4 bonus to defenses against targeted abilities that only target it once.
            However, it takes a -4 penalty to defenses against area abilities.
          `,
        });
    }
    this.addCustomModifier(modifier);
  }

  hasTrait(traitName: RiseTrait): boolean {
    return this.getModifierNames().includes(traitName);
  }

  getActiveAbilities(): ActiveAbility[] {
    return Object.values(this.activeAbilities);
  }

  getActiveAbility(name: string): ActiveAbility | null {
    return this.activeAbilities[name] || null;
  }

  // Intended for combat testing; not used during regular book compilation.
  resetActiveAbilities() {
    this.activeAbilities = {};
  }

  setRequiredProperties(properties: CreatureRequiredPropertyMap) {
    let monster_type: string | undefined;
    if (properties.elite) {
      monster_type = 'elite';
    } else if (isMonsterRole(properties.base_class)) {
      monster_type = 'normal';
    }
    this.setProperties({
      monster_type,
      ...properties,
    });

    // TODO: this is a bit of a hack, since it's possible to define a monster as being
    // elite without calling this function. However, it's unlikely that we'd do that, so
    // this is fine for now.
    if (properties.elite) {
      this.addManeuver('Elite Cleanse');
    }

    // TODO: Currently, monsters can apply individual traits that would conflict with the
    // default traits here. If they do, the monster can end up with the modifiers from
    // both conflicting traits. To fix that, traits should be added to
    // `setRequiredProperties` instead of using `addTrait`.
    this.applyStandardTraits();
  }

  setProperties(properties: Partial<CreaturePropertyMap>) {
    setCurrentCharacterSheet(this.sheet.characterName);
    const sheetProperties: Record<string, SimpleValue> = {};
    for (const key of Object.keys(properties)) {
      if (key === 'creature_types') {
        const types = properties.creature_types;
        sheetProperties.creature_types = Array.isArray(types) ? types.join(', ') : '';
      } else {
        sheetProperties[key] = properties[key as keyof CreaturePropertyMap] as SimpleValue;
      }
    }
    this.sheet.setProperties(sheetProperties);
    this.clearCache();
  }

  // TODO: support missing attributes, such as for mindless creatures
  setBaseAttributes(attributes: number[]) {
    if (attributes.length !== 6) {
      throw new Error(`Invalid attributes array: ${attributes}`);
    }
    this.setProperties({
      strength_at_creation: attributes[0],
      dexterity_at_creation: attributes[1],
      constitution_at_creation: attributes[2],
      intelligence_at_creation: attributes[3],
      perception_at_creation: attributes[4],
      willpower_at_creation: attributes[5],
    });
  }

  setCharacterAttributeScaling(attribute1: RiseAttribute, attribute2: RiseAttribute) {
    const bonus = Math.floor((this.level + 3) / 6);

    if (bonus) {
      this.setProperties({
        [`${attribute1}_level_scaling`]: bonus,
        [`${attribute2}_level_scaling`]: bonus,
      });
    }
  }

  // These are the results of a Knowledge check about the creature, not the creature's own
  // trained knowledges.
  setKnowledgeResults(knowledgeResults: KnowledgeResultsConfig) {
    this.setProperties({
      knowledge_result_easy: knowledgeResults.easy,
      knowledge_result_normal: knowledgeResults.normal,
      knowledge_result_hard: knowledgeResults.hard,
      knowledge_result_legendary: knowledgeResults.legendary,
    });
  }

  // We currently don't provide a way to bulk *unset* trained skills; this function is
  // purely additive.
  setTrainedSkills(skillNames: RiseSkill[]) {
    const props: Record<string, string> = {};
    for (const skillName of skillNames) {
      const rowId = this.sheet.generateRowId();
      props[`repeating_trainedskills_${rowId}_trained_skill`] = skillName;
    }
    this.setProperties(props);
  }

  getSizeBasedSweepingTag(): RiseWeaponTag | null {
    return (
      {
        fine: null,
        diminutive: null,
        tiny: null,
        small: null,
        medium: null,
        large: null,
        huge: 'Sweeping (1)',
        gargantuan: 'Sweeping (2)',
        colossal: 'Sweeping (3)',
      } as const
    )[this.size];
  }

  throwError(message: string) {
    throw new Error(`Monster ${this.name}: ${message}`);
  }

  warn(message: string) {
    console.warn(`Monster ${this.name}: ${message}`);
  }

  static calculateRank(level: number): ActiveAbilityRank {
    return calculateRank(level);
  }

  calculateRank(): ActiveAbilityRank {
    return calculateRank(this.level);
  }

  // Getters
  public get alignment() {
    return this.getPropertyValue('alignment');
  }

  public get base_class() {
    return this.getPropertyValue('base_class');
  }

  public get creature_origin(): RiseCreatureOrigin {
    return this.getPropertyValue('creature_origin');
  }

  public get creature_types(): RiseCreatureType[] {
    const val: unknown = this.getPropertyValue('creature_types');
    if (typeof val === 'string' && val) {
      return val
        .split(',')
        .map((t) => t.trim().toLowerCase() as RiseCreatureType)
        .filter(Boolean);
    }
    if (Array.isArray(val) && val.length > 0) {
      return val as RiseCreatureType[];
    }
    // Fallback to legacy creature_type
    const legacyType: unknown = this.sheet.getPropertyValue('creature_type');
    if (legacyType) {
      return [legacyType as RiseCreatureType];
    }
    return [];
  }

  public isExactlyCreatureType(type: RiseCreatureType): boolean {
    return this.creature_types.length === 1 && this.creature_types[0] === type;
  }

  public get land_speed() {
    return this.getPropertyValue('land_speed');
  }

  public get level() {
    return this.getPropertyValue('level');
  }

  public get role() {
    return this.getPropertyValue('role');
  }

  public get size() {
    return this.getPropertyValue('size');
  }

  public get accuracy() {
    return this.getPropertyValue('accuracy');
  }

  public get accuracy_with_strikes() {
    return this.getPropertyValue('accuracy_with_strikes');
  }

  public get brawling_accuracy() {
    return this.getPropertyValue('brawling_accuracy');
  }

  public get durability() {
    return this.getPropertyValue('durability');
  }

  public get hit_points() {
    return this.getPropertyValue('hit_points');
  }

  public get injury_point() {
    return this.getPropertyValue('injury_point');
  }

  public get magical_power() {
    return this.getPropertyValue('magical_power');
  }

  public get magical_power_permanent_modifier() {
    return this.getPropertyValue('magical_power_permanent_modifier');
  }

  public get magical_power_attuned_modifier() {
    return this.getPropertyValue('magical_power_attuned_modifier');
  }

  public get mundane_power() {
    return this.getPropertyValue('mundane_power');
  }

  public get mundane_power_permanent_modifier() {
    return this.getPropertyValue('mundane_power_permanent_modifier');
  }

  public get mundane_power_attuned_modifier() {
    return this.getPropertyValue('mundane_power_attuned_modifier');
  }

  public get is_monster() {
    return this.getPropertyValue('is_monster');
  }

  public get maximum_stamina() {
    return this.getPropertyValue('maximum_stamina');
  }

  public get initiative() {
    return this.getPropertyValue('initiative');
  }

  public get all_checks() {
    return this.getPropertyValue('all_checks');
  }

  public get all_defenses() {
    return this.getPropertyValue('all_defenses');
  }

  public get all_skills() {
    return this.getPropertyValue('all_skills');
  }

  public get elite() {
    return this.getPropertyValue('elite');
  }

  public get strength() {
    return this.getPropertyValue('strength');
  }

  public calcDamageDice(scaling: DamageScaling, isMagical: boolean, isStrike: boolean): DicePool {
    const power = this.getRelevantPower(isMagical);
    const pool = scaling.scaledPool(power);
    if (isStrike) {
      // TODO: Port StrikeDamageDice modifier logic if needed.
      // For now, we assume no additional strike damage modifiers beyond scaling.
    }
    return pool;
  }

  public get dexterity() {
    return this.getPropertyValue('dexterity');
  }

  public get constitution() {
    return this.getPropertyValue('constitution');
  }

  public get intelligence() {
    return this.getPropertyValue('intelligence');
  }

  public get perception() {
    return this.getPropertyValue('perception');
  }

  public get willpower() {
    return this.getPropertyValue('willpower');
  }

  public get strength_at_creation() {
    return this.getPropertyValue('strength_at_creation');
  }

  public get strength_level_scaling() {
    return this.getPropertyValue('strength_level_scaling');
  }

  public get dexterity_at_creation() {
    return this.getPropertyValue('dexterity_at_creation');
  }

  public get dexterity_level_scaling() {
    return this.getPropertyValue('dexterity_level_scaling');
  }

  public get constitution_at_creation() {
    return this.getPropertyValue('constitution_at_creation');
  }

  public get constitution_level_scaling() {
    return this.getPropertyValue('constitution_level_scaling');
  }

  public get intelligence_at_creation() {
    return this.getPropertyValue('intelligence_at_creation');
  }

  public get intelligence_level_scaling() {
    return this.getPropertyValue('intelligence_level_scaling');
  }

  public get perception_at_creation() {
    return this.getPropertyValue('perception_at_creation');
  }

  public get perception_level_scaling() {
    return this.getPropertyValue('perception_level_scaling');
  }

  public get willpower_at_creation() {
    return this.getPropertyValue('willpower_at_creation');
  }

  public get willpower_level_scaling() {
    return this.getPropertyValue('willpower_level_scaling');
  }

  public get armor_defense() {
    return this.getPropertyValue('armor_defense');
  }

  public get brawn() {
    return this.getPropertyValue('brawn');
  }

  public get fortitude() {
    return this.getPropertyValue('fortitude');
  }

  public get reflex() {
    return this.getPropertyValue('reflex');
  }

  public get mental() {
    return this.getPropertyValue('mental');
  }

  public get speed() {
    return this.getPropertyValue('speed');
  }

  public get combined_jump_distance() {
    return this.getPropertyValue('combined_jump_distance');
  }

  public get horizontal_jump_distance() {
    return this.getPropertyValue('horizontal_jump_distance');
  }

  public get vertical_jump_distance() {
    return this.getPropertyValue('vertical_jump_distance');
  }

  public get athletics() {
    return this.getPropertyValue('athletics');
  }

  public get might() {
    return this.getPropertyValue('might');
  }

  public get poise() {
    return this.getPropertyValue('poise');
  }

  public get flexibility() {
    return this.getPropertyValue('flexibility');
  }

  public get perform() {
    return this.getPropertyValue('perform');
  }

  public get sleight_of_hand() {
    return this.getPropertyValue('sleight_of_hand');
  }

  public get stealth() {
    return this.getPropertyValue('stealth');
  }

  public get endurance() {
    return this.getPropertyValue('endurance');
  }

  public get analysis() {
    return this.getPropertyValue('analysis');
  }

  public get craft_alchemy() {
    return this.getPropertyValue('craft_alchemy');
  }

  public get craft_bone() {
    return this.getPropertyValue('craft_bone');
  }

  public get craft_ceramics() {
    return this.getPropertyValue('craft_ceramics');
  }

  public get craft_leather() {
    return this.getPropertyValue('craft_leather');
  }

  public get craft_manuscripts() {
    return this.getPropertyValue('craft_manuscripts');
  }

  public get craft_metal() {
    return this.getPropertyValue('craft_metal');
  }

  public get craft_poison() {
    return this.getPropertyValue('craft_poison');
  }

  public get craft_stone() {
    return this.getPropertyValue('craft_stone');
  }

  public get craft_textiles() {
    return this.getPropertyValue('craft_textiles');
  }

  public get craft_traps() {
    return this.getPropertyValue('craft_traps');
  }

  public get craft_wood() {
    return this.getPropertyValue('craft_wood');
  }

  public get craft_untrained() {
    return this.getPropertyValue('craft_untrained');
  }

  public get devices() {
    return this.getPropertyValue('devices');
  }

  public get disguise() {
    return this.getPropertyValue('disguise');
  }

  public get knowledge_arcana() {
    return this.getPropertyValue('knowledge_arcana');
  }

  public get knowledge_dungeoneering() {
    return this.getPropertyValue('knowledge_dungeoneering');
  }

  public get knowledge_engineering() {
    return this.getPropertyValue('knowledge_engineering');
  }

  public get knowledge_items() {
    return this.getPropertyValue('knowledge_items');
  }

  public get knowledge_local() {
    return this.getPropertyValue('knowledge_local');
  }

  public get knowledge_nature() {
    return this.getPropertyValue('knowledge_nature');
  }

  public get knowledge_souls() {
    return this.getPropertyValue('knowledge_souls');
  }

  public get knowledge_untrained() {
    return this.getPropertyValue('knowledge_untrained');
  }

  public get medicine() {
    return this.getPropertyValue('medicine');
  }

  public get awareness() {
    return this.getPropertyValue('awareness');
  }

  public get creature_handling() {
    return this.getPropertyValue('creature_handling');
  }

  public get deception() {
    return this.getPropertyValue('deception');
  }

  public get persuasion() {
    return this.getPropertyValue('persuasion');
  }

  public get social_insight() {
    return this.getPropertyValue('social_insight');
  }

  public get survival() {
    return this.getPropertyValue('survival');
  }

  public get intimidate() {
    return this.getPropertyValue('intimidate');
  }

  public get profession() {
    return this.getPropertyValue('profession');
  }

  public get description() {
    return this.getPropertyValue('description');
  }

  public get weapon_0_name() {
    return this.getPropertyValue('weapon_0_name');
  }

  public get weapon_1_name() {
    return this.getPropertyValue('weapon_1_name');
  }

  public get weapon_2_name() {
    return this.getPropertyValue('weapon_2_name');
  }

  public get weapon_3_name() {
    return this.getPropertyValue('weapon_3_name');
  }

  public get movement_speed_0_name() {
    return this.getPropertyValue('movement_speed_0_name');
  }

  public get movement_speed_1_name() {
    return this.getPropertyValue('movement_speed_1_name');
  }

  public get movement_speed_2_name() {
    return this.getPropertyValue('movement_speed_2_name');
  }

  public get movement_speed_3_name() {
    return this.getPropertyValue('movement_speed_3_name');
  }

  public get sense_0_name() {
    return this.getPropertyValue('sense_0_name');
  }

  public get sense_1_name() {
    return this.getPropertyValue('sense_1_name');
  }

  public get sense_2_name() {
    return this.getPropertyValue('sense_2_name');
  }

  public get sense_3_name() {
    return this.getPropertyValue('sense_3_name');
  }

  public get immune() {
    return this.getPropertyValue('immune');
  }

  public get resistant() {
    return this.getPropertyValue('resistant');
  }

  public get vulnerable() {
    return this.getPropertyValue('vulnerable');
  }

  public get knowledge_result_easy() {
    return this.getPropertyValue('knowledge_result_easy');
  }

  public get knowledge_result_normal() {
    return this.getPropertyValue('knowledge_result_normal');
  }

  public get knowledge_result_hard() {
    return this.getPropertyValue('knowledge_result_hard');
  }

  public get knowledge_result_legendary() {
    return this.getPropertyValue('knowledge_result_legendary');
  }

  public get name() {
    return this.getPropertyValue('name');
  }

  public get lowercase_name() {
    return this.name.toLowerCase();
  }

  public get has_art() {
    return this.getPropertyValue('has_art');
  }

  public get unsteady() {
    return this.getPropertyValue('unsteady');
  }

  public get armor_defense_explanation() {
    return this.getPropertyValue('armor_defense_explanation');
  }

  public get brawn_explanation() {
    return this.getPropertyValue('brawn_explanation');
  }

  public get fortitude_explanation() {
    return this.getPropertyValue('fortitude_explanation');
  }

  public get magical_power_explanation() {
    return this.getPropertyValue('magical_power_explanation');
  }

  public get mental_explanation() {
    return this.getPropertyValue('mental_explanation');
  }

  public get mundane_power_explanation() {
    return this.getPropertyValue('mundane_power_explanation');
  }

  public get reflex_explanation() {
    return this.getPropertyValue('reflex_explanation');
  }

  public get speed_explanation() {
    return this.getPropertyValue('speed_explanation');
  }

  public get monster_type() {
    return this.getPropertyValue('monster_type');
  }

  public get body_armor_name() {
    return this.getPropertyValue('body_armor_name');
  }

  public get body_armor_defense() {
    return this.getPropertyValue('body_armor_defense');
  }

  public get body_armor_durability() {
    return this.getPropertyValue('body_armor_durability');
  }

  public get body_armor_speed() {
    return this.getPropertyValue('body_armor_speed');
  }

  public get body_armor_vital_rolls() {
    return this.getPropertyValue('body_armor_vital_rolls');
  }

  public get body_armor_dex_skill_modifier() {
    return this.getPropertyValue('body_armor_dex_skill_modifier');
  }

  public get body_armor_usage_class() {
    return this.getPropertyValue('body_armor_usage_class');
  }

  public get shield_defense() {
    return this.getPropertyValue('shield_defense');
  }

  public get shield_name() {
    return this.getPropertyValue('shield_name');
  }

  public get vital_rolls() {
    return this.getPropertyValue('vital_rolls');
  }

  public get attunement_points() {
    return this.getPropertyValue('attunement_points');
  }

  public get weapon_dice_increment() {
    return this.getPropertyValue('weapon_dice_increment');
  }

  public get character_rank() {
    return this.getPropertyValue('character_rank');
  }

  public applyStandardTraits() {
    const classificationTraits = this.getStandardTraitsForClassification();
    const existingTraits = this.getStandardTraits();

    for (const trait of classificationTraits) {
      // Individual monster traits override everything else.
      const hasConflictingTrait = existingTraits.some((existing) =>
        areTraitsConflicting(trait, existing),
      );
      if (!this.hasTrait(trait) && !hasConflictingTrait) {
        this.addTrait(trait);
      }
    }

    if (this.creature_types.includes('ghost')) {
      if (!this.getModifierNames().includes('Ghostly Nature')) {
        this.addCustomModifier({
          name: 'Ghostly Nature',
          resistant: 'Cold, Earth',
          vulnerable: 'Fire',
        });
      }
    }

    if (this.creature_types.includes('plant')) {
      if (!this.getModifierNames().includes('Plant Nature')) {
        this.addCustomModifier({
          name: 'Plant Nature',
          vulnerable: 'Fire',
        });
      }
    }
  }

  public getStandardTraitsForClassification(): RiseTrait[] {
    let traits: RiseTrait[] = [...RISE_DEFAULT_TRAITS] as RiseTrait[];

    // Origin Traits
    const originTraits: RiseTrait[] = [];
    switch (this.creature_origin) {
      case 'artificial':
        originTraits.push('bloodless', 'immortal', 'nonliving');
        break;
      case 'natural':
        break;
      case 'undead':
        originTraits.push('bloodless', 'immortal', 'nonliving');
        break;
    }

    // Origin traits override default traits
    for (const originTrait of originTraits) {
      traits = traits.filter((t) => !areTraitsConflicting(t, originTrait));
      traits.push(originTrait);
    }

    // Traits by Type
    const typeTraits: RiseTrait[] = [];
    for (const type of this.creature_types) {
      switch (type) {
        case 'aberration':
        case 'animal':
        case 'beast':
          break;
        case 'construct':
          typeTraits.push('mindless', 'nonliving', 'soulless', 'static');
          break;
        case 'dragon':
        case 'fey':
          typeTraits.push('immortal');
          break;
        case 'ghost':
          typeTraits.push('incorporeal');
          break;
        case 'humanoid':
        case 'indwelt':
        case 'insect':
          break;
        case 'ooze':
          typeTraits.push('simple-minded', 'soulless');
          break;
        case 'plant':
          typeTraits.push('bloodless', 'soulless');
          break;
      }
    }

    // Type traits override origin traits
    for (const typeTrait of typeTraits) {
      traits = traits.filter((t) => !areTraitsConflicting(t, typeTrait));
      traits.push(typeTrait);
    }

    // Deduplicate and return
    return Array.from(new Set(traits));
  }
}

const TRAIT_CONFLICTS: [RiseTrait, RiseTrait][] = [
  ['blooded', 'bloodless'],
  ['corporeal', 'incorporeal'],
  ['ensouled', 'soulless'],
  ['living', 'nonliving'],
  ['mortal', 'immortal'],
  ['dynamic', 'static'],
  ['sighted', 'sightless'],
];

function areTraitsConflicting(traitA: RiseTrait, traitB: RiseTrait): boolean {
  if (traitA === traitB) {
    return false;
  }
  return TRAIT_CONFLICTS.some(
    ([t1, t2]) => (traitA === t1 && traitB === t2) || (traitA === t2 && traitB === t1),
  );
}

function formatNumericModifier(modifier?: number): string {
  if (modifier === undefined) {
    return '';
  } else if (modifier > 0) {
    return `+${modifier}`;
  } else if (modifier < 0) {
    return `${modifier}`;
  } else {
    return '';
  }
}

export function calculateRank(level: number): ActiveAbilityRank {
  // TODO: should level 22+ creatures be capped at 7?
  const rank = Math.max(0, Math.min(7, Math.floor((level + 2) / 3)));
  return rank as ActiveAbilityRank;
}
