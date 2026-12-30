import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const EXTRACTOR_VERSION = 1;

export const EMBEDDED_ABILITY_ENVS = [
  'activeability',
  'magicalactiveability',
  'sustainability',
  'magicalsustainability',
  'triggeredability',
  'magicaltriggeredability',
  'magicalattuneability',
] as const;

export type EmbeddedAbilityEnv = (typeof EMBEDDED_ABILITY_ENVS)[number];

const EMBEDDED_ABILITY_ENV_SET: ReadonlySet<string> = new Set(EMBEDDED_ABILITY_ENVS);

export interface EmbeddedAbilityRecord {
  env: EmbeddedAbilityEnv;
  name: string;
  actionTypeRaw: string;
  rawText: string;
}

export interface FeatFeatureRecord {
  name: string;
  level: number | null;
  occurrenceIndex: number;
  isMagical: boolean;
  descriptionRaw: string;
  embeddedAbilities: EmbeddedAbilityRecord[];
}

export interface FeatRecord {
  name: string;
  isMagical: boolean;
  tag: string;
  prerequisitesRaw: string;
  specialRaw?: string;
  features: FeatFeatureRecord[];
}

export interface FeatsLockFile {
  sha256: string;
  extractorVersion: number;
  featCount: number;
  featureCount: number;
}

export interface ExtractPaths {
  featsTexPaths: readonly string[];
  generatedTsPath: string;
  lockJsonPath: string;
}

const TS_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(TS_ROOT, '..');

export const DEFAULT_PATHS: ExtractPaths = {
  featsTexPaths: [
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'general_feats.tex'),
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'casting_feats.tex'),
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'sphere_focus_feats.tex'),
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'combat_feats.tex'),
    path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'skill_feats.tex'),
  ],
  generatedTsPath: path.join(TS_ROOT, 'src', 'generated', 'feats.generated.ts'),
  lockJsonPath: path.join(TS_ROOT, 'src', 'generated', 'feats.lock.json'),
};

export function readFeatsSource(paths: ExtractPaths): string {
  return paths.featsTexPaths
    .map((filePath) => normalizeLineEndings(fs.readFileSync(filePath, 'utf8')))
    .join('\n');
}

export function normalizeLineEndings(content: string): string {
  return content.replace(/\r\n/g, '\n');
}

export function computeNormalizedSha256(content: string): string {
  const normalized = normalizeLineEndings(content);
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * Strip LaTeX `% ...` comments while preserving escaped `\%` (and handling
 * even backslash runs like `\\%`, which represent a line break plus comment).
 * Comment-only lines are removed entirely rather than converted to blank lines.
 */
export function stripLatexComments(content: string): string {
  const normalized = normalizeLineEndings(content);
  const inputLines = normalized.split('\n');
  const outputLines: string[] = [];

  for (const line of inputLines) {
    let commentStart = -1;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '%') {
        let backslashes = 0;
        let j = i - 1;
        while (j >= 0 && line[j] === '\\') {
          backslashes++;
          j--;
        }
        if (backslashes % 2 === 0) {
          commentStart = i;
          break;
        }
      }
    }

    if (commentStart === -1) {
      outputLines.push(line);
      continue;
    }

    const beforeComment = line.slice(0, commentStart);
    if (beforeComment.trim() === '') {
      // Drop comment-only lines so they do not introduce artificial paragraph breaks.
      continue;
    }
    outputLines.push(beforeComment.trimEnd());
  }

  return outputLines.join('\n');
}

interface ParsedArg {
  value: string;
  endIndex: number;
}

function skipHorizontalSpaces(text: string, startIndex: number): number {
  let idx = startIndex;
  while (idx < text.length && (text[idx] === ' ' || text[idx] === '\t')) {
    idx++;
  }
  return idx;
}

function readBracedArg(text: string, startIndex: number, context: string): ParsedArg {
  const openIdx = skipHorizontalSpaces(text, startIndex);
  if (text[openIdx] !== '{') {
    throw new Error(`Expected '{' for ${context} in: ${text.trim()}`);
  }

  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      // Skip escaped character (e.g., \{, \}, \\)
      i++;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return {
          value: text.slice(openIdx + 1, i),
          endIndex: i + 1,
        };
      }
    }
  }

  throw new Error(`Unclosed '{' for ${context} in: ${text.trim()}`);
}

