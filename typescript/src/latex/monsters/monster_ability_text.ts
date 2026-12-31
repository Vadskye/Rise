import type { ActiveAbility, PassiveAbility } from '@src/abilities';
import type { Creature } from '@src/character_sheet/creature';

export function replaceGenericTerms(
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

// monsterName and abilityName are only provided to improve the clarity of warnings and
// errors.
export function checkSuccessfullyConverted(
  abilityText: string,
  monsterName: string,
  abilityName: string,
): string[] {
  const warnings: string[] = [];
  const warn = (message: string) => {
    warnings.push(`Problem reformatting ${monsterName}.${abilityName}: ${message}`);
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

  // Note that we don't allow any interstitial text; this means we don't find "can make a
  // +9 strike", which is a valid outcome from the conversion process.
  if (/\b[mM]ake a (strike\b|\\glossterm{strike})/.test(abilityText)) {
    warn('Ability still says it makes a strike');
  }

  if (/defense[^.]+instead of[^.]+defense/.test(abilityText)) {
    warn('Ability still says it uses one defense instead of another');
  }

  return warnings;
}
