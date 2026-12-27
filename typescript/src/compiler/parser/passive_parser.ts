/**
 * Pure parser for passive archetype and feat rules text (Layer 3).
 * Extracts embedded active-ability blocks, static attribute/stat modifiers,
 * conditional clauses, choice containers, and non-combat access prose into
 * closed `PassiveModPayload` entries and `action_passive_mod` `ActionAst` nodes.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { ActionAst, CompilerDerivedStatKey, PassiveModPayload } from '@src/compiler/ast';
import { createCursor, isAtEnd } from '@src/compiler/combinators';
import type { RiseAttribute } from '@src/core_mechanics/attributes';

/** Embedded LaTeX active/attune ability block sliced from a passive feature description. */
export interface EmbeddedAbilityBlock {
  readonly macro: string;
  readonly name: string;
  readonly rawBody: string;
}

/** Lossless parsed passive feature ready for Step 5a/5b lowering. */
export interface ParsedPassive {
  readonly sourceKey: string;
  readonly mods: readonly PassiveModPayload[];
  readonly actions: readonly ActionAst[];
  readonly embeddedAbilities: readonly EmbeddedAbilityBlock[];
}

/** Fail-closed parse error returned on empty or unrecognized passive prose. */
export interface PassiveParseFailure {
  readonly ok: false;
  readonly sourceKey: string;
  readonly reasonCode: 'UNPARSED_CLAUSE';
  readonly unparsedClauses: readonly string[];
  readonly message: string;
}

/** Discriminated result returned by `parsePassiveAbility`. */
export type PassiveParseResult =
  | { readonly ok: true; readonly passive: ParsedPassive }
  | PassiveParseFailure;

const EMBEDDED_BLOCK_RE = /\\begin(magical)?(active|attune)ability([\s\S]*?)\\end\1\2ability/gi;

const EMBEDDED_ACTION_WORDS =
  /\s*(?:Standard action|Minor action|Move action|Triggered action|Free action|One minute|Full-round action|Immediate action)/i;

const ATTRIBUTE_NAMES: Readonly<Record<string, RiseAttribute>> = {
  strength: 'strength',
  dexterity: 'dexterity',
  constitution: 'constitution',
  intelligence: 'intelligence',
  perception: 'perception',
  willpower: 'willpower',
};

const DEFENSE_STAT_NAMES: Readonly<Record<string, CompilerDerivedStatKey>> = {
  armor: 'armor_defense',
  brawn: 'brawn',
  fortitude: 'fortitude',
  reflex: 'reflex',
  mental: 'mental',
};

const DERIVED_STAT_NAMES: Readonly<Record<string, CompilerDerivedStatKey>> = {
  'hit points': 'hit_points_max',
  'maximum hit points': 'hit_points_max',
  'injury point': 'injury_point',
  'maximum stamina': 'maximum_stamina',
  'attunement points': 'attunement_points',
  'brawling accuracy': 'brawling_accuracy',
  'accuracy with strikes': 'accuracy_with_strikes',
  accuracy: 'accuracy',
  'mundane power': 'mundane_power',
  'magical power': 'magical_power',
  speed: 'speed',
  'vital rolls': 'vital_rolls',
  durability: 'durability',
};

const KNOWN_EMBEDDED_SLUGS: Readonly<Record<string, string>> = {
  'mage armor': 'mage_armor',
  'second wind': 'second_wind',
  'resilient blow': 'resilient_blow',
  'disciplined blow': 'disciplined_blow',
  'adaptive blow': 'adaptive_blow',
  'savage rush': 'savage_rush',
  darkstalker: 'darkstalker',
  contingency: 'contingency',
  'sneak attack': 'sneak_attack',
};

/** Converts a display name into a deterministic snake_case slug. */
export function toPassiveSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\+/g, '_plus')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Wraps closed `PassiveModPayload` entries into `action_passive_mod` AST leaf nodes. */
export function toActionPassiveMods(
  mods: readonly PassiveModPayload[],
  sourceKey: string,
): readonly ActionAst[] {
  return mods.map((mod) => ({
    kind: 'action_passive_mod' as const,
    mod,
    sourceKey,
  }));
}

