import { ActiveAbility, isStrikeAbility } from '@src/abilities';
import { Creature } from '@src/character_sheet/creature';
import { RiseWeaponTag } from '@src/character_sheet/rise_data';
import { adaptActiveAbilityToActionSpec, buildWeaponSnapshots } from '@src/combat/ability_adapter';
import { computeTotalAccuracy, floorAwayFromZero } from '@src/combat/combat_math';
import { AttackActionSpec, WeaponSnapshot } from '@src/combat/combat_types';
import { calculateDamage, parseDamageRank } from '@src/core_mechanics/damage_calculation';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { convertAbilityToLatex } from '@src/latex/convert_ability_to_latex';
import {
  checkSuccessfullyConverted,
  convertLatexToWebText,
  replaceGenericTerms,
  replacePowerScalingDamage,
} from '@src/latex/monsters/monster_ability_text';
import { replaceAbilityPlaceholders, replaceNames } from '@src/latex/monsters/replace_placeholders';
import {
  getWeaponAccuracy,
  getWeaponDamageDice,
  getWeaponTags,
  MonsterWeapon,
} from '@src/monsters/weapons';

export interface ResolvedMonsterAbility {
  readonly source: 'compiler' | 'fallback';
  readonly spec: AttackActionSpec | null;
  readonly ability: ActiveAbility; // shallow-cloned, reformatted with $accuracy / dice / prose
  readonly warnings: readonly string[];
  readonly resolvedAccuracy: number | null;
  readonly resolvedDamage: DicePool | null;
}

const DEFENSE_DISPLAY_NAMES: Record<string, string> = {
  armor_defense: 'Armor',
  reflex_defense: 'Reflex',
  fortitude_defense: 'Fortitude',
  willpower_defense: 'Willpower',
  mind_defense: 'Mind',
};

function formatDefenseList(defenses: readonly string[]): string {
  if (defenses.length === 0) {
    return 'Armor';
  }
  return defenses.map((d) => DEFENSE_DISPLAY_NAMES[d] ?? d).join(' or ');
}

const HANDLED_SCALING_MODES = new Set(['damage', 'accuracy', 'double_accuracy', 'healing']);

function cloneAbility(ability: ActiveAbility): ActiveAbility {
  return {
    ...ability,
    tags: ability.tags ? [...ability.tags] : undefined,
    attack: ability.attack ? { ...ability.attack } : undefined,
  };
}

function normalizeAbilityScaling(ability: ActiveAbility): void {
  const specialScaling = typeof ability.scaling === 'object' ? ability.scaling.special : undefined;
  if (specialScaling && /\bBoth instances of damage\b/.test(specialScaling)) {
    ability.scaling = 'damage';
  } else if (specialScaling && /\bdamage increases.*healing increases\b/.test(specialScaling)) {
    ability.scaling = 'damage';
  }
}

function clearHandledScaling(ability: ActiveAbility): void {
  if (typeof ability.scaling === 'string' && HANDLED_SCALING_MODES.has(ability.scaling)) {
    delete ability.scaling;
  }
}

function reformatAbilityCost(ability: Pick<ActiveAbility, 'cost'>): void {
  if (!ability.cost) {
    return;
  }

  if (
    ability.cost === 'One optional \\glossterm{stamina} (see text).' ||
    /\boptional (?:\\glossterm\{)?stamina\}?/i.test(ability.cost)
  ) {
    delete ability.cost;
  } else {
    ability.cost = ability.cost.replace(
      /You (\\glossterm{briefly}|briefly)/,
      (...match) => `The $name ${match[1]}`,
    );
  }
}