function readOptionalBracketArg(text: string, startIndex: number): ParsedArg | null {
  const openIdx = skipHorizontalSpaces(text, startIndex);
  if (text[openIdx] !== '[') {
    return null;
  }

  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      i++;
      continue;
    }
    if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) {
        return {
          value: text.slice(openIdx + 1, i),
          endIndex: i + 1,
        };
      }
    }
  }

  throw new Error(`Unclosed '[' in: ${text.trim()}`);
}

function dedentAndTrimLines(lines: string[]): string {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === '') {
    start++;
  }
  while (end > start && lines[end - 1].trim() === '') {
    end--;
  }
  const slice = lines.slice(start, end);
  if (slice.length === 0) {
    return '';
  }

  let minIndent = Infinity;
  for (const line of slice) {
    if (line.trim() === '') {
      continue;
    }
    const leading = line.match(/^[ \t]*/)?.[0].length ?? 0;
    if (leading < minIndent) {
      minIndent = leading;
    }
  }

  const dedent = Number.isFinite(minIndent) ? minIndent : 0;
  return slice.map((line) => (line.trim() === '' ? '' : line.slice(dedent).trimEnd())).join('\n');
}

function extractEnvTokens(line: string): { kind: 'begin' | 'end'; env: string }[] {
  const tokens: { kind: 'begin' | 'end'; env: string }[] = [];
  const regex = /\\(begin|end)\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    tokens.push({
      kind: match[1] as 'begin' | 'end',
      env: match[2],
    });
  }
  return tokens;
}

interface ActiveFeatureState {
  name: string;
  level: number | null;
  occurrenceIndex: number;
  isMagical: boolean;
  hasInlineFirstLine: boolean;
  bodyLines: string[];
  embeddedAbilities: EmbeddedAbilityRecord[];
}

interface ActiveEmbeddedState {
  env: EmbeddedAbilityEnv;
  name: string;
  actionTypeRaw: string;
  stackDepthAtStart: number;
  bodyLines: string[];
}

interface ActiveFeatState {
  name: string;
  isMagical: boolean;
  tag: string;
  envName: 'feat' | 'magicalfeat';
  prerequisitesLines: string[];
  inPrerequisites: boolean;
  specialLines: string[];
  inSpecial: boolean;
  features: FeatFeatureRecord[];
  featureOccurrences: Map<string, number>;
  currentFeature: ActiveFeatureState | null;
  currentEmbedded: ActiveEmbeddedState | null;
  nestedEnvs: string[];
}

function isEmbeddedAbilityEnv(env: string): env is EmbeddedAbilityEnv {
  return EMBEDDED_ABILITY_ENV_SET.has(env);
}

function finalizeEmbedded(feat: ActiveFeatState): void {
  if (!feat.currentEmbedded || !feat.currentFeature) {
    return;
  }
  feat.currentFeature.embeddedAbilities.push({
    env: feat.currentEmbedded.env,
    name: feat.currentEmbedded.name,
    actionTypeRaw: feat.currentEmbedded.actionTypeRaw,
    rawText: dedentAndTrimLines(feat.currentEmbedded.bodyLines),
  });
  feat.currentEmbedded = null;
}

function formatFeatureDescription(bodyLines: string[], hasInlineFirstLine: boolean): string {
  if (!hasInlineFirstLine || bodyLines.length <= 1) {
    return dedentAndTrimLines(bodyLines);
  }
  const firstLine = bodyLines[0].trimEnd();
  const rest = dedentAndTrimLines(bodyLines.slice(1));
  if (!rest) {
    return firstLine;
  }
  const hasBlankSeparator = bodyLines.length > 1 && bodyLines[1].trim() === '';
  return hasBlankSeparator ? `${firstLine}\n\n${rest}` : `${firstLine}\n${rest}`;
}

function finalizeFeature(feat: ActiveFeatState): void {
  if (!feat.currentFeature) {
    return;
  }
  if (feat.currentEmbedded) {
    throw new Error(
      `Unclosed embedded ability '\\begin{${feat.currentEmbedded.env}}' inside feature '${feat.currentFeature.name}' of feat '${feat.name}'.`,
    );
  }
  feat.features.push({
    name: feat.currentFeature.name,
    level: feat.currentFeature.level,
    occurrenceIndex: feat.currentFeature.occurrenceIndex,
    isMagical: feat.currentFeature.isMagical,
    descriptionRaw: formatFeatureDescription(
      feat.currentFeature.bodyLines,
      feat.currentFeature.hasInlineFirstLine,
    ),
    embeddedAbilities: feat.currentFeature.embeddedAbilities,
  });
  feat.currentFeature = null;
}

