import fs from 'fs';
import path from 'path';
import { computeNormalizedSha256, normalizeLineEndings, stripLatexComments } from './extract_feats';

export const WEAPONS_EXTRACTOR_VERSION = 1;

export interface GeneratedDiceSpec {
  readonly count: number;
  readonly size: number;
}

export type SimpleWeaponTag =
  | 'Ammunition'
  | 'Bow'
  | 'Clinch'
  | 'Compact'
  | 'Heavy'
  | 'Impact'
  | 'Keen'
  | 'Light'
  | 'Long'
  | 'Maneuverable'
  | 'Mounted'
  | 'Parrying'
  | 'Resonating'
  | 'Subdual'
  | 'Versatile Grip'
  | 'Versatile Stance';

export type GeneratedWeaponTag =
  | SimpleWeaponTag
  | { readonly kind: 'Projectile'; readonly close: number; readonly long: number }
  | { readonly kind: 'Sweeping'; readonly count: number }
  | { readonly kind: 'Thrown'; readonly close: number; readonly long: number };

export interface GeneratedWeaponRecord {
  readonly id: string;
  readonly name: string;
  readonly enumKey: string;
  readonly isExotic: boolean;
  readonly isNatural: boolean;
  readonly groups: readonly string[];
  readonly accuracy: number;
  readonly damageDice: GeneratedDiceSpec | null;
  readonly altDamageDice?: GeneratedDiceSpec;
  readonly altProjectileRange?: { readonly close: number; readonly long: number };
  readonly itemRank: number | null;
  readonly costGp: number | null;
  readonly bundleQuantity?: number;
  readonly tags: readonly GeneratedWeaponTag[];
  readonly elementTags?: readonly string[];
  readonly hasSpecialRules?: boolean;
}

export interface WeaponsLockFile {
  sha256: string;
  extractorVersion: number;
  weaponCount: number;
  naturalWeaponCount: number;
  exoticWeaponCount: number;
}

export interface ExtractWeaponsPaths {
  weaponsTexPath: string;
  generatedTsPath: string;
  lockJsonPath: string;
}

export interface CheckWeaponsLockResult {
  ok: boolean;
  message: string;
  lock?: WeaponsLockFile;
}

const TS_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(TS_ROOT, '..');

export const DEFAULT_WEAPONS_PATHS: ExtractWeaponsPaths = {
  weaponsTexPath: path.join(REPO_ROOT, 'comprehensive_codex', 'equipment', 'weapons.tex'),
  generatedTsPath: path.join(TS_ROOT, 'src', 'generated', 'weapons.generated.ts'),
  lockJsonPath: path.join(TS_ROOT, 'src', 'generated', 'weapons.lock.json'),
};

const SIMPLE_WEAPON_TAGS = new Set<string>([
  'Ammunition',
  'Bow',
  'Clinch',
  'Compact',
  'Heavy',
  'Impact',
  'Keen',
  'Light',
  'Long',
  'Maneuverable',
  'Mounted',
  'Parrying',
  'Resonating',
  'Subdual',
  'Versatile Grip',
  'Versatile Stance',
]);

