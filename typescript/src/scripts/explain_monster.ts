import { Grimoire } from '@src/monsters/grimoire';
import { Creature } from '@src/character_sheet/creature';
import { ActiveAbility, isStrikeAbility } from '@src/abilities';
import {
  convertLatexToWebText,
  replacePowerScalingDamage,
} from '@src/latex/monsters/monster_ability_text';
import {
  formatResolvedAttackBreakdown,
  resolveMonsterAbility,
} from '@src/latex/monsters/resolve_monster_ability';
import { replaceAbilityPlaceholders, replaceNames } from '@src/latex/monsters/replace_placeholders';
import {
  getWeaponAccuracy,
  getWeaponDamageDice,
  getWeaponPowerMultiplier,
  isWeapon,
} from '@src/monsters/weapons';
import {
  getEffectiveExcessDamageRank,
  parseDamageRank,
  DamageRank,
} from '@src/core_mechanics/damage_calculation';
import { DamageScaling } from '@src/core_mechanics/damage_scaling';

/**
 * Strips trailing rank-scaling clauses (e.g. `\rank{4} ...` or normalized `4 The ...`)
 * from rendered attack text so only the core attack description is shown.
 */
export function stripRankScalingText(text: string): string {
  const latexRankIdx = text.search(/\\rankline\s*\\rank\{\d+\}|\\rank\{\d+\}/);
  const withoutLatex = latexRankIdx >= 0 ? text.slice(0, latexRankIdx) : text;
  return withoutLatex.replace(/\.\s+[1-7]\s+[A-Z][\s\S]*$/, '.').trim();
}

export function explainMonsterAttacks(monster: Creature) {
  const abilities = monster.getActiveAbilities();
  let attackCount = 0;

  for (const ability of abilities) {
    const clone: ActiveAbility = {
      ...ability,
      tags: ability.tags ? [...ability.tags] : undefined,
      attack: ability.attack ? { ...ability.attack } : undefined,
    };

    if (!clone.weapon && clone.effect && isStrikeAbility({ effect: clone.effect })) {
      const weapons = monster.getEquipment().filter(isWeapon);
      if (weapons.length > 0) {
        clone.weapon = weapons[0];
      } else {
        const abilityWithWeapon = monster.getActiveAbilities().find((a) => a.weapon);
        if (abilityWithWeapon?.weapon) {
          clone.weapon = abilityWithWeapon.weapon;
        }
      }
    }

    let resolved;
    try {
      resolved = resolveMonsterAbility(monster, clone);
    } catch {
      continue;
    }
    const resolvedAbility = resolved.ability;

    const rawTargeting = resolvedAbility.attack?.targeting || resolvedAbility.effect || '';
    if (!/\$(?:brawling)?(?:consumable)?accuracy/.test(rawTargeting)) {
      continue;
    }

    attackCount++;

    const replaced = replaceNames(
      replaceAbilityPlaceholders(monster, rawTargeting, {
        isMagical: resolvedAbility.isMagical,
        weapon: resolvedAbility.weapon,
      }),
      monster.name,
    );
    const attackText = stripRankScalingText(
      convertLatexToWebText(replaced).trim().replace(/\s+/g, ' '),
    );

    let weaponAccuracy: number | undefined;
    if (resolvedAbility.weapon) {
      try {
        weaponAccuracy = getWeaponAccuracy(resolvedAbility.weapon);
      } catch {
        weaponAccuracy = 0;
      }
    }

    const isBrawling = /\$brawlingaccuracy/.test(rawTargeting);
    const baseAccuracy = isBrawling ? monster.brawling_accuracy : monster.accuracy;

    console.log(
      `\n  * ${ability.name} (${ability.kind || 'ability'}, rank ${ability.rank ?? 'none'})`,
    );
    if (ability.scaling) {
      const rankLabel = monster.is_monster ? 'monster rank' : 'character rank';
      console.log(
        `    Scaling       : ${ability.scaling} (${rankLabel}: ${monster.calculateRank()})`,
      );
    }
    if (resolvedAbility.weapon) {
      console.log(
        `    Weapon        : ${resolvedAbility.weapon} (weapon accuracy: ${weaponAccuracy})`,
      );
    }
    console.log(`    Base Accuracy : ${baseAccuracy} (${isBrawling ? 'brawling' : 'standard'})`);
    console.log(`    Attack text   : ${attackText}`);
    for (const line of formatResolvedAttackBreakdown(monster, resolved)) {
      console.log(`    ${line}`);
    }

    // --- Damage Explanation ---
    const rawHit = resolvedAbility.attack?.hit || '';
    let replacedHit = replaceNames(
      replaceAbilityPlaceholders(monster, rawHit, {
        isMagical: resolvedAbility.isMagical,
        weapon: resolvedAbility.weapon,
      }),
      monster.name,
    );
    replacedHit = convertLatexToWebText(replacedHit).trim().replace(/\s+/g, ' ');

    const damageMatch = replacedHit.match(
      /\b(?:\d+d\d+|\d+)(?:\s*\+\s*(?:\d+d\d+|\d+))*\s+damage\b/i,
    );
    if (damageMatch) {
      explainAbilityDamage(monster, ability, resolvedAbility, damageMatch[0]);
    }
  }

  if (attackCount === 0) {
    if (abilities.length === 0) {
      console.log('  (No active abilities)');
    } else {
      console.log('  (No attack abilities)');
    }
  }
}