function finalizeFeat(feat: ActiveFeatState): FeatRecord {
  finalizeFeature(feat);
  if (feat.nestedEnvs.length > 0) {
    throw new Error(
      `Unclosed nested environment(s) [${feat.nestedEnvs.join(', ')}] in feat '${feat.name}'.`,
    );
  }
  const prerequisitesRaw = dedentAndTrimLines(feat.prerequisitesLines).trim();
  const specialRaw = dedentAndTrimLines(feat.specialLines).trim();
  const record: FeatRecord = {
    name: feat.name,
    isMagical: feat.isMagical,
    tag: feat.tag,
    prerequisitesRaw,
    features: feat.features,
  };
  if (specialRaw.length > 0) {
    record.specialRaw = specialRaw;
  }
  return record;
}

function parseFeatureHeader(
  trimmedLine: string,
  featName: string,
): { isMagical: boolean; level: number | null; name: string; remainder: string } | null {
  const match = /^\\(magical)?ff(?![A-Za-z])/.exec(trimmedLine);
  if (!match) {
    return null;
  }

  const isMagical = match[1] === 'magical';
  let cursor = match[0].length;
  let level: number | null = null;

  const optLevel = readOptionalBracketArg(trimmedLine, cursor);
  if (optLevel) {
    const levelText = optLevel.value.trim();
    if (!/^\d+$/.test(levelText)) {
      throw new Error(`Invalid feature level '[${levelText}]' in feat '${featName}'.`);
    }
    level = Number(levelText);
    cursor = optLevel.endIndex;
  }

  const nameArg = readBracedArg(trimmedLine, cursor, `\\${isMagical ? 'magical' : ''}ff name`);
  const remainder = trimmedLine.slice(nameArg.endIndex).trimStart();

  return {
    isMagical,
    level,
    name: nameArg.value.trim(),
    remainder,
  };
}

function parseEmbeddedAbilityHeader(
  trimmedLine: string,
  env: EmbeddedAbilityEnv,
): { name: string; actionTypeRaw: string } {
  const prefix = `\\begin{${env}}`;
  const cursor = trimmedLine.indexOf(prefix) + prefix.length;
  const nameArg = readBracedArg(trimmedLine, cursor, `\\begin{${env}} name`);
  const actionArg = readBracedArg(trimmedLine, nameArg.endIndex, `\\begin{${env}} action type`);
  return {
    name: nameArg.value.trim(),
    actionTypeRaw: actionArg.value.trim(),
  };
}

/**
 * Parse uncommented `\begin{feat}` and `\begin{magicalfeat}` blocks from
 * `comprehensive_codex/Feats.tex` content, skipping the leading `longtable`
 * index and any text outside feat environments.
 */