function replaceDamageText(monster: Creature, ability: ActiveAbility, text: string): string {
  let result = text.replace(/\\(damage|hp)rank(\w+)/g, (_, hpOrDamage, rankAndMaybeLow) => {
    const damageRank = rankAndMaybeLow.replace('low', '');
    const lowPowerScaling = /low/.test(rankAndMaybeLow);
    const calculatedDamage = calculateDamage(
      monster,
      ability,
      parseDamageRank(damageRank),
      lowPowerScaling,
      hpOrDamage === 'hp' ? 'healing' : 'damage',
    ).toString();
    const hpOrDamageText = hpOrDamage === 'hp' ? '\\glossterm{hit points}' : 'damage';
    return `${calculatedDamage} ${hpOrDamageText}`;
  });

  // Monsters do not track extra damage doubling clauses.
  result = result.replace(/, and any (\\glossterm{)?extra damage}? is doubled/g, '');
  return result;
}

function safeGetWeaponTags(weapon: MonsterWeapon | undefined): readonly RiseWeaponTag[] {
  if (!weapon) {
    return [];
  }
  try {
    return getWeaponTags(weapon);
  } catch {
    return [];
  }
}

function formatAccuracyPlaceholder(
  resolvedAccuracy: number,
  baseAccuracy: number,
  isBrawling: boolean,
  subtractWeaponAccuracy = 0,
): string {
  const token = isBrawling ? '$brawlingaccuracy' : '$accuracy';
  const delta = resolvedAccuracy - baseAccuracy - subtractWeaponAccuracy;
  if (delta > 0) {
    return `${token}+${delta}`;
  }
  if (delta < 0) {
    return `${token}${delta}`;
  }
  return token;
}

function extractInlineAccuracyModifier(ability: ActiveAbility): number {
  const source = `${ability.effect ?? ''} ${ability.attack?.targeting ?? ''}`;
  const match = source.match(
    /with a (\\minus|-|\\plus|\+)(\d+) (?:\\glossterm\{accuracy\}|accuracy) (bonus|penalty)/i,
  );
  if (!match) {
    return 0;
  }
  const value = Number(match[2]);
  const isNeg = match[1] === '\\minus' || match[1] === '-';
  return isNeg ? -value : value;
}

function getWeaponDieIndexForMonster(monster: Creature): number {
  return monster.weapon_dice_increment || 0;
}

function computeResolvedDamage(
  monster: Creature,
  spec: AttackActionSpec,
  ability: ActiveAbility,
): DicePool {
  if (!spec.isStrike) {
    if (spec.damageDice.toString() === '0' && ability.attack?.hit) {
      const drMatch = ability.attack.hit.match(/\$dr(\d+)(l?)\b/);
      if (drMatch) {
        const rank = Number(drMatch[1]) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
        const isLow = drMatch[2] === 'l';
        return calculateDamage(monster, ability, rank, isLow);
      }
    }
    return spec.damageDice;
  }

  const rawPower = spec.useHigherPower
    ? Math.max(monster.getRelevantPower(true), monster.getRelevantPower(false))
    : monster.getRelevantPower(spec.isMagical);

  // Preserve plural weapon dice (e.g. 'fists', 'claws') for monster statblocks even though
  // the combat-simulator adapter singularizes weapon snapshots for per-hand dual attacks.
  let baseDiceCount = spec.damageDice.dice.length;
  let dieSize = spec.damageDice.dice[0]?.size ?? 0;
  if (ability.weapon) {
    try {
      const monsterWeaponDice = getWeaponDamageDice(
        ability.weapon,
        getWeaponDieIndexForMonster(monster),
      );
      baseDiceCount = monsterWeaponDice.count;
      dieSize = monsterWeaponDice.size;
    } catch {
      // Keep spec.damageDice when weapon is not in monster weapons table.
    }
  }

  let weaponMult = spec.weaponMultiplier;
  let globalMult = spec.globalMultiplier;
  if (ability.effect) {
    const multWords: Record<string, number> = {
      double: 2,
      triple: 3,
      quadruple: 4,
      'five times': 5,
      'six times': 6,
      'seven times': 7,
      'eight times': 8,
    };
    for (const rawSentence of ability.effect.split(/[.\n]/)) {
      const s = rawSentence.trim();
      const wm = s.match(
        /deals (double|triple|quadruple|five times|six times|seven times|eight times) (?:\\glossterm\{weapon damage\}|weapon damage)/,
      );
      if (wm) {
        weaponMult = Math.max(weaponMult, multWords[wm[1]] || 1);
        continue;
      }
      const gm = s.match(/deals (double|triple|quadruple) damage/);
      if (gm) {
        globalMult = Math.max(globalMult, multWords[gm[1]] || 1);
      }
    }
  }

  const diceCount = baseDiceCount * weaponMult * globalMult;
  const flat =
    globalMult * (floorAwayFromZero(rawPower * spec.powerMultiplier) + spec.extraDamageFlat);

  let pool =
    dieSize > 0 && diceCount > 0 ? DicePool.xdyPlus(diceCount, dieSize, flat) : DicePool.flat(flat);

  if (spec.extraDamageDice.dice.length > 0) {
    pool = pool.addDice(spec.extraDamageDice.dice);
  }
  if (spec.extraDamageDice.flatModifier !== 0) {
    pool = pool.addModifier(spec.extraDamageDice.flatModifier);
  }

  return pool;
}

