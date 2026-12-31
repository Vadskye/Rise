import {
  ActiveAbility,
  isStrikeAbility,
  SimulatorReadyAttack,
} from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import {
  isMonsterRole,
  RiseAbilityDefinitionTag,
  RiseWeaponTag,
} from '@src/character_sheet/rise_data';
import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatantSnapshot,
  SimHints,
  TagDefenseMap,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import { translateActionIr } from '@src/combat/action_ir_translator';
import { selectBestWeaponIndex } from '@src/combat/weapon_selection';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { calculateDamage, parseDamageRank } from '@src/core_mechanics/damage_calculation';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { normalizeTagString } from '@src/core_mechanics/tag_utils';
import { expandPluralWeapon, toSingularWeaponName } from '@src/core_mechanics/weapon_names';
import type { WeaponTag } from '@src/equipment/types';
import { replacePowerScalingDamage } from '@src/latex/monsters/monster_ability_text';
import {
  getRawWeaponTags,
  getWeaponAccuracy,
  getWeaponDamageDice,
  getWeaponPowerMultiplier,
  isWeapon,
} from '@src/monsters/weapons';

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
};

function parseTagDefenseSet(raw: string | undefined): ReadonlySet<string> {
  const result = new Set<string>();
  if (!raw) {
    return result;
  }
  for (const part of raw.split(',')) {
    const normalized = normalizeTagString(part);
    if (normalized) {
      result.add(normalized);
    }
  }
  return result;
}

function parseSweepingCountFromRiseTag(tag: RiseWeaponTag | null): number {
  if (!tag) {
    return 0;
  }
  const match = tag.match(/^Sweeping \((\d+)\)$/);
  return match ? Number(match[1]) : 0;
}

function getSweepingCountFromWeaponTags(tags: readonly WeaponTag[]): number {
  let count = 0;
  for (const tag of tags) {
    if (typeof tag === 'object' && tag.kind === 'Sweeping') {
      count += tag.count;
    }
  }
  return count;
}

function buildWeaponSnapshot(
  singularName: string,
  diceIncrement: number,
  sizeSweepingCount: number,
): WeaponSnapshot {
  const rawTags = getRawWeaponTags(singularName);
  const rawDice = getWeaponDamageDice(singularName, diceIncrement);
  const isProjectile = rawTags.some((t) => typeof t === 'object' && t.kind === 'Projectile');
  const isThrown = rawTags.some((t) => typeof t === 'object' && t.kind === 'Thrown');
  const isKeen = rawTags.includes('Keen');
  const isNatural = [
    'beak',
    'bite',
    'claw',
    'fist',
    'horn',
    'horns',
    'punch/kick',
    'ram',
    'slam',
    'stinger',
    'talon',
    'tentacle',
  ].includes(singularName);
  const tagSweepingCount = getSweepingCountFromWeaponTags(rawTags);

  return {
    name: singularName,
    accuracy: getWeaponAccuracy(singularName),
    damageDice: DicePool.xdy(rawDice.count, rawDice.size),
    powerMultiplier: getWeaponPowerMultiplier(singularName),
    rawTags,
    isHeavy: rawTags.includes('Heavy'),
    isLight: rawTags.includes('Light'),
    isImpact: rawTags.includes('Impact'),
    isKeen,
    isRanged: isProjectile || isThrown,
    isProjectile,
    isThrown,
    isNatural,
    sweepingCount: tagSweepingCount + sizeSweepingCount,
    enhancementBonus: 0,
    critAccuracyBonus: isKeen ? 2 : 0,
  };
}

/**
 * Extracts and expands a creature's weapons (turning legacy plurals such as 'smallswords'
 * or 'fists' into two singular WeaponSnapshot entries).
 */