export function parseFeatsTex(content: string): FeatRecord[] {
  const stripped = stripLatexComments(content);
  const lines = stripped.split('\n');
  const feats: FeatRecord[] = [];

  let activeFeat: ActiveFeatState | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!activeFeat) {
      const featBeginMatch = /^\\begin\{(magical)?feat\}/.exec(trimmed);
      if (!featBeginMatch) {
        continue;
      }
      const isMagical = featBeginMatch[1] === 'magical';
      const envName: 'feat' | 'magicalfeat' = isMagical ? 'magicalfeat' : 'feat';
      const nameArg = readBracedArg(trimmed, featBeginMatch[0].length, `\\begin{${envName}} name`);
      const tagArg = readBracedArg(trimmed, nameArg.endIndex, `\\begin{${envName}} tag`);

      activeFeat = {
        name: nameArg.value.trim(),
        isMagical,
        tag: tagArg.value.trim(),
        envName,
        prerequisitesLines: [],
        inPrerequisites: false,
        specialLines: [],
        inSpecial: false,
        features: [],
        featureOccurrences: new Map(),
        currentFeature: null,
        currentEmbedded: null,
        nestedEnvs: [],
      };
      continue;
    }

    // Check closing of active feat environment only when no nested envs are open.
    if (activeFeat.nestedEnvs.length === 0 && trimmed === `\\end{${activeFeat.envName}}`) {
      feats.push(finalizeFeat(activeFeat));
      activeFeat = null;
      continue;
    }

    // Outside nested environments inside a feat, detect feat headers and feature declarations.
    if (activeFeat.nestedEnvs.length === 0) {
      if (trimmed === '') {
        activeFeat.inPrerequisites = false;
        activeFeat.inSpecial = false;
        if (activeFeat.currentFeature) {
          activeFeat.currentFeature.bodyLines.push('');
        }
        continue;
      }

      const featureHeader = parseFeatureHeader(trimmed, activeFeat.name);
      if (featureHeader) {
        activeFeat.inPrerequisites = false;
        activeFeat.inSpecial = false;
        finalizeFeature(activeFeat);

        const levelKey = String(featureHeader.level ?? 'none');
        const occurrenceIndex = activeFeat.featureOccurrences.get(levelKey) ?? 0;
        activeFeat.featureOccurrences.set(levelKey, occurrenceIndex + 1);

        activeFeat.currentFeature = {
          name: featureHeader.name,
          level: featureHeader.level,
          occurrenceIndex,
          isMagical: featureHeader.isMagical,
          hasInlineFirstLine: featureHeader.remainder.length > 0,
          bodyLines: featureHeader.remainder ? [featureHeader.remainder] : [],
          embeddedAbilities: [],
        };
        continue;
      }

      if (!activeFeat.currentFeature) {
        const preMatch = /^\\featpres?(?![A-Za-z])\s*(.*)$/.exec(trimmed);
        if (preMatch) {
          activeFeat.inPrerequisites = true;
          activeFeat.inSpecial = false;
          if (preMatch[1].trim()) {
            activeFeat.prerequisitesLines.push(preMatch[1].trim());
          }
          continue;
        }

        const specialMatch = /^\\parhead\{Special\}\s*(.*)$/.exec(trimmed);
        if (specialMatch) {
          activeFeat.inSpecial = true;
          activeFeat.inPrerequisites = false;
          if (specialMatch[1].trim()) {
            activeFeat.specialLines.push(specialMatch[1].trim());
          }
          continue;
        }

        if (activeFeat.inPrerequisites) {
          activeFeat.prerequisitesLines.push(trimmed);
          continue;
        }
        if (activeFeat.inSpecial) {
          activeFeat.specialLines.push(trimmed);
          continue;
        }

        throw new Error(
          `Unexpected text before first feature in feat '${activeFeat.name}': ${trimmed}`,
        );
      }
    }

    // Track nested environments and embedded ability blocks inside the current feature.
    const tokens = extractEnvTokens(rawLine);
    let handledAsEmbeddedBoundary = false;

    for (const token of tokens) {
      if (token.kind === 'begin') {
        const depthBefore = activeFeat.nestedEnvs.length;
        activeFeat.nestedEnvs.push(token.env);
        if (
          depthBefore === 0 &&
          activeFeat.currentFeature &&
          !activeFeat.currentEmbedded &&
          isEmbeddedAbilityEnv(token.env)
        ) {
          const header = parseEmbeddedAbilityHeader(trimmed, token.env);
          activeFeat.currentEmbedded = {
            env: token.env,
            name: header.name,
            actionTypeRaw: header.actionTypeRaw,
            stackDepthAtStart: depthBefore,
            bodyLines: [],
          };
          handledAsEmbeddedBoundary = true;
        }
      } else {
        const expected = activeFeat.nestedEnvs.pop();
        if (!expected) {
          throw new Error(
            `Unexpected '\\end{${token.env}}' in feat '${activeFeat.name}' with no matching '\\begin'.`,
          );
        }
        if (expected !== token.env) {
          throw new Error(
            `Mismatched environment in feat '${activeFeat.name}': expected '\\end{${expected}}' but found '\\end{${token.env}}'.`,
          );
        }
        if (
          activeFeat.currentEmbedded &&
          activeFeat.nestedEnvs.length === activeFeat.currentEmbedded.stackDepthAtStart &&
          token.env === activeFeat.currentEmbedded.env
        ) {
          finalizeEmbedded(activeFeat);
          handledAsEmbeddedBoundary = true;
        }
      }
    }

    if (activeFeat.currentFeature) {
      activeFeat.currentFeature.bodyLines.push(rawLine);
      if (activeFeat.currentEmbedded && !handledAsEmbeddedBoundary) {
        activeFeat.currentEmbedded.bodyLines.push(rawLine);
      }
    }
  }

  if (activeFeat) {
    throw new Error(
      `Unclosed feat environment '\\begin{${activeFeat.envName}}' for '${activeFeat.name}'.`,
    );
  }

  const sortKey = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return feats.sort((a, b) => {
    const ka = sortKey(a.name);
    const kb = sortKey(b.name);
    return ka < kb ? -1 : ka > kb ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });
}