/**
 * Splits normalized rules text into sentences while keeping decimal/abbreviated periods intact.
 */
export function splitPassiveSentences(text: string): readonly string[] {
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '.') {
      continue;
    }
    const prev = text.slice(Math.max(0, i - 2), i).toLowerCase();
    if (prev === 'vs' || prev === 'ft') {
      continue;
    }
    const isBoundary = i + 1 === text.length || /\s/.test(text[i + 1]);
    if (!isBoundary) {
      continue;
    }
    const slice = text.slice(start, i + 1).trim();
    if (slice.length > 0) {
      sentences.push(slice);
    }
    start = i + 1;
  }
  const tail = text.slice(start).trim();
  if (tail.length > 0) {
    sentences.push(tail);
  }
  return sentences;
}

function inferEmbeddedName(body: string, fallbackName: string): string {
  const trimmed = body.trim();
  const actionMatch = EMBEDDED_ACTION_WORDS.exec(trimmed);
  if (actionMatch && actionMatch.index > 0) {
    const candidate = trimmed.slice(0, actionMatch.index).trim();
    if (candidate.length > 0 && candidate.length <= 48) {
      return candidate;
    }
  }
  return fallbackName;
}

/**
 * Extracts and strips embedded LaTeX active/attune ability blocks from normalized text.
 * Supports both raw-ish braced blocks and brace-stripped `normalizeUnitText` output.
 */