export function toWeaponEnumKey(baseName: string): string {
  const withoutApostrophes = baseName.replace(/'/g, '');
  const parts = withoutApostrophes
    .split(/[\s/-]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join('');
}

function parseNameCell(rawCell: string): {
  name: string;
  id: string;
  enumKey: string;
  bundleQuantity?: number;
  hasSpecialRules?: boolean;
} {
  let text = rawCell.trim();
  const hasFn = /\\fn\{\d+\}/.test(text);
  text = text.replace(/\\fn\{\d+\}/g, '').trim();

  let bundleQuantity: number | undefined;
  const qtyMatch = /^(.*?)\s+\((\d+)\)$/.exec(text);
  if (qtyMatch) {
    text = qtyMatch[1].trim();
    bundleQuantity = Number.parseInt(qtyMatch[2], 10);
  }

  if (!text) {
    throw new Error(`Empty weapon name after stripping markup from "${rawCell}".`);
  }

  return {
    name: text,
    id: text.toLowerCase(),
    enumKey: toWeaponEnumKey(text),
    ...(bundleQuantity !== undefined ? { bundleQuantity } : {}),
    ...(hasFn ? { hasSpecialRules: true } : {}),
  };
}

function parseAccuracy(rawCell: string, weaponName: string): number {
  const text = rawCell.trim();
  if (text === '\\tdash' || text === '\\plus0') {
    return 0;
  }
  const match = /^\\(plus|minus)(\d+)$/.exec(text);
  if (!match) {
    throw new Error(`Could not parse accuracy "${rawCell}" for weapon "${weaponName}".`);
  }
  const value = Number.parseInt(match[2], 10);
  return match[1] === 'minus' ? -value : value;
}

function parseDamage(
  rawCell: string,
  weaponName: string,
): { damageDice: GeneratedDiceSpec | null; altDamageDice?: GeneratedDiceSpec } {
  const text = rawCell.trim();
  if (text === '\\tdash') {
    return { damageDice: null };
  }
  const dualMatch = /^(\d+)d(\d+)\/(\d+)d(\d+)$/i.exec(text);
  if (dualMatch) {
    return {
      damageDice: {
        count: Number.parseInt(dualMatch[1], 10),
        size: Number.parseInt(dualMatch[2], 10),
      },
      altDamageDice: {
        count: Number.parseInt(dualMatch[3], 10),
        size: Number.parseInt(dualMatch[4], 10),
      },
    };
  }
  const singleMatch = /^(\d+)d(\d+)$/i.exec(text);
  if (!singleMatch) {
    throw new Error(`Could not parse damage "${rawCell}" for weapon "${weaponName}".`);
  }
  return {
    damageDice: {
      count: Number.parseInt(singleMatch[1], 10),
      size: Number.parseInt(singleMatch[2], 10),
    },
  };
}

function parseItemRankAndCost(
  rawCell: string,
  weaponName: string,
): { itemRank: number | null; costGp: number | null } {
  const text = rawCell.trim();
  if (text === '\\tdash') {
    return { itemRank: null, costGp: null };
  }
  const match = /^(\d+)\s*\(([\d,]+)\s*gp\)$/i.exec(text);
  if (!match) {
    throw new Error(`Could not parse item rank/cost "${rawCell}" for weapon "${weaponName}".`);
  }
  return {
    itemRank: Number.parseInt(match[1], 10),
    costGp: Number.parseInt(match[2].replace(/,/g, ''), 10),
  };
}

function parseTagsCell(
  rawCell: string,
  weaponName: string,
): {
  tags: GeneratedWeaponTag[];
  elementTags?: string[];
  altProjectileRange?: { readonly close: number; readonly long: number };
} {
  const text = rawCell.trim();
  if (!text || text === '\\tdash') {
    return { tags: [] };
  }

  const tags: GeneratedWeaponTag[] = [];
  const elementTags: string[] = [];
  let altProjectileRange: { readonly close: number; readonly long: number } | undefined;

  const tokens = text
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  for (const token of tokens) {
    const elemMatch = /^\\at([A-Za-z]+)$/.exec(token);
    if (elemMatch) {
      elementTags.push(elemMatch[1]);
      continue;
    }

    const tagMatch = /^\\weapontag\{([^{}]+)\}(?:\s*\(([^)]+)\))?$/.exec(token);
    if (!tagMatch) {
      throw new Error(`Unrecognized weapon tag token "${token}" for weapon "${weaponName}".`);
    }

    const tagName = tagMatch[1].trim();
    const param = tagMatch[2]?.trim();

    if (tagName === 'Sweeping') {
      const countMatch = /^(\d+)$/.exec(param ?? '');
      if (!countMatch) {
        throw new Error(`Invalid Sweeping parameter "${param ?? ''}" for weapon "${weaponName}".`);
      }
      tags.push({ kind: 'Sweeping', count: Number.parseInt(countMatch[1], 10) });
      continue;
    }

    if (tagName === 'Thrown') {
      const rangeMatch = /^(\d+)\/(\d+)$/.exec(param ?? '');
      if (!rangeMatch) {
        throw new Error(`Invalid Thrown range "${param ?? ''}" for weapon "${weaponName}".`);
      }
      tags.push({
        kind: 'Thrown',
        close: Number.parseInt(rangeMatch[1], 10),
        long: Number.parseInt(rangeMatch[2], 10),
      });
      continue;
    }

    if (tagName === 'Projectile') {
      const rangeMatch = /^(\d+)\/(\d+)(?:\s+or\s+(\d+)\/(\d+))?$/.exec(param ?? '');
      if (!rangeMatch) {
        throw new Error(`Invalid Projectile range "${param ?? ''}" for weapon "${weaponName}".`);
      }
      tags.push({
        kind: 'Projectile',
        close: Number.parseInt(rangeMatch[1], 10),
        long: Number.parseInt(rangeMatch[2], 10),
      });
      if (rangeMatch[3] !== undefined && rangeMatch[4] !== undefined) {
        altProjectileRange = {
          close: Number.parseInt(rangeMatch[3], 10),
          long: Number.parseInt(rangeMatch[4], 10),
        };
      }
      continue;
    }

    if (param !== undefined) {
      throw new Error(
        `Unexpected parameter "(${param})" on weapon tag "${tagName}" for weapon "${weaponName}".`,
      );
    }

    if (!SIMPLE_WEAPON_TAGS.has(tagName)) {
      throw new Error(`Unknown weapon tag "${tagName}" for weapon "${weaponName}".`);
    }

    tags.push(tagName as SimpleWeaponTag);
  }

  return {
    tags,
    ...(elementTags.length > 0 ? { elementTags } : {}),
    ...(altProjectileRange ? { altProjectileRange } : {}),
  };
}

function canonicalizeTag(tag: GeneratedWeaponTag): string {
  if (typeof tag === 'string') {
    return tag;
  }
  if (tag.kind === 'Sweeping') {
    return `Sweeping:${tag.count}`;
  }
  return `${tag.kind}:${tag.close}/${tag.long}`;
}

function canonicalizeTags(tags: readonly GeneratedWeaponTag[]): string {
  return JSON.stringify(tags.map(canonicalizeTag).sort());
}

function canonicalizeStringList(values: readonly string[] | undefined): string {
  return JSON.stringify([...(values ?? [])].sort());
}

function stableJson(value: unknown): string {
  return JSON.stringify(value ?? null);
}

/**
 * Merge a duplicate weapon row into an existing record with the same `id`,
 * asserting deep equality on all non-group mechanical fields.
 */
export function mergeWeaponRecord(
  existing: GeneratedWeaponRecord,
  incoming: GeneratedWeaponRecord,
): GeneratedWeaponRecord {
  const diffs: string[] = [];

  if (existing.accuracy !== incoming.accuracy) {
    diffs.push(`accuracy: ${existing.accuracy} vs ${incoming.accuracy}`);
  }
  if (stableJson(existing.damageDice) !== stableJson(incoming.damageDice)) {
    diffs.push(
      `damageDice: ${stableJson(existing.damageDice)} vs ${stableJson(incoming.damageDice)}`,
    );
  }
  if (stableJson(existing.altDamageDice) !== stableJson(incoming.altDamageDice)) {
    diffs.push(
      `altDamageDice: ${stableJson(existing.altDamageDice)} vs ${stableJson(incoming.altDamageDice)}`,
    );
  }
  if (stableJson(existing.altProjectileRange) !== stableJson(incoming.altProjectileRange)) {
    diffs.push(
      `altProjectileRange: ${stableJson(existing.altProjectileRange)} vs ${stableJson(incoming.altProjectileRange)}`,
    );
  }
  if (existing.itemRank !== incoming.itemRank) {
    diffs.push(`itemRank: ${String(existing.itemRank)} vs ${String(incoming.itemRank)}`);
  }
  if (existing.costGp !== incoming.costGp) {
    diffs.push(`costGp: ${String(existing.costGp)} vs ${String(incoming.costGp)}`);
  }
  if (existing.bundleQuantity !== incoming.bundleQuantity) {
    diffs.push(
      `bundleQuantity: ${String(existing.bundleQuantity)} vs ${String(incoming.bundleQuantity)}`,
    );
  }
  if (canonicalizeTags(existing.tags) !== canonicalizeTags(incoming.tags)) {
    diffs.push(`tags: ${canonicalizeTags(existing.tags)} vs ${canonicalizeTags(incoming.tags)}`);
  }
  if (
    canonicalizeStringList(existing.elementTags) !== canonicalizeStringList(incoming.elementTags)
  ) {
    diffs.push(
      `elementTags: ${canonicalizeStringList(existing.elementTags)} vs ${canonicalizeStringList(incoming.elementTags)}`,
    );
  }
  if (existing.isExotic !== incoming.isExotic) {
    diffs.push(`isExotic: ${existing.isExotic} vs ${incoming.isExotic}`);
  }
  if (existing.isNatural !== incoming.isNatural) {
    diffs.push(`isNatural: ${existing.isNatural} vs ${incoming.isNatural}`);
  }

  if (diffs.length > 0) {
    throw new Error(`Conflicting duplicate weapon rows for "${existing.id}": ${diffs.join('; ')}`);
  }

  const mergedGroups = [...existing.groups];
  for (const group of incoming.groups) {
    if (!mergedGroups.includes(group)) {
      mergedGroups.push(group);
    }
  }

  const hasSpecialRules = existing.hasSpecialRules || incoming.hasSpecialRules ? true : undefined;

  return {
    ...existing,
    groups: mergedGroups,
    ...(hasSpecialRules ? { hasSpecialRules } : {}),
  };
}

function extractTableBody(stripped: string, caption: string, endEnv: string): string {
  const captionMarker = `\\lcaption{${caption}}`;
  const captionIdx = stripped.indexOf(captionMarker);
  if (captionIdx < 0) {
    throw new Error(`Could not locate table ${captionMarker} in weapons.tex.`);
  }
  const endIdx = stripped.indexOf(endEnv, captionIdx);
  if (endIdx < 0) {
    throw new Error(`Could not locate ${endEnv} after ${captionMarker} in weapons.tex.`);
  }
  const table = stripped.slice(captionIdx, endIdx);
  const headerIdx = table.indexOf('\\tableheaderrule');
  if (headerIdx < 0) {
    throw new Error(`Could not locate \\tableheaderrule in table "${caption}".`);
  }
  return table.slice(headerIdx + '\\tableheaderrule'.length);
}

function parseGroupedWeaponTable(
  rowsText: string,
  isExotic: boolean,
  target: Map<string, GeneratedWeaponRecord>,
): void {
  let currentGroup: string | null = null;

  for (const rawLine of rowsText.split('\n')) {
    const line = rawLine.trim();
    if (!line || !line.includes('&')) {
      continue;
    }
    const cleaned = line.replace(/\\\\\s*$/, '').trim();
    const cols = cleaned.split('&').map((c) => c.trim());
    if (cols.length < 5) {
      continue;
    }

    const nameCol = cols[0];
    if (!nameCol.startsWith('\\tind ')) {
      currentGroup = nameCol;
      continue;
    }

    if (!currentGroup) {
      throw new Error(`Weapon row "${nameCol}" appeared before any weapon group header.`);
    }

    const rawName = nameCol.slice('\\tind '.length).trim();
    const parsedName = parseNameCell(rawName);
    const accuracy = parseAccuracy(cols[1], parsedName.name);
    const { damageDice, altDamageDice } = parseDamage(cols[2], parsedName.name);
    const { itemRank, costGp } = parseItemRankAndCost(cols[3], parsedName.name);
    const { tags, elementTags, altProjectileRange } = parseTagsCell(cols[4], parsedName.name);

    const record: GeneratedWeaponRecord = {
      id: parsedName.id,
      name: parsedName.name,
      enumKey: parsedName.enumKey,
      isExotic,
      isNatural: false,
      groups: [currentGroup],
      accuracy,
      damageDice,
      ...(altDamageDice ? { altDamageDice } : {}),
      ...(altProjectileRange ? { altProjectileRange } : {}),
      itemRank,
      costGp,
      ...(parsedName.bundleQuantity !== undefined
        ? { bundleQuantity: parsedName.bundleQuantity }
        : {}),
      tags,
      ...(elementTags ? { elementTags } : {}),
      ...(parsedName.hasSpecialRules ? { hasSpecialRules: true } : {}),
    };

    const existing = target.get(record.id);
    if (existing) {
      target.set(record.id, mergeWeaponRecord(existing, record));
    } else {
      target.set(record.id, record);
    }
  }
}

function parseNaturalWeaponTable(
  rowsText: string,
  target: Map<string, GeneratedWeaponRecord>,
): void {
  for (const rawLine of rowsText.split('\n')) {
    const line = rawLine.trim();
    if (!line || !line.includes('&')) {
      continue;
    }
    const cleaned = line.replace(/\\\\\s*$/, '').trim();
    const cols = cleaned.split('&').map((c) => c.trim());
    if (cols.length < 4) {
      continue;
    }

    const parsedName = parseNameCell(cols[0]);
    const accuracy = parseAccuracy(cols[1], parsedName.name);
    const { damageDice, altDamageDice } = parseDamage(cols[2], parsedName.name);
    const { tags, elementTags, altProjectileRange } = parseTagsCell(cols[3], parsedName.name);

    const record: GeneratedWeaponRecord = {
      id: parsedName.id,
      name: parsedName.name,
      enumKey: parsedName.enumKey,
      isExotic: false,
      isNatural: true,
      groups: [],
      accuracy,
      damageDice,
      ...(altDamageDice ? { altDamageDice } : {}),
      ...(altProjectileRange ? { altProjectileRange } : {}),
      itemRank: null,
      costGp: null,
      ...(parsedName.bundleQuantity !== undefined
        ? { bundleQuantity: parsedName.bundleQuantity }
        : {}),
      tags,
      ...(elementTags ? { elementTags } : {}),
      ...(parsedName.hasSpecialRules ? { hasSpecialRules: true } : {}),
    };

    const existing = target.get(record.id);
    if (existing) {
      target.set(record.id, mergeWeaponRecord(existing, record));
    } else {
      target.set(record.id, record);
    }
  }
}

/**
 * Parse all 3 weapon tables (`Weapons`, `Exotic Weapons`, `Natural Weapons`)
 * from `comprehensive_codex/equipment/weapons.tex`.
 */
export function parseWeaponsTex(weaponsContent: string): GeneratedWeaponRecord[] {
  const stripped = stripLatexComments(weaponsContent);
  const byId = new Map<string, GeneratedWeaponRecord>();

  const standardBody = extractTableBody(stripped, 'Weapons', '\\end{longtable}');
  parseGroupedWeaponTable(standardBody, false, byId);

  const exoticBody = extractTableBody(stripped, 'Exotic Weapons', '\\end{longtable}');
  parseGroupedWeaponTable(exoticBody, true, byId);

  const naturalBody = extractTableBody(stripped, 'Natural Weapons', '\\end{dtabularx}');
  parseNaturalWeaponTable(naturalBody, byId);

  return [...byId.values()];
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
    if (value.every((item) => typeof item === 'string')) {
      const inline = `[${value.map((item) => formatTsString(item)).join(', ')}]`;
      if (inline.length <= 80) {
        return inline;
      }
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
      return `${nextIndent}${formattedKey}: ${formattedValue},`;
    });
    return `{\n${lines.join('\n')}\n${indent}}`;
  }

  throw new Error(`Unsupported value type in generated output: ${typeof value}`);
}