function formatTsString(value: string): string {
  const useDouble = value.includes("'") && !value.includes('"');
  const quote = useDouble ? '"' : "'";
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(useDouble ? /"/g : /'/g, useDouble ? '\\"' : "\\'");
  return `${quote}${escaped}${quote}`;
}

function formatTsValue(value: unknown, indentLevel: number): string {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'string') {
    return formatTsString(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  const indent = '  '.repeat(indentLevel);
  const nextIndent = '  '.repeat(indentLevel + 1);

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '[]';
    }
    const items = value.map((item) => `${nextIndent}${formatTsValue(item, indentLevel + 1)},`);
    return `[\n${items.join('\n')}\n${indent}]`;
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => v !== undefined,
    );
    if (entries.length === 0) {
      return '{}';
    }
    const lines = entries.map(([key, v]) => {
      const formattedKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : formatTsString(key);
      const formattedValue = formatTsValue(v, indentLevel + 1);
      const singleLine = `${nextIndent}${formattedKey}: ${formattedValue},`;
      if (typeof v === 'string' && singleLine.length > 100) {
        return `${nextIndent}${formattedKey}:\n${'  '.repeat(indentLevel + 2)}${formattedValue},`;
      }
      return singleLine;
    });
    return `{\n${lines.join('\n')}\n${indent}}`;
  }

  throw new Error(`Unsupported value type in generated output: ${typeof value}`);
}

export function formatGeneratedFeatsTs(feats: FeatRecord[]): string {
  const header = `// AUTO-GENERATED by src/scripts/extract_feats.ts — DO NOT EDIT MANUALLY.
// Re-generate with: npm.cmd run extract:feats

export type EmbeddedAbilityEnv =
  | 'activeability'
  | 'magicalactiveability'
  | 'sustainability'
  | 'magicalsustainability'
  | 'triggeredability'
  | 'magicaltriggeredability'
  | 'magicalattuneability';

export interface EmbeddedAbilityRecord {
  env: EmbeddedAbilityEnv;
  name: string;
  actionTypeRaw: string;
  rawText: string;
}

export interface FeatFeatureRecord {
  name: string;
  level: number | null;
  occurrenceIndex: number;
  isMagical: boolean;
  descriptionRaw: string;
  embeddedAbilities: EmbeddedAbilityRecord[];
}

export interface FeatRecord {
  name: string;
  isMagical: boolean;
  tag: string;
  prerequisitesRaw: string;
  specialRaw?: string;
  features: FeatFeatureRecord[];
}

export const FEATS_DATA: readonly FeatRecord[] = ${formatTsValue(feats, 0)};
`;
  return header;
}

export function buildLockFile(sha256: string, feats: FeatRecord[]): FeatsLockFile {
  const featureCount = feats.reduce((sum, feat) => sum + feat.features.length, 0);
  return {
    sha256,
    extractorVersion: EXTRACTOR_VERSION,
    featCount: feats.length,
    featureCount,
  };
}

export function formatLockFileJson(lock: FeatsLockFile): string {
  return `${JSON.stringify(lock, null, 2)}\n`;
}

export function countEmbeddedAbilities(feats: FeatRecord[]): number {
  let count = 0;
  for (const feat of feats) {
    for (const feature of feat.features) {
      count += feature.embeddedAbilities.length;
    }
  }
  return count;
}

export function extractFeatsFromContent(content: string): {
  feats: FeatRecord[];
  lock: FeatsLockFile;
  generatedTs: string;
  lockJson: string;
  embeddedAbilityCount: number;
} {
  const sha256 = computeNormalizedSha256(content);
  const feats = parseFeatsTex(content);
  const lock = buildLockFile(sha256, feats);
  const generatedTs = formatGeneratedFeatsTs(feats);
  const lockJson = formatLockFileJson(lock);
  const embeddedAbilityCount = countEmbeddedAbilities(feats);
  return { feats, lock, generatedTs, lockJson, embeddedAbilityCount };
}

export interface CheckFeatsLockResult {
  ok: boolean;
  message: string;
  lock?: FeatsLockFile;
  embeddedAbilityCount?: number;
}

