/**
 * Deterministic corpus audit and coverage reporting across all 6 Rise rules corpora.
 * Uses `ts.createSourceFile` (no runtime import of `builds/archetype_registry.ts`
 * or `classes/archetypes/*.ts` which pull in `Creature`).
 */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { allCombatStyles } from '@src/abilities/combat_styles';
import { allMysticSpheres, rituals } from '@src/abilities/mystic_spheres';
import {
  COMBAT_RELEVANCE_OVERRIDES,
  type RelevanceOwner,
} from '@src/compiler/data/combat_relevance_overrides';
import {
  ESCAPE_HATCH_REGISTRY,
  findRuleOfTwoCandidates,
  type EscapeHatchRegistry,
  type RuleOfTwoCandidate,
} from '@src/compiler/escape_hatches';
import {
  buildAbilityUnitKey,
  buildArchetypeUnitKey,
  buildAugmentUnitKey,
  buildFeatFeatureUnitKey,
  extractAbilitiesBatch,
  extractAbilityUnit,
  extractFeatUnits,
  extractMaterialUnits,
  type MaterialRowInput,
} from '@src/compiler/frontends';
import {
  KNOWN_LATEX_MACROS,
  normalizeForClustering,
  normalizeUnitText,
  stripLatexComments,
} from '@src/compiler/normalize';
import {
  buildAbilityIndex,
  resolveFunctionsLike,
  type AbilityIndex,
} from '@src/compiler/resolve_functions_like';
import type { CorpusKind, IntermediateUnit, UnitMetadataValue } from '@src/compiler/types';
import { PENDING_COMBAT_EFFECTS } from '@src/core_mechanics/effect_ids';
import { FEATS_DATA } from '@src/generated/feats.generated';
import {
  DRAGON_TYPES_DATA,
  MATERIALS_DATA,
  type DragonTypeRecord,
} from '@src/generated/materials.generated';

export type { DragonTypeRecord };

const NON_COMBAT_ROLES: ReadonlySet<string> = new Set(['narrative', 'mobility']);
const STRUCTURAL_LATEX_COMMANDS: ReadonlySet<string> = new Set(['begin', 'end']);

export interface ArchetypeRankRecord {
  readonly archetypeId: string;
  readonly sourcePath: string;
  readonly rank: number;
  readonly name: string;
  readonly complexity?: number;
  readonly isMagical?: boolean;
  readonly rawText: string;
  readonly unitKey: string;
}

export interface ParheadRecord {
  readonly archetypeId: string;
  readonly sourcePath: string;
  readonly parentRank: number;
  readonly parentName: string;
  readonly rawTitle: string;
  readonly strippedTitle: string;
  readonly rawText: string;
  readonly unitKey: string;
}

export interface ClassifiedUnit {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly name: string;
  readonly owner: RelevanceOwner;
  readonly classificationSource: 'override' | 'auto' | 'unclassified';
  readonly reason: string;
  readonly rawText: string;
  readonly normalizedText: string;
  readonly sourcePath?: string;
  readonly metadata?: Readonly<Record<string, UnitMetadataValue>>;
}

export interface CorpusSummary {
  readonly corpus: CorpusKind;
  readonly total: number;
  readonly combatRelevant: number;
  readonly excludedNonCombat: number;
  readonly unclassified: number;
  readonly combatRelevantPct: number;
  readonly totalCorpusPct: number;
  readonly ownerCounts: Readonly<Record<RelevanceOwner, number>>;
}

export interface MacroCount {
  readonly macro: string;
  readonly count: number;
  readonly exampleUnitKeys: readonly string[];
}

export interface ClauseCluster {
  readonly pattern: string;
  readonly count: number;
  readonly exampleUnitKeys: readonly string[];
}

export interface MissingMechanicHit {
  readonly id: string;
  readonly kind: 'pending_effect' | 'missing_hook';
  readonly count: number;
  readonly exampleUnitKeys: readonly string[];
}

export interface RuleOfTwoWarning {
  readonly candidate: RuleOfTwoCandidate;
  readonly message: string;
}

export interface AuditCounts {
  readonly archetypes: number;
  readonly archetypeRankAbilities: number;
  readonly parheadHeaders: number;
  readonly subparheadHeaders: number;
  readonly feats: number;
  readonly featFeatures: number;
  readonly featEmbeddedAbilities: number;
  readonly maneuvers: number;
  readonly cantrips: number;
  readonly spells: number;
  readonly rituals: number;
  readonly materials: number;
  readonly dragonTypes: number;
}

export interface AuditFilters {
  readonly corpus?: CorpusKind;
  readonly buildName?: string;
  readonly unitKey?: string;
}

export interface AuditCliArgs {
  readonly clusterUnparsed: boolean;
  readonly minCount: number;
  readonly json: boolean;
  readonly unparsed: boolean;
  readonly stats: boolean;
  readonly summary: boolean;
  readonly coverage: boolean;
  readonly filter?: string;
  readonly terms?: readonly string[];
  readonly names?: readonly string[];
  readonly cluster: boolean;
  readonly limit: number;
  readonly out?: string;
  readonly corpus?: CorpusKind;
  readonly build?: string;
  readonly unit?: string;
}

export interface UnitFilterOptions extends AuditFilters {
  readonly repoRoot?: string;
}

export interface RulesAuditReport {
  readonly counts: AuditCounts;
  readonly units: readonly ClassifiedUnit[];
  readonly corpusSummaries: readonly CorpusSummary[];
  readonly duplicateUnitKeys: readonly string[];
  readonly missingFunctionsLikeBases: readonly string[];
  readonly excludedFunctionsLikeGaps: readonly string[];
  readonly unclassifiedUnitKeys: readonly string[];
  readonly unmappedMacros: readonly MacroCount[];
  readonly missingMechanics: readonly MissingMechanicHit[];
  readonly ruleOfTwoWarnings: readonly RuleOfTwoWarning[];
  readonly parheadRecords: readonly ParheadRecord[];
  readonly dragonTypes: readonly DragonTypeRecord[];
  readonly filters?: AuditFilters;
  readonly hasFailures: boolean;
}

export interface AuditOptions extends AuditFilters {
  readonly repoRoot?: string;
  readonly escapeHatches?: EscapeHatchRegistry;
}

export interface FormatAuditOptions {
  readonly clusterUnparsed?: boolean;
  readonly minCount?: number;
  readonly showUnits?: boolean;
}

const VALID_CORPORA: readonly CorpusKind[] = [
  'archetype',
  'augment',
  'feat_feature',
  'maneuver',
  'cantrip',
  'spell',
  'ritual',
  'material',
];
const VALID_CORPUS_SET: ReadonlySet<string> = new Set(VALID_CORPORA);

/**
 * Parses CLI flags for `audit:rules`, throwing clear errors on missing or unknown values.
 */