export function extractEmbeddedAbilities(
  normalizedText: string,
  fallbackName = 'Unnamed Ability',
): {
  readonly embeddedAbilities: readonly EmbeddedAbilityBlock[];
  readonly remainingText: string;
} {
  const embeddedAbilities: EmbeddedAbilityBlock[] = [];
  const remainingText = normalizedText
    .replace(EMBEDDED_BLOCK_RE, (full, magical: string | undefined, kind: string, body: string) => {
      const macro = `${magical ?? ''}${kind}ability`.toLowerCase();
      const cleanedBody = body.trim();
      const name = inferEmbeddedName(cleanedBody, fallbackName);
      embeddedAbilities.push({ macro, name, rawBody: cleanedBody });
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

  return { embeddedAbilities, remainingText };
}

/** Maps an embedded ability block name to its canonical choice/routing slug. */
export function resolveEmbeddedAbilitySlug(name: string): string {
  const key = name.trim().toLowerCase();
  return KNOWN_EMBEDDED_SLUGS[key] ?? toPassiveSlug(name);
}

/**
 * Parses `Mage Armor` body armor + optional free-hand buckler shield bonuses.
 * Why: per the rule text, the optional buckler grants `+1` Armor and `0` durability
 * (`+2` Armor / `+1` durability total), fixing legacy `wizard.ts:612-621`'s `+2` durability bug.
 */
export function parseMageArmorBlock(body: string): PassiveModPayload | undefined {
  const bodyArmorMatch =
    /body armor that provides a \+(\d+) bonus to your Armor defense and a \+(\d+) bonus to your durability/i.exec(
      body,
    );
  const shieldMatch =
    /functions like a buckler,\s*granting you a \+(\d+) bonus to your Armor defense/i.exec(body);
  if (!bodyArmorMatch || !shieldMatch) {
    return undefined;
  }
  return {
    kind: 'optional_shield_armor',
    armorBonus: Number.parseInt(bodyArmorMatch[1], 10),
    durabilityBonus: Number.parseInt(bodyArmorMatch[2], 10),
    optionalShieldBonus: Number.parseInt(shieldMatch[1], 10),
  };
}

/**
 * Parses `Armor Expertise`'s conditional Light/Medium/Heavy armor class block.
 * Why: legacy `fighter.ts:573-582` hardcoded Light (`+10` speed) regardless of worn armor;
 * the compiler preserves all three armor-class branches from the `.tex` text.
 */
export function parseArmorExpertise(text: string): PassiveModPayload | undefined {
  const lightMatch = /Light or unarmored:\s*You gain a \+(\d+)\s*foot bonus to your speed/i.exec(
    text,
  );
  const mediumMatch =
    /Medium:[\s\S]*?maximum Armor defense bonus you can gain from Dexterity is \+(\d+)/i.exec(text);
  const heavyMatch =
    /Heavy:\s*You gain a \+(\d+) bonus to your Armor,\s*Brawn,\s*and Fortitude/i.exec(text);
  if (!lightMatch || !mediumMatch || !heavyMatch) {
    return undefined;
  }
  return {
    kind: 'armor_class_conditional',
    lightSpeed: Number.parseInt(lightMatch[1], 10),
    mediumMaxDex: Number.parseInt(mediumMatch[1], 10),
    heavyDefenseBonus: Number.parseInt(heavyMatch[1], 10),
  };
}

/**
 * Parses a single sentence for static attribute bonuses, derived-stat bonuses,
 * conditional Constitution durability bonuses, or tag defense modifiers.
 * Structured for reuse by Step 5b's feat passive parser.
 */
export function parseStatBonuses(sentence: string): readonly PassiveModPayload[] | undefined {
  const clean = sentence
    .replace(/\s*\(see [^)]+\)/gi, '')
    .replace(/\u2019/g, "'")
    .trim();

  // `If your Constitution is 4 or higher, you gain an additional +2 durability bonus.`
  // Why: legacy `barbarian.ts:527-541` omitted Battle-Scarred's conditional Con >= 4 durability bonus.
  const conCondMatch =
    /^If your Constitution is (\d+) or higher,\s*you gain an additional \+(\d+) (durability) bonus\.?$/i.exec(
      clean,
    );
  if (conCondMatch) {
    return [
      {
        kind: 'derived_stat',
        stat: 'durability',
        value: Number.parseInt(conCondMatch[2], 10),
        minConstitution: Number.parseInt(conCondMatch[1], 10),
      },
    ];
  }

  // `However, you also increase your injury point by 4.`
  const injuryMatch = /^However,\s*you also increase your injury point by (\d+)\.?$/i.exec(clean);
  if (injuryMatch) {
    return [
      {
        kind: 'derived_stat',
        stat: 'injury_point',
        value: Number.parseInt(injuryMatch[1], 10),
      },
    ];
  }

  // `You gain a +2 bonus to your Mental defense and maximum stamina.`
  const dualMentalStamMatch =
    /^You gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) defense and (maximum stamina|durability|injury point|attunement points)\.?$/i.exec(
      clean,
    );
  if (dualMentalStamMatch) {
    const value = Number.parseInt(dualMentalStamMatch[1], 10);
    const defKey = DEFENSE_STAT_NAMES[dualMentalStamMatch[2].toLowerCase()];
    const statKey = DERIVED_STAT_NAMES[dualMentalStamMatch[3].toLowerCase()];
    if (defKey && statKey) {
      return [
        { kind: 'derived_stat', stat: defKey, value },
        { kind: 'derived_stat', stat: statKey, value },
      ];
    }
  }

  // `You gain a +1 bonus to your Brawn defense and your brawling accuracy.`
  // Why: legacy `barbarian.ts:631-639` omitted Savage Precision's `+1` Brawn defense bonus.
  const dualDefAccMatch =
    /^You gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) defense and your (brawling accuracy|accuracy with strikes|accuracy|mundane power|magical power)\.?$/i.exec(
      clean,
    );
  if (dualDefAccMatch) {
    const value = Number.parseInt(dualDefAccMatch[1], 10);
    const defKey = DEFENSE_STAT_NAMES[dualDefAccMatch[2].toLowerCase()];
    const statKey = DERIVED_STAT_NAMES[dualDefAccMatch[3].toLowerCase()];
    if (defKey && statKey) {
      return [
        { kind: 'derived_stat', stat: defKey, value },
        { kind: 'derived_stat', stat: statKey, value },
      ];
    }
  }

  // `You gain a +2 bonus to your Knowledge (souls) skill and a +1 bonus to your magical power.`
  const skillAndPowerMatch =
    /^You gain a \+\d+ bonus to (?:your|the) ([A-Za-z]+(?:\s*\([^)]+\))?) skill and a \+(\d+) bonus to your (mundane power|magical power)\.?$/i.exec(
      clean,
    );
  if (skillAndPowerMatch) {
    const statKey = DERIVED_STAT_NAMES[skillAndPowerMatch[3].toLowerCase()];
    if (statKey) {
      return [
        {
          kind: 'non_combat_access',
          note: `skill_bonus:${skillAndPowerMatch[1].trim().toLowerCase()}`,
        },
        {
          kind: 'derived_stat',
          stat: statKey,
          value: Number.parseInt(skillAndPowerMatch[2], 10),
        },
      ];
    }
  }

  // `You gain a +1 bonus to your magical power and a +2 bonus to the Knowledge (arcana) skill.`
  const powerAndSkillMatch =
    /^You gain a \+(\d+) bonus to your (mundane power|magical power) and a \+\d+ bonus to (?:your|the) ([A-Za-z]+(?:\s*\([^)]+\))?) skill\.?$/i.exec(
      clean,
    );
  if (powerAndSkillMatch) {
    const statKey = DERIVED_STAT_NAMES[powerAndSkillMatch[2].toLowerCase()];
    if (statKey) {
      return [
        {
          kind: 'derived_stat',
          stat: statKey,
          value: Number.parseInt(powerAndSkillMatch[1], 10),
        },
        {
          kind: 'non_combat_access',
          note: `skill_bonus:${powerAndSkillMatch[3].trim().toLowerCase()}`,
        },
      ];
    }
  }

  // `You gain a +1 bonus to your magical power and mundane power.`
  const dualPowerMatch =
    /^You gain a \+(\d+) bonus to your (magical power|mundane power) and (magical power|mundane power)\.?$/i.exec(
      clean,
    );
  if (dualPowerMatch) {
    const value = Number.parseInt(dualPowerMatch[1], 10);
    const first = DERIVED_STAT_NAMES[dualPowerMatch[2].toLowerCase()];
    const second = DERIVED_STAT_NAMES[dualPowerMatch[3].toLowerCase()];
    if (first && second && first !== second) {
      return [
        { kind: 'derived_stat', stat: first, value },
        { kind: 'derived_stat', stat: second, value },
      ];
    }
  }

  // `You gain a +1 bonus to your Dexterity.` (or any RiseAttribute)
  const attrMatch =
    /^(?:While [^,]+,\s*)?[Yy]ou gain a \+(\d+) bonus to your (Strength|Dexterity|Constitution|Intelligence|Wisdom|Willpower|Charisma|Perception)\.?$/i.exec(
      clean,
    );
  if (attrMatch) {
    const attribute = ATTRIBUTE_NAMES[attrMatch[2].toLowerCase()];
    if (attribute) {
      return [{ kind: 'attribute', attribute, value: Number.parseInt(attrMatch[1], 10) }];
    }
  }

  // `While wearing body armor, you gain a +1 bonus to your Armor defense.`
  const defMatch =
    /^(?:While [^,]+,\s*)?[Yy]ou gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) defense\.?$/i.exec(
      clean,
    );
  if (defMatch) {
    const stat = DEFENSE_STAT_NAMES[defMatch[2].toLowerCase()];
    if (stat) {
      return [{ kind: 'derived_stat', stat, value: Number.parseInt(defMatch[1], 10) }];
    }
  }

  // `You gain a +4 bonus to your durability.` / `You gain a +1 bonus to vital rolls.`
  const derivedMatch =
    /^(?:While [^,]+,\s*)?[Yy]ou gain a \+(\d+) bonus to(?: your)? (hit points|maximum hit points|injury point|maximum stamina|attunement points|brawling accuracy|accuracy with strikes|accuracy|mundane power|magical power|speed|vital rolls|durability)\.?$/i.exec(
      clean,
    );
  if (derivedMatch) {
    const stat = DERIVED_STAT_NAMES[derivedMatch[2].toLowerCase()];
    if (stat) {
      return [{ kind: 'derived_stat', stat, value: Number.parseInt(derivedMatch[1], 10) }];
    }
  }

  // `You are resistant to attacks with the Fire tag.` / `You are resistant to Fire attacks.`
  const tagDefMatch =
    /^You are (immune|resistant|vulnerable) to (?:attacks (?:with|from) the )?([A-Za-z]+)(?: tag| attacks)?\.?$/i.exec(
      clean,
    );
  if (tagDefMatch) {
    return [
      {
        kind: 'tag_defense',
        mode: tagDefMatch[1].toLowerCase() as 'immune' | 'resistant' | 'vulnerable',
        tag: tagDefMatch[2],
      },
    ];
  }

  return undefined;
}