export function checkFeatsLock(paths: ExtractPaths = DEFAULT_PATHS): CheckFeatsLockResult {
  const missingPath = paths.featsTexPaths.find((filePath) => !fs.existsSync(filePath));
  if (missingPath) {
    return {
      ok: false,
      message: `Source file missing: ${missingPath}`,
    };
  }
  if (!fs.existsSync(paths.lockJsonPath)) {
    return {
      ok: false,
      message: `Missing lock file (${paths.lockJsonPath}). Run: npm.cmd run extract:feats`,
    };
  }
  if (!fs.existsSync(paths.generatedTsPath)) {
    return {
      ok: false,
      message: `Missing generated feats file (${paths.generatedTsPath}). Run: npm.cmd run extract:feats`,
    };
  }

  const rawTex = readFeatsSource(paths);
  const { lock, generatedTs, embeddedAbilityCount } = extractFeatsFromContent(rawTex);

  let existingLock: FeatsLockFile;
  try {
    existingLock = JSON.parse(fs.readFileSync(paths.lockJsonPath, 'utf8')) as FeatsLockFile;
  } catch (err) {
    return {
      ok: false,
      message: `Invalid JSON in ${paths.lockJsonPath}: ${String(err)}. Run: npm.cmd run extract:feats`,
    };
  }

  if (existingLock.sha256 !== lock.sha256) {
    return {
      ok: false,
      message: `Feats.tex checksum mismatch (lock ${existingLock.sha256.slice(0, 12)} != current ${lock.sha256.slice(0, 12)}). Run: npm.cmd run extract:feats`,
    };
  }
  if (existingLock.extractorVersion !== lock.extractorVersion) {
    return {
      ok: false,
      message: `Extractor version mismatch (lock ${existingLock.extractorVersion} != current ${lock.extractorVersion}). Run: npm.cmd run extract:feats`,
    };
  }
  if (
    existingLock.featCount !== lock.featCount ||
    existingLock.featureCount !== lock.featureCount
  ) {
    return {
      ok: false,
      message: `Lock count mismatch (lock ${existingLock.featCount}/${existingLock.featureCount} != current ${lock.featCount}/${lock.featureCount}). Run: npm.cmd run extract:feats`,
    };
  }

  const existingGenerated = normalizeLineEndings(fs.readFileSync(paths.generatedTsPath, 'utf8'));
  if (existingGenerated !== generatedTs) {
    return {
      ok: false,
      message: `Generated feats file is out of sync with Feats.tex. Run: npm.cmd run extract:feats`,
    };
  }

  return {
    ok: true,
    message: `feats-lock OK (${lock.featCount} feats, ${lock.featureCount} features, ${embeddedAbilityCount} embedded abilities, sha256=${lock.sha256.slice(0, 12)})`,
    lock,
    embeddedAbilityCount,
  };
}

export function writeExtractedFeats(paths: ExtractPaths = DEFAULT_PATHS): {
  lock: FeatsLockFile;
  embeddedAbilityCount: number;
} {
  const rawTex = readFeatsSource(paths);
  const { lock, generatedTs, lockJson, embeddedAbilityCount } = extractFeatsFromContent(rawTex);

  fs.mkdirSync(path.dirname(paths.generatedTsPath), { recursive: true });
  fs.mkdirSync(path.dirname(paths.lockJsonPath), { recursive: true });
  fs.writeFileSync(paths.generatedTsPath, generatedTs, 'utf8');
  fs.writeFileSync(paths.lockJsonPath, lockJson, 'utf8');

  return { lock, embeddedAbilityCount };
}

function main(): void {
  const args = process.argv.slice(2);
  const checkMode = args.includes('--check');

  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: tsx src/scripts/extract_feats.ts [--check]');
    process.exit(0);
  }

  const unknown = args.filter((arg) => arg !== '--check');
  if (unknown.length > 0) {
    console.error(`Unknown option(s): ${unknown.join(', ')}`);
    process.exit(1);
  }

  if (checkMode) {
    const result = checkFeatsLock(DEFAULT_PATHS);
    if (!result.ok) {
      console.error(`FAIL: ${result.message}`);
      process.exit(1);
    }
    console.log(`PASS: ${result.message}`);
    return;
  }

  const { lock, embeddedAbilityCount } = writeExtractedFeats(DEFAULT_PATHS);
  console.log(
    `Extracted ${lock.featCount} feats, ${lock.featureCount} features, ${embeddedAbilityCount} embedded abilities (sha256=${lock.sha256.slice(0, 12)})`,
  );
}

if (require.main === module) {
  main();
}