function spliceStrikeAbility(
  monster: Creature,
  clone: ActiveAbility,
  spec: AttackActionSpec,
  resolvedWeapons: readonly WeaponSnapshot[],
  resolvedAccuracy: number,
  resolvedDamage: DicePool,
  warnings: string[],
): void {
  if (!clone.effect) {
    return;
  }

  let effect = replaceGenericTerms(monster, clone, clone.effect);
  effect = effect.replace(/\s+/g, ' ').trim();

  // Monster strikes are not restricted to melee-only or ranged-only wording from player abilities.
  effect = effect.replace(
    /(ranged|\\glossterm{ranged}|melee|\\glossterm{melee}) (\\glossterm{strike}|strike)/g,
    (...match) => match[2],
  );

  let altDefense: string | null = null;
  effect = effect.replace(
    /The attack is made against (the|each) target's (.*?) defense instead of its Armor defense\./,
    (_, __, defenseName) => {
      altDefense = defenseName;
      return '';
    },
  );

  const strikeComponentMatch = effect.match(
    /(.*?)?([yY]ou can )?([mM])ake a( mundane| \\glossterm{mundane}| magical| \\glossterm{magical})? (strike|\\glossterm{strike})([^.]*\.)(.*?)(\\hit|\\injury|\\miss|\\crit|$)(.*)/s,
  );
  if (!strikeComponentMatch) {
    warnings.push(
      `Unable to restructure strike prose for ${monster.name}.${clone.name}: keeping rewritten effect`,
    );
    clone.effect = effect;
    return;
  }

  const preStrike = strikeComponentMatch[1] || '';
  const maybeYouCan = strikeComponentMatch[2] || '';
  const useCapital = strikeComponentMatch[3] === 'M' || maybeYouCan[0] === 'Y';
  const postStrike = strikeComponentMatch[7] || '';
  const labeledEffects = `${strikeComponentMatch[8] || ''}${strikeComponentMatch[9] || ''}`;

  const makesA = maybeYouCan ? 'can make a' : 'makes a';
  let preStrikeText = useCapital
    ? `${preStrike}The $name ${makesA} `
    : `${preStrike}the $name ${makesA} `;
  preStrikeText = preStrikeText.replace(/(\$name.*)[tT]he \$name/, (_, prefix) => `${prefix}it`);

  let postStrikeText = postStrike.replace(
    /You use the higher of your (magical power|\\glossterm{magical power}) and your (mundane power|\\glossterm{mundane power})[^.]*\.\n?/,
    '',
  );
  postStrikeText = replaceGenericTerms(monster, clone, postStrikeText);

  const hitMatch = labeledEffects.match(/\\hit(.*?)(\\crit|\\injury|\\miss|$)/s);
  const hitText = hitMatch ? replaceGenericTerms(monster, clone, hitMatch[1]) : '';
  const injuryMatch = labeledEffects.match(/\\injury(.*?)(\\crit|\\miss|$)/s);
  const injuryText = injuryMatch ? replaceGenericTerms(monster, clone, injuryMatch[1]) : undefined;
  const critMatch = labeledEffects.match(/\\crit(.*?)(\\injury|\\miss|$)/s);
  const critText = critMatch ? replaceGenericTerms(monster, clone, critMatch[1]) : undefined;
  const missMatch = labeledEffects.match(/\\miss(.*)/s);
  const missText = missMatch ? replaceGenericTerms(monster, clone, missMatch[1]) : undefined;

  const weaponFromSnapshot =
    spec.weaponIndex !== undefined ? resolvedWeapons[spec.weaponIndex]?.name : undefined;
  const weaponName = clone.weapon || weaponFromSnapshot || 'weapon';
  const weaponTags = safeGetWeaponTags(clone.weapon ?? (weaponFromSnapshot as MonsterWeapon));

  let strikeRange = ' melee';
  if (weaponTags.some((tag) => /Projectile/.test(tag))) {
    strikeRange = ' ranged';
  } else if (weaponTags.some((tag) => /Thrown/.test(tag))) {
    strikeRange = '';
  }

  const defenseLabel = altDefense ?? formatDefenseList(spec.defenses);

  // If `clone.weapon` is set, `replaceAbilityPlaceholders` adds `getWeaponAccuracy(clone.weapon)`
  // when rendering `$accuracy`. Subtract it here so final rendered accuracy matches `resolvedAccuracy`.
  let weaponAccForPlaceholder = 0;
  if (clone.weapon) {
    try {
      weaponAccForPlaceholder = getWeaponAccuracy(clone.weapon);
    } catch {
      weaponAccForPlaceholder = spec.weaponAccuracy;
    }
  }
  const formattedAcc = formatAccuracyPlaceholder(
    resolvedAccuracy,
    monster.accuracy,
    false,
    weaponAccForPlaceholder,
  );

  clone.attack = {
    crit: critText,
    hit: `${resolvedDamage.toString()} damage.${hitText}`,
    miss: missText,
    injury: injuryText,
    targeting:
      `${preStrikeText}${formattedAcc}${strikeRange} strike vs. ${defenseLabel} with its ${weaponName}.${postStrikeText}`.trim(),
  };

  clone.tags = clone.tags ? [...clone.tags] : [];
  clone.tags.push(...weaponTags);
  const sweepingTag = monster.getSizeBasedSweepingTag();
  if (sweepingTag) {
    clone.tags.push(sweepingTag);
  }

  delete clone.effect;
}

