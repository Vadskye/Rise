import type { Creature } from '@src/character_sheet/creature';
import type { RiseAttribute } from '@src/character_sheet/rise_data';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';
import type { ClassArchetype } from '@src/classes/types';
import { extractArchetypeEmbeddedAbilityNames } from '@src/compiler/frontends';
import * as format from '@src/latex/format';
import type { BodyArmor, Shield } from '@src/equipment/armor';
import { lookupManeuverCanonicalName, lookupSpellCanonicalName } from './ability_index';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import type {
  BuildArchetypeChoice,
  BuildEquipment,
  NormalizedBuildDraft,
  RawBuildAbilities,
  SheetSnapshot,
} from './build_spec_types';
import { pushUniqueString } from './build_validation_utils';

export const STOCK_CLASS_ARCHETYPES: Record<
  string,
  readonly [
    Exclude<ClassArchetype, 'Blank'>,
    Exclude<ClassArchetype, 'Blank'>,
    Exclude<ClassArchetype, 'Blank'>,
  ]
> = {
  barbarian: ['PrimalWarrior', 'BattleforgedResilience', 'OutlandSavage'],
  cleric: ['ClericDivineMagic', 'DivineSpellMastery', 'DomainInfluence'],
  druid: ['NatureMagic', 'NatureSpellMastery', 'Elementalist'],
  fighter: ['MartialMastery', 'EquipmentTraining', 'CombatDiscipline'],
  monk: ['EsotericWarrior', 'Ki', 'Airdancer'],
  paladin: ['PaladinDivineMagic', 'StalwartGuardian', 'DevotedParagon'],
  ranger: ['WildernessWarrior', 'Huntmaster', 'BoundaryWarden'],
  rogue: ['CombatTrickster', 'Assassin', 'JackOfAllTrades'],
  sorcerer: ['SorcererArcaneMagic', 'ArcaneSpellIntuition', 'InnateArcanist'],
  votive: ['PactMagic', 'PactSpellMastery', 'CovenantKeeper'],
  wizard: ['WizardArcaneMagic', 'ArcaneScholar', 'SchoolSpecialist'],
};

const ATTRIBUTE_KEYS: readonly RiseAttribute[] = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'perception',
  'willpower',
];

export interface CreatureToBuildSpecOptions {
  name?: string;
  source?: 'stock' | 'roll20' | 'authored';
  archetypes?: BuildArchetypeChoice[];
  includeSheetSnapshot?: boolean;
}

function resolveDefaultArchetypes(baseClass: string, level: number): BuildArchetypeChoice[] {
  const archetypeKeys = STOCK_CLASS_ARCHETYPES[baseClass];
  if (!archetypeKeys) {
    return [];
  }
  const ranks = getArchetypeRanks(level);
  return archetypeKeys.map((archetype, index) => ({
    archetype,
    rank: ranks[index],
  }));
}

function collectArchetypeActiveAbilityNames(
  archetypes: readonly BuildArchetypeChoice[],
): Set<string> {
  const names = new Set<string>();
  for (const choice of archetypes) {
    if (choice.archetype === 'Blank' || choice.rank < 1) {
      continue;
    }
    const entry = ARCHETYPE_REGISTRY[choice.archetype];
    if (!entry) {
      continue;
    }
    for (const rankAbility of entry.getRankAbilities()) {
      if (rankAbility.rank <= choice.rank) {
        for (const name of extractArchetypeEmbeddedAbilityNames(rankAbility.description)) {
          names.add(name);
        }
      }
    }
  }
  return names;
}

function readSheetSnapshot(creature: Creature): SheetSnapshot {
  return {
    derivedStats: {
      hit_points_max: creature.hit_points,
      injury_point: creature.injury_point,
      maximum_stamina: creature.maximum_stamina,
      attunement_points: creature.attunement_points,
      armor_defense: creature.armor_defense,
      brawn: creature.brawn,
      fortitude: creature.fortitude,
      reflex: creature.reflex,
      mental: creature.mental,
      accuracy: creature.accuracy,
      brawling_accuracy: creature.brawling_accuracy,
      accuracy_with_strikes: creature.accuracy_with_strikes,
      mundane_power: creature.mundane_power,
      magical_power: creature.magical_power,
      speed: creature.speed,
      vital_rolls: creature.vital_rolls,
      weapon_dice_increment: creature.weapon_dice_increment,
      durability: creature.durability,
    },
    modifiers: [],
  };
}

/**
 * Converts a populated `Creature` (typically a stock character) into a `NormalizedBuildDraft`.
 */
