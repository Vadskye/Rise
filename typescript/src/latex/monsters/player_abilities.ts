import { Creature } from '@src/character_sheet/creature';
import { convertAbilityToLatex } from '@src/latex/convert_ability_to_latex';
import {
  ActiveAbility,
  ManeuverDefinition,
  PassiveAbility,
  SpellDefinition,
  standardizeManeuver,
  standardizeSpell,
  isStrikeAbility,
} from '@src/abilities';
import {
  getWeaponDamageDice,
  getWeaponTags,
  getWeaponPowerMultiplier,
  MonsterWeapon,
} from '@src/monsters/weapons';
import {
  addAccuracyToEffect,
  replaceAbilityPlaceholders,
  replaceNames,
} from '@src/latex/monsters/replace_placeholders';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { calculateDamage, parseDamageRank } from '@src/core_mechanics/damage_calculation';

// It's the same except that `effect` and `weapon` are mandatory.
export interface StrikeActiveAbility extends Omit<ActiveAbility, 'effect' | 'weapon'> {
  effect: string;
  weapon: MonsterWeapon;
}

export function convertManeuverToMonsterLatex(
  monster: Creature,
  maneuver: ManeuverDefinition,
): string {
  return convertAbilityToMonsterLatex(monster, standardizeManeuver(maneuver));
}

export function convertSpellToMonsterLatex(monster: Creature, spell: SpellDefinition): string {
  return convertAbilityToMonsterLatex(monster, standardizeSpell(spell));
}

export function convertAbilityToMonsterLatex(monster: Creature, ability: ActiveAbility): string {
  let latex = convertAbilityToLatex(reformatAsMonsterAbility(monster, ability), true);
  latex = replaceGenericTerms(monster, ability, latex);
  latex = replaceAbilityPlaceholders(monster, latex, {
    isMagical: ability.isMagical,
    weapon: ability.weapon,
  });
  checkSuccessfullyConverted(latex, monster.name, ability.name);
  return latex;
}