export function parseAuditCliArgs(argv: readonly string[]): AuditCliArgs {
  let clusterUnparsed = false;
  let minCount = 2;
  let json = false;
  let unparsed = false;
  let stats = false;
  let summary = false;
  let coverage = false;
  let filter: string | undefined;
  let terms: readonly string[] | undefined;
  let names: readonly string[] | undefined;
  let cluster = false;
  let limit = 40;
  let limitSet = false;
  let out: string | undefined;
  let corpus: CorpusKind | undefined;
  let build: string | undefined;
  let unit: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--cluster-unparsed') {
      clusterUnparsed = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--unparsed') {
      unparsed = true;
    } else if (arg === '--stats') {
      stats = true;
    } else if (arg === '--summary') {
      summary = true;
    } else if (arg === '--coverage') {
      coverage = true;
    } else if (arg === '--cluster') {
      cluster = true;
    } else if (arg === '--filter') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('Missing value for --filter.');
      }
      try {
        new RegExp(next, 'i');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`Invalid --filter regex "${next}": ${msg}`);
      }
      filter = next;
      i++;
    } else if (arg === '--terms') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('Missing value for --terms.');
      }
      const parsedTerms = next
        .split(',')
        .map((term) => term.trim().toLowerCase())
        .filter((term) => term.length > 0);
      if (parsedTerms.length === 0) {
        throw new Error(`Invalid --terms value: "${next}". Expected at least one non-empty term.`);
      }
      terms = parsedTerms;
      i++;
    } else if (arg === '--names') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('Missing value for --names.');
      }
      const parsedNames = next
        .split(',')
        .map((name) => name.trim().toLowerCase())
        .filter((name) => name.length > 0);
      if (parsedNames.length === 0) {
        throw new Error(`Invalid --names value: "${next}". Expected at least one non-empty name.`);
      }
      names = parsedNames;
      i++;
    } else if (arg === '--out') {
      const next = argv[i + 1];
      if (!next || !next.trim() || next.startsWith('--')) {
        throw new Error('Missing value for --out.');
      }
      out = next;
      i++;
    } else if (arg === '--limit') {
      const next = argv[i + 1];
      const parsed = next && /^\d+$/.test(next) ? Number.parseInt(next, 10) : Number.NaN;
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --limit value: "${next ?? ''}"`);
      }
      limit = parsed;
      limitSet = true;
      i++;
    } else if (arg === '--min-count') {
      const next = argv[i + 1];
      const parsed = next && /^\d+$/.test(next) ? Number.parseInt(next, 10) : Number.NaN;
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --min-count value: "${next ?? ''}"`);
      }
      minCount = parsed;
      i++;
    } else if (arg === '--corpus') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error(`Missing value for --corpus. Expected one of: ${VALID_CORPORA.join(', ')}`);
      }
      if (!VALID_CORPUS_SET.has(next)) {
        throw new Error(
          `Invalid --corpus value: "${next}". Expected one of: ${VALID_CORPORA.join(', ')}`,
        );
      }
      corpus = next as CorpusKind;
      i++;
    } else if (arg === '--build') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('Missing value for --build.');
      }
      build = next;
      i++;
    } else if (arg === '--unit') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('Missing value for --unit.');
      }
      unit = next;
      i++;
    } else {
      throw new Error(`Unknown CLI argument: "${arg}"`);
    }
  }

  if (stats && unparsed) {
    throw new Error('--stats and --unparsed are mutually exclusive.');
  }
  if (stats && summary) {
    throw new Error('--stats and --summary are mutually exclusive.');
  }
  if (summary && unparsed) {
    throw new Error('--summary and --unparsed are mutually exclusive.');
  }
  if (coverage && stats) {
    throw new Error('--coverage and --stats are mutually exclusive.');
  }
  if (coverage && summary) {
    throw new Error('--coverage and --summary are mutually exclusive.');
  }
  if (coverage && unparsed) {
    throw new Error('--coverage and --unparsed are mutually exclusive.');
  }
  if (!unparsed && names !== undefined) {
    throw new Error('--names requires --unparsed.');
  }
  if (!unparsed && (filter !== undefined || terms !== undefined || cluster)) {
    throw new Error('--filter, --terms, --limit, and --cluster require --unparsed.');
  }
  if (!unparsed && !coverage && limitSet) {
    throw new Error('--filter, --terms, --limit, and --cluster require --unparsed.');
  }
  if (filter !== undefined && terms !== undefined) {
    throw new Error('--filter and --terms are mutually exclusive.');
  }
  if (names !== undefined && (filter !== undefined || terms !== undefined)) {
    throw new Error('--names cannot be combined with --filter or --terms.');
  }

  return {
    clusterUnparsed,
    minCount,
    json,
    unparsed,
    stats,
    summary,
    coverage,
    cluster,
    limit,
    ...(filter !== undefined ? { filter } : {}),
    ...(terms !== undefined ? { terms } : {}),
    ...(names !== undefined ? { names } : {}),
    ...(out !== undefined ? { out } : {}),
    ...(corpus !== undefined ? { corpus } : {}),
    ...(build !== undefined ? { build } : {}),
    ...(unit !== undefined ? { unit } : {}),
  };
}

interface MinimalBuildSpec {
  readonly identity?: { readonly level?: number };
  readonly archetypes?: readonly { readonly archetype: string; readonly rank: number }[];
  readonly feats?: readonly { readonly name: string }[];
  readonly abilities?: {
    readonly maneuvers?: readonly string[];
    readonly spells?: readonly string[];
    readonly cantrips?: readonly string[];
  };
}

function resolveBuildFilePath(buildArg: string, repoRoot: string): string {
  const withExt = buildArg.endsWith('.json') ? buildArg : `${buildArg}.json`;
  const candidates = path.isAbsolute(withExt)
    ? [withExt]
    : [
        path.join(repoRoot, 'typescript/data/builds', withExt),
        path.resolve(repoRoot, 'typescript', withExt),
        path.resolve(withExt),
      ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Build file not found for "${buildArg}". Tried: ${candidates.join(', ')}`);
}

function loadMinimalBuildSpec(buildArg: string, repoRoot: string): MinimalBuildSpec {
  const filePath = resolveBuildFilePath(buildArg, repoRoot);
  const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid build JSON in ${filePath}: expected an object.`);
  }
  return parsed as MinimalBuildSpec;
}

function matchesBuildSpec(
  unit: ClassifiedUnit,
  spec: MinimalBuildSpec,
  archetypeRanks: ReadonlyMap<string, number>,
  featNames: ReadonlySet<string>,
  maneuverNames: ReadonlySet<string>,
  spellNames: ReadonlySet<string>,
  cantripNames: ReadonlySet<string>,
  existingSpellKeys: ReadonlySet<string>,
): boolean {
  const buildLevel = spec.identity?.level ?? Number.POSITIVE_INFINITY;
  if (unit.corpus === 'archetype') {
    const match = unit.unitKey.match(/^archetype:([^:]+):(\d+):/);
    if (!match) {
      return false;
    }
    const maxRank = archetypeRanks.get(match[1]);
    return maxRank !== undefined && Number.parseInt(match[2], 10) <= maxRank;
  }
  if (unit.corpus === 'feat_feature') {
    // Parse level/occurrence from the right so feat names containing ':' (e.g. "Sphere Focus: Pyromancy") stay intact.
    const match = unit.unitKey.match(/^feat_feature:(.+):(\d+|none):(\d+)$/);
    if (!match || !featNames.has(match[1])) {
      return false;
    }
    if (match[2] === 'none') {
      return true;
    }
    return Number.parseInt(match[2], 10) <= buildLevel;
  }
  const lowerName = unit.name.trim().toLowerCase();
  if (unit.corpus === 'maneuver') {
    return maneuverNames.has(lowerName);
  }
  if (unit.corpus === 'spell') {
    return spellNames.has(lowerName);
  }
  if (unit.corpus === 'cantrip') {
    return (
      cantripNames.has(lowerName) ||
      (spellNames.has(lowerName) && !existingSpellKeys.has(buildAbilityUnitKey('spell', unit.name)))
    );
  }
  return false;
}