export function creatureToBuildSpec(
  creature: Creature,
  options: CreatureToBuildSpecOptions = {},
): NormalizedBuildDraft {
  const baseClass = creature.base_class;
  const level = creature.level;
  const archetypes = options.archetypes ?? resolveDefaultArchetypes(baseClass, level);
  const archetypeAbilityNames = collectArchetypeActiveAbilityNames(archetypes);

  const attributeScaling: Partial<Record<RiseAttribute, number>> = {};
  for (const attr of ATTRIBUTE_KEYS) {
    const value = creature[`${attr}_level_scaling`];
    if (typeof value === 'number' && Number.isFinite(value) && value !== 0) {
      attributeScaling[attr] = value;
    }
  }

  const weapons: string[] = [];
  for (const rawWeapon of [
    creature.weapon_0_name,
    creature.weapon_1_name,
    creature.weapon_2_name,
    creature.weapon_3_name,
  ]) {
    if (typeof rawWeapon === 'string' && rawWeapon.trim().length > 0) {
      weapons.push(rawWeapon);
    }
  }

  const weaponMults: string[] = [];
  const maneuvers: string[] = [];
  const spells: string[] = [];
  const unmappedRaw: string[] = [];

  for (const ability of creature.getActiveAbilities()) {
    if (ability.weapon && ability.name === format.titleCase(ability.weapon)) {
      pushUniqueString(weaponMults, ability.weapon);
      continue;
    }
    if (ability.name === 'Elite Cleanse') {
      continue;
    }
    if (archetypeAbilityNames.has(ability.name)) {
      continue;
    }

    if (ability.kind === 'spell') {
      const canonicalSpell = lookupSpellCanonicalName(ability.name);
      if (canonicalSpell) {
        pushUniqueString(spells, canonicalSpell);
      } else {
        pushUniqueString(unmappedRaw, ability.name);
      }
      continue;
    }

    const canonicalManeuver = lookupManeuverCanonicalName(ability.name);
    if (canonicalManeuver) {
      pushUniqueString(maneuvers, canonicalManeuver);
      continue;
    }

    const canonicalSpell = lookupSpellCanonicalName(ability.name);
    if (canonicalSpell) {
      pushUniqueString(spells, canonicalSpell);
    } else {
      pushUniqueString(unmappedRaw, ability.name);
    }
  }

  const equipment: BuildEquipment = {
    weapons,
  };
  if (creature.body_armor_name) {
    equipment.bodyArmor = creature.body_armor_name as BodyArmor;
  }
  if (creature.shield_name) {
    equipment.shield = creature.shield_name as Shield;
  }
  if (weaponMults.length > 0) {
    equipment.weaponMults = weaponMults;
  }

  const abilities: RawBuildAbilities = {
    maneuvers,
    spells,
  };
  if (unmappedRaw.length > 0) {
    abilities.unmappedRaw = unmappedRaw;
  }

  const creatureTypes = creature.creature_types;
  const spec: NormalizedBuildDraft = {
    schemaVersion: 1,
    name: options.name ?? (creature.name || baseClass),
    identity: {
      baseClass,
      level,
      size: creature.size,
      alignment: creature.alignment,
      origin: creature.creature_origin,
      creatureTypes: Array.isArray(creatureTypes) ? [...creatureTypes] : undefined,
      elite: Boolean(creature.elite),
    },
    baseAttributes: {
      strength: creature.strength_at_creation ?? 0,
      dexterity: creature.dexterity_at_creation ?? 0,
      constitution: creature.constitution_at_creation ?? 0,
      intelligence: creature.intelligence_at_creation ?? 0,
      perception: creature.perception_at_creation ?? 0,
      willpower: creature.willpower_at_creation ?? 0,
    },
    attributeScaling,
    archetypes,
    feats: [],
    equipment,
    abilities,
  };

  if (options.source) {
    spec.source = options.source;
  }
  if (options.includeSheetSnapshot) {
    spec.sheetSnapshot = readSheetSnapshot(creature);
  }

  return spec;
}

/**
 * Looks up a named character in `StockCharacters` and converts it to a `NormalizedBuildDraft`.
 */
export function stockCharacterToBuildSpec(
  stock: StockCharacters,
  name: string,
  options: CreatureToBuildSpecOptions = {},
): NormalizedBuildDraft {
  const creature = stock.getCharacter(name);
  if (!creature) {
    throw new Error(`Stock character '${name}' not found.`);
  }
  return creatureToBuildSpec(creature, {
    source: 'stock',
    name,
    ...options,
  });
}

export const DEFAULT_STOCK_BUILD_LEVEL = 11;

export interface GenerateStockBuildSpecsOptions {
  readonly classes?: readonly string[];
  readonly level?: number;
  readonly stock?: StockCharacters;
}

/**
 * Generates compiler-authoritative `NormalizedBuildDraft` specs on the fly for the 11 standard
 * stock classes. Omits `sheetSnapshot` so the compiler remains the single source of truth.
 */
export function generateStockBuildSpecs(
  options: GenerateStockBuildSpecsOptions = {},
): NormalizedBuildDraft[] {
  const level = options.level ?? DEFAULT_STOCK_BUILD_LEVEL;
  const classes = options.classes ?? Object.keys(STOCK_CLASS_ARCHETYPES).sort();

  for (const baseClass of classes) {
    if (!Object.prototype.hasOwnProperty.call(STOCK_CLASS_ARCHETYPES, baseClass)) {
      const valid = Object.keys(STOCK_CLASS_ARCHETYPES).sort().join(', ');
      throw new Error(`Unknown stock class '${baseClass}'. Expected one of: ${valid}.`);
    }
  }

  let stock = options.stock;
  if (!stock) {
    stock = new StockCharacters();
    stock.addAllCharacters();
  }

  return classes.map((baseClass) => {
    const name = `${format.titleCase(baseClass)} ${level}`;
    return stockCharacterToBuildSpec(stock, name, {
      includeSheetSnapshot: false,
      source: 'stock',
    });
  });
}