function spliceBrawlingEffect(
  monster: Creature,
  clone: ActiveAbility,
  resolvedAccuracy: number,
): void {
  if (!clone.effect) {
    return;
  }

  const formattedAcc = formatAccuracyPlaceholder(resolvedAccuracy, monster.brawling_accuracy, true);

  let effect = replaceGenericTerms(monster, clone, clone.effect);
  effect = effect.replace(
    /(you can )?([mM])ake a (brawling attack|\\glossterm{brawling attack})/,
    (_, maybeYouCan, maybeCapital) => {
      const makesText = maybeYouCan ? 'can make' : 'makes';
      const theText = maybeCapital === 'M' ? 'The' : 'the';
      return `${theText} $name ${makesText} a ${formattedAcc} attack`;
    },
  );
  clone.effect = effect;
}

function spliceAttackBlock(
  monster: Creature,
  clone: ActiveAbility,
  spec: AttackActionSpec,
  resolvedAccuracy: number,
  resolvedDamage: DicePool,
): void {
  const attack = clone.attack;
  if (!attack) {
    return;
  }

  for (const key of ['crit', 'hit', 'injury', 'miss', 'targeting'] as const) {
    if (attack[key]) {
      attack[key] = replaceGenericTerms(monster, clone, attack[key]);
    }
  }

  const baseAcc = spec.isBrawling ? monster.brawling_accuracy : monster.accuracy;
  const formattedAcc = formatAccuracyPlaceholder(resolvedAccuracy, baseAcc, spec.isBrawling);

  if (attack.targeting) {
    if (/\$brawlingaccuracy|\$accuracy/.test(attack.targeting)) {
      attack.targeting = attack.targeting.replace(
        /\$(?:brawling)?accuracy(?:[+-]\d+)?\b/,
        formattedAcc,
      );
    } else {
      attack.targeting = attack.targeting.replace(
        /\b([mM])ake (an attack|a reactive attack|a \\glossterm{reactive attack}|a brawling attack|a \\glossterm{brawling attack}) vs(\.?[^,.]+?)(?: with a (?:\\plus|\\minus|-|\+)\d+ (?:\\glossterm\{)?accuracy\}? (?:bonus|penalty))?(?=[.,]|$)/g,
        (_, maybeCapital, attackType, defense) => {
          const attackText = /reactive/.test(attackType)
            ? '\\glossterm{reactive attack}'
            : 'attack';
          const theText = maybeCapital === 'M' ? 'The' : 'the';
          return `${theText} $name makes a ${formattedAcc} ${attackText} vs${defense}`;
        },
      );
    }
  }

  if (attack.hit) {
    attack.hit = attack.hit.replace(
      /\bis equal to your accuracy with this (spell|ability)\b/,
      `is ${formattedAcc}`,
    );

    let replacedPrimaryDamage = false;
    attack.hit = attack.hit.replace(/\\(damage|hp)rank(\w+)/g, (_, hpOrDamage, rankAndMaybeLow) => {
      const hpOrDamageText = hpOrDamage === 'hp' ? '\\glossterm{hit points}' : 'damage';
      if (!replacedPrimaryDamage && hpOrDamage === 'damage' && resolvedDamage.toString() !== '0') {
        replacedPrimaryDamage = true;
        return `${resolvedDamage.toString()} ${hpOrDamageText}`;
      }
      const damageRank = rankAndMaybeLow.replace('low', '');
      const lowPowerScaling = /low/.test(rankAndMaybeLow);
      const calculatedDamage = calculateDamage(
        monster,
        clone,
        parseDamageRank(damageRank),
        lowPowerScaling,
        hpOrDamage === 'hp' ? 'healing' : 'damage',
      ).toString();
      return `${calculatedDamage} ${hpOrDamageText}`;
    });
    attack.hit = attack.hit.replace(/, and any (\\glossterm{)?extra damage}? is doubled/g, '');
  }

  if (attack.crit) {
    attack.crit = replaceDamageText(monster, clone, attack.crit);
  }
  if (attack.injury) {
    attack.injury = replaceDamageText(monster, clone, attack.injury);
  }
  if (attack.miss) {
    attack.miss = replaceDamageText(monster, clone, attack.miss);
  }
}