const SPHERE_TO_ELEMENT_TAG: Readonly<Record<string, string>> = {
  pyromancy: 'Fire',
  cryomancy: 'Cold',
  electromancy: 'Lightning',
};

/**
 * Parses feat-specific passive rules text into closed `PassiveModPayload` entries,
 * reusing `parseStatBonuses` and keeping numeric/tag parameters parsed from the prose.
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

  // Ghostblade:1:0 (`Ghost Shroud`): optional override ("can use"), so post-recalc delta
  // takes `max(Con, min(Dex, Wil))` and never penalizes a build with low Dex/Wil.
  if (
    /^You can use the lower of your Dexterity and Willpower in place of your Constitution to determine your hit points\.?$/i.test(
      clean,
    )
  ) {
    return [{ kind: 'hp_attr_override', rule: 'lower_dex_wil', optional: true }];
  }

  // Greatweapon Warrior:1:0 (`Cleave`): parse tag name, base count, and upgrade increment
  // directly from rules text (Feats.tex:965 says "increase the tag's value by 2").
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

  // Sphere Focus: Pyromancy:1:1 (`Spreading Flame`): expand standard area at cost of no miss damage.
  const areaExpandMatch =
    /Whenever you cast a spell (?:from the ([A-Za-z]+) mystic sphere|with the ([A-Za-z]+) tag) with a standard area,\s*you can increase its area to the next standard area category[\s\S]*?deals no damage against targets that it misses/i.exec(
      clean,
    );
  if (areaExpandMatch) {
    const rawSphereOrTag = areaExpandMatch[1] ?? areaExpandMatch[2];
    const tag = SPHERE_TO_ELEMENT_TAG[rawSphereOrTag.toLowerCase()] ?? rawSphereOrTag;
    return [{ kind: 'conditional_area_expand', tag, removesHalfOnMiss: true }];
  }

  // Weapon Focus:1:1 (`Mighty Weapon`): subChoice-scoped weapon dice increment.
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

  // Weapon Focus:6:0 (`Precise Focus`): subChoice-scoped accuracy with strikes.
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

/**
 * Parses conditional modifier blocks shared across archetype and feat passives.
 * Currently handles `Armor Expertise` conditional armor-class scaling.
 */
