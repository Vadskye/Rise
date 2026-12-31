/**
 * Thin typed front-end extractors producing `IntermediateUnit[]` across all
 * Rise rules corpora (Layer 3).
 *
 * Canonical `unitKey` templates:
 * - `maneuver:${name.toLowerCase()}` | `spell:${name.toLowerCase()}` |
 *   `cantrip:${name.toLowerCase()}` | `ritual:${name.toLowerCase()}`
 * - `feat_feature:${featName}:${level ?? 'none'}:${occurrenceIndex}`
 * - `archetype:${archetypeId}:${rank}:${name}:${occurrenceIndex}`
 * - `augment:${archetypeId}:${title}`
 * - `material:${name.toLowerCase()}`
 */

import { extractConstantMatches } from '@src/compiler/constants_match';
import { normalizeUnitText } from '@src/compiler/normalize';
import {
  resolveFunctionsLike,
  type AbilityIndex,
  type NonRitualAbilityKind,
  type ResolvableAbility,
} from '@src/compiler/resolve_functions_like';
import type { CompileDiagnostic, IntermediateUnit, UnitMetadataValue } from '@src/compiler/types';
import {
  FEATS_DATA,
  type EmbeddedAbilityRecord,
  type FeatFeatureRecord,
  type FeatRecord,
} from '@src/generated/feats.generated';

const PLUS_SUFFIX = '\\plus';

export function buildAbilityUnitKey(
  kind: 'maneuver' | 'spell' | 'cantrip' | 'ritual',
  name: string,
): string {
  return `${kind}:${name.trim().toLowerCase()}`;
}
export const buildFeatFeatureUnitKey = (
  featName: string,
  level: number | null,
  occurrenceIndex: number,
): string => `feat_feature:${featName}:${level ?? 'none'}:${occurrenceIndex}`;
export const buildArchetypeUnitKey = (
  archetypeId: string,
  rank: number,
  name: string,
  occurrenceIndex: number,
): string => `archetype:${archetypeId}:${rank}:${name}:${occurrenceIndex}`;
export const buildAugmentUnitKey = (archetypeId: string, title: string): string =>
  `augment:${archetypeId}:${title}`;
export const buildMaterialUnitKey = (name: string): string =>
  `material:${name.trim().toLowerCase()}`;

export interface AbilityExtractionResult {
  readonly unit: IntermediateUnit;
  readonly diagnostics: readonly CompileDiagnostic[];
}

function formatAttackRawText(ability: Readonly<ResolvableAbility>): string | undefined {
  const atk = ability.attack;
  if (!atk) {
    return undefined;
  }
  const parts = [atk.targeting, `\\hit ${atk.hit}`];
  if (atk.injury) {
    parts.push(`\\injury ${atk.injury}`);
  }
  if (atk.crit) {
    parts.push(`\\crit ${atk.crit}`);
  }
  if (atk.miss) {
    parts.push(`\\miss ${atk.miss}`);
  } else if (atk.halfOnMiss) {
    parts.push('\\miss Half damage.');
  }
  return parts.join('\n');
}

function collectConstantKeys(fields: readonly (string | undefined)[]): readonly string[] {
  return fields.flatMap((f) => (f ? extractConstantMatches(f).matches.map((m) => m.key) : []));
}

/**
 * Extracts a single maneuver, spell, or cantrip into an `IntermediateUnit`,
 * resolving `functionsLike` chains when an `AbilityIndex` is provided and
 * emitting loud diagnostics on missing bases or cycles.
 */