export function buildWeaponSnapshots(creature: Creature): WeaponSnapshot[] {
  const diceIncrement = creature.weapon_dice_increment || 0;
  const sizeSweepingCount = parseSweepingCountFromRiseTag(creature.getSizeBasedSweepingTag());

  let rawWeapons: string[] = creature.getEquipment().filter(isWeapon);

  // If no equipped manufactured/natural weapons exist (e.g. Monks), inspect active abilities.
  if (rawWeapons.length === 0) {
    const abilityWeapons: string[] = [];
    for (const ability of creature.getActiveAbilities()) {
      if (ability.weapon && !abilityWeapons.includes(ability.weapon)) {
        abilityWeapons.push(ability.weapon);
      }
    }
    rawWeapons = abilityWeapons;
  }

  const snapshots: WeaponSnapshot[] = [];
  for (const weaponName of rawWeapons) {
    for (const singular of expandPluralWeapon(weaponName)) {
      snapshots.push(buildWeaponSnapshot(singular, diceIncrement, sizeSweepingCount));
    }
  }
  return snapshots;
}

/**
 * Parses numeric stamina cost from ability.cost LaTeX text and boolean ability.staminaCost.
 * Monsters never pay stamina (returns 0). Optional or target-paid costs return 0.
 */
export function parseStaminaCost(ability: ActiveAbility, isMonster: boolean): number {
  if (isMonster) {
    return 0;
  }

  if (ability.cost) {
    const cleaned = normalizeTagString(ability.cost);
    if (
      /\b(?:optional|you can spend)\b/.test(cleaned) ||
      cleaned.includes('from the target') ||
      cleaned.includes('from each target')
    ) {
      return 0;
    }

    const match = cleaned.match(/\b(one|two|three|four|five|six|seven|eight|\d+)\s+stamina\b/);
    if (match) {
      const token = match[1];
      return WORD_NUMBERS[token] ?? Number(token);
    }
  }

  return ability.staminaCost ? 1 : 0;
}

function parseWeaponMultiplier(effect: string): number {
  const sentences = effect.split(/[.\n]/);
  for (const sentence of sentences) {
    const match = sentence
      .trim()
      .match(
        /deals (double|triple|quadruple|five times|six times|seven times|eight times) (?:\\glossterm\{weapon damage\}|weapon damage)/i,
      );
    if (match) {
      return (
        WORD_NUMBERS[match[1].toLowerCase()] ??
        {
          double: 2,
          triple: 3,
          quadruple: 4,
          'five times': 5,
          'six times': 6,
          'seven times': 7,
          'eight times': 8,
        }[match[1].toLowerCase()] ??
        1
      );
    }
  }
  return 1;
}

function parseGlobalMultiplier(effect: string): number {
  const sentences = effect.split(/[.\n]/);
  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (/\b(if|unless|when|whenever|while)\b/i.test(trimmed)) {
      continue;
    }
    const match = trimmed.match(/deals (double|triple|quadruple) damage/i);
    if (match) {
      return (
        {
          double: 2,
          triple: 3,
          quadruple: 4,
        }[match[1].toLowerCase()] ?? 1
      );
    }
  }
  return 1;
}

function parseExtraDamageComponents(
  creature: Creature,
  ability: ActiveAbility,
): { extraDamageDice: DicePool; extraDamageFlat: number } {
  const rawEffect = ability.effect || '';
  const normalizedEffect = replacePowerScalingDamage(creature, ability, rawEffect);

  let extraDamageDice = DicePool.empty();
  const diceMatches = normalizedEffect.matchAll(
    /\b(\d+)d(\d+)\s+(?:extra damage|\\glossterm\{extra damage\})(?!\s+if\b)/gi,
  );
  for (const match of diceMatches) {
    const count = Number(match[1]);
    const size = Number(match[2]);
    for (let i = 0; i < count; i++) {
      extraDamageDice = extraDamageDice.addDie(size);
    }
  }

  let extraDamageFlat = 0;
  const flatMatch = normalizedEffect.match(
    /(?:^|[\s+])(\d+)\s+(?:extra damage|\\glossterm\{extra damage\})(?!\s+if\b)/i,
  );
  if (flatMatch) {
    extraDamageFlat += Number(flatMatch[1]);
  }

  if (ability.scaling === 'damage') {
    const creatureRank = creature.calculateRank();
    const abilityRank = ability.rank ?? 1;
    const excessRank = Math.max(0, creatureRank - abilityRank);
    extraDamageFlat += 2 * excessRank;
  }

  return { extraDamageDice, extraDamageFlat };
}