function replaceGenericTerms(
  monster: Creature,
  ability: ActiveAbility,
  abilityPart: string,
): string {
  function replace(
    pattern: RegExp,
    replacement: string | ((substring: string, ...args: string[]) => string),
  ) {
    abilityPart =
      typeof replacement === 'string'
        ? abilityPart.replace(pattern, replacement)
        : abilityPart.replace(pattern, replacement);
  }

  // Assume monsters always pay the stamina and don't track it. Cheating!
  // This is made a bit more complicated because the original latex could have line
  // breaks, since we're joining multiple sentences together.
  replace(
    /\bYou can (?:spend|increase) (?:one|your) (stamina|\\glossterm{stamina})(?: by one)?\.\n? +If you do, you/g, // nolint
    'You',
  );

  replace(/\byour next action\b/g, 'its next action');
  replace(/\byour next turn\b/g, 'its next turn');
  replace(/\byour attack result\b/g, 'the attack result');
  replace(/\byou (touch\b|\\glossterm{touch})/g, 'it \\glossterm{touches}');
  replace(/\byou are\b/g, 'it is');
  replace(/\bYou are\b/g, 'The $name is');
  replace(/\bYou and the\b/g, 'The $name and the');
  replace(/\bYou and all\b/g, 'The $name and all');
  replace(/\bYou also control\b/g, 'The $name also controls');
  replace(/\bYou become\b/g, 'The $name becomes');
  replace(/\b, you become\b/g, ', it becomes');
  replace(/\bYou must have\b/g, 'The $name must have');
  replace(/\b, you move\b/g, ', it moves');
  replace(
    /\bMove up to your (speed\b|\\glossterm{speed})/g,
    'The $name moves up to its \\glossterm{speed}',
  );
  replace(/\byour (speed\b|\\glossterm{speed})/g, 'its \\glossterm{speed}');
  replace(/\byour attack\b/g, 'its attack');
  replace(/\bwhether you get\b/g, 'whether it gets');
  replace(/\byou cannot get\b/g, 'it cannot get');
  replace(/\bthat you missed\b/g, 'that it missed');
  // TODO: standardize on "protects you" vs "affects attacks against you"
  replace(/\bprotects you\b\b/g, 'protects the $name');
  replace(/\battacks against you\b\b/g, 'attacks against the $name');
  replace(/\byour subsequent\b/g, "the $name's subsequent");
  replace(/\bYou can\b/g, 'The $name can');
  replace(
    /\\empowered\b/g,
    `\\buff{empowered} \\reminder{\\plus${monster.calculateRank()} damage}`,
  );
  replace(
    /\bWhen you cast this spell, you create\b/g,
    'When the $name casts this spell, it creates',
  );
  replace(/\bYou create\b/g, 'The $name creates');
  // The preceding comma probably means we can safely use 'it' instead of 'the $name'?
  replace(/\b, you create\b/g, ', it creates');
  replace(/\bYou regain\b/g, 'The $name regains');
  replace(
    /\bYou (briefly |\\glossterm{briefly} )?gain\b/g,
    (_, maybeBriefly) => `The $name ${maybeBriefly || ''}gains`,
  );
  replace(
    /\byou (briefly |\\glossterm{briefly} )?gain\b/g,
    (_, maybeBriefly) => `it ${maybeBriefly || ''}gains`,
  );
  // This is overly specific since we might want to use "it" for some uses of "you
  // regain".
  replace(/\bIn addition, you regain\b/g, 'In addition, the $name regains');
  replace(/\b([yY])ou( briefly| \\glossterm{briefly})? take\b/g, (_, capital, briefly) => {
    const the = capital === 'Y' ? 'The' : 'the';
    return `${the} $name${briefly || ''} takes`;
  });
  replace(/\bYou reduce your\b/g, 'The $name reduces its');
  replace(/\bYou inscribe\b/g, 'The $name inscribes');
  replace(
    /\bYou (\\glossterm{briefly}|briefly) cannot use\b/g,
    'The $name \\glossterm{briefly} cannot use',
  );
  replace(/\bact by you\b/g, 'act by the $name');
  replace(/goaded by you\b/g, 'goaded by the $name');
  replace(/\bto you\b/g, 'to it');
  replace(/\byour space\b/g, 'its space');
  replace(/\baway from you\b/g, 'away from it');
  replace(
    /(\bemanation|\\glossterm{emanation}) from you\b/g,
    '\\glossterm{emanation} from the $name',
  );
  replace(/(\$[nN]ame.*)from your location\b/g, (_, prefix) => `${prefix}from its location`);
  replace(/\bfrom your location\b/g, "from the $name's location");
  replace(/\byour starting location\b/g, 'its starting location');
  replace(/\byour ending location\b/g, 'its starting location');
  replace(/\bChoose yourself or\b/g, 'The $name chooses itself or');
  replace(/\byou can choose\b/g, 'the $name can choose');
  replace(/\byour (allies\b|\\glossterm{allies})/g, 'its allies');
  replace(
    /\byour (available movement\b|\\glossterm{available movement})/g,
    'its available movement',
  );
  replace(/\$name(.*?)the \$name\b/g, (_, mid) => `$name${mid}it`);
  replace(/\bYou must be (alive|\\glossterm{alive}) to (cast this spell|use this ability)\./g, '');
  replace(/\bthe \$name, the \$name\b/g, 'the $name, it');
  replace(/\bAfter you attack\b/g, 'After the $name attacks');
  replace(/\byou lose\b/g, 'it loses');
  replace(/\byou include yourself\b/g, 'it includes itself');
  replace(/\byou still only make\b/g, 'it still only makes');
  replace(/\bof you before your movement\b/g, 'of it before its movement');
  replace(/\bduring your movement\b/g, 'during its movement');
  replace(/\byou moved through\b/g, 'it moved through');
  replace(/\bafter your strike\b/g, 'after its strike');
  replace(/\byou control the\b/g, 'the $name controls the');
  // Normally we replace 'hit' with 'hits', but not if it was referring to the past tense.
  replace(/\bIf you hit(.*?)last turn\b/g, (_, context) => `If the $name hit${context}last turn`);
  replace(/\bIf you hit\b/g, 'If the $name hits');
  replace(/\bif you hit\b/g, 'if the $name hits');
  replace(/\bIf you get\b/g, 'If the $name gets');
  replace(/\bThe number of targets affected by this spell cannot be modified by abilites\./g, '');
  replace(/\bto your (\w+) defense\b/g, (_, defense) => `to its ${defense} defense`);
  replace(/\bof you as\b/g, 'of the $name as');

  // Jumping
  replace(/\bYou jump\b/g, 'The $name jumps');
  replace(/\bWhen you land\b/g, 'When it lands');
  replace(/\bof your leap\b/g, 'of its leap');
  replace(/\byour landing point\b/g, 'its landing point');
  replace(/, you emit\b/g, ', it emits');

  // This whole thing is probably just for clairvoyance?
  replace(/\bYou do not need\b/g, 'The $name does not need');
  replace(/\bYou must specify\b/g, 'The $name must specify');
  replace(/\byou cannot see\b/g, 'it cannot see');
  replace(/, you choose\b/g, ', the $name chooses');
  replace(/\bIf you choose\b/g, 'If the $name chooses');
  replace(/\bIf you both\b/g, 'If the $name both');
  replace(/\byou see and hear\b/g, 'it sees and hears');
  replace(/\bor from your\b/g, 'or from its');
  replace(/\byour observation ability\b/g, "the $name's observation ability");
  replace(/\byour normal body\b/g, 'its normal body');
  replace(/\bYou otherwise act\b/g, 'The $name otherwise acts');
  replace(/\bthough you\b/g, 'though it');
  replace(/\bsee your body\b/g, 'see its body');
  replace(/\byour intended\b/g, 'its intended');
  replace(/\bmaking you\b/g, 'making it');
  replace(/\ballow you\b/g, 'allow it');
  replace(/\bimprove your\b/g, 'improve its');

  // Elite monsters cheat this kind of cost.
  const halfHpCost = monster.elite
    ? Math.floor(monster.hit_points / 4)
    : Math.floor(monster.hit_points / 2);
  replace(
    /\bto be equal to half your maximum (hit points|\\glossterm{hit points})\b/g,
    `to ${halfHpCost} \\glossterm{hit points}`,
  );
  replace(/, you gain/g, ', it gains');
  replace(/\blife becomes linked to yours\b/g, "life becomes linked to the $name's life");
  replace(/\blarger than you\b/g, 'larger than the $name');

  replace(/\bYou (fling\b|\\glossterm{fling})/g, 'The $name \\glossterm{flings}');
  // Include 'it' in the match here because it confirms that we don't want to say 'it
  // flings'.
  replace(/\byou (fling\b|\\glossterm{fling}) it\b/g, 'the $name \\glossterm{flings} it');
  replace(/\bYou (teleport\b|\\glossterm{teleport})/g, 'The $name \\glossterm{teleports}');
  replace(/\byou (teleport\b|\\glossterm{teleport}) it/g, 'the $name \\glossterm{teleports} it');

  replace(/\bsame stable surface as you\b/g, 'same stable surface as it');
  // This is tricky; "range of you" could be part of multiple grammatical patterns
  replace(/\brange of you\b/g, 'range of itself');
  replace(/\bfeet of you\b/g, 'feet of itself');
  replace(/\bYou must\b/g, 'The $name must');
  replace(/\bOtherwise, you do\b/g, 'Otherwise, it does');
  replace(/\bHowever, you do\b/g, 'However, it does');
  // In general, page references don't work in monster abilities, since they typically
  // refer to book sections that would only appear in the Comprehensive Codex.
  replace(/ \(see \\pcref{[^}]+}\)/, '');
  // This phrasing is typically seen with fear effects
  replace(/\bby you\b/, 'by the $name');
  replace(/(\$[nN]ame.*)attacked you\b/, (_, prefix) => `${prefix}attacked it`);

  replace(/\bif you take\b/g, 'if the $name takes');
  replace(/, if you lost\b/g, ', if the $name lost');
  replace(/\bIf you do\b/g, 'If it does');
  replace(/(\$[nN]ame.*)\bif you\b/g, (_, prefix) => `${prefix}if it`);
  replace(/\bto your destination\b/g, 'to the destination');
  replace(/\bat your destination\b/g, 'at its destination');

  // Monsters don't generally have "spells", they just have abilities
  replace(/\bWhen you cast this spell\b/g, 'When it uses this ability');
  replace(/\bto cast this spell\b/g, 'to use this ability');
  replace(/\bthis spell\b/g, 'this ability');

  // "from you" is tricky. We want to replace "attack from you" with "attack from the
  // $name", but every variant of "area from you" with "area from itself".
  replace(/\battack from you\b/g, 'attack from the $name');
  replace(/\bdistance from you\b/g, 'distance from itself');
  replace(
    /(\bradius|\bcone|\\glossterm{cone}|\bline|\\glossterm{line}|\bzone|\\glossterm{zone}|\bemanation|\\glossterm{emanation}) from you\b/g,
    (_, area) => `${area} from itself`,
  );

  abilityPart = replacePowerScalingDamage(monster, ability, abilityPart);

  return abilityPart;
}