export function extractAbilityUnit(
  kind: 'maneuver' | 'spell' | 'cantrip',
  ability: Readonly<ResolvableAbility>,
  index?: AbilityIndex,
  sourcePath?: string,
): AbilityExtractionResult {
  const unitKey = buildAbilityUnitKey(kind, ability.name);
  const diagnostics: CompileDiagnostic[] = [];
  const metadata: Record<string, UnitMetadataValue> = {};

  let base: Readonly<ResolvableAbility> = ability;
  let exceptThatChain: readonly string[] = ability.functionsLike?.exceptThat
    ? [ability.functionsLike.exceptThat]
    : [];

  if (ability.functionsLike && index) {
    const resolved = resolveFunctionsLike(index, kind as NonRitualAbilityKind, ability);
    if (resolved.ok) {
      base = resolved.base;
      exceptThatChain = resolved.exceptThatChain;
      metadata.functionsLikeBase = `${resolved.baseKind}:${resolved.base.name}`;
      const baseSegments: string[] = [];
      if (resolved.base.cost) {
        baseSegments.push(`Cost: ${resolved.base.cost}`);
      }
      if (resolved.base.type) {
        baseSegments.push(`Type: ${resolved.base.type}`);
      }
      const baseAttackRaw = formatAttackRawText(resolved.base);
      if (baseAttackRaw) {
        baseSegments.push(baseAttackRaw);
      }
      if (resolved.base.effect) {
        baseSegments.push(resolved.base.effect);
      }
      metadata.baseNormalizedText = normalizeUnitText(baseSegments.join('\n').trim());
      if (resolved.mass) {
        metadata.mass = true;
      }
      if (resolved.oneYear) {
        metadata.oneYear = true;
      }
      if (resolved.exceptThatChain.length > 0) {
        metadata.exceptThatChain = resolved.exceptThatChain;
      }
    } else {
      diagnostics.push({
        corpus: kind,
        unitKey,
        status: 'unsupported',
        clauseText: resolved.message,
        reasonCode: resolved.reasonCode,
      });
      metadata.missingBaseAbility = `${resolved.missingKind}:${resolved.missingName}`;
    }
  } else if (ability.functionsLike) {
    metadata.functionsLikeUnresolved = ability.functionsLike.name;
    if (ability.functionsLike.mass) {
      metadata.mass = true;
    }
    if (ability.functionsLike.oneYear) {
      metadata.oneYear = true;
    }
  }

  const attackRaw = formatAttackRawText(base) ?? formatAttackRawText(ability);
  const effectRaw = ability.effect ?? (base !== ability ? base.effect : undefined);
  const costRaw = ability.cost ?? (base !== ability ? base.cost : undefined);
  const typeRaw = ability.type ?? (base !== ability ? base.type : undefined);

  const constantKeys = collectConstantKeys([
    effectRaw,
    base.attack?.crit ?? undefined,
    ability.attack?.crit ?? undefined,
    ...exceptThatChain,
  ]);
  if (constantKeys.length > 0) {
    metadata.constantMatches = constantKeys;
  }

  const segments: string[] = [];
  if (costRaw) {
    segments.push(`Cost: ${costRaw}`);
  }
  if (typeRaw) {
    segments.push(`Type: ${typeRaw}`);
  }
  if (attackRaw) {
    segments.push(attackRaw);
  }
  if (effectRaw) {
    segments.push(effectRaw);
  }
  for (const delta of exceptThatChain) {
    segments.push(`Except that: ${delta}`);
  }

  const rawText = segments.join('\n').trim();
  const unit: IntermediateUnit = {
    corpus: kind,
    unitKey,
    name: ability.name,
    rawText,
    normalizedText: normalizeUnitText(rawText),
    ...(sourcePath ? { sourcePath } : {}),
    ...(ability.rank !== undefined ? { rank: ability.rank } : {}),
    ...(ability.tags ? { tags: ability.tags } : {}),
    ...(ability.roles ? { roles: ability.roles } : {}),
    ...(costRaw ? { cost: costRaw } : {}),
    ...(attackRaw ? { attack: attackRaw } : {}),
    ...(typeRaw ? { type: typeRaw } : {}),
    ...(ability.usageTime ? { usageTime: ability.usageTime } : {}),
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  };

  return { unit, diagnostics };
}

export interface BatchAbilityExtractionResult {
  readonly units: readonly IntermediateUnit[];
  readonly diagnostics: readonly CompileDiagnostic[];
}

export function extractAbilitiesBatch(
  kind: 'maneuver' | 'spell' | 'cantrip',
  abilities: readonly Readonly<ResolvableAbility>[],
  index?: AbilityIndex,
  sourcePath?: string,
): BatchAbilityExtractionResult {
  const units: IntermediateUnit[] = [];
  const diagnostics: CompileDiagnostic[] = [];
  for (const ability of abilities) {
    const res = extractAbilityUnit(kind, ability, index, sourcePath);
    units.push(res.unit);
    diagnostics.push(...res.diagnostics);
  }
  return { units, diagnostics };
}

export interface FeatFeatureUnit extends IntermediateUnit {
  readonly corpus: 'feat_feature';
  readonly featName: string;
  readonly descriptionRaw: string;
  readonly embeddedAbilities: readonly EmbeddedAbilityRecord[];
  readonly plusDeltaOf?: string;
  readonly plusBaseKey?: string;
  readonly plusTargetKey?: string;
}