function findWeaponSnapshot(
  weaponName: string,
  weapons: readonly WeaponSnapshot[],
  creature: Creature,
): WeaponSnapshot {
  const singular = toSingularWeaponName(weaponName);
  const existing = weapons.find((w) => w.name === singular);
  if (existing) {
    return existing;
  }
  const diceIncrement = creature.weapon_dice_increment || 0;
  const sizeSweepingCount = parseSweepingCountFromRiseTag(creature.getSizeBasedSweepingTag());
  return buildWeaponSnapshot(singular, diceIncrement, sizeSweepingCount);
}

/**
 * Creates a deeply readonly CombatantSnapshot from a Creature.
 */
export function snapshotCreature(
  creature: Creature,
  teamName: string,
  actions: readonly CombatActionSpec[],
  simHints?: SimHints,
): CombatantSnapshot {
  const tagDefenses: TagDefenseMap = {
    immune: parseTagDefenseSet(creature.immune),
    resistant: parseTagDefenseSet(creature.resistant),
    vulnerable: parseTagDefenseSet(creature.vulnerable),
  };

  return {
    id: creature.id,
    name: creature.name,
    teamName,
    isMonster: isMonsterRole(creature.base_class),
    elite: Boolean(creature.elite),
    level: creature.level,
    rank: creature.calculateRank(),
    size: creature.size,
    dexterity: creature.dexterity,
    hasShield: Boolean(creature.shield_name),
    maxHp: creature.hit_points,
    injuryPoint: creature.injury_point,
    maxStamina: creature.maximum_stamina,
    maxAttunementPoints: creature.attunement_points || 0,
    baseAccuracy: creature.accuracy,
    brawlingAccuracy: creature.brawling_accuracy,
    strikeAccuracyBonus: creature.accuracy_with_strikes,
    mundaneNonProjectileAccuracy: 0,
    mundanePower: creature.mundane_power,
    magicalPower: creature.magical_power,
    defenses: {
      armor_defense: creature.armor_defense,
      brawn: creature.brawn,
      fortitude: creature.fortitude,
      reflex: creature.reflex,
      mental: creature.mental,
    },
    weaponDiceIncrement: creature.weapon_dice_increment || 0,
    vitalRollsBonus: creature.vital_rolls || 0,
    speed: creature.speed,
    tagDefenses,
    weapons: buildWeaponSnapshots(creature),
    actions,
    hooks: [],
    targetPreference: creature.targetPreference,
    simHints: { ...simHints },
  };
}

const DEFENSE_KEYWORDS: ReadonlyArray<readonly [string, RiseDefense]> = [
  ['armor', 'armor_defense'],
  ['brawn', 'brawn'],
  ['fortitude', 'fortitude'],
  ['reflex', 'reflex'],
  ['mental', 'mental'],
];

function parseCooldownHint(ability: ActiveAbility): number {
  const combined = `${ability.cost || ''} ${ability.effect || ''}`.toLowerCase();
  // "Briefly" lasts until the end of the next turn. Because cooldowns decrement at the
  // start of each turn, 2 skips exactly one turn (Turn 1 used, Turn 2 skipped, Turn 3 ready).
  const isBrief =
    combined.includes('briefly cannot use this ability again') ||
    combined.includes("briefly can't use this ability again") ||
    combined.includes('briefly');
  const isDifficultCondition = combined.includes('dealt damage to you since your last turn');
  if (isBrief || isDifficultCondition) {
    return 2;
  }
  const cooldownMatch = combined.match(/cooldown (\d+)|(\d+)[ -]round cooldown/);
  if (cooldownMatch) {
    return Number(cooldownMatch[1] || cooldownMatch[2]);
  }
  return 0;
}