/**
 * Filters classified units by corpus, build JSON active rank/level, and/or exact unit key.
 */
export function filterUnits(
  units: readonly ClassifiedUnit[],
  options: UnitFilterOptions = {},
): readonly ClassifiedUnit[] {
  let result = units;

  if (options.corpus) {
    result = result.filter((u) => u.corpus === options.corpus);
  }

  if (options.unitKey) {
    result = result.filter((u) => u.unitKey === options.unitKey);
  }

  if (options.buildName) {
    const repoRoot = options.repoRoot ?? getRepoRoot();
    const spec = loadMinimalBuildSpec(options.buildName, repoRoot);
    const archetypeRanks = new Map<string, number>();
    for (const arch of spec.archetypes ?? []) {
      archetypeRanks.set(arch.archetype, arch.rank);
    }
    const featNames = new Set((spec.feats ?? []).map((f) => f.name));
    const maneuverNames = new Set(
      (spec.abilities?.maneuvers ?? []).map((n) => n.trim().toLowerCase()),
    );
    const spellNames = new Set((spec.abilities?.spells ?? []).map((n) => n.trim().toLowerCase()));
    const cantripNames = new Set(
      (spec.abilities?.cantrips ?? []).map((n) => n.trim().toLowerCase()),
    );
    const existingSpellKeys = new Set(
      units.filter((u) => u.corpus === 'spell').map((u) => u.unitKey),
    );
    result = result.filter((u) =>
      matchesBuildSpec(
        u,
        spec,
        archetypeRanks,
        featNames,
        maneuverNames,
        spellNames,
        cantripNames,
        existingSpellKeys,
      ),
    );
  }

  return result;
}

function classifyAbilityUnit(u: IntermediateUnit, owner: '5e' | '5f'): ClassifiedUnit {
  const cls = classifyWithOverride(u.unitKey, () => {
    if (isSolelyNonCombatRoles(u.roles)) {
      return {
        owner: 'excluded_non_combat',
        reason: `Roles solely in [narrative, mobility]: [${u.roles?.join(', ')}].`,
      };
    }
    return { owner, reason: `Default ${u.corpus} owner ${owner}.` };
  });
  return {
    corpus: u.corpus,
    unitKey: u.unitKey,
    name: u.name,
    owner: cls.owner,
    classificationSource: cls.source,
    reason: cls.reason,
    rawText: u.rawText,
    normalizedText: u.normalizedText,
    ...(u.metadata ? { metadata: u.metadata } : {}),
  };
}

function tryInspectSingleAbilityUnit(
  unitKey: string,
  index: AbilityIndex,
): { readonly unit?: ClassifiedUnit; readonly missingBase?: string } | undefined {
  const colonIdx = unitKey.indexOf(':');
  if (colonIdx < 0) {
    return undefined;
  }
  const kind = unitKey.slice(0, colonIdx);
  if (kind !== 'maneuver' && kind !== 'spell' && kind !== 'cantrip') {
    return undefined;
  }
  const nameLower = unitKey
    .slice(colonIdx + 1)
    .trim()
    .toLowerCase();
  const pool =
    kind === 'maneuver'
      ? allCombatStyles.flatMap((s) => s.maneuvers)
      : kind === 'cantrip'
        ? allMysticSpheres.flatMap((s) => s.cantrips ?? [])
        : allMysticSpheres.flatMap((s) => s.spells);
  const ability = pool.find((a) => a.name.trim().toLowerCase() === nameLower);
  if (!ability) {
    return {};
  }
  const extracted = extractAbilityUnit(kind, ability, index);
  const owner = kind === 'maneuver' ? '5e' : '5f';
  const missingDiag = extracted.diagnostics.find((d) => d.reasonCode === 'MISSING_BASE_ABILITY');
  return {
    unit: classifyAbilityUnit(extracted.unit, owner),
    ...(missingDiag ? { missingBase: `${kind}:${ability.name} -> ${missingDiag.clauseText}` } : {}),
  };
}

const MISSING_HOOK_PATTERNS: readonly {
  readonly id: string;
  readonly pattern: RegExp;
}[] = [
  {
    id: 'MISSING_HOOK_DELAYED_DMG',
    pattern:
      /\bdelayed\b|\bat the (?:start|end) of (?:its|their|the target's|your next) turn\b[^.]{0,80}\bdamage\b|\bafter \d+ rounds?\b[^.]{0,80}\bdamage\b/i,
  },
  {
    id: 'MISSING_HOOK_RETALIATION',
    pattern:
      /\bwhenever (?:a creature|an enemy|someone|it) (?:hits?|strikes?|attacks?) you\b|\bretaliat(?:e|es|ion)\b|\breactive attack\b/i,
  },
  {
    id: 'MISSING_HOOK_HEAL_WOUND',
    pattern:
      /\b(?:heal|heals|healing|remove|removes|mend|mends|recover|recovers)\b[^.]{0,60}\bvital wounds?\b|\bregain\b[^.]{0,40}\bhit points?\b/i,
  },
  {
    id: 'MISSING_HOOK_EXTRA_ACTION',
    pattern:
      /\b(?:additional|extra) (?:standard|minor|free|move) action\b|\b(?:additional|extra) (?:strike|attack)\b/i,
  },
  {
    id: 'MISSING_HOOK_ZONE_BARRIER',
    pattern:
      /\\glossterm\{zone\}|\\atBarrier\b|\bbarrier\b|\bhazard\b|\bcreates? (?:a|an) [^.]{0,40}\bzone\b/i,
  },
];

export function stripParheadTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\\nonsectionlabel\{[^}]*\}/g, '')
    .replace(/\\sparkle\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getRepoRoot(): string {
  return path.resolve(__dirname, '../../..');
}

function parseTsFile(filePath: string): ts.SourceFile {
  const source = fs.readFileSync(filePath, 'utf-8');
  return ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function getPropertyNameText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return undefined;
}

function readStringLikeLiteral(node: ts.Expression): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    // Use cooked `.text` (never `.getText()`) so escape sequences match runtime values.
    return node.text;
  }
  if (ts.isTemplateExpression(node)) {
    const parts = [node.head.text];
    for (const span of node.templateSpans) {
      parts.push(`\${${span.expression.getText()}}`, span.literal.text);
    }
    return parts.join('');
  }
  return undefined;
}

