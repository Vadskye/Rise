/**
 * Thin orchestrator for passive archetype and feat rules text (Layer 3).
 * Delegates embedded block extraction, static stat rules, feat-specific rules,
 * and shared classifiers to sibling `passive_*.ts` modules and re-exports their
 * public symbols so callers stay unchanged.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { ActionAst, PassiveModPayload } from '@src/compiler/ast';
import { createCursor, isAtEnd } from '@src/compiler/combinators';
import { detectChoiceContainer, detectNonCombatAccess } from './passive_classifiers';
import {
  type EmbeddedAbilityBlock,
  extractEmbeddedAbilities,
  parseMageArmorBlock,
  resolveEmbeddedAbilitySlug,
  splitPassiveSentences,
  toPassiveSlug,
} from './passive_embedded';
import { classifyFeatPassive, parseFeatPassiveModifiers } from './passive_feat_rules';
import {
  classifyArchetypePassive,
  parseArmorExpertise,
  parseConditionalModifiers,
  parseStatBonuses,
} from './passive_stat_rules';

export {
  type EmbeddedAbilityBlock,
  extractEmbeddedAbilities,
  parseMageArmorBlock,
  resolveEmbeddedAbilitySlug,
  splitPassiveSentences,
  toPassiveSlug,
  parseArmorExpertise,
  parseConditionalModifiers,
  parseStatBonuses,
  parseFeatPassiveModifiers,
  detectChoiceContainer,
  detectNonCombatAccess,
};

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

function isEmbeddedAbilityIntro(sentence: string): boolean {
  return /^You gain the ability to prepare a spell so it takes effect automatically if specific circumstances arise\.?$/i.test(
    sentence.trim(),
  );
}

function hasAnyTokens(text: string): boolean {
  return !isAtEnd(createCursor(text));
}

function failUnparsed(
  sourceKey: string,
  unparsedClauses: readonly string[],
  message: string,
): PassiveParseFailure {
  return {
    ok: false,
    sourceKey,
    reasonCode: 'UNPARSED_CLAUSE',
    unparsedClauses,
    message,
  };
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
    return failUnparsed(sourceKey, [''], `Empty passive ability text for "${sourceKey}".`);
  }

  const { embeddedAbilities, remainingText } = extractEmbeddedAbilities(trimmed, name);
  const mods: PassiveModPayload[] = [];

  for (const embedded of embeddedAbilities) {
    const slug = resolveEmbeddedAbilitySlug(embedded.name);
    if (slug === 'mage_armor') {
      const mageArmor = parseMageArmorBlock(embedded.rawBody);
      if (!mageArmor) {
        return failUnparsed(
          sourceKey,
          [embedded.rawBody],
          `Malformed Mage Armor block in "${sourceKey}".`,
        );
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
    const directMods =
      parseConditionalModifiers(remainingText) ?? parseFeatPassiveModifiers(name, remainingText);
    if (directMods) {
      mods.push(...directMods);
    } else if (embeddedAbilities.length > 0 && isEmbeddedAbilityIntro(remainingText)) {
      // Short flavor lead-in sentence introducing the embedded ability block (e.g. Contingency).
    } else {
      const shared =
        detectChoiceContainer(name, remainingText) ?? detectNonCombatAccess(name, remainingText);
      const hookMods = shared
        ? [shared]
        : (classifyArchetypePassive(name, remainingText) ??
          classifyFeatPassive(name, remainingText));
      if (hookMods) {
        mods.push(...hookMods);
      } else {
        const unparsed: string[] = [];
        for (const sentence of splitPassiveSentences(remainingText)) {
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
          return failUnparsed(
            sourceKey,
            unparsed,
            `Unparsed passive clause(s) in "${sourceKey}": ${unparsed.join(' | ')}`,
          );
        }
      }
    }
  } else if (embeddedAbilities.length > 0 && mods.length === 0) {
    return failUnparsed(
      sourceKey,
      [trimmed],
      `No passive payload or embedded routing produced for "${sourceKey}".`,
    );
  }

  if (mods.length === 0) {
    return failUnparsed(sourceKey, [trimmed], `No passive modifiers parsed for "${sourceKey}".`);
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