export function replacePowerScalingDamage(
  monster: Creature,
  ability: ActiveAbility,
  text: string,
): string {
  function replace(
    pattern: RegExp,
    replacement: string | ((substring: string, ...args: string[]) => string),
  ) {
    text =
      typeof replacement === 'string'
        ? text.replace(pattern, replacement)
        : text.replace(pattern, replacement);
  }

  // This is lazy; we should support other extra damage variants, like 2x power or damage
  // dice.
  const fullPower = monster.getRelevantPower(ability.isMagical);
  replace(
    /(extra damage|\\glossterm{extra damage}) equal to your (\\glossterm{power}|power)/g,
    `${fullPower} \\glossterm{extra damage}`,
  );
  replace(/\bdamage equal to your (\\glossterm{power}|power)/g, `${fullPower} damage`);
  const halfPower = Math.floor(fullPower / 2);
  replace(
    /(extra damage|\\glossterm{extra damage}) equal to half your (\\glossterm{power}|power)/g,
    `${halfPower} \\glossterm{extra damage}`,
  );
  replace(/\bdamage equal to half your (\\glossterm{power}|power)/g, `${halfPower} damage`);

  replace(
    /(hit points|\\glossterm{hit points}) equal to ?(\w+)?( times)? your (power|\\glossterm{power})/,
    (_, __, multiplier) => {
      const numericMultiplier =
        {
          half: 0.5,
          twice: 2,
          two: 2,
          three: 3,
          four: 4,
          five: 5,
          six: 6,
          seven: 7,
          eight: 8,
          nine: 9,
        }[multiplier as string] || 1;

      const hitPoints = Math.floor(monster.getRelevantPower(ability.isMagical) * numericMultiplier);

      return `${hitPoints} hit points`;
    },
  );

  return text;
}

// monsterName and abilityName are only provided to improve the clarity of warnings and
// errors.
function checkSuccessfullyConverted(abilityText: string, monsterName: string, abilityName: string) {
  const warn = (message: string) => {
    console.warn(`Problem reformatting ${monsterName}.${abilityName}: ${message}`);
  };

  // Ignore the name of the ability when testing; it's fine if an ability's name includes
  // "you", for example.
  abilityText = abilityText
    .replace(/ability}\*?{[^}]+}/g, '')
    .replace(/hypertargetraised{[^}]+}/g, '');

  if (/\$[nN]ame.*\$[nN]ame/.test(abilityText)) {
    warn("Ability repeats '$name' in the same line");
  }

  if (/\\hit.*\\hit/s.test(abilityText)) {
    warn("Ability has two '\\hit' sections");
  }

  if (/\b[yY]our?\b/.test(abilityText)) {
    warn("Ability still says 'you'");
  }

  // Whenever we deal with an ability's scaling automatically, we clear it so it doesn't
  // show up in the final ability. This means that we didn't handle some scaling value
  // correctly.
  if (/\b[fF]or each rank beyond\b/.test(abilityText)) {
    warn('Ability still has listed scaling');
  }

  if (/\\damagerank/.test(abilityText)) {
    warn('Ability still has listed \\damagerank');
  }

  if (/\\hprank/.test(abilityText)) {
    warn('Ability still has listed \\hprank');
  }

  if (/\\hprank/.test(abilityText)) {
    warn('Ability still has listed \\hprank');
  }

  // Note that we don't allow any interstitial text; this means we don't find "can make a
  // +9 strike", which is a valid outcome from the conversion process.
  if (/\b[mM]ake a (strike\b|\\glossterm{strike})/.test(abilityText)) {
    warn('Ability still says it makes a strike');
  }

  if (/defense[^.]+instead of[^.]+defense/.test(abilityText)) {
    warn('Ability still says it uses one defense instead of another');
  }
}