export function parseConditionalModifiers(text: string): readonly PassiveModPayload[] | undefined {
  const armorExpertise = parseArmorExpertise(text);
  if (armorExpertise) {
    return [armorExpertise];
  }
  return undefined;
}

/**
 * Detects choice-container or deferred-hook passive features whose concrete selection
 * or runtime hook belongs to Stage `5d` or `5g`.
 */
export function detectChoiceContainer(
  name: string,
  text: string,
): Extract<PassiveModPayload, { readonly kind: 'pending_choice' }> | undefined {
  const lowerName = name.trim().toLowerCase();
  const lowerText = text.toLowerCase();

  // Why: legacy `wizard.ts:662-672` assumed Illusion; unchosen school stays `pending_choice`.
  if (
    lowerName === 'school specialization' ||
    lowerText.includes('benefit based on your specialized school')
  ) {
    return { kind: 'pending_choice', owner: '5d', choiceKind: 'school_specialization' };
  }
  if (
    lowerName === 'school resilience' ||
    lowerText.includes('defensive ability based on your chosen school')
  ) {
    return { kind: 'pending_choice', owner: '5d', choiceKind: 'school_resilience' };
  }
  if (
    lowerName === 'scholastic insight' ||
    lowerName === 'scholastic insight+' ||
    lowerText.includes('additional scholastic insight')
  ) {
    return { kind: 'pending_choice', owner: '5d', choiceKind: 'scholastic_insight' };
  }
  if (
    lowerName === 'augmented maneuvers' ||
    lowerName === 'augmented maneuvers+' ||
    lowerText.includes('choose an augment for each of your')
  ) {
    return { kind: 'pending_choice', owner: '5d', choiceKind: 'augmented_maneuvers' };
  }
  if (lowerName === 'metamagic' || lowerText.includes('choose 2 metamagic abilities')) {
    return { kind: 'pending_choice', owner: '5d', choiceKind: 'metamagic' };
  }
  if (lowerName === 'domain gift' || lowerName === 'domain gift+') {
    return { kind: 'pending_choice', owner: '5d', choiceKind: 'domain_gift' };
  }
  if (lowerName === 'domain aspect') {
    return { kind: 'pending_choice', owner: '5d', choiceKind: 'domain_aspect' };
  }
  if (
    lowerName === 'outlandish movement' ||
    lowerText.includes('your choice of 1 of the following benefits')
  ) {
    return { kind: 'pending_choice', owner: '5d', choiceKind: 'outlandish_movement' };
  }
  if (
    lowerName === 'evasion' &&
    lowerText.includes('take no damage when an area ability attacks and misses')
  ) {
    return { kind: 'pending_choice', owner: '5g', choiceKind: 'evasion' };
  }
  if (
    lowerName === 'disciplined reaction' &&
    lowerText.includes('halve all penalties to your accuracy, defenses, and speed')
  ) {
    return { kind: 'pending_choice', owner: '5g', choiceKind: 'disciplined_reaction' };
  }

  return undefined;
}