export function formatGeneratedWeaponsTs(weapons: readonly GeneratedWeaponRecord[]): string {
  return `// AUTO-GENERATED by src/scripts/extract_weapons.ts — DO NOT EDIT MANUALLY.
// Re-generate with: npm.cmd run extract:weapons

export interface GeneratedDiceSpec {
  readonly count: number;
  readonly size: number;
}

export type GeneratedWeaponTag =
  | 'Ammunition'
  | 'Bow'
  | 'Clinch'
  | 'Compact'
  | 'Heavy'
  | 'Impact'
  | 'Keen'
  | 'Light'
  | 'Long'
  | 'Maneuverable'
  | 'Mounted'
  | 'Parrying'
  | { readonly kind: 'Projectile'; readonly close: number; readonly long: number }
  | 'Resonating'
  | { readonly kind: 'Sweeping'; readonly count: number }
  | 'Subdual'
  | { readonly kind: 'Thrown'; readonly close: number; readonly long: number }
  | 'Versatile Grip'
  | 'Versatile Stance';

export interface GeneratedWeaponRecord {
  readonly id: string;
  readonly name: string;
  readonly enumKey: string;
  readonly isExotic: boolean;
  readonly isNatural: boolean;
  readonly groups: readonly string[];
  readonly accuracy: number;
  readonly damageDice: GeneratedDiceSpec | null;
  readonly altDamageDice?: GeneratedDiceSpec;
  readonly altProjectileRange?: { readonly close: number; readonly long: number };
  readonly itemRank: number | null;
  readonly costGp: number | null;
  readonly bundleQuantity?: number;
  readonly tags: readonly GeneratedWeaponTag[];
  readonly elementTags?: readonly string[];
  readonly hasSpecialRules?: boolean;
}

export const WEAPONS_DATA: readonly GeneratedWeaponRecord[] = ${formatTsValue(weapons, 0)};
`;
}