function readNumberLiteral(node: ts.Expression): number | undefined {
  if (ts.isNumericLiteral(node)) {
    return Number(node.text);
  }
  return undefined;
}

function readBooleanLiteral(node: ts.Expression): boolean | undefined {
  if (node.kind === ts.SyntaxKind.TrueKeyword) {
    return true;
  }
  if (node.kind === ts.SyntaxKind.FalseKeyword) {
    return false;
  }
  return undefined;
}

interface RegistryMapping {
  readonly archetypeId: string;
  readonly alias: string;
  readonly fnName: string;
  readonly modulePath: string;
}

function parseArchetypeRegistry(tsRoot: string): readonly RegistryMapping[] {
  const registryPath = path.join(tsRoot, 'src/builds/archetype_registry.ts');
  const sf = parseTsFile(registryPath);
  const aliasToModule = new Map<string, string>();
  const mappings: RegistryMapping[] = [];

  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !stmt.importClause?.namedBindings) {
      continue;
    }
    if (!ts.isNamespaceImport(stmt.importClause.namedBindings)) {
      continue;
    }
    if (!ts.isStringLiteral(stmt.moduleSpecifier)) {
      continue;
    }
    const spec = stmt.moduleSpecifier.text;
    if (!spec.startsWith('@src/classes/archetypes/')) {
      continue;
    }
    const rel = spec.replace('@src/', 'src/') + '.ts';
    aliasToModule.set(stmt.importClause.namedBindings.name.text, path.join(tsRoot, rel));
  }

  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) {
      continue;
    }
    for (const decl of stmt.declarationList.declarations) {
      if (
        !ts.isIdentifier(decl.name) ||
        decl.name.text !== 'ARCHETYPE_REGISTRY' ||
        !decl.initializer ||
        !ts.isObjectLiteralExpression(decl.initializer)
      ) {
        continue;
      }
      for (const prop of decl.initializer.properties) {
        if (!ts.isPropertyAssignment(prop) || !ts.isObjectLiteralExpression(prop.initializer)) {
          continue;
        }
        const archetypeId = getPropertyNameText(prop.name);
        if (!archetypeId) {
          continue;
        }
        for (const inner of prop.initializer.properties) {
          if (!ts.isPropertyAssignment(inner)) {
            continue;
          }
          if (getPropertyNameText(inner.name) !== 'getRankAbilities') {
            continue;
          }
          if (!ts.isPropertyAccessExpression(inner.initializer)) {
            continue;
          }
          if (!ts.isIdentifier(inner.initializer.expression)) {
            continue;
          }
          const alias = inner.initializer.expression.text;
          const fnName = inner.initializer.name.text;
          const modulePath = aliasToModule.get(alias);
          if (!modulePath) {
            throw new Error(`Unresolved archetype import alias "${alias}" for "${archetypeId}".`);
          }
          mappings.push({ archetypeId, alias, fnName, modulePath });
        }
      }
    }
  }

  return mappings;
}

function findReturnedArrayLiteral(body: ts.Block): ts.ArrayLiteralExpression | undefined {
  const arrayVars = new Map<string, ts.ArrayLiteralExpression>();
  let returned: ts.ArrayLiteralExpression | undefined;

  for (const stmt of body.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (
          ts.isIdentifier(decl.name) &&
          decl.initializer &&
          ts.isArrayLiteralExpression(decl.initializer)
        ) {
          arrayVars.set(decl.name.text, decl.initializer);
        }
      }
    }
    if (ts.isReturnStatement(stmt) && stmt.expression) {
      if (ts.isArrayLiteralExpression(stmt.expression)) {
        returned = stmt.expression;
      } else if (ts.isIdentifier(stmt.expression)) {
        returned = arrayVars.get(stmt.expression.text);
      }
    }
  }

  return returned;
}

function extractParheadHeaders(
  archetypeId: string,
  sourcePath: string,
  parentRank: number,
  parentName: string,
  description: string,
): { readonly headers: ParheadRecord[]; readonly subparheadCount: number } {
  const stripped = stripLatexComments(description);
  const subparheadCount = [...stripped.matchAll(/\\subparhead\{/g)].length;
  // Strict `\parhead{` match so `\subparhead{` headers stay folded into their parent RankAbility.
  const matches = [...stripped.matchAll(/\\parhead\{([^}]+)\}/g)];
  const headers: ParheadRecord[] = [];

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const matchStart = match.index ?? 0;
    const rawTitleInside = match[1].trim();
    let bodyStart = matchStart + match[0].length;
    let rawTitle = rawTitleInside;

    // Capture immediately trailing `\nonsectionlabel{...}` attached to the header (e.g. wizard.ts:240).
    const trailingLabel = stripped.slice(bodyStart).match(/^\s*(\\nonsectionlabel\{[^}]*\})/);
    if (trailingLabel) {
      rawTitle += trailingLabel[1];
      bodyStart += trailingLabel[0].length;
    }

    const bodyEnd =
      i + 1 < matches.length ? (matches[i + 1].index ?? stripped.length) : stripped.length;
    const rawText = stripped.slice(bodyStart, bodyEnd).trim();
    const strippedTitle = stripParheadTitle(rawTitle);
    headers.push({
      archetypeId,
      sourcePath,
      parentRank,
      parentName,
      rawTitle,
      strippedTitle,
      rawText,
      unitKey: buildAugmentUnitKey(archetypeId, strippedTitle),
    });
  }

  return { headers, subparheadCount };
}