/**
 * Detects pure access, proficiency, ritual, skill, or free-action utility features
 * that carry no direct combat stat modifier payload.
 */
export function detectNonCombatAccess(
  name: string,
  text: string,
): Extract<PassiveModPayload, { readonly kind: 'non_combat_access' }> | undefined {
  const lowerText = text.toLowerCase();
  const slug = toPassiveSlug(name);

  if (lowerText.includes('perform arcane rituals')) {
    return { kind: 'non_combat_access', note: `${slug}:ritual_access` };
  }
  if (lowerText.includes('become proficient with all compact and light exotic weapons')) {
    return { kind: 'non_combat_access', note: `${slug}:exotic_weapon_proficiency` };
  }
  if (lowerText.includes('gain proficiency with exotic weapons at the cost of 1 insight point')) {
    return { kind: 'non_combat_access', note: `${slug}:exotic_weapon_proficiency` };
  }
  if (lowerText.includes('draw or sheathe any non-shield weapon as a free action')) {
    return { kind: 'non_combat_access', note: `${slug}:weapon_draw_utility` };
  }
  if (
    lowerText.includes('ability to use arcane magic') ||
    lowerText.includes('ability to use divine magic')
  ) {
    return { kind: 'non_combat_access', note: `${slug}:spellcasting_access` };
  }
  if (
    lowerText.includes('learn an additional arcane spell') ||
    lowerText.includes('learn an additional divine spell') ||
    lowerText.includes('learn an additional spell from any mystic sphere within your chosen school')
  ) {
    return { kind: 'non_combat_access', note: `${slug}:spell_knowledge` };
  }
  if (
    lowerText.includes('only learn trick maneuvers') ||
    lowerText.includes('only learn martial maneuvers') ||
    lowerText.includes('only learn primal maneuvers')
  ) {
    return { kind: 'non_combat_access', note: `${slug}:maneuver_access` };
  }
  if (lowerText.includes('gain 2 additional insight points')) {
    return { kind: 'non_combat_access', note: `${slug}:insight_and_skills` };
  }
  if (lowerText.includes('bonus to all skills')) {
    return { kind: 'non_combat_access', note: `${slug}:all_skills_bonus` };
  }
  if (lowerText.includes('use wands as if you were able to cast arcane spells')) {
    return { kind: 'non_combat_access', note: `${slug}:wand_access` };
  }

  return undefined;
}