function tryCompileAttackAction(
  ability: ActiveAbility,
  creature: Creature,
  sourceKind: 'maneuver' | 'spell' | 'cantrip',
): AttackActionSpec | null {
  if (!ability.effect && !ability.attack && !ability.functionsLike) {
    return null;
  }
  const { unit } = extractAbilityUnit(sourceKind, ability);
  if (!unit.normalizedText) {
    return null;
  }
  const parsed = parseActiveAbility(unit.normalizedText, unit.unitKey);
  if (!parsed.ok) {
    return null;
  }
  const lowered = lowerActiveAbility(parsed.ability, {
    corpus: sourceKind,
    unitKey: unit.unitKey,
    name: ability.name,
    rank: ability.rank,
    level: creature.level,
    usageTime: ability.usageTime || 'standard',
  });
  if (lowered.status !== 'complete' || !lowered.output || lowered.output.kind !== 'attack') {
    return null;
  }
  const translated = translateActionIr(lowered.output, {
    mundanePower: creature.mundane_power,
    magicalPower: creature.magical_power,
    defaultRank: ability.rank ?? 0,
  });
  return translated.kind === 'attack' ? translated : null;
}

interface StructuredFallbackAttack {
  defenses: RiseDefense[];
  damage: DicePool;
  halfOnMiss: boolean;
  cooldown: number;
}

function extractStructuredFallback(
  ability: ActiveAbility,
  creature: Creature,
  isStrike: boolean,
): StructuredFallbackAttack | null {
  const structured = ability as ActiveAbility & {
    defense?: RiseDefense | string;
    damage?: DicePool | number | string;
  };
  const defenses: RiseDefense[] = [];
  if (structured.defense) {
    const lowerDef = String(structured.defense).toLowerCase();
    for (const [keyword, mapped] of DEFENSE_KEYWORDS) {
      if (lowerDef.includes(keyword)) {
        defenses.push(mapped);
      }
    }
  }
  if (defenses.length === 0 && ability.attack?.targeting) {
    const targetingLower = ability.attack.targeting.toLowerCase();
    for (const [keyword, mapped] of DEFENSE_KEYWORDS) {
      if (targetingLower.includes(keyword)) {
        defenses.push(mapped);
      }
    }
  }
  if (defenses.length === 0 && isStrike) {
    defenses.push('armor_defense');
  }
  if (defenses.length === 0) {
    return null;
  }

  let damage = DicePool.empty();
  if (structured.damage instanceof DicePool) {
    damage = structured.damage;
  } else if (typeof structured.damage === 'number') {
    damage = DicePool.flat(structured.damage);
  } else if (typeof structured.damage === 'string') {
    const flat = Number(structured.damage);
    if (Number.isFinite(flat)) {
      damage = DicePool.flat(flat);
    }
  } else {
    const hitText = ability.attack?.hit || '';
    const damageRankMatch = hitText.match(/\\(damage|hp)rank(\w+)/);
    if (damageRankMatch) {
      const rankAndMaybeLow = damageRankMatch[2];
      const rank = parseDamageRank(rankAndMaybeLow.replace('low', ''));
      damage = calculateDamage(creature, ability, rank, /low/.test(rankAndMaybeLow));
    } else {
      const diceMatch = hitText.match(/(\d+)d(\d+)(?:([+-])(\d+))?\s+(damage|hit points)/i);
      if (diceMatch) {
        const count = Number(diceMatch[1]);
        const size = Number(diceMatch[2]);
        const flat = diceMatch[4] ? Number(diceMatch[4]) * (diceMatch[3] === '-' ? -1 : 1) : 0;
        damage = DicePool.xdyPlus(count, size, flat);
      } else {
        const flatMatch = hitText.match(/(\d+)\s+(damage|hit points)/i);
        if (flatMatch) {
          damage = DicePool.flat(Number(flatMatch[1]));
        }
      }
    }
  }

  const halfOnMiss =
    Boolean(ability.attack?.halfOnMiss) ||
    Boolean(ability.attack?.miss?.toLowerCase().includes('half damage'));

  return {
    defenses,
    damage,
    halfOnMiss,
    cooldown: parseCooldownHint(ability),
  };
}