export function parseArchetypeSources(repoRoot: string): {
  readonly archetypeCount: number;
  readonly rankAbilities: readonly ArchetypeRankRecord[];
  readonly parheadHeaders: readonly ParheadRecord[];
  readonly subparheadCount: number;
} {
  const tsRoot = path.join(repoRoot, 'typescript');
  const mappings = parseArchetypeRegistry(tsRoot);
  const parsedFiles = new Map<string, ts.SourceFile>();
  const rankAbilities: ArchetypeRankRecord[] = [];
  const parheadHeaders: ParheadRecord[] = [];
  let subparheadCount = 0;

  for (const mapping of mappings) {
    let sf = parsedFiles.get(mapping.modulePath);
    if (!sf) {
      sf = parseTsFile(mapping.modulePath);
      parsedFiles.set(mapping.modulePath, sf);
    }

    let fnDecl: ts.FunctionDeclaration | undefined;
    for (const stmt of sf.statements) {
      if (ts.isFunctionDeclaration(stmt) && stmt.name?.text === mapping.fnName) {
        fnDecl = stmt;
        break;
      }
    }
    if (!fnDecl?.body) {
      throw new Error(
        `Could not locate function "${mapping.fnName}" in ${mapping.modulePath} for ${mapping.archetypeId}.`,
      );
    }

    const arr = findReturnedArrayLiteral(fnDecl.body);
    if (!arr) {
      throw new Error(
        `Could not locate returned RankAbility[] array in "${mapping.fnName}" (${mapping.modulePath}).`,
      );
    }

    const relPath = path.relative(repoRoot, mapping.modulePath).replace(/\\/g, '/');
    const seenCounts = new Map<string, number>();

    for (const el of arr.elements) {
      if (!ts.isObjectLiteralExpression(el)) {
        continue;
      }
      let rank = 0;
      let name = '';
      let rawText = '';
      let complexity: number | undefined;
      let isMagical: boolean | undefined;

      for (const prop of el.properties) {
        if (!ts.isPropertyAssignment(prop)) {
          continue;
        }
        const key = getPropertyNameText(prop.name);
        if (key === 'rank') {
          rank = readNumberLiteral(prop.initializer) ?? 0;
        } else if (key === 'name') {
          name = readStringLikeLiteral(prop.initializer) ?? '';
        } else if (key === 'description') {
          rawText = readStringLikeLiteral(prop.initializer) ?? '';
        } else if (key === 'complexity') {
          complexity = readNumberLiteral(prop.initializer);
        } else if (key === 'isMagical') {
          isMagical = readBooleanLiteral(prop.initializer);
        }
      }

      const occKey = `${mapping.archetypeId}:${rank}:${name}`;
      const occIdx = seenCounts.get(occKey) ?? 0;
      seenCounts.set(occKey, occIdx + 1);

      rankAbilities.push({
        archetypeId: mapping.archetypeId,
        sourcePath: relPath,
        rank,
        name,
        ...(complexity !== undefined ? { complexity } : {}),
        ...(isMagical !== undefined ? { isMagical } : {}),
        rawText,
        unitKey: buildArchetypeUnitKey(mapping.archetypeId, rank, name, occIdx),
      });

      const parheads = extractParheadHeaders(mapping.archetypeId, relPath, rank, name, rawText);
      parheadHeaders.push(...parheads.headers);
      subparheadCount += parheads.subparheadCount;
    }
  }

  return {
    archetypeCount: mappings.length,
    rankAbilities,
    parheadHeaders,
    subparheadCount,
  };
}

function extractLatexMacros(rawText: string): readonly string[] {
  const cleaned = stripLatexComments(rawText);
  const macros: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    if (cleaned[i] !== '\\') {
      i++;
      continue;
    }
    let slashEnd = i;
    while (slashEnd < cleaned.length && cleaned[slashEnd] === '\\') {
      slashEnd++;
    }
    const slashCount = slashEnd - i;
    if (slashCount % 2 === 0) {
      // Escaped backslashes (e.g. `\\` line break): not a macro starter.
      i = slashEnd;
      continue;
    }
    if (slashEnd < cleaned.length && /[a-zA-Z]/.test(cleaned[slashEnd])) {
      let nameEnd = slashEnd;
      while (nameEnd < cleaned.length && /[a-zA-Z]/.test(cleaned[nameEnd])) {
        nameEnd++;
      }
      macros.push(cleaned.slice(slashEnd, nameEnd));
      i = nameEnd;
      continue;
    }
    i = slashEnd + 1;
  }
  return macros;
}

function isCombatFeatTag(featTag: string): boolean {
  const parts = featTag.split(',').map((p) => p.trim().toLowerCase());
  return parts.includes('combat') || parts.includes('casting') || parts.includes('spell');
}

function isSolelyNonCombatRoles(roles: readonly string[] | undefined): boolean {
  return Boolean(roles && roles.length > 0 && roles.every((r) => NON_COMBAT_ROLES.has(r)));
}

function classifyWithOverride(
  unitKey: string,
  autoClassify: () => { readonly owner: RelevanceOwner; readonly reason: string } | undefined,
): {
  readonly owner: RelevanceOwner;
  readonly source: 'override' | 'auto' | 'unclassified';
  readonly reason: string;
} {
  if (Object.prototype.hasOwnProperty.call(COMBAT_RELEVANCE_OVERRIDES, unitKey)) {
    const ov = COMBAT_RELEVANCE_OVERRIDES[unitKey];
    return { owner: ov.owner, source: 'override', reason: ov.reason };
  }
  const auto = autoClassify();
  if (auto) {
    return { owner: auto.owner, source: 'auto', reason: auto.reason };
  }
  return { owner: 'excluded_non_combat', source: 'unclassified', reason: 'Unclassified unit.' };
}

function formatRuleOfTwoWarning(candidate: RuleOfTwoCandidate): RuleOfTwoWarning {
  return {
    candidate,
    message: `[RULE OF TWO CANDIDATE] category="${candidate.category}" count=${candidate.count} unitKeys=[${candidate.unitKeys.join(', ')}]`,
  };
}

export function detectRuleOfTwoWarnings(entries: EscapeHatchRegistry): readonly RuleOfTwoWarning[] {
  return findRuleOfTwoCandidates(entries).map(formatRuleOfTwoWarning);
}

export function clusterUnparsedClauses(
  clauses: readonly { readonly unitKey: string; readonly text: string }[],
  minCount = 2,
): readonly ClauseCluster[] {
  const grouped = new Map<string, string[]>();
  for (const clause of clauses) {
    const pattern = normalizeForClustering(clause.text);
    if (!pattern) {
      continue;
    }
    const existing = grouped.get(pattern);
    if (existing) {
      existing.push(clause.unitKey);
    } else {
      grouped.set(pattern, [clause.unitKey]);
    }
  }
  const clusters: ClauseCluster[] = [];
  for (const [pattern, unitKeys] of grouped.entries()) {
    if (unitKeys.length >= minCount) {
      const uniqueKeys = [...new Set(unitKeys)].sort();
      clusters.push({
        pattern,
        count: unitKeys.length,
        exampleUnitKeys: uniqueKeys.slice(0, 3),
      });
    }
  }
  clusters.sort((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern));
  return clusters;
}

function buildCorpusSummaries(units: readonly ClassifiedUnit[]): readonly CorpusSummary[] {
  const order: readonly CorpusKind[] = [
    'archetype',
    'augment',
    'feat_feature',
    'maneuver',
    'cantrip',
    'spell',
    'ritual',
    'material',
  ];
  const grandTotal = units.length;

  return order.map((corpus) => {
    const subset = units.filter((u) => u.corpus === corpus);
    const ownerCounts: Record<RelevanceOwner, number> = {
      '5c': 0,
      '5d': 0,
      '5e': 0,
      '5f': 0,
      '5g': 0,
      excluded_non_combat: 0,
    };
    let unclassified = 0;
    for (const u of subset) {
      if (u.classificationSource === 'unclassified') {
        unclassified++;
      } else {
        ownerCounts[u.owner]++;
      }
    }
    const excludedNonCombat = ownerCounts.excluded_non_combat;
    const combatRelevant = subset.length - excludedNonCombat - unclassified;
    return {
      corpus,
      total: subset.length,
      combatRelevant,
      excludedNonCombat,
      unclassified,
      combatRelevantPct:
        subset.length === 0 ? 0 : Math.round((combatRelevant / subset.length) * 1000) / 10,
      totalCorpusPct: grandTotal === 0 ? 0 : Math.round((subset.length / grandTotal) * 1000) / 10,
      ownerCounts,
    };
  });
}