// Convert a standard spell or maneuver that appears in the player-facing section of the
// book so it is written as a monster ability. It requires a monster with all of its
// statistics correctly calculated so we can correctly determine the accuracy and damage
// of abilities. Note that we still use placeholders that will be handled separately in
// `replacePlaceholders`. This avoids needing to duplicate some of the formatting logic
// that placeholders can handle, and it allows us to make simplifying assumptions with our
// regex patterns (like checking for "$name" to check if we're repeating the monsters's
// name).
export function reformatAsMonsterAbility(monster: Creature, ability: ActiveAbility): ActiveAbility {
  ability.forMonster = true;

  // Monster abilities shouldn't show the normal player-facing narrative text
  delete ability.narrative;

  // Monster ability names shouldn't have player-relevant suffixes like "+".
  // TODO: Should this also remove prefixes like "Mighty"?
  ability.name = ability.name.replaceAll('+', '');

  reformatAbilityScaling(ability);

  // Ignore attunement tags, since monsters don't attune.
  if (ability.type && /Attune/.test(ability.type)) {
    delete ability.type;
  }

  if (ability.effect && isStrikeAbility({ effect: ability.effect })) {
    if (!ability.weapon) {
      throw new Error(
        `Monster ability ${monster.name}.${ability.name}: Strike ability has no weapon`,
      );
    }
    if (ability.attack) {
      throw new Error(
        `Monster ability ${monster.name}.${ability.name}: Strike ability already makes an explicit attack`,
      );
    }
    // It's weird we have to cast here, because we have `if` statements that check both
    // parts of the changes individually. Seems like Typescript doesn't maintain that
    // context long enough, though.
    restructureStrikeAbility(monster, ability as StrikeActiveAbility);
  }

  if (
    ability.effect &&
    /\b[mM]ake a (brawling attack\b|\\glossterm{brawling attack})/.test(ability.effect)
  ) {
    restructureBrawlingAbility(monster, ability);
  }

  if (ability.attack) {
    for (const key of ['crit', 'hit', 'injury', 'miss', 'targeting'] as const) {
      if (ability.attack[key]) {
        ability.attack[key] = replaceGenericTerms(monster, ability, ability.attack[key]);
      }
    }

    reformatAttackTargeting(monster, ability);
    reformatAttackConsequences(monster, ability);
  }

  if (ability.effect) {
    ability.effect = replaceDamageText(monster, ability, ability.effect);
    if (ability.scaling === 'healing') {
      // This should have been handled by `replaceDamageText`.
      delete ability.scaling;
    }
  }

  reformatAbilityCost(ability);

  return ability;
}

function reformatAbilityScaling(ability: ActiveAbility) {
  const specialScaling =
    typeof ability.scaling === 'object' ? ability.scaling.special : undefined;
  // We can automatically handle this kind of simple scaling
  if (specialScaling && /\bBoth instances of damage\b/.test(specialScaling)) {
    ability.scaling = 'damage';
  }
  if (specialScaling && /\bdamage increases.*healing increases\b/.test(specialScaling)) {
    ability.scaling = 'damage';
  }
}