function isEmbeddedAbilityIntro(sentence: string): boolean {
  return /^You gain the ability to prepare a spell so it takes effect automatically if specific circumstances arise\.?$/i.test(
    sentence.trim(),
  );
}

function hasAnyTokens(text: string): boolean {
  return !isAtEnd(createCursor(text));
}

/**
 * Parses a passive feature description into `PassiveModPayload[]`, `ActionAst[]`,
 * and extracted embedded ability blocks. Fails closed (`ok: false`, `UNPARSED_CLAUSE`)
 * when text is empty or contains unrecognized prose.
 */
export function parsePassiveAbility(
  normalizedText: string,
  name: string,
  sourceKey: string,
): PassiveParseResult {
  const trimmed = normalizedText.replace(/\s+/g, ' ').trim();
  if (!hasAnyTokens(trimmed)) {
    return {
      ok: false,
      sourceKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses: [''],
      message: `Empty passive ability text for "${sourceKey}".`,
    };
  }

  const { embeddedAbilities, remainingText } = extractEmbeddedAbilities(trimmed, name);
  const mods: PassiveModPayload[] = [];

  for (const embedded of embeddedAbilities) {
    const slug = resolveEmbeddedAbilitySlug(embedded.name);
    if (slug === 'mage_armor') {
      const mageArmor = parseMageArmorBlock(embedded.rawBody);
      if (!mageArmor) {
        return {
          ok: false,
          sourceKey,
          reasonCode: 'UNPARSED_CLAUSE',
          unparsedClauses: [embedded.rawBody],
          message: `Malformed Mage Armor block in "${sourceKey}".`,
        };
      }
      mods.push(mageArmor);
    } else {
      mods.push({
        kind: 'pending_choice',
        owner: '5g',
        choiceKind: `embedded_ability:${slug}`,
      });
    }
  }

  if (hasAnyTokens(remainingText)) {
    const conditionalMods = parseConditionalModifiers(remainingText);
    const featMods = conditionalMods ? undefined : parseFeatPassiveModifiers(name, remainingText);
    if (conditionalMods) {
      mods.push(...conditionalMods);
    } else if (featMods) {
      mods.push(...featMods);
    } else if (embeddedAbilities.length > 0 && isEmbeddedAbilityIntro(remainingText)) {
      // Short flavor lead-in sentence introducing the embedded ability block (e.g. Contingency).
    } else {
      const choice = detectChoiceContainer(name, remainingText);
      const access = choice ? undefined : detectNonCombatAccess(name, remainingText);
      if (choice) {
        mods.push(choice);
      } else if (access) {
        mods.push(access);
      } else {
        const sentences = splitPassiveSentences(remainingText);
        const unparsed: string[] = [];
        for (const sentence of sentences) {
          if (!hasAnyTokens(sentence)) {
            continue;
          }
          const parsedStats = parseStatBonuses(sentence);
          if (parsedStats) {
            mods.push(...parsedStats);
          } else {
            unparsed.push(sentence);
          }
        }
        if (unparsed.length > 0) {
          return {
            ok: false,
            sourceKey,
            reasonCode: 'UNPARSED_CLAUSE',
            unparsedClauses: unparsed,
            message: `Unparsed passive clause(s) in "${sourceKey}": ${unparsed.join(' | ')}`,
          };
        }
      }
    }
  } else if (embeddedAbilities.length > 0 && mods.length === 0) {
    return {
      ok: false,
      sourceKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses: [trimmed],
      message: `No passive payload or embedded routing produced for "${sourceKey}".`,
    };
  }

  if (mods.length === 0) {
    return {
      ok: false,
      sourceKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses: [trimmed],
      message: `No passive modifiers parsed for "${sourceKey}".`,
    };
  }

  return {
    ok: true,
    passive: {
      sourceKey,
      mods,
      actions: toActionPassiveMods(mods, sourceKey),
      embeddedAbilities,
    },
  };
}