export function resolveMonsterAbility(
  monster: Creature,
  ability: ActiveAbility,
  weapons?: readonly WeaponSnapshot[],
): ResolvedMonsterAbility {
  const clone = cloneAbility(ability);
  const warnings: string[] = [];

  clone.forMonster = true;
  delete clone.narrative;
  clone.name = clone.name.replaceAll('+', '');
  normalizeAbilityScaling(clone);
  if (clone.type && /Attune/.test(clone.type)) {
    delete clone.type;
  }

  const resolvedWeapons = weapons ?? buildWeaponSnapshots(monster);
  const spec = adaptActiveAbilityToActionSpec(clone, monster, resolvedWeapons);

  if (spec) {
    let effectiveWeaponAccuracy = spec.weaponAccuracy;
    if (spec.isStrike && clone.weapon) {
      try {
        effectiveWeaponAccuracy = getWeaponAccuracy(clone.weapon);
      } catch {
        effectiveWeaponAccuracy = spec.weaponAccuracy;
      }
    }
    const effectiveAccuracyModifier =
      spec.accuracyModifier !== 0 ? spec.accuracyModifier : extractInlineAccuracyModifier(clone);

    const resolvedAccuracy = computeTotalAccuracy({
      baseAccuracy: spec.isBrawling ? monster.brawling_accuracy : monster.accuracy,
      weaponAccuracy: effectiveWeaponAccuracy,
      strikeAccuracyBonus: spec.isStrike ? monster.accuracy_with_strikes : 0,
      attackModifier: effectiveAccuracyModifier,
      scalingAccuracyBonus: spec.scalingAccuracyBonus,
      modifiers: [],
    });
    const resolvedDamage = computeResolvedDamage(monster, spec, clone);

    if (clone.effect && isStrikeAbility({ effect: clone.effect }) && !clone.attack) {
      spliceStrikeAbility(
        monster,
        clone,
        spec,
        resolvedWeapons,
        resolvedAccuracy,
        resolvedDamage,
        warnings,
      );
    } else if (
      clone.effect &&
      !clone.attack &&
      /\b[mM]ake a (brawling attack\b|\\glossterm{brawling attack})/.test(clone.effect)
    ) {
      spliceBrawlingEffect(monster, clone, resolvedAccuracy);
    } else if (clone.attack) {
      spliceAttackBlock(monster, clone, spec, resolvedAccuracy, resolvedDamage);
    }

    if (clone.effect) {
      clone.effect = replacePowerScalingDamage(monster, clone, clone.effect);
      clone.effect = replaceGenericTerms(monster, clone, clone.effect);
      clone.effect = replaceDamageText(monster, clone, clone.effect);
    }

    clearHandledScaling(clone);
    reformatAbilityCost(clone);

    return {
      source: 'compiler',
      spec,
      ability: clone,
      warnings,
      resolvedAccuracy,
      resolvedDamage,
    };
  }

  // Fallback path: preserve graceful book generation for non-attack or unparseable monster prose.
  warnings.push(`Compiler fallback for ${monster.name}.${ability.name}: could not lower ability`);

  if (clone.attack) {
    for (const key of ['crit', 'hit', 'injury', 'miss', 'targeting'] as const) {
      if (clone.attack[key]) {
        clone.attack[key] = replaceGenericTerms(monster, clone, clone.attack[key]);
      }
    }
    if (clone.attack.hit) {
      clone.attack.hit = replaceDamageText(monster, clone, clone.attack.hit);
    }
    if (clone.attack.crit) {
      clone.attack.crit = replaceDamageText(monster, clone, clone.attack.crit);
    }
    if (clone.attack.injury) {
      clone.attack.injury = replaceDamageText(monster, clone, clone.attack.injury);
    }
    if (clone.attack.miss) {
      clone.attack.miss = replaceDamageText(monster, clone, clone.attack.miss);
    }
  }

  if (clone.effect) {
    clone.effect = replacePowerScalingDamage(monster, clone, clone.effect);
    clone.effect = replaceGenericTerms(monster, clone, clone.effect);
    clone.effect = replaceDamageText(monster, clone, clone.effect);
  }

  clearHandledScaling(clone);
  reformatAbilityCost(clone);

  return {
    source: 'fallback',
    spec: null,
    ability: clone,
    warnings,
    resolvedAccuracy: null,
    resolvedDamage: null,
  };
}