/**
 * Adapts an ActiveAbility into a canonical AttackActionSpec without mutating the input ability.
 */
export function adaptActiveAbilityToActionSpec(
  ability: ActiveAbility,
  creature: Creature,
  weapons: readonly WeaponSnapshot[],
): AttackActionSpec | null {
  // Shallow-clone so assigning cloned.weapon never mutates the caller's ability object.
  const cloned: ActiveAbility = { ...ability };
  const isStrike = isStrikeAbility(cloned);

  let resolvedWeapon: WeaponSnapshot | null = null;
  let weaponBinding: 'explicit' | 'auto' | undefined;
  if (cloned.weapon) {
    const singular = toSingularWeaponName(cloned.weapon);
    cloned.weapon = singular;
    resolvedWeapon = findWeaponSnapshot(singular, weapons, creature);
    weaponBinding = 'explicit';
  } else if (isStrike && weapons.length > 0) {
    const bestIndex = selectBestWeaponIndex(weapons, { mundanePower: creature.mundane_power });
    resolvedWeapon = bestIndex >= 0 ? weapons[bestIndex] : weapons[0];
    cloned.weapon = resolvedWeapon.name;
    weaponBinding = 'auto';
  }

  const resolvedWeaponIndex = resolvedWeapon ? weapons.indexOf(resolvedWeapon) : -1;

  const tags: RiseAbilityDefinitionTag[] = ability.tags ? [...ability.tags] : [];
  const normalizedTags = tags.map((t) => normalizeTagString(String(t)));
  const isBrawling = normalizedTags.includes('brawling');
  const isMonster = isMonsterRole(creature.base_class);

  const creatureRank = creature.calculateRank();
  const abilityRank = ability.rank ?? 0;
  const excessRank = Math.max(0, creatureRank - abilityRank);
  let scalingAccuracyBonus = 0;
  if (ability.scaling === 'accuracy') {
    scalingAccuracyBonus = excessRank;
  } else if (ability.scaling === 'double_accuracy') {
    scalingAccuracyBonus = 2 * excessRank;
  }

  const hasAbilityImpact = normalizedTags.includes('impact');
  const hasAbilityKeen = normalizedTags.includes('keen');
  const hasAbilitySubdual = normalizedTags.includes('subdual');

  const sourceKind: 'maneuver' | 'spell' | 'cantrip' =
    ability.kind === 'cantrip' ? 'cantrip' : ability.kind === 'spell' ? 'spell' : 'maneuver';

  const effectText = ability.effect || '';
  const primaryHitText = ability.attack?.hit ?? '';
  const isDamageRankAbility = /\\(damage|hp)rank\w+/.test(primaryHitText);

  const compiled = tryCompileAttackAction(cloned, creature, sourceKind);
  const cooldownHint = parseCooldownHint(cloned);

  const fallback =
    !compiled && (isMonster || Boolean(cloned.attack) || isStrike)
      ? extractStructuredFallback(cloned, creature, isStrike)
      : null;

  if (!compiled && !fallback) {
    return null;
  }

  const defenses = compiled ? compiled.defenses : fallback!.defenses;
  const areaRank = compiled ? compiled.areaRank : null;
  const areaShape = compiled?.areaShape;
  const areaSize = compiled?.areaSize;
  const accuracyModifier = compiled ? compiled.accuracyModifier : 0;
  const halfOnMiss = compiled ? compiled.halfOnMiss : fallback!.halfOnMiss;
  const cooldown = compiled ? compiled.cooldown || cooldownHint : fallback!.cooldown;
  // Compiler IR emits unscaled base rank dice; override with creature-scaled calculateDamage
  // so power and excess-rank scaling are preserved for damage-rank abilities.
  const damageRankSource = primaryHitText || (!isStrike ? effectText : '');
  const compiledDamageRankMatch = compiled
    ? damageRankSource.match(/\\(damage|hp)rank(\w+)/)
    : null;
  const nonStrikeDamage = compiledDamageRankMatch
    ? calculateDamage(
        creature,
        cloned,
        parseDamageRank(compiledDamageRankMatch[2].replace('low', '')),
        /low/.test(compiledDamageRankMatch[2]),
      )
    : compiled
      ? compiled.damageDice
      : fallback!.damage;
  const staminaCost = parseStaminaCost(ability, isMonster);

  if (isStrike && !isDamageRankAbility && resolvedWeapon) {
    const weaponMultiplier = compiled
      ? compiled.weaponMultiplier
      : parseWeaponMultiplier(effectText);
    const globalMultiplier = compiled
      ? compiled.globalMultiplier
      : parseGlobalMultiplier(effectText);
    const { extraDamageDice, extraDamageFlat } = parseExtraDamageComponents(creature, cloned);
    const useHigherPower =
      compiled?.useHigherPower || /higher of.*mundane.*magical/i.test(effectText);

    const isImpact = resolvedWeapon.isImpact || hasAbilityImpact;
    const isKeen = resolvedWeapon.isKeen || hasAbilityKeen;
    const isSubdual = resolvedWeapon.rawTags.includes('Subdual') || hasAbilitySubdual;

    return {
      ...(compiled ?? {}),
      kind: 'attack',
      name: ability.name,
      provenance: compiled ? 'compiled' : 'legacy',
      usageTime: ability.usageTime || compiled?.usageTime || 'standard',
      isMagical: ability.isMagical,
      isBrawling,
      isStrike: true,
      isRanged: resolvedWeapon.isRanged || normalizedTags.includes('ranged'),
      isProjectile: resolvedWeapon.isProjectile,
      useHigherPower,
      defenses,
      areaRank,
      ...(areaShape ? { areaShape } : {}),
      ...(areaSize ? { areaSize } : {}),
      tags,
      rank: ability.rank,
      weaponAccuracy: resolvedWeapon.accuracy,
      scalingAccuracyBonus,
      accuracyModifier,
      critAccuracyBonus: isKeen ? 2 : 0,
      damageDice: resolvedWeapon.damageDice,
      weaponMultiplier,
      globalMultiplier,
      powerMultiplier: resolvedWeapon.powerMultiplier,
      extraDamageDice:
        compiled && compiled.extraDamageDice.toString() !== '0'
          ? compiled.extraDamageDice
          : extraDamageDice,
      extraDamageFlat,
      isIndirectDamage: false,
      isSubdual,
      halfOnMiss,
      impactMissThreshold: isImpact ? 5 : 0,
      sweepingCount: resolvedWeapon.sweepingCount,
      cooldown,
      staminaCost,
      durationType: ability.type ?? compiled?.durationType,
      debuffsToApply: compiled?.debuffsToApply ?? [],
      hooks: compiled?.hooks ?? [],
      sourceKind,
      // Yields -1 when findWeaponSnapshot synthesizes a fallback weapon not present in `weapons`.
      ...(resolvedWeaponIndex >= 0 ? { weaponIndex: resolvedWeaponIndex } : {}),
      ...(weaponBinding ? { weaponBinding } : {}),
    };
  }

  return {
    ...(compiled ?? {}),
    kind: 'attack',
    name: ability.name,
    provenance: compiled ? 'compiled' : 'legacy',
    usageTime: ability.usageTime || compiled?.usageTime || 'standard',
    isMagical: ability.isMagical,
    isBrawling,
    isStrike: false,
    isRanged:
      compiled?.isRanged ||
      normalizedTags.includes('ranged') ||
      (areaRank !== null && !effectText.toLowerCase().includes('adjacent')),
    isProjectile: false,
    defenses,
    areaRank,
    ...(areaShape ? { areaShape } : {}),
    ...(areaSize ? { areaSize } : {}),
    tags,
    rank: ability.rank,
    weaponAccuracy: 0,
    scalingAccuracyBonus,
    accuracyModifier,
    critAccuracyBonus: hasAbilityKeen ? 2 : (compiled?.critAccuracyBonus ?? 0),
    damageDice: nonStrikeDamage,
    weaponMultiplier: 1,
    globalMultiplier: 1,
    powerMultiplier: compiled ? compiled.powerMultiplier : 0,
    extraDamageDice: compiled?.extraDamageDice ?? DicePool.empty(),
    extraDamageFlat: 0,
    isIndirectDamage: false,
    isSubdual: hasAbilitySubdual,
    halfOnMiss,
    impactMissThreshold: hasAbilityImpact ? 5 : 0,
    sweepingCount: 0,
    cooldown,
    staminaCost,
    durationType: ability.type ?? compiled?.durationType,
    debuffsToApply: compiled?.debuffsToApply ?? [],
    hooks: compiled?.hooks ?? [],
    sourceKind,
  };
}