export function buildWeaponsLockFile(
  sha256: string,
  weapons: readonly GeneratedWeaponRecord[],
): WeaponsLockFile {
  const naturalWeaponCount = weapons.filter((w) => w.isNatural).length;
  const exoticWeaponCount = weapons.filter((w) => w.isExotic).length;
  return {
    sha256,
    extractorVersion: WEAPONS_EXTRACTOR_VERSION,
    weaponCount: weapons.length,
    naturalWeaponCount,
    exoticWeaponCount,
  };
}

export function formatWeaponsLockJson(lock: WeaponsLockFile): string {
  return `${JSON.stringify(lock, null, 2)}\n`;
}

export function extractWeaponsFromContent(weaponsContent: string): {
  weapons: GeneratedWeaponRecord[];
  lock: WeaponsLockFile;
  generatedTs: string;
  lockJson: string;
} {
  const sha256 = computeNormalizedSha256(weaponsContent);
  const weapons = parseWeaponsTex(weaponsContent);
  const lock = buildWeaponsLockFile(sha256, weapons);
  const generatedTs = formatGeneratedWeaponsTs(weapons);
  const lockJson = formatWeaponsLockJson(lock);
  return { weapons, lock, generatedTs, lockJson };
}

export function checkWeaponsLock(
  paths: ExtractWeaponsPaths = DEFAULT_WEAPONS_PATHS,
): CheckWeaponsLockResult {
  if (!fs.existsSync(paths.weaponsTexPath)) {
    return {
      ok: false,
      message: `Source file missing: ${paths.weaponsTexPath}`,
    };
  }
  if (!fs.existsSync(paths.lockJsonPath)) {
    return {
      ok: false,
      message: `Missing lock file (${paths.lockJsonPath}). Run: npm.cmd run extract:weapons`,
    };
  }
  if (!fs.existsSync(paths.generatedTsPath)) {
    return {
      ok: false,
      message: `Missing generated weapons file (${paths.generatedTsPath}). Run: npm.cmd run extract:weapons`,
    };
  }

  const weaponsRaw = fs.readFileSync(paths.weaponsTexPath, 'utf8');
  const { lock, generatedTs } = extractWeaponsFromContent(weaponsRaw);

  let existingLock: WeaponsLockFile;
  try {
    existingLock = JSON.parse(fs.readFileSync(paths.lockJsonPath, 'utf8')) as WeaponsLockFile;
  } catch (err) {
    return {
      ok: false,
      message: `Invalid JSON in ${paths.lockJsonPath}: ${String(err)}. Run: npm.cmd run extract:weapons`,
    };
  }

  if (existingLock.sha256 !== lock.sha256) {
    return {
      ok: false,
      message: `Weapons source checksum mismatch (lock ${existingLock.sha256.slice(0, 12)} != current ${lock.sha256.slice(0, 12)}). Run: npm.cmd run extract:weapons`,
    };
  }
  if (existingLock.extractorVersion !== lock.extractorVersion) {
    return {
      ok: false,
      message: `Extractor version mismatch (lock ${existingLock.extractorVersion} != current ${lock.extractorVersion}). Run: npm.cmd run extract:weapons`,
    };
  }
  if (
    existingLock.weaponCount !== lock.weaponCount ||
    existingLock.naturalWeaponCount !== lock.naturalWeaponCount ||
    existingLock.exoticWeaponCount !== lock.exoticWeaponCount
  ) {
    return {
      ok: false,
      message: `Lock count mismatch (lock ${existingLock.weaponCount}/${existingLock.naturalWeaponCount}/${existingLock.exoticWeaponCount} != current ${lock.weaponCount}/${lock.naturalWeaponCount}/${lock.exoticWeaponCount}). Run: npm.cmd run extract:weapons`,
    };
  }

  const existingGenerated = normalizeLineEndings(fs.readFileSync(paths.generatedTsPath, 'utf8'));
  if (existingGenerated !== generatedTs) {
    return {
      ok: false,
      message:
        'Generated weapons file is out of sync with source .tex file. Run: npm.cmd run extract:weapons',
    };
  }

  return {
    ok: true,
    message: `weapons-lock OK (${lock.weaponCount} weapons, ${lock.naturalWeaponCount} natural, ${lock.exoticWeaponCount} exotic, sha256=${lock.sha256.slice(0, 12)})`,
    lock,
  };
}