export function convertAbilityToMonsterLatex(monster: Creature, ability: ActiveAbility): string {
  const resolved = resolveMonsterAbility(monster, ability);
  let latex = convertAbilityToLatex(resolved.ability, true);
  latex = replaceGenericTerms(monster, resolved.ability, latex);
  latex = replaceAbilityPlaceholders(monster, latex, {
    isMagical: resolved.ability.isMagical,
    weapon: resolved.ability.weapon,
  });
  latex = replaceNames(latex, monster.name);
  for (const warning of [
    ...resolved.warnings,
    ...checkSuccessfullyConverted(latex, monster.name, resolved.ability.name),
  ]) {
    console.warn(warning);
  }
  return latex;
}

export function prepareActiveAbilitiesForWebPreview(
  monster: Creature,
  abilities: readonly ActiveAbility[],
): ActiveAbility[] {
  const weapons = buildWeaponSnapshots(monster);
  return abilities.map((ability) => {
    const resolved = resolveMonsterAbility(monster, ability, weapons);
    const clone = resolved.ability;

    const processText = (text: string | undefined): string | undefined => {
      if (!text) {
        return text;
      }
      let replaced = replaceAbilityPlaceholders(monster, text, {
        isMagical: clone.isMagical,
        weapon: clone.weapon,
      });
      replaced = replaceNames(replaced, monster.name);
      replaced = convertLatexToWebText(replaced);
      return replaced;
    };

    if (clone.cost) {
      clone.cost = processText(clone.cost);
    }
    if (clone.effect) {
      clone.effect = processText(clone.effect);
    }
    if (clone.attack) {
      if (clone.attack.targeting) {
        clone.attack.targeting = processText(clone.attack.targeting)!;
      }
      if (clone.attack.hit) {
        clone.attack.hit = processText(clone.attack.hit)!;
      }
      if (clone.attack.crit) {
        clone.attack.crit = processText(clone.attack.crit);
      }
      if (clone.attack.injury) {
        clone.attack.injury = processText(clone.attack.injury);
      }
      if (clone.attack.miss) {
        clone.attack.miss = processText(clone.attack.miss);
      }
    }

    return clone;
  });
}