// Normally, abilities that make strikes say "make a strike" in the text of
// `ability.effect`. If we rewrite that to use `ability.attack`, we can use the standard
// attack-parsing logic to format it without duplicating logic between strike-based
// abilities and non-strike abilities. Since strikes don't use standard damage rank
// values, we also have to calculate the exact damage dealt by the strike here.
export function restructureStrikeAbility(monster: Creature, ability: StrikeActiveAbility) {
  // Although we do call `replaceGenericTerms` at the end, calling it on `effect`
  // *before* processing it makes some of our processing easier. For example, we can
  // reliably use `$name` in regex rather than something like `(you|$name)`.
  ability.effect = replaceGenericTerms(monster, ability, ability.effect);
  // Normalize whitespace
  ability.effect = ability.effect.replace(/\s+/g, ' ').trim();

  // Perform generic replacements that matter regardless of which hit/injury/targeting
  // segment they correspond to.
  // We don't care if the strike was originally restricted to melee-only or ranged-only.
  ability.effect = ability.effect.replace(
    /(ranged|\\glossterm{ranged}|melee|\\glossterm{melee}) (\\glossterm{strike}|strike)/g,
    (...match) => match[2],
  );

  let defense = 'Armor';
  // Use the correct alternate defense and strip the whole sentence, since we've
  // incorporated it into the effect.
  ability.effect = ability.effect.replace(
    /The attack is made against (the|each) target's (.*?) defense instead of its Armor defense./,
    (_, __, altDefense) => {
      defense = altDefense;
      return '';
    },
  );

  const strikeComponentMatch = ability.effect.match(
    /(.*?)?([yY]ou can )?([mM])ake a( mundane| \\glossterm{mundane}| magical| \\glossterm{magical})? (strike|\\glossterm{strike})([^.]*\.)(.*?)(\\hit|\\injury|\\miss|\\crit|$)(.*)/s,
  );
  if (!strikeComponentMatch) {
    throw new Error(`${ability.name}: Unable to parse strike: '${ability.effect}'`);
  }
  const preStrike = strikeComponentMatch[1] || '';
  const maybeYouCan = strikeComponentMatch[2] || '';
  const useCapital = strikeComponentMatch[3] === 'M' || maybeYouCan[0] === 'Y';
  const mundaneOrMagical = (strikeComponentMatch[4] || '').trim();
  const restOfStrikeSentence = strikeComponentMatch[6];
  const postStrike = strikeComponentMatch[7];
  const labeledEffects = `${strikeComponentMatch[8] || ''}${strikeComponentMatch[9] || ''}`;

  let strikeIsMagical = ability.isMagical;
  if (/mundane/.test(mundaneOrMagical)) {
    strikeIsMagical = false;
  } else if (/magical/.test(mundaneOrMagical)) {
    strikeIsMagical = true;
  }

  const makesA = maybeYouCan ? 'can make a' : 'makes a';
  let preStrikeText = useCapital
    ? `${preStrike}The $name ${makesA} `
    : `${preStrike}the $name ${makesA} `;
  // Fix duplicate 'the $name' in case the pre-strike text already contains the monster's
  // name.
  preStrikeText = preStrikeText.replace(/(\$name.*)[tT]he \$name/, (_, prefix) => `${prefix}it`);
  // We intentionally exclude the rest of the strike sentence from this text.
  // The rest of the sentence typically includes modifiers, like accuracy or damage
  // modifiers, that we already calculate.
  let postStrikeText = postStrike || '';
  // This is already factored in automatically by `calculateStrikeDamage`
  postStrikeText = postStrikeText.replace(
    /You use the higher of your (magical power|\\glossterm{magical power}) and your (mundane power|\\glossterm{mundane power})[^.]*.\n?/,
    '',
  );

  const hitMatch = labeledEffects.match(/\\hit(.*?)(\\crit|\\injury|\\miss|$)/s);
  const hitText = hitMatch ? hitMatch[1] : '';
  const injuryMatch = labeledEffects.match(/\\injury(.*?)(\\crit|\\miss|$)/s);
  const injuryText = injuryMatch ? injuryMatch[1] : undefined;
  const critMatch = labeledEffects.match(/\\crit(.*?)(\\injury|\\miss|$)/s);
  const critText = critMatch ? critMatch[1] : undefined;
  const missMatch = labeledEffects.match(/\\miss(.*)/s);
  const missText = missMatch ? missMatch[1] : undefined;

  const accuracyModifierText = calculateStrikeAccuracyText(monster, ability, restOfStrikeSentence);
  let strikeRange = ' melee';
  const tags = getWeaponTags(ability.weapon);
  if (tags.some((tag) => /Projectile/.test(tag))) {
    strikeRange = ' ranged';
  } else if (tags.some((tag) => /Thrown/.test(tag))) {
    // Assume thrown weapons can be used at any range.
    strikeRange = '';
  }

  ability.attack = {
    crit: critText,
    hit: `${calculateStrikeDamage(monster, ability, strikeIsMagical).toString()} damage.${hitText}`,
    miss: missText,
    injury: injuryText,
    // TODO: if we support non-melee monster weapons, this would have to check the weapon
    // to determine melee vs ranged.
    targeting:
      `${preStrikeText}$accuracy${accuracyModifierText}${strikeRange} strike vs. ${defense} with its ${ability.weapon}.${postStrikeText}`.trim(),
  };

  ability.tags = ability.tags || [];
  const weaponTags = getWeaponTags(ability.weapon);
  ability.tags.push(...weaponTags);
  // TODO: if any monster weapons can sweep, we will need to sum together their sweeping
  // value.
  const sweepingTag = monster.getSizeBasedSweepingTag();
  if (sweepingTag) {
    ability.tags.push(sweepingTag);
  }

  // All of the information from the effect should be contained in `ability.attack`, and
  // it's not well defined how to display an ability with both an `effect` and `attack`.
  // We technically shouldn't have access to the 'effect' key here so we have to cheat the
  // types a bit.
  delete (ability as ActiveAbility).effect;
}

export function restructureBrawlingAbility(monster: Creature, ability: ActiveAbility) {
  ability.effect = replaceGenericTerms(monster, ability, ability.effect!);

  // TODO: handle brawling attacks with local accuracy modifiers
  ability.effect = ability.effect.replace(
    /(you can )?([mM])ake a (brawling attack|\\glossterm{brawling attack})/,
    (_, maybeYouCan, maybeCapital) => {
      const makesText = maybeYouCan ? 'can make' : 'makes';
      const theText = maybeCapital === 'M' ? 'The' : 'the';
      return `${theText} $name ${makesText} a $brawlingaccuracy attack`;
    },
  );
}