function findMatchingBaseFeature(
  features: readonly FeatFeatureRecord[],
  plusFeature: FeatFeatureRecord,
  baseName: string,
): FeatFeatureRecord | undefined {
  const candidates = features.filter((f) => f !== plusFeature && f.name === baseName);
  return candidates.find((c) => c.occurrenceIndex === plusFeature.occurrenceIndex) ?? candidates[0];
}

/**
 * Extracts feat features from `FEATS_DATA` (or a supplied subset) into `FeatFeatureUnit[]`.
 * Separates `descriptionRaw`, `embeddedAbilities[]`, and same-feat `\plus` delta links.
 */
export function extractFeatUnits(
  feats: readonly FeatRecord[] = FEATS_DATA,
): readonly FeatFeatureUnit[] {
  const out: FeatFeatureUnit[] = [];
  for (const feat of feats) {
    const baseToPlus = new Map<string, string>();
    const plusToBase = new Map<string, { readonly name: string; readonly key: string }>();
    for (const f of feat.features) {
      if (!f.name.endsWith(PLUS_SUFFIX)) {
        continue;
      }
      const baseName = f.name.slice(0, -PLUS_SUFFIX.length);
      const base = findMatchingBaseFeature(feat.features, f, baseName);
      if (!base) {
        continue;
      }
      const baseKey = buildFeatFeatureUnitKey(feat.name, base.level, base.occurrenceIndex);
      const plusKey = buildFeatFeatureUnitKey(feat.name, f.level, f.occurrenceIndex);
      baseToPlus.set(baseKey, plusKey);
      plusToBase.set(plusKey, { name: baseName, key: baseKey });
    }
    for (const f of feat.features) {
      const unitKey = buildFeatFeatureUnitKey(feat.name, f.level, f.occurrenceIndex);
      const baseLink = plusToBase.get(unitKey);
      const targetKey = baseToPlus.get(unitKey);
      const constantKeys = collectConstantKeys([f.descriptionRaw]);
      const metadata: Record<string, UnitMetadataValue> = {
        featName: feat.name,
        featTag: feat.tag,
        isMagical: f.isMagical,
        occurrenceIndex: f.occurrenceIndex,
        embeddedAbilityCount: f.embeddedAbilities.length,
        ...(baseLink ? { plusDeltaOf: baseLink.name, plusBaseKey: baseLink.key } : {}),
        ...(targetKey ? { plusTargetKey: targetKey } : {}),
        ...(constantKeys.length > 0 ? { constantMatches: constantKeys } : {}),
      };
      out.push({
        corpus: 'feat_feature',
        unitKey,
        name: f.name,
        featName: feat.name,
        rawText: f.descriptionRaw,
        normalizedText: normalizeUnitText(f.descriptionRaw),
        descriptionRaw: f.descriptionRaw,
        embeddedAbilities: f.embeddedAbilities,
        ...(f.level !== null ? { level: f.level } : {}),
        ...(baseLink ? { plusDeltaOf: baseLink.name, plusBaseKey: baseLink.key } : {}),
        ...(targetKey ? { plusTargetKey: targetKey } : {}),
        metadata,
      });
    }
  }
  return out;
}

export interface RankClause {
  readonly rank: number;
  readonly rawText: string;
  readonly normalizedText: string;
}

export interface RankSliceResult {
  readonly preambleRaw: string;
  readonly clauses: readonly RankClause[];
}

/** Slices an archetype feature description on `\rank{N}` markers into per-rank clauses. */
export function sliceRankClauses(rawText: string): RankSliceResult {
  const rankRegex = /\\rank\{(\d+)\}/g;
  const matches = [...rawText.matchAll(rankRegex)];
  if (matches.length === 0) {
    return { preambleRaw: rawText.trim(), clauses: [] };
  }

  const preambleRaw = rawText.slice(0, matches[0].index ?? 0).trim();
  const clauses: RankClause[] = [];

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const rank = Number.parseInt(match[1], 10);
    const bodyStart = (match.index ?? 0) + match[0].length;
    const bodyEnd =
      i + 1 < matches.length ? (matches[i + 1].index ?? rawText.length) : rawText.length;
    const body = rawText.slice(bodyStart, bodyEnd).trim();
    clauses.push({
      rank,
      rawText: body,
      normalizedText: normalizeUnitText(body),
    });
  }

  return { preambleRaw, clauses };
}

