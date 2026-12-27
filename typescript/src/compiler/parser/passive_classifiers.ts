/**
 * Shared pure choice-container and non-combat-access classifiers (Layer 3),
 * used by both archetype and feat passive parsing.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { PassiveModPayload } from '@src/compiler/ast';
import { toPassiveSlug } from './passive_embedded';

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