function scanMissingMechanics(units: readonly ClassifiedUnit[]): readonly MissingMechanicHit[] {
  const combatUnits = units.filter((u) => u.owner !== 'excluded_non_combat');
  const hits: MissingMechanicHit[] = [];

  for (const effectId of PENDING_COMBAT_EFFECTS) {
    const escaped = effectId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    const matching: string[] = [];
    for (const u of combatUnits) {
      if (regex.test(u.normalizedText)) {
        matching.push(u.unitKey);
      }
    }
    hits.push({
      id: effectId,
      kind: 'pending_effect',
      count: matching.length,
      exampleUnitKeys: matching.slice(0, 3),
    });
  }

  for (const hook of MISSING_HOOK_PATTERNS) {
    const matching: string[] = [];
    for (const u of combatUnits) {
      if (hook.pattern.test(u.rawText) || hook.pattern.test(u.normalizedText)) {
        matching.push(u.unitKey);
      }
    }
    hits.push({
      id: hook.id,
      kind: 'missing_hook',
      count: matching.length,
      exampleUnitKeys: matching.slice(0, 3),
    });
  }

  hits.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  return hits;
}

function scanUnmappedMacros(units: readonly ClassifiedUnit[]): readonly MacroCount[] {
  const macroMap = new Map<string, { count: number; examples: Set<string> }>();
  for (const u of units) {
    for (const macro of extractLatexMacros(u.rawText)) {
      if (KNOWN_LATEX_MACROS.has(macro) || STRUCTURAL_LATEX_COMMANDS.has(macro)) {
        continue;
      }
      let entry = macroMap.get(macro);
      if (!entry) {
        entry = { count: 0, examples: new Set<string>() };
        macroMap.set(macro, entry);
      }
      entry.count++;
      if (entry.examples.size < 3) {
        entry.examples.add(u.unitKey);
      }
    }
  }
  return [...macroMap.entries()]
    .map(([macro, info]) => ({
      macro,
      count: info.count,
      exampleUnitKeys: [...info.examples].sort(),
    }))
    .sort((a, b) => b.count - a.count || a.macro.localeCompare(b.macro));
}