export function formatResolvedAttackBreakdown(
  monster: Creature,
  resolved: ResolvedMonsterAbility,
): string[] {
  const lines: string[] = [`Source: ${resolved.source}`];
  const { spec } = resolved;

  if (spec) {
    const baseAcc = spec.isBrawling ? monster.brawling_accuracy : monster.accuracy;
    const strikeBonus = spec.isStrike ? monster.accuracy_with_strikes : 0;
    const formatSigned = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

    if (resolved.resolvedAccuracy !== null) {
      lines.push(
        `Accuracy: ${formatSigned(resolved.resolvedAccuracy)} (base ${formatSigned(baseAcc)}, weapon ${formatSigned(spec.weaponAccuracy)}, strike ${formatSigned(strikeBonus)}, modifier ${formatSigned(spec.accuracyModifier)}, scaling ${formatSigned(spec.scalingAccuracyBonus)})`,
      );
    }

    if (resolved.resolvedDamage !== null) {
      if (spec.isStrike) {
        const powerSource = spec.useHigherPower
          ? 'higher of mundane/magical'
          : spec.isMagical
            ? 'magical'
            : 'mundane';
        const rawPower = spec.useHigherPower
          ? Math.max(monster.getRelevantPower(true), monster.getRelevantPower(false))
          : monster.getRelevantPower(spec.isMagical);
        lines.push(
          `Damage: ${resolved.resolvedDamage.toString()} (dice ${spec.damageDice.toString()}, weapon x${spec.weaponMultiplier}, global x${spec.globalMultiplier}, ${powerSource} power ${rawPower} x${spec.powerMultiplier}, extra ${formatSigned(spec.extraDamageFlat)})`,
        );
      } else {
        lines.push(`Damage: ${resolved.resolvedDamage.toString()} (non-strike scaled dice)`);
      }
    }

    const monsterRank = typeof monster.calculateRank === 'function' ? monster.calculateRank() : 1;
    const abilityRank = resolved.ability.rank ?? 1;
    const excessRank = Math.max(0, monsterRank - abilityRank);
    if (excessRank > 0) {
      lines.push(`Excess rank: +${excessRank}`);
    }
  }

  for (const warning of resolved.warnings) {
    lines.push(`Warning: ${warning}`);
  }

  return lines;
}