/**
 * Hydrates creature/ability-owned metadata onto a compiled `AttackActionSpec` without
 * running the legacy parser.
 */
export function enrichCompiledAttackFromAbility(
  spec: AttackActionSpec,
  ability: ActiveAbility,
  creature: Creature,
  weapons: readonly WeaponSnapshot[],
): AttackActionSpec {
  const cloned: ActiveAbility = { ...ability };
  const tags: RiseAbilityDefinitionTag[] = ability.tags ? [...ability.tags] : [...spec.tags];
  const normalizedTags = tags.map((t) => normalizeTagString(String(t)));
  const isBrawling = spec.isBrawling || normalizedTags.includes('brawling');

  const creatureRank = creature.calculateRank();
  const abilityRank = ability.rank ?? spec.rank;
  const excessRank = Math.max(0, creatureRank - abilityRank);
  let scalingAccuracyBonus = spec.scalingAccuracyBonus;
  if (ability.scaling === 'accuracy') {
    scalingAccuracyBonus = excessRank;
  } else if (ability.scaling === 'double_accuracy') {
    scalingAccuracyBonus = 2 * excessRank;
  }

  let extraDamageFlat = spec.extraDamageFlat;
  if (ability.scaling === 'damage' && excessRank > 0) {
    extraDamageFlat = 2 * excessRank;
  }

  const effectText = ability.effect || '';
  const primaryHitText = ability.attack?.hit ?? '';
  const damageRankSource = primaryHitText || (!spec.isStrike ? effectText : '');
  const damageRankMatch = damageRankSource.match(/\\(damage|hp)rank(\w+)/);
  let damageDice = spec.damageDice;
  if (damageRankMatch) {
    const rankNum = parseDamageRank(damageRankMatch[2].replace('low', ''));
    const isLow = /low/.test(damageRankMatch[2]);
    damageDice = calculateDamage(creature, cloned, rankNum, isLow);
  }

  const hasAbilityImpact = normalizedTags.includes('impact');
  const hasAbilityKeen = normalizedTags.includes('keen');
  const hasAbilitySubdual = normalizedTags.includes('subdual');

  const isRanged =
    spec.isRanged ||
    normalizedTags.includes('ranged') ||
    (spec.areaRank !== null && !effectText.toLowerCase().includes('adjacent'));

  let weaponBinding = spec.weaponBinding;
  let weaponIndex = spec.weaponIndex;
  let weaponAccuracy = spec.weaponAccuracy;
  let powerMultiplier = spec.powerMultiplier;
  let isProjectile = spec.isProjectile;
  let sweepingCount = spec.sweepingCount;
  let critAccuracyBonus =
    spec.critAccuracyBonus + (hasAbilityKeen && spec.critAccuracyBonus === 0 ? 2 : 0);
  let impactMissThreshold = hasAbilityImpact
    ? (Math.max(5, spec.impactMissThreshold) as 0 | 5 | 8)
    : spec.impactMissThreshold;
  let isSubdual = spec.isSubdual || hasAbilitySubdual;

  if (cloned.weapon) {
    const singular = toSingularWeaponName(cloned.weapon);
    const resolvedWeapon = findWeaponSnapshot(singular, weapons, creature);
    const resolvedIdx = weapons.indexOf(resolvedWeapon);
    weaponBinding = 'explicit';
    if (resolvedIdx >= 0) {
      weaponIndex = resolvedIdx;
    }
    if (spec.isStrike) {
      weaponAccuracy = resolvedWeapon.accuracy;
      if (!damageRankMatch) {
        damageDice = resolvedWeapon.damageDice;
      }
      powerMultiplier = resolvedWeapon.powerMultiplier;
      isProjectile = resolvedWeapon.isProjectile;
      sweepingCount = resolvedWeapon.sweepingCount;
      if (resolvedWeapon.isKeen && !hasAbilityKeen && spec.critAccuracyBonus === 0) {
        critAccuracyBonus = 2;
      }
      if (resolvedWeapon.isImpact) {
        impactMissThreshold = Math.max(5, impactMissThreshold) as 0 | 5 | 8;
      }
      isSubdual = isSubdual || resolvedWeapon.rawTags.includes('Subdual');
    }
  }

  return {
    ...spec,
    tags,
    isBrawling,
    isRanged,
    scalingAccuracyBonus,
    extraDamageFlat,
    damageDice,
    critAccuracyBonus,
    impactMissThreshold,
    isSubdual,
    ...(weaponBinding ? { weaponBinding } : {}),
    ...(weaponIndex !== undefined ? { weaponIndex } : {}),
    ...(spec.isStrike && cloned.weapon
      ? { weaponAccuracy, powerMultiplier, isProjectile, sweepingCount }
      : {}),
  };
}