function calculateStrikeAccuracyText(
  monster: Creature,
  ability: StrikeActiveAbility,
  restOfStrikeSentence: string,
): string {
  let accuracyModifierText = '';
  const accuracyMatch = restOfStrikeSentence.match(
    /with a (\\minus|-|\\plus|\+)(\d+) (\\glossterm{accuracy}|accuracy) (bonus|penalty)/,
  );
  if (!accuracyMatch) {
    return '';
  }

  let accuracyModifier = 0;
  if (accuracyMatch) {
    const modifierSign = standardizeModifierSign(accuracyMatch[1]);
    if (!accuracyMatch[2]) {
      throw new Error(
        `Monster ability ${monster.name}.${ability.name}: Failed to parse strike accuracy modifier '${accuracyMatch[2]}'`,
      );
    }
    if (modifierSign === '-') {
      accuracyModifier -= Number(accuracyMatch[2]);
    } else {
      accuracyModifier += Number(accuracyMatch[2]);
    }
  }

  if (accuracyModifier > 0) {
    accuracyModifierText = `+${accuracyModifier}`;
  } else if (accuracyModifier < 0) {
    accuracyModifierText = `${accuracyModifier}`;
  }

  return accuracyModifierText;
}

// LaTeX can represent modifier signs with '\\minus' or '\\plus' instead of '-' or '+'.

// This modifies `ability` in place.
export function reformatAttackTargeting(monster: Creature, ability: ActiveAbility) {
  // For convenience
  const attack = ability.attack!;

  let scalingAccuracyModifier = 0;
  if (ability.scaling === 'accuracy') {
    scalingAccuracyModifier = Math.max(0, monster.calculateRank() - ability.rank);
    // This marks that we've dealt with the scaling
    ability.scaling = undefined;
  } else if (ability.scaling === 'double_accuracy') {
    scalingAccuracyModifier = Math.max(0, monster.calculateRank() - ability.rank) * 2;
    ability.scaling = undefined;
  }

  // The ability is already formatted using $accuracy, so we just need to apply scaling.
  if (/\$accuracy/.test(attack.targeting)) {
    if (scalingAccuracyModifier > 0) {
      attack.targeting = addAccuracyToEffect(
        scalingAccuracyModifier,
        attack.targeting,
        `${monster.name}.${ability.name}`,
      );
    }
    return;
  }

  // Accuracy-modified attack.
  attack.targeting = attack.targeting.replace(
    /\b([mM])ake (an attack|a reactive attack|a \\glossterm{reactive attack}|a brawling attack|a \\glossterm{brawling attack}) vs(.+) with a (\\plus|\\minus|-|\+)(\d+) (\\glossterm{)?accuracy}? (bonus|penalty)\b/g,
    (_, maybeCapital, attackType, defense, modifierSign, modifierValue) => {
      modifierSign = standardizeModifierSign(modifierSign);
      const withSign = modifierSign === '+' ? Number(modifierValue) : Number(modifierValue) * -1;
      const withScaling = withSign + scalingAccuracyModifier;
      modifierSign = withScaling >= 0 ? '+' : '-';
      const withoutSign = Math.abs(withScaling);

      const accuracyText = /brawling/.test(attackType) ? '$brawlingaccuracy' : '$accuracy';
      const attackText = /reactive/.test(attackType) ? '\\glossterm{reactive attack}' : 'attack';
      const theText = maybeCapital === 'M' ? 'The' : 'the';
      return `${theText} $name makes a ${accuracyText}${modifierSign}${withoutSign} ${attackText} vs${defense}`;
    },
  );

  const scalingAccuracyModifierText =
    scalingAccuracyModifier > 0 ? `+${scalingAccuracyModifier}` : '';
  // Baseline accuracy attack
  attack.targeting = attack.targeting.replace(
    /\b([mM])ake (an attack|a reactive attack|a \\glossterm{reactive attack}|a brawling attack|a \\glossterm{brawling attack})/g,
    (_, maybeCapital, attackType) => {
      const accuracyText = /brawling/.test(attackType) ? '$brawlingaccuracy' : '$accuracy';
      const attackText = /reactive/.test(attackType) ? '\\glossterm{reactive attack}' : 'attack';
      const theText = maybeCapital === 'M' ? 'The' : 'the';
      return `${theText} $name makes a ${accuracyText}${scalingAccuracyModifierText} ${attackText}`;
    },
  );
}

// This modifies `ability` in place
export function reformatAttackConsequences(monster: Creature, ability: ActiveAbility) {
  // For convenience
  const attack = ability.attack!;

  // This usually comes from poisons.
  attack.hit = attack.hit.replace(/\bis equal to your accuracy with this (spell|ability)\b/, () => {
    // We need the full $accuracy string, including any local modifiers, that was already
    // calculated in `reformatAttackTargeting`.
    const accuracyMatch = attack.targeting.match(/\$accuracy([+-]\d+)?/);
    // In the future, it's possible that we should default to monster.accuracy. For now,
    // this is surprising, so throw an error.
    if (!accuracyMatch) {
      throw new Error(`${monster.name}.${ability.name}: Can't find existing $accuracy value`);
    }
    const accuracyText = `$accuracy${accuracyMatch[1] || ''}`;
    return `is ${accuracyText}`;
  });

  attack.hit = replaceDamageText(monster, ability, attack.hit);
  if (attack.crit) {
    attack.crit = replaceDamageText(monster, ability, attack.crit);
  }
  if (attack.injury) {
    attack.injury = replaceDamageText(monster, ability, attack.injury);
  }

  // We should have applied all damage scaling values, so we can safely remove this to
  // mark our handling of the scaling complete.
  if (ability.scaling === 'damage') {
    delete ability.scaling;
  }
}