export function writeExtractedWeapons(paths: ExtractWeaponsPaths = DEFAULT_WEAPONS_PATHS): {
  lock: WeaponsLockFile;
} {
  const weaponsRaw = fs.readFileSync(paths.weaponsTexPath, 'utf8');
  const { lock, generatedTs, lockJson } = extractWeaponsFromContent(weaponsRaw);

  fs.mkdirSync(path.dirname(paths.generatedTsPath), { recursive: true });
  fs.mkdirSync(path.dirname(paths.lockJsonPath), { recursive: true });
  fs.writeFileSync(paths.generatedTsPath, generatedTs, 'utf8');
  fs.writeFileSync(paths.lockJsonPath, lockJson, 'utf8');

  return { lock };
}

function main(): void {
  const args = process.argv.slice(2);
  const checkMode = args.includes('--check');

  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: tsx src/scripts/extract_weapons.ts [--check]');
    process.exit(0);
  }

  const unknown = args.filter((arg) => arg !== '--check');
  if (unknown.length > 0) {
    console.error(`Unknown option(s): ${unknown.join(', ')}`);
    process.exit(1);
  }

  if (checkMode) {
    const result = checkWeaponsLock(DEFAULT_WEAPONS_PATHS);
    if (!result.ok) {
      console.error(`FAIL: ${result.message}`);
      process.exit(1);
    }
    console.log(`PASS: ${result.message}`);
    return;
  }

  const { lock } = writeExtractedWeapons(DEFAULT_WEAPONS_PATHS);
  console.log(
    `Extracted ${lock.weaponCount} weapons (${lock.naturalWeaponCount} natural, ${lock.exoticWeaponCount} exotic, sha256=${lock.sha256.slice(0, 12)})`,
  );
}

if (require.main === module) {
  main();
}