export function runRulesAudit(options: AuditOptions = {}): RulesAuditReport {
  const repoRoot = options.repoRoot ?? getRepoRoot();
  const escapeHatches = options.escapeHatches ?? ESCAPE_HATCH_REGISTRY;
  const hasFilters = Boolean(options.corpus || options.buildName || options.unitKey);
  const filters: AuditFilters | undefined = hasFilters
    ? {
        ...(options.corpus !== undefined ? { corpus: options.corpus } : {}),
        ...(options.buildName !== undefined ? { buildName: options.buildName } : {}),
        ...(options.unitKey !== undefined ? { unitKey: options.unitKey } : {}),
      }
    : undefined;

  const index = buildAbilityIndex({
    combatStyles: allCombatStyles,
    mysticSpheres: allMysticSpheres,
  });

  if (options.unitKey && !options.buildName) {
    const single = tryInspectSingleAbilityUnit(options.unitKey, index);
    if (single) {
      const candidateUnits = single.unit ? [single.unit] : [];
      const scopedUnits = options.corpus
        ? candidateUnits.filter((u) => u.corpus === options.corpus)
        : candidateUnits;
      const unclassifiedUnitKeys = scopedUnits
        .filter((u) => u.classificationSource === 'unclassified')
        .map((u) => u.unitKey);
      const missingFunctionsLikeBases =
        single.missingBase && scopedUnits.length > 0 ? [single.missingBase] : [];
      const counts: AuditCounts = {
        archetypes: 0,
        archetypeRankAbilities: 0,
        parheadHeaders: 0,
        subparheadHeaders: 0,
        feats: 0,
        featFeatures: 0,
        featEmbeddedAbilities: 0,
        maneuvers: scopedUnits.filter((u) => u.corpus === 'maneuver').length,
        cantrips: scopedUnits.filter((u) => u.corpus === 'cantrip').length,
        spells: scopedUnits.filter((u) => u.corpus === 'spell').length,
        rituals: 0,
        materials: 0,
        dragonTypes: 0,
      };
      const ruleOfTwoWarnings = detectRuleOfTwoWarnings(escapeHatches);
      return {
        counts,
        units: scopedUnits,
        corpusSummaries: buildCorpusSummaries(scopedUnits),
        duplicateUnitKeys: [],
        missingFunctionsLikeBases,
        excludedFunctionsLikeGaps: [],
        unclassifiedUnitKeys,
        unmappedMacros: scanUnmappedMacros(scopedUnits),
        missingMechanics: scanMissingMechanics(scopedUnits),
        ruleOfTwoWarnings,
        parheadRecords: [],
        dragonTypes: [],
        ...(filters ? { filters } : {}),
        hasFailures: missingFunctionsLikeBases.length > 0 || unclassifiedUnitKeys.length > 0,
      };
    }
  }

  const archData = parseArchetypeSources(repoRoot);
  const materialRows: MaterialRowInput[] = MATERIALS_DATA.map((m) => ({
    name: m.name,
    source: 'equipment',
    rawText: m.descriptionRaw,
    sourcePath: 'comprehensive_codex/Equipment.tex',
  }));

  const allManeuvers = allCombatStyles.flatMap((style) => style.maneuvers);
  const allCantrips = allMysticSpheres.flatMap((sphere) => sphere.cantrips ?? []);
  const allSpells = allMysticSpheres.flatMap((sphere) => sphere.spells);

  const maneuverBatch = extractAbilitiesBatch('maneuver', allManeuvers, index);
  const cantripBatch = extractAbilitiesBatch('cantrip', allCantrips, index);
  const spellBatch = extractAbilitiesBatch('spell', allSpells, index);
  const featUnits = extractFeatUnits(FEATS_DATA);
  const materialUnits = extractMaterialUnits(materialRows);

  const missingFunctionsLikeBases: string[] = [];
  const excludedFunctionsLikeGaps: string[] = [];
  for (const [kind, list] of [
    ['maneuver', allManeuvers],
    ['cantrip', allCantrips],
    ['spell', allSpells],
  ] as const) {
    for (const ability of list) {
      if (!ability.functionsLike) {
        continue;
      }
      const res = resolveFunctionsLike(index, kind, ability);
      if (!res.ok) {
        const msg = `${kind}:${ability.name} -> ${res.message}`;
        if (kind !== 'maneuver' && isSolelyNonCombatRoles(ability.roles)) {
          excludedFunctionsLikeGaps.push(msg);
        } else {
          missingFunctionsLikeBases.push(msg);
        }
      }
    }
  }

  const classified: ClassifiedUnit[] = [];

  for (const arch of archData.rankAbilities) {
    const cls = classifyWithOverride(arch.unitKey, () => ({
      owner: '5g',
      reason: 'Archetype rank ability (default owner 5g).',
    }));
    classified.push({
      corpus: 'archetype',
      unitKey: arch.unitKey,
      name: arch.name,
      owner: cls.owner,
      classificationSource: cls.source,
      reason: cls.reason,
      rawText: arch.rawText,
      normalizedText: normalizeUnitText(arch.rawText),
      sourcePath: arch.sourcePath,
    });
  }

  for (const ph of archData.parheadHeaders) {
    const cls = classifyWithOverride(ph.unitKey, () => {
      if (/\b(?:Maneuver|Spell)$/i.test(ph.strippedTitle)) {
        return { owner: '5d', reason: 'Augment header ending in Maneuver or Spell.' };
      }
      if (/\bRituals$/i.test(ph.strippedTitle)) {
        return { owner: 'excluded_non_combat', reason: 'Rituals grant header.' };
      }
      return undefined;
    });
    classified.push({
      corpus: 'augment',
      unitKey: ph.unitKey,
      name: ph.strippedTitle,
      owner: cls.owner,
      classificationSource: cls.source,
      reason: cls.reason,
      rawText: ph.rawText,
      normalizedText: normalizeUnitText(ph.rawText),
      sourcePath: ph.sourcePath,
    });
  }

  for (const f of featUnits) {
    const featTag = String(f.metadata?.featTag ?? '');
    const cls = classifyWithOverride(f.unitKey, () => {
      if (isCombatFeatTag(featTag)) {
        return { owner: '5g', reason: `Feat tag "${featTag}" is combat/casting.` };
      }
      return {
        owner: 'excluded_non_combat',
        reason: `Feat tag "${featTag}" defaults to excluded_non_combat.`,
      };
    });
    const combinedRaw = [
      f.rawText,
      ...f.embeddedAbilities.map((e) => `${e.name}: ${e.rawText}`),
    ].join('\n');
    classified.push({
      corpus: 'feat_feature',
      unitKey: f.unitKey,
      name: f.name,
      owner: cls.owner,
      classificationSource: cls.source,
      reason: cls.reason,
      rawText: combinedRaw,
      normalizedText: normalizeUnitText(combinedRaw),
    });
  }

  const pushAbilityUnits = (units: readonly IntermediateUnit[], owner: '5e' | '5f'): void => {
    for (const u of units) {
      classified.push(classifyAbilityUnit(u, owner));
    }
  };

  pushAbilityUnits(maneuverBatch.units, '5e');
  pushAbilityUnits(cantripBatch.units, '5f');
  pushAbilityUnits(spellBatch.units, '5f');

  for (const r of rituals) {
    const unitKey = buildAbilityUnitKey('ritual', r.name);
    const cls = classifyWithOverride(unitKey, () => ({
      owner: 'excluded_non_combat',
      reason: 'Ritual (auto-excluded).',
    }));
    const rawText = r.effect ?? '';
    classified.push({
      corpus: 'ritual',
      unitKey,
      name: r.name,
      owner: cls.owner,
      classificationSource: cls.source,
      reason: cls.reason,
      rawText,
      normalizedText: normalizeUnitText(rawText),
    });
  }

  for (const m of materialUnits) {
    const cls = classifyWithOverride(m.unitKey, () => ({
      owner: '5d',
      reason: 'Weapon special material.',
    }));
    classified.push({
      corpus: 'material',
      unitKey: m.unitKey,
      name: m.name,
      owner: cls.owner,
      classificationSource: cls.source,
      reason: cls.reason,
      rawText: m.rawText,
      normalizedText: m.normalizedText,
      ...(m.sourcePath ? { sourcePath: m.sourcePath } : {}),
    });
  }

  const scopedUnits = filters ? filterUnits(classified, { ...filters, repoRoot }) : classified;

  const seenKeys = new Set<string>();
  const duplicateUnitKeys: string[] = [];
  for (const u of scopedUnits) {
    if (seenKeys.has(u.unitKey)) {
      duplicateUnitKeys.push(u.unitKey);
    } else {
      seenKeys.add(u.unitKey);
    }
  }

  const unclassifiedUnitKeys = scopedUnits
    .filter((u) => u.classificationSource === 'unclassified')
    .map((u) => u.unitKey);

  const counts: AuditCounts = {
    archetypes: archData.archetypeCount,
    archetypeRankAbilities: archData.rankAbilities.length,
    parheadHeaders: archData.parheadHeaders.length,
    subparheadHeaders: archData.subparheadCount,
    feats: FEATS_DATA.length,
    featFeatures: featUnits.length,
    featEmbeddedAbilities: featUnits.reduce((sum, f) => sum + f.embeddedAbilities.length, 0),
    maneuvers: allManeuvers.length,
    cantrips: allCantrips.length,
    spells: allSpells.length,
    rituals: rituals.length,
    materials: materialUnits.length,
    dragonTypes: DRAGON_TYPES_DATA.length,
  };

  const ruleOfTwoWarnings = detectRuleOfTwoWarnings(escapeHatches);
  const hasFailures =
    duplicateUnitKeys.length > 0 ||
    missingFunctionsLikeBases.length > 0 ||
    unclassifiedUnitKeys.length > 0;

  return {
    counts,
    units: scopedUnits,
    corpusSummaries: buildCorpusSummaries(scopedUnits),
    duplicateUnitKeys,
    missingFunctionsLikeBases,
    excludedFunctionsLikeGaps,
    unclassifiedUnitKeys,
    unmappedMacros: scanUnmappedMacros(scopedUnits),
    missingMechanics: scanMissingMechanics(scopedUnits),
    ruleOfTwoWarnings,
    parheadRecords: archData.parheadHeaders,
    dragonTypes: DRAGON_TYPES_DATA,
    ...(filters ? { filters } : {}),
    hasFailures,
  };
}

/**
 * Formats a compact audit summary containing counts, per-corpus breakdown,
 * integrity errors, and Rule-of-Two warnings (omitting unmapped macros,
 * missing mechanics, and clause clusters).
 */