export const explainCreatureAttacks = explainMonsterAttacks;

export function explainAbilityDamage(
  monster: Creature,
  ability: ActiveAbility,
  clone: ActiveAbility,
  damageStr: string,
) {
  console.log(`    Damage        : ${damageStr}`);

  const isStrike = Boolean(
    (ability.effect && isStrikeAbility({ effect: ability.effect })) ||
    (ability.weapon && !ability.attack),
  );

  const rawHitOrEffect = ability.attack?.hit || ability.effect || '';
  const drMatch = rawHitOrEffect.match(/\\(damage|hp)rank(\w+)|\$dr(\d+)(l)?/);

  if (isStrike && clone.weapon) {
    explainStrikeDamage(monster, ability, clone);
  } else if (drMatch) {
    explainDamageRankDamage(monster, ability, clone, drMatch);
  } else {
    console.log(`    Damage Details: Flat / consumable damage`);
  }
}

function explainStrikeDamage(monster: Creature, ability: ActiveAbility, clone: ActiveAbility) {
  const weapon = clone.weapon!;
  const diceIncrement = monster.weapon_dice_increment || 0;
  const baseDice = getWeaponDamageDice(weapon, 0);
  const incrementedDice = getWeaponDamageDice(weapon, diceIncrement);

  let weaponMult = 1;
  const sentences = (ability.effect || '').split(/[.\n]/);
  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    const match = trimmed.match(
      /deals (double|triple|quadruple|five times|six times|seven times|eight times) (\\glossterm{weapon damage}|weapon damage)/,
    );
    if (match) {
      weaponMult =
        {
          double: 2,
          triple: 3,
          quadruple: 4,
          'five times': 5,
          'six times': 6,
          'seven times': 7,
          'eight times': 8,
        }[match[1]] || 1;
    }
  }

  let globalMult = 1;
  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (
      /deals (double|triple|quadruple) (\\glossterm{weapon damage}|weapon damage)/.test(trimmed)
    ) {
      continue;
    }
    const match = trimmed.match(/deals (double|triple|quadruple) damage/);
    if (match) {
      globalMult =
        {
          double: 2,
          triple: 3,
          quadruple: 4,
        }[match[1]] || 1;
    }
  }

  let strikeIsMagical = ability.isMagical;
  const strikeMatch = ability.effect?.match(
    /(?:make a|makes a)( mundane| \\glossterm{mundane}| magical| \\glossterm{magical})? (strike|\\glossterm{strike})/i,
  );
  if (strikeMatch && strikeMatch[1]) {
    if (/mundane/.test(strikeMatch[1])) {
      strikeIsMagical = false;
    } else if (/magical/.test(strikeMatch[1])) {
      strikeIsMagical = true;
    }
  }

  const powerMultiplier = getWeaponPowerMultiplier(weapon);
  let relevantPower = monster.getRelevantPower(strikeIsMagical);
  if (ability.effect && /higher of.*mundane.*magical/.test(ability.effect)) {
    relevantPower = Math.max(monster.getRelevantPower(true), monster.getRelevantPower(false));
  }

  let extraFlatDamageFromEffect = 0;
  const normalizedEffect = replacePowerScalingDamage(monster, ability, ability.effect || '');
  const extraFlatDamageMatch = normalizedEffect.match(
    / (\d+) (extra damage|\\glossterm{extra damage})/,
  );
  if (extraFlatDamageMatch) {
    extraFlatDamageFromEffect = Number(extraFlatDamageMatch[1]);
  }

  let scalingFlatDamage = 0;
  let excessRank = 0;
  if (ability.scaling === 'damage') {
    const monsterRank = typeof monster.calculateRank === 'function' ? monster.calculateRank() : 1;
    const abilityRank = ability.rank ?? 1;
    excessRank = Math.max(0, monsterRank - abilityRank);
    scalingFlatDamage = 2 * excessRank;
  }

  const extraFlatDamage = extraFlatDamageFromEffect + scalingFlatDamage;
  const powerBonus = Math.floor(relevantPower * powerMultiplier);
  const totalFlat = globalMult * (powerBonus + extraFlatDamage);

  const diceParts = [];
  if (diceIncrement > 0) {
    diceParts.push(
      `base ${baseDice.count}d${baseDice.size} + ${diceIncrement} increment -> ${incrementedDice.count}d${incrementedDice.size}`,
    );
  } else {
    diceParts.push(`base ${baseDice.count}d${baseDice.size}`);
  }
  if (weaponMult > 1) {
    diceParts.push(
      `${weaponMult}x weapon damage -> ${incrementedDice.count * weaponMult}d${incrementedDice.size}`,
    );
  }
  if (globalMult > 1) {
    diceParts.push(
      `${globalMult}x global damage -> ${incrementedDice.count * weaponMult * globalMult}d${incrementedDice.size}`,
    );
  }

  const powerType = strikeIsMagical ? 'magical' : 'mundane';
  console.log(`    Damage Details: Strike with ${weapon}`);
  console.log(`      Dice        : ${diceParts.join(', ')}`);

  const powerCalcParts = [`${powerType} power ${relevantPower} * ${powerMultiplier} power mult`];
  if (scalingFlatDamage > 0) {
    powerCalcParts.push(`+ ${scalingFlatDamage} scaling (+2 * ${excessRank} excess rank)`);
  }
  if (extraFlatDamageFromEffect > 0) {
    powerCalcParts.push(`+ ${extraFlatDamageFromEffect} extra flat`);
  }
  if (globalMult > 1) {
    powerCalcParts.push(`* ${globalMult} global mult`);
  }
  console.log(`      Power Added : +${totalFlat} (${powerCalcParts.join(' ')})`);
}