// This can be run for attack.hit, attack.crit, and attack.injury, since they all can have
// damage values listed. This doesn't modify in place. It also doesn't generally calculate
// strike-based damage, which is handled by `restructureStrikeAbility`.
function replaceDamageText(monster: Creature, ability: ActiveAbility, effectText: string): string {
  effectText = effectText.replace(/\\(damage|hp)rank(\w+)/g, (_, hpOrDamage, rankAndMaybeLow) => {
    const damageRank = rankAndMaybeLow.replace('low', '');
    const lowPowerScaling = /low/.test(rankAndMaybeLow);
    const calculatedDamage = calculateDamage(
      monster,
      ability,
      parseDamageRank(damageRank),
      lowPowerScaling,
    ).toString();
    const hpOrDamageText = hpOrDamage === 'hp' ? '\\glossterm{hit points}' : 'damage';
    return `${calculatedDamage} ${hpOrDamageText}`;
  });

  // For now, we just ignore this, since monsters never have extra damage.
  effectText = effectText.replace(/, and any (\\glossterm{)?extra damage}? is doubled/g, '');

  return effectText;
}

function reformatAbilityCost(ability: Pick<ActiveAbility, 'cost'>) {
  if (!ability.cost) {
    return;
  }

  if (ability.cost === 'One optional \\glossterm{stamina} (see text).') {
    delete ability.cost;
  } else {
    ability.cost = ability.cost.replace(
      /You (\\glossterm{briefly}|briefly)/,
      (...match) => `The $name ${match[1]}`,
    );
  }
}

export function convertPassiveAbilityToMonsterLatex(ability: PassiveAbility): string {
  const magicalText = ability.isMagical ? '\\sparkle' : '';
  return `
    \\parhead{${ability.name}${magicalText}} ${ability.effect}
  `;
}

// LaTeX can represent modifier signs with '\\minus' or '\\plus' instead of '-' or '+'.
export function standardizeModifierSign(latexModifierSign: string): '-' | '+' {
  if (latexModifierSign === '\\minus' || latexModifierSign === '-') {
    return '-';
  } else if (latexModifierSign === '\\plus' || latexModifierSign === '+') {
    return '+';
  } else {
    throw new Error(`Unable to parse LaTeX modifier sign '${latexModifierSign}'`);
  }
}

// We need an explicit `isMagical` here because some magical abilities make mundane
// strikes.
export function calculateStrikeDamage(
  monster: Creature,
  ability: ActiveAbility,
  isMagical: boolean,
): DicePool {
  const weapon = ability.weapon!;

  // We only check the sentence of the strike to avoid catching conditional clauses.
  const strikeSentenceMatch = ability.effect?.match(/([mM]ake[^.]+strike[^.]*\.)/);
  if (!strikeSentenceMatch) {
    throw new Error(
      `${monster.id}.${ability.name}: Cannot calculate strike damage for an ability that does not make a strike`,
    );
  }

  let globalDamageMultiplier = 1;
  const sentences = (ability.effect || '').split(/[.\n]/);
  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    const match = trimmed.match(/deals (double|triple|quadruple) damage/);
    if (match) {
      globalDamageMultiplier =
        {
          double: 2,
          triple: 3,
          quadruple: 4,
        }[match[1]] || 1;
      break;
    }
  }

  let weaponDamageMultiplier = 1;
  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    const match = trimmed.match(
      /deals (double|triple|quadruple|five times|six times|seven times|eight times) (\\glossterm{weapon damage}|weapon damage)/,
    );
    if (match) {
      const val = {
        double: 2,
        triple: 3,
        quadruple: 4,
        'five times': 5,
        'six times': 6,
        'seven times': 7,
        'eight times': 8,
      }[match[1]];
      if (!val) {
        throw new Error(
          `Ability ${monster.id}.${ability.name}: Unable to parse weapon damage multiplier '${match[1]}'`,
        );
      }
      weaponDamageMultiplier = val;
    }
  }

  const rawDamageDice = getWeaponDamageDice(weapon, monster.weapon_dice_increment || 0);
  if (!rawDamageDice) {
    throw new Error(`Ability ${monster.id}.${ability.name}: Invalid weapon '${weapon}'`);
  }
  const damageDice = { ...rawDamageDice };
  damageDice.count = damageDice.count * weaponDamageMultiplier;

  const powerMultiplier = getWeaponPowerMultiplier(weapon);
  let extraFlatDamage = 0;
  // TODO: handle extra damage dice.
  // We rely on `replaceGenericTerms` to make sure that flat damage is pre-converted into
  // numbers instead of a scaling expression.
  const extraDamageDiceMatch = ability.effect?.match(
    /\b(\d+)d(\d+) (extra damage|\\glossterm{extra damage})/,
  );
  if (extraDamageDiceMatch) {
    // Conditional extra damage is fine, and we don't need to warn about it; we can't
    // incorporate it into the main effect anyway.
    const conditionalExtraDamage = /extra damage}? if/;
    if (!conditionalExtraDamage) {
      console.warn('TODO: Unable to parse extra damage dice');
    }
  }

  // Pre-process power-scaling extra damage
  const normalizedEffect = replacePowerScalingDamage(monster, ability, ability.effect || '');

  const extraFlatDamageMatch = normalizedEffect.match(
    / (\d+) (extra damage|\\glossterm{extra damage})/,
  );
  if (extraFlatDamageMatch) {
    extraFlatDamage = Number(extraFlatDamageMatch[1]);
  }

  if (ability.scaling === 'damage') {
    const monsterRank = typeof monster.calculateRank === 'function' ? monster.calculateRank() : 1;
    const abilityRank = ability.rank ?? 1;
    const excessRank = Math.max(0, monsterRank - abilityRank);
    extraFlatDamage += 2 * excessRank;
  }

  let relevantPower = monster.getRelevantPower(isMagical);
  if (ability.effect && /higher of.*mundane.*magical/.test(ability.effect)) {
    relevantPower = Math.max(monster.getRelevantPower(true), monster.getRelevantPower(false));
  }

  const damageFromPower =
    globalDamageMultiplier * (Math.floor(relevantPower * powerMultiplier) + extraFlatDamage);
  const diceCount = damageDice.count * globalDamageMultiplier;
  return DicePool.xdyPlus(diceCount, damageDice.size, damageFromPower);
}