export function formatCompactAuditSummary(report: RulesAuditReport): string {
  const lines: string[] = [];
  const { counts } = report;
  lines.push('=== Rise Rules Corpus Audit ===');
  if (report.filters) {
    const active: string[] = [];
    if (report.filters.corpus) {
      active.push(`corpus=${report.filters.corpus}`);
    }
    if (report.filters.buildName) {
      active.push(`build=${report.filters.buildName}`);
    }
    if (report.filters.unitKey) {
      active.push(`unit=${report.filters.unitKey}`);
    }
    if (active.length > 0) {
      lines.push(`Filters: ${active.join(', ')} (${report.units.length} matching units)`);
    }
  }
  lines.push(
    `Counts: ${counts.archetypes} archetypes / ${counts.archetypeRankAbilities} rank abilities, ` +
      `${counts.parheadHeaders} \\parhead (${counts.subparheadHeaders} \\subparhead folded), ` +
      `${counts.feats} feats / ${counts.featFeatures} features (+${counts.featEmbeddedAbilities} embedded), ` +
      `${counts.maneuvers} maneuvers, ${counts.cantrips} cantrips + ${counts.spells} spells, ` +
      `${counts.rituals} rituals, ${counts.materials} materials + ${counts.dragonTypes} Dragon Types`,
  );
  lines.push('');

  lines.push('Per-Corpus Breakdown:');
  for (const s of report.corpusSummaries) {
    const owners = Object.entries(s.ownerCounts)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${k}=${n}`)
      .join(', ');
    lines.push(
      `  ${s.corpus.padEnd(13)} total=${String(s.total).padStart(4)}  ` +
        `combat=${String(s.combatRelevant).padStart(4)} (${s.combatRelevantPct.toFixed(1)}%)  ` +
        `share=${s.totalCorpusPct.toFixed(1)}%  unclassified=${s.unclassified}  [${owners}]`,
    );
  }
  lines.push('');

  if (report.duplicateUnitKeys.length > 0) {
    lines.push(`DUPLICATE UNIT KEYS (${report.duplicateUnitKeys.length}):`);
    for (const k of report.duplicateUnitKeys) {
      lines.push(`  - ${k}`);
    }
  }
  if (report.missingFunctionsLikeBases.length > 0) {
    lines.push(`MISSING FUNCTIONS_LIKE BASES (${report.missingFunctionsLikeBases.length}):`);
    for (const m of report.missingFunctionsLikeBases) {
      lines.push(`  - ${m}`);
    }
  }
  if (report.excludedFunctionsLikeGaps.length > 0) {
    lines.push(
      `EXCLUDED NON-COMBAT FUNCTIONS_LIKE GAPS (${report.excludedFunctionsLikeGaps.length}):`,
    );
    for (const m of report.excludedFunctionsLikeGaps) {
      lines.push(`  - ${m}`);
    }
  }
  if (report.unclassifiedUnitKeys.length > 0) {
    lines.push(`UNCLASSIFIED UNITS (${report.unclassifiedUnitKeys.length}):`);
    for (const k of report.unclassifiedUnitKeys) {
      lines.push(`  - ${k}`);
    }
  }

  for (const warning of report.ruleOfTwoWarnings) {
    lines.push(warning.message);
  }

  return lines.join('\n').trimEnd();
}

export function formatAuditReport(
  report: RulesAuditReport,
  options: FormatAuditOptions = {},
): string {
  const lines: string[] = [];
  const { counts } = report;
  lines.push('=== Rise Rules Corpus Audit ===');
  if (report.filters) {
    const active: string[] = [];
    if (report.filters.corpus) {
      active.push(`corpus=${report.filters.corpus}`);
    }
    if (report.filters.buildName) {
      active.push(`build=${report.filters.buildName}`);
    }
    if (report.filters.unitKey) {
      active.push(`unit=${report.filters.unitKey}`);
    }
    if (active.length > 0) {
      lines.push(`Filters: ${active.join(', ')} (${report.units.length} matching units)`);
    }
  }
  lines.push(
    `Counts: ${counts.archetypes} archetypes / ${counts.archetypeRankAbilities} rank abilities, ` +
      `${counts.parheadHeaders} \\parhead (${counts.subparheadHeaders} \\subparhead folded), ` +
      `${counts.feats} feats / ${counts.featFeatures} features (+${counts.featEmbeddedAbilities} embedded), ` +
      `${counts.maneuvers} maneuvers, ${counts.cantrips} cantrips + ${counts.spells} spells, ` +
      `${counts.rituals} rituals, ${counts.materials} materials + ${counts.dragonTypes} Dragon Types`,
  );
  lines.push('');

  lines.push('Per-Corpus Breakdown:');
  for (const s of report.corpusSummaries) {
    const owners = Object.entries(s.ownerCounts)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${k}=${n}`)
      .join(', ');
    lines.push(
      `  ${s.corpus.padEnd(13)} total=${String(s.total).padStart(4)}  ` +
        `combat=${String(s.combatRelevant).padStart(4)} (${s.combatRelevantPct.toFixed(1)}%)  ` +
        `share=${s.totalCorpusPct.toFixed(1)}%  unclassified=${s.unclassified}  [${owners}]`,
    );
  }
  lines.push('');

  if (report.duplicateUnitKeys.length > 0) {
    lines.push(`DUPLICATE UNIT KEYS (${report.duplicateUnitKeys.length}):`);
    for (const k of report.duplicateUnitKeys) {
      lines.push(`  - ${k}`);
    }
  }
  if (report.missingFunctionsLikeBases.length > 0) {
    lines.push(`MISSING FUNCTIONS_LIKE BASES (${report.missingFunctionsLikeBases.length}):`);
    for (const m of report.missingFunctionsLikeBases) {
      lines.push(`  - ${m}`);
    }
  }
  if (report.excludedFunctionsLikeGaps.length > 0) {
    lines.push(
      `EXCLUDED NON-COMBAT FUNCTIONS_LIKE GAPS (${report.excludedFunctionsLikeGaps.length}):`,
    );
    for (const m of report.excludedFunctionsLikeGaps) {
      lines.push(`  - ${m}`);
    }
  }
  if (report.unclassifiedUnitKeys.length > 0) {
    lines.push(`UNCLASSIFIED UNITS (${report.unclassifiedUnitKeys.length}):`);
    for (const k of report.unclassifiedUnitKeys) {
      lines.push(`  - ${k}`);
    }
  }

  for (const warning of report.ruleOfTwoWarnings) {
    lines.push(warning.message);
  }

  lines.push(`Unmapped LaTeX Macros (${report.unmappedMacros.length} distinct):`);
  for (const m of report.unmappedMacros.slice(0, 30)) {
    lines.push(`  \\${m.macro}: ${m.count} (e.g. ${m.exampleUnitKeys.join(', ')})`);
  }
  lines.push('');

  lines.push('Stage 5b Missing-Mechanic Shortlist:');
  for (const hit of report.missingMechanics) {
    if (hit.count === 0) {
      continue;
    }
    lines.push(`  [${hit.kind}] ${hit.id}: ${hit.count} (e.g. ${hit.exampleUnitKeys.join(', ')})`);
  }

  if (options.clusterUnparsed) {
    const minCount = options.minCount ?? 2;
    const clauses = report.units
      .filter((u) => u.owner !== 'excluded_non_combat')
      .flatMap((u) =>
        u.normalizedText
          .split(/(?<=[.!?])\s+/)
          .map((t) => t.trim())
          .filter((t) => t.length > 0)
          .map((text) => ({ unitKey: u.unitKey, text })),
      );
    const clusters = clusterUnparsedClauses(clauses, minCount);
    lines.push('');
    lines.push(`Top Clustered Clauses (minCount=${minCount}, total=${clusters.length}):`);
    for (const c of clusters.slice(0, 25)) {
      lines.push(`  ${c.count}x ${c.pattern} (e.g. ${c.exampleUnitKeys.join(', ')})`);
    }
  }

  const shouldShowUnits =
    options.showUnits || Boolean(report.filters?.buildName || report.filters?.unitKey);
  if (shouldShowUnits) {
    lines.push('');
    lines.push(`Matching Units (${report.units.length}):`);
    for (const u of report.units) {
      lines.push(`  [${u.unitKey}] owner=${u.owner} (${u.classificationSource}: ${u.reason})`);
      if (u.normalizedText) {
        lines.push(`    ${u.normalizedText.replace(/\n/g, '\n    ')}`);
      }
    }
  }

  return lines.join('\n');
}

export { buildFeatFeatureUnitKey };