function explainDamageRankDamage(
  monster: Creature,
  ability: ActiveAbility,
  clone: ActiveAbility,
  drMatch: RegExpMatchArray,
) {
  let damageRank: DamageRank;
  let lowPowerScaling = false;

  if (drMatch[1]) {
    const rankAndMaybeLow = drMatch[2];
    const damageRankText = rankAndMaybeLow.replace('low', '');
    lowPowerScaling = /low/.test(rankAndMaybeLow);
    damageRank = parseDamageRank(damageRankText);
  } else {
    damageRank = Number(drMatch[3]) as DamageRank;
    lowPowerScaling = Boolean(drMatch[4]);
  }

  const scaling = lowPowerScaling ? DamageScaling.drl(damageRank) : DamageScaling.dr(damageRank);
  const excessDamageRank =
    drMatch[1] === 'hp' ? damageRank : getEffectiveExcessDamageRank(ability, damageRank);
  const excessRankScaling =
    excessDamageRank === damageRank
      ? scaling.excessRankScaling
      : (lowPowerScaling ? DamageScaling.drl(excessDamageRank) : DamageScaling.dr(excessDamageRank))
          .excessRankScaling;
  const baseDice = scaling.baseDice;
  const abilityRank = ability.rank ?? 0;
  const monsterRank = monster.calculateRank();
  const excessRank = Math.max(0, monsterRank - abilityRank);

  const powerType = clone.isMagical ? 'magical' : 'mundane';
  const relevantPower = monster.getRelevantPower(clone.isMagical);

  console.log(
    `    Damage Details: Damage Rank ${damageRank}${lowPowerScaling ? ' (low power scaling)' : ''}`,
  );
  console.log(`      Base Dice   : ${baseDice.toString()}`);

  if (excessRank > 0 && excessRankScaling) {
    const parts = [];
    if (excessRankScaling.dicePerRank) {
      const dice = excessRankScaling.dicePerRank.dice;
      parts.push(
        `+${excessRank * dice.length}d${dice[0].size} (${excessRank} excess ranks * ${excessRankScaling.dicePerRank.toString()})`,
      );
    }
    if (excessRankScaling.flatDamagePerRank) {
      parts.push(
        `+${excessRank * excessRankScaling.flatDamagePerRank} flat (${excessRank} excess ranks * ${excessRankScaling.flatDamagePerRank})`,
      );
    }
    console.log(`      Excess Rank : ${parts.join(', ')}`);
  }

  if (scaling.powerScalings && scaling.powerScalings.length > 0) {
    const pScale = scaling.powerScalings[0];
    if (pScale.powerPerDice > 0 && pScale.dice) {
      const numDice = Math.floor(relevantPower / pScale.powerPerDice);
      const dieSize = pScale.dice.dice[0].size;
      console.log(
        `      Power Added : +${numDice}d${dieSize} (${powerType} power ${relevantPower}, 1d${dieSize} per ${pScale.powerPerDice} power)`,
      );
    } else if (pScale.powerPerPlus1Modifier > 0) {
      const mod = Math.floor(relevantPower / pScale.powerPerPlus1Modifier);
      console.log(
        `      Power Added : +${mod} (${powerType} power ${relevantPower}, +1 per ${pScale.powerPerPlus1Modifier} power)`,
      );
    }
  } else {
    console.log(`      Power Added : None (fixed scaling)`);
  }
}