export interface ParheadSection {
  readonly title: string;
  readonly rawText: string;
  readonly normalizedText: string;
  readonly isAugment: boolean;
}

const AUGMENT_TITLE_PATTERN = /\b(?:maneuver|spell|cantrip)\b/i;

function trimTrailingUnmatchedBrace(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.endsWith('}')) {
    return trimmed;
  }
  let balance = 0;
  for (const ch of trimmed) {
    balance += ch === '{' ? 1 : ch === '}' ? -1 : 0;
  }
  return balance < 0 ? trimmed.slice(0, -1).trim() : trimmed;
}

/** Splits text on `\parhead{Title}` headers and flags maneuver/spell augments. */
export function splitParheadSections(rawText: string): readonly ParheadSection[] {
  const matches = [...rawText.matchAll(/\\parhead\{([^}]+)\}/g)];
  return matches.map((match, i) => {
    const title = match[1].trim();
    const start = (match.index ?? 0) + match[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? rawText.length) : rawText.length;
    const slice = rawText.slice(start, end);
    const cleaned = i + 1 === matches.length ? trimTrailingUnmatchedBrace(slice) : slice.trim();
    return {
      title,
      rawText: cleaned,
      normalizedText: normalizeUnitText(cleaned),
      isAugment: AUGMENT_TITLE_PATTERN.test(title),
    };
  });
}

export interface ArchetypeFeatureInput {
  readonly archetypeId: string;
  readonly name: string;
  readonly rawText: string;
  readonly occurrenceIndex?: number;
  readonly sourcePath?: string;
}

/**
 * Extracts per-rank `archetype:...` units and `\parhead`-based `augment:...` units
 * from an archetype feature description.
 */
export function extractArchetypeFeatureUnits(
  input: ArchetypeFeatureInput,
): readonly IntermediateUnit[] {
  const occurrenceIndex = input.occurrenceIndex ?? 0;
  const units: IntermediateUnit[] = [];

  const sliced = sliceRankClauses(input.rawText);
  for (const clause of sliced.clauses) {
    units.push({
      corpus: 'archetype',
      unitKey: buildArchetypeUnitKey(input.archetypeId, clause.rank, input.name, occurrenceIndex),
      name: input.name,
      rank: clause.rank,
      rawText: clause.rawText,
      normalizedText: clause.normalizedText,
      ...(input.sourcePath ? { sourcePath: input.sourcePath } : {}),
    });
  }

  for (const section of splitParheadSections(input.rawText)) {
    if (section.isAugment) {
      units.push({
        corpus: 'augment',
        unitKey: buildAugmentUnitKey(input.archetypeId, section.title),
        name: section.title,
        rawText: section.rawText,
        normalizedText: section.normalizedText,
        ...(input.sourcePath ? { sourcePath: input.sourcePath } : {}),
        metadata: {
          archetypeId: input.archetypeId,
          parentFeature: input.name,
          isAugment: true,
        },
      });
    }
  }

  return units;
}

export interface MaterialRowInput {
  readonly name: string;
  readonly source: 'equipment' | 'dragon_types';
  readonly rawText: string;
  readonly category?: string;
  readonly sourcePath?: string;
}

/**
 * Extracts raw `{Name}` titles from `\begin{activeability}{Name}` and
 * `\begin{magicalactiveability}{Name}` blocks in an archetype feature description,
 * preserving pre-`\rank{...}` blocks before LaTeX normalization strips braces.
 */
export function extractArchetypeEmbeddedAbilityNames(rawText: string): readonly string[] {
  const names: string[] = [];
  const re = /\\begin\{(?:activeability|magicalactiveability)\}\{([^}]+)\}/g;
  for (const match of rawText.matchAll(re)) {
    const trimmed = match[1].trim();
    if (trimmed.length > 0) {
      names.push(trimmed);
    }
  }
  return names;
}

/** Stub front-end accepting parsed `Equipment.tex` and `Dragon Types` material rows. */
export function extractMaterialUnits(
  rows: readonly MaterialRowInput[],
): readonly IntermediateUnit[] {
  return rows.map((row) => ({
    corpus: 'material',
    unitKey: buildMaterialUnitKey(row.name),
    name: row.name,
    rawText: row.rawText,
    normalizedText: normalizeUnitText(row.rawText),
    ...(row.sourcePath ? { sourcePath: row.sourcePath } : {}),
    metadata: {
      materialSource: row.source,
      ...(row.category ? { category: row.category } : {}),
    },
  }));
}