export function convertLatexToWebText(text: string): string {
  if (!text) {
    return text;
  }
  let cleaned = text;

  // Replace \glossterm{xyz} with xyz
  cleaned = cleaned.replace(/\\glossterm\{([^}]+)\}/g, '$1');

  // Replace \weapontag{xyz} with xyz
  cleaned = cleaned.replace(/\\weapontag\{([^}]+)\}/g, '$1');

  // Replace \reminder{xyz} with (xyz)
  cleaned = cleaned.replace(/\\reminder\{([^}]+)\}/g, '($1)');

  // Replace \buff{xyz} with xyz
  cleaned = cleaned.replace(/\\buff\{([^}]+)\}/g, '$1');

  cleaned = cleaned.replace(/\\plus/g, '+');

  cleaned = cleaned.replace(/\\minus/g, '-');

  cleaned = cleaned.replace(/\\sparkle/g, '✨');

  // Replace ranges
  cleaned = cleaned.replace(/\\shortrange/g, 'Short (30 ft.) range');
  cleaned = cleaned.replace(/\\medrange/g, 'Medium (60 ft.) range');
  cleaned = cleaned.replace(/\\longrange/g, 'Long (90 ft.) range');
  cleaned = cleaned.replace(/\\distrange/g, 'Distant (120 ft.) range');
  cleaned = cleaned.replace(/\\extrange/g, 'Extreme (180 ft.) range');

  // Replace areas
  cleaned = cleaned.replace(/\\smallarea/g, 'Small (15 ft.)');
  cleaned = cleaned.replace(/\\medarea/g, 'Medium (30 ft.)');
  cleaned = cleaned.replace(/\\largearea/g, 'Large (60 ft.)');
  cleaned = cleaned.replace(/\\hugearea/g, 'Huge (90 ft.)');
  cleaned = cleaned.replace(/\\gargarea/g, 'Gargantuan (120 ft.)');

  // Replace \atSubdual with Subdual
  cleaned = cleaned.replace(/\\atSubdual/g, 'Subdual');

  // Strip any remaining \pcref{...} references
  cleaned = cleaned.replace(/\\pcref\{([^}]+)\}/g, '');

  // Strip trailing % (often used in LaTeX to prevent spaces)
  cleaned = cleaned.replace(/%$/gm, '');

  // Replace double/multiple backslashes or newline commands if any
  cleaned = cleaned.replace(/\\\\/g, '\n');

  // Normalize whitespace (single spaces, trim lines)
  cleaned = cleaned
    .split('\n')
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('\n');

  return cleaned;
}

export function prepareActiveAbilitiesForWebPreview(
  monster: Creature,
  abilities: ActiveAbility[],
): ActiveAbility[] {
  return abilities.map((ability) => {
    // 1. Shallow clone the ability and its nested properties so we don't mutate the original.
    const clone: ActiveAbility = {
      ...ability,
      tags: ability.tags ? [...ability.tags] : undefined,
      attack: ability.attack ? { ...ability.attack } : undefined,
    };

    // 2. Reformat the ability as a monster ability (this does the strike/brawling restructuring, reformat scaling, etc.)
    try {
      reformatAsMonsterAbility(monster, clone);
    } catch (err) {
      // If reformatting fails (e.g. because it's a strike without a weapon, which could happen mid-edit),
      // we log a warning and keep the original ability description instead of failing.
      console.warn(`Failed to reformat ability ${ability.name} for preview:`, err);
    }

    // 3. Helper to replace placeholders and LaTeX commands in a string
    const processText = (text: string | undefined): string | undefined => {
      if (!text) {
        return text;
      }

      // Replace ability placeholders like $dr, $damage, $accuracy, $power
      let replaced = replaceAbilityPlaceholders(monster, text, {
        isMagical: clone.isMagical,
        weapon: clone.weapon,
      });

      // Replace names ($name, $Name)
      replaced = replaceNames(replaced, monster.name);

      // Clean up LaTeX markup for the UI preview
      replaced = convertLatexToWebText(replaced);

      return replaced;
    };

    // 4. Process all string fields in the ability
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