export function explainMonster(monster: Creature) {
  console.log('='.repeat(80));
  console.log(
    ` Monster: ${monster.name} (Level ${monster.level}${monster.elite ? ' Elite' : ''} ${monster.base_class}, ${monster.size} ${monster.creature_origin})`,
  );
  console.log('='.repeat(80));

  console.log('\n--- Defenses & Speed ---');
  const common = monster.getCommonExplanations();
  for (const [key, value] of Object.entries(common)) {
    console.log(`  ${key.padEnd(10)}: ${value}`);
  }

  console.log('\n--- Core Accuracy & Power ---');
  console.log(`  Base Accuracy      : ${monster.explainProperty('accuracy')}`);
  console.log(`  Brawling Accuracy  : ${monster.explainProperty('brawling_accuracy')}`);
  console.log(`  Mundane Power      : ${monster.explainProperty('mundane_power')}`);
  console.log(`  Magical Power      : ${monster.explainProperty('magical_power')}`);
  console.log(`  Dice Increment     : ${monster.explainProperty('weapon_dice_increment')}`);
  console.log(`  Monster Rank       : ${monster.calculateRank()}`);

  console.log('\n--- Attack Accuracy & Damage ---');
  explainMonsterAttacks(monster);
  console.log('='.repeat(80) + '\n');
}

function main(monsterNameInput: string) {
  if (!monsterNameInput) {
    console.error('Please specify a monster name.');
    process.exit(1);
  }

  const grimoire = new Grimoire();
  grimoire.addAllMonsters();

  let monster: Creature | undefined;
  if (/\./.test(monsterNameInput)) {
    const [groupName, monsterName] = monsterNameInput.split('.');
    monster = grimoire.getMonsterGroup(groupName)?.monsters.find((m) => m.name === monsterName);
  } else {
    monster = grimoire.getMonster(monsterNameInput) ?? undefined;
    if (!monster) {
      for (const groupName of grimoire.getMonsterGroupNames()) {
        const found = grimoire
          .getMonsterGroup(groupName)
          ?.monsters.find((m) => m.name === monsterNameInput);
        if (found) {
          monster = found;
          break;
        }
      }
    }
  }

  if (!monster) {
    console.error(`Monster "${monsterNameInput}" not found.`);
    process.exit(1);
  }

  explainMonster(monster);
}

if (require.main === module) {
  main(process.argv[2]);
}