/**
 * Adapts a fallback SimulatorReadyAttack (getDefaultAttack / getDefaultEliteAttack) into an AttackActionSpec.
 */
export function adaptDefaultAttackToActionSpec(
  attack: SimulatorReadyAttack,
  creature: Creature,
): AttackActionSpec {
  return {
    kind: 'attack',
    name: attack.name,
    usageTime: attack.usageTime,
    isMagical: false,
    isBrawling: false,
    isStrike: false,
    isRanged: false,
    isProjectile: false,
    defenses: [...attack.defenses],
    areaRank: attack.areaRank,
    ...(attack.areaShape ? { areaShape: attack.areaShape } : {}),
    ...(attack.areaSize ? { areaSize: attack.areaSize } : {}),
    tags: [],
    rank: creature.calculateRank(),
    weaponAccuracy: 0,
    scalingAccuracyBonus: 0,
    accuracyModifier: attack.accuracyModifier,
    critAccuracyBonus: 0,
    damageDice: attack.damage,
    weaponMultiplier: 1,
    globalMultiplier: 1,
    powerMultiplier: 0,
    extraDamageDice: DicePool.empty(),
    extraDamageFlat: 0,
    isIndirectDamage: false,
    isSubdual: false,
    halfOnMiss: attack.halfOnMiss,
    impactMissThreshold: 0,
    sweepingCount: 0,
    cooldown: attack.cooldown,
    staminaCost: 0,
    debuffsToApply: attack.debuffsToApply ? [...attack.debuffsToApply] : [],
    hooks: [],
    sourceKind: attack.usageTime === 'elite' ? 'elite_default' : 'default',
  };
}
