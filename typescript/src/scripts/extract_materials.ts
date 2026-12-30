import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { computeNormalizedSha256, normalizeLineEndings, stripLatexComments } from './extract_feats';

export const MATERIALS_EXTRACTOR_VERSION = 1;

export type MaterialInheritanceKey = 'voidstone' | 'silver' | 'mithral';

export type MaterialExtraDamage =
  | { readonly kind: 'flat'; readonly value: number }
  | { readonly kind: 'dice'; readonly pool: string };

export interface MaterialRecord {
  readonly id: string;
  readonly name: string;
  readonly rawTitle: string;
  readonly itemRank: number;
  readonly costGp: number;
  readonly summary: string;
  readonly descriptionRaw: string;
  readonly inheritsFrom?: MaterialInheritanceKey;
  readonly extraDamage?: MaterialExtraDamage;
  readonly accuracyBonus?: number;
  readonly critAccuracyBonus?: number;
  readonly addElementTag?: string;
  readonly weightClass?: 'normal' | 'not_lightweight' | 'heavyweight';
  readonly minStrNormal?: number;
  readonly minStrHeavy?: number;
  readonly doubleObjectDamage?: boolean;
  readonly vulnerabilityMaterial?: 'cold iron' | 'silver';
  readonly requiresDragonType?: boolean;
  readonly embeddedBreathRaw?: string;
  readonly tableProseMismatchNote?: string;
}

export interface DragonTypeRecord {
  readonly dragon: string;
  readonly tag: string;
  readonly source: 'Mundane' | 'Magical';
  readonly breathShape: 'line' | 'cone';
  readonly breathAreaSize: 'small' | 'med';
  readonly breathLineWidthFt?: number;
  readonly defense: 'Armor' | 'Brawn' | 'Fortitude' | 'Mental';
}

export interface MaterialsLockFile {
  sha256: string;
  equipmentSha256: string;
  featsSha256: string;
  extractorVersion: number;
  materialCount: number;
  dragonTypeCount: number;
}

export interface ExtractMaterialsPaths {
  equipmentTexPath: string;
  featsTexPath: string;
  generatedTsPath: string;
  lockJsonPath: string;
}

const TS_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(TS_ROOT, '..');

export const DEFAULT_MATERIALS_PATHS: ExtractMaterialsPaths = {
  equipmentTexPath: path.join(
    REPO_ROOT,
    'comprehensive_codex',
    'equipment',
    'weapon_special_materials.tex',
  ),
  featsTexPath: path.join(REPO_ROOT, 'comprehensive_codex', 'feats', 'general_feats.tex'),
  generatedTsPath: path.join(TS_ROOT, 'src', 'generated', 'materials.generated.ts'),
  lockJsonPath: path.join(TS_ROOT, 'src', 'generated', 'materials.lock.json'),
};

interface TableRowEntry {
  readonly rawName: string;
  readonly canonicalId: string;
  readonly summary: string;
  readonly itemRank: number;
  readonly costGp: number;
}

/**
 * Normalize comma-inverted material titles:
 * e.g. `Diamondsteel, Pure` -> `Pure Diamondsteel`,
 *      `Adamantine, pure` -> `Pure Adamantine`,
 *      `Dragonfang, Ancient` -> `Ancient Dragonfang`.
 */
export function normalizeMaterialTitle(rawTitle: string): string {
  const trimmed = rawTitle.trim();
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx === -1) {
    return trimmed;
  }
  const base = trimmed.slice(0, commaIdx).trim();
  const qualifier = trimmed.slice(commaIdx + 1).trim();
  if (!base || !qualifier) {
    return trimmed;
  }
  const capQualifier = qualifier.charAt(0).toUpperCase() + qualifier.slice(1);
  return `${capQualifier} ${base}`;
}

function formatDescriptionBlock(raw: string): string {
  const lines = normalizeLineEndings(raw).split('\n');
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
  const firstLine = slice[0].trim();
  if (slice.length === 1) {
    return firstLine;
  }
  const rest = dedentAndTrimBlock(slice.slice(1).join('\n'));
  if (!rest) {
    return firstLine;
  }
  const hasBlankSeparator = slice[1].trim() === '';
  return hasBlankSeparator ? `${firstLine}\n\n${rest}` : `${firstLine}\n${rest}`;
}

function dedentAndTrimBlock(raw: string): string {
  const lines = normalizeLineEndings(raw).split('\n');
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

function parseItemRankAndCost(
  cell: string,
  materialName: string,
): { itemRank: number; costGp: number } {
  const match = /^(\d+)\s*\(([\d,]+)\s*gp\)$/i.exec(cell.trim());
  if (!match) {
    throw new Error(`Could not parse item rank/cost "${cell}" for material "${materialName}".`);
  }
  const itemRank = Number.parseInt(match[1], 10);
  const costGp = Number.parseInt(match[2].replace(/,/g, ''), 10);
  return { itemRank, costGp };
}

function parseMaterialTable(section: string): Map<string, TableRowEntry> {
  const tableStart = section.indexOf('\\begin{dtabularx}');
  const tableEnd = section.indexOf('\\end{dtabularx}', tableStart);
  if (tableStart < 0 || tableEnd < 0) {
    throw new Error('Could not locate Weapon Special Materials table in Equipment.tex.');
  }
  const table = section.slice(tableStart, tableEnd);
  const headerRuleIdx = table.indexOf('\\tableheaderrule');
  if (headerRuleIdx < 0) {
    throw new Error('Could not locate \\tableheaderrule in Weapon Special Materials table.');
  }
  const rowsText = table.slice(headerRuleIdx + '\\tableheaderrule'.length);
  const map = new Map<string, TableRowEntry>();

  for (const rawLine of rowsText.split('\n')) {
    const line = rawLine.trim();
    if (!line || !line.includes('&')) {
      continue;
    }
    const cleaned = line.replace(/\\\\\s*$/, '').trim();
    const cols = cleaned.split('&').map((c) => c.trim());
    if (cols.length < 3) {
      continue;
    }
    const rawName = cols[0];
    const summary = cols[1];
    const { itemRank, costGp } = parseItemRankAndCost(cols[2], rawName);
    const canonicalName = normalizeMaterialTitle(rawName);
    const canonicalId = canonicalName.toLowerCase();
    map.set(canonicalId, {
      rawName,
      canonicalId,
      summary,
      itemRank,
      costGp,
    });
  }

  return map;
}

function parseExtraDamageFromProse(prose: string): MaterialExtraDamage | undefined {
  const diceMatch = /deals?\s+(\d+d\d+)\s+\\glossterm\{extra damage\}/i.exec(prose);
  if (diceMatch) {
    return { kind: 'dice', pool: diceMatch[1].toLowerCase() };
  }
  const flatMatch = /deals?\s+(\d+)\s+\\glossterm\{extra damage\}/i.exec(prose);
  if (flatMatch) {
    return { kind: 'flat', value: Number.parseInt(flatMatch[1], 10) };
  }
  return undefined;
}

function parseDragonfangBreath(prose: string): string | undefined {
  const startMatch = /\\begin\{activeability\}\{Dragonfang Breath\}\{[^}]+\}/.exec(prose);
  if (!startMatch) {
    return undefined;
  }
  const endMarker = '\\end{activeability}';
  const endIdx = prose.indexOf(endMarker, startMatch.index);
  if (endIdx < 0) {
    throw new Error('Unclosed \\begin{activeability}{Dragonfang Breath} block.');
  }
  return dedentAndTrimBlock(prose.slice(startMatch.index, endIdx + endMarker.length));
}

function detectInheritance(id: string, prose: string): MaterialInheritanceKey | undefined {
  if (/as voidstone/i.test(prose)) {
    return 'voidstone';
  }
  if (/it is also silver/i.test(prose)) {
    return 'silver';
  }
  // Inferred inheritance: Equipment.tex repeats the Mithral weight/tag paragraph
  // verbatim inside "Mithral, Pure" ("a non-Heavy mithral weapon gains...").
  if (id === 'pure mithral' && /non-\\weapontag\{Heavy\}\s+mithral\s+weapon/i.test(prose)) {
    return 'mithral';
  }
  return undefined;
}

function buildTableProseMismatchNote(
  id: string,
  summary: string,
  prose: string,
): string | undefined {
  if (
    id === 'adamantine' &&
    /extra weight/i.test(summary) &&
    /not \\glossterm\{lightweight\}/i.test(prose)
  ) {
    return (
      "Table summarizes 'extra weight' and 'double damage to objects'; prose specifies " +
      "'not lightweight' (Heavy weapons typically require minimum Strength 2; non-Heavy unaffected) " +
      'and exempts objects made of pure or ordinary adamantine.'
    );
  }
  return undefined;
}

/**
 * Parse all Weapon Special Materials from `comprehensive_codex/Equipment.tex`.
 */
export function parseMaterialsTex(equipmentContent: string): MaterialRecord[] {
  const stripped = stripLatexComments(equipmentContent);
  const startMarker = '\\lcaption{Weapon Special Materials}';
  const endMarker = '\\sectiongraphic*{Armor}';
  const startIdx = stripped.indexOf(startMarker);
  if (startIdx < 0) {
    throw new Error('Could not locate Weapon Special Materials section in Equipment.tex.');
  }
  const armorIdx = stripped.indexOf(endMarker, startIdx);
  const endIdx = armorIdx >= 0 ? armorIdx : stripped.length;

  const section = stripped
    .slice(startIdx, endIdx)
    .replace(/\\newpage\s*$/, '')
    .trimEnd();
  const tableRows = parseMaterialTable(section);
  const matches = [...section.matchAll(/\\parhead\{([^}]+)\}/g)];

  const rawRecords: MaterialRecord[] = matches.map((match, i) => {
    const rawTitle = match[1].trim();
    const name = normalizeMaterialTitle(rawTitle);
    const id = name.toLowerCase();
    const tableRow = tableRows.get(id);
    if (!tableRow) {
      throw new Error(
        `Material "${rawTitle}" (normalized "${name}") missing from Weapon Special Materials table.`,
      );
    }

    const bodyStart = (match.index ?? 0) + match[0].length;
    const bodyEnd =
      i + 1 < matches.length ? (matches[i + 1].index ?? section.length) : section.length;
    const descriptionRaw = formatDescriptionBlock(section.slice(bodyStart, bodyEnd));

    const inheritsFrom = detectInheritance(id, descriptionRaw);
    const extraDamage = parseExtraDamageFromProse(descriptionRaw);

    let critAccuracyBonus: number | undefined;
    const critMatch =
      /\\(plus|minus)(\d+)\s+(?:bonus\s+to\s+)?\\glossterm\{accuracy\}(?:\s+bonus)?[\s\S]*?critical hit/i.exec(
        descriptionRaw,
      );
    if (critMatch) {
      const sign = critMatch[1] === 'minus' ? -1 : 1;
      critAccuracyBonus = sign * Number.parseInt(critMatch[2], 10);
    }

    let accuracyBonus: number | undefined;
    if (critAccuracyBonus === undefined) {
      // Only match unconditional weapon accuracy modifiers ("has a +N/-N accuracy bonus/penalty"),
      // not Voidstone's conditional "If it was previously Heavy or Projectile, it takes a -1 accuracy penalty".
      const accMatch = /has\s+a\s+\\(plus|minus)(\d+)\s+accuracy\s+(?:bonus|penalty)/i.exec(
        descriptionRaw,
      );
      if (accMatch) {
        const sign = accMatch[1] === 'minus' ? -1 : 1;
        accuracyBonus = sign * Number.parseInt(accMatch[2], 10);
      }
    }

    let addElementTag: string | undefined;
    const elemTagMatch = /\\at([A-Z][a-z]+)\s+tag/.exec(descriptionRaw);
    if (elemTagMatch) {
      addElementTag = elemTagMatch[1];
    }

    let weightClass: MaterialRecord['weightClass'];
    if (/\\glossterm\{heavyweight\}/i.test(descriptionRaw)) {
      weightClass = 'heavyweight';
    } else if (/not\s+\\glossterm\{lightweight\}/i.test(descriptionRaw)) {
      weightClass = 'not_lightweight';
    }

    let minStrNormal: number | undefined;
    const minStrNormalMatch =
      /normal\s+[a-z\s]+weapon\s+requires\s+a\s+minimum\s+Strength\s+of\s+(\d+)/i.exec(
        descriptionRaw,
      );
    if (minStrNormalMatch) {
      minStrNormal = Number.parseInt(minStrNormalMatch[1], 10);
    }

    let minStrHeavy: number | undefined;
    const minStrHeavyMatch =
      /(?:Heavy\\?\}\s+[a-z\s]+weapons\s+typically\s+require|have\s+the\s+\\abilitytag\{Heavy\}\s+tag\s+requires)\s+a\s+minimum\s+Strength\s+of\s+(\d+)/i.exec(
        descriptionRaw,
      );
    if (minStrHeavyMatch) {
      minStrHeavy = Number.parseInt(minStrHeavyMatch[1], 10);
    }

    const doubleObjectDamage = /deal double damage to objects/i.test(descriptionRaw)
      ? true
      : undefined;

    let vulnerabilityMaterial: MaterialRecord['vulnerabilityMaterial'];
    if (/\\vulnerable\s+to\s+cold iron/i.test(descriptionRaw)) {
      vulnerabilityMaterial = 'cold iron';
    } else if (/\\vulnerable\s+to\s+silver/i.test(descriptionRaw)) {
      vulnerabilityMaterial = 'silver';
    }

    const requiresDragonType = /Dragon Types/.test(descriptionRaw) ? true : undefined;
    const embeddedBreathRaw = parseDragonfangBreath(descriptionRaw);
    const tableProseMismatchNote = buildTableProseMismatchNote(
      id,
      tableRow.summary,
      descriptionRaw,
    );

    return {
      id,
      name,
      rawTitle,
      itemRank: tableRow.itemRank,
      costGp: tableRow.costGp,
      summary: tableRow.summary,
      descriptionRaw,
      ...(inheritsFrom ? { inheritsFrom } : {}),
      ...(extraDamage ? { extraDamage } : {}),
      ...(accuracyBonus !== undefined ? { accuracyBonus } : {}),
      ...(critAccuracyBonus !== undefined ? { critAccuracyBonus } : {}),
      ...(addElementTag ? { addElementTag } : {}),
      ...(weightClass ? { weightClass } : {}),
      ...(minStrNormal !== undefined ? { minStrNormal } : {}),
      ...(minStrHeavy !== undefined ? { minStrHeavy } : {}),
      ...(doubleObjectDamage ? { doubleObjectDamage } : {}),
      ...(vulnerabilityMaterial ? { vulnerabilityMaterial } : {}),
      ...(requiresDragonType ? { requiresDragonType } : {}),
      ...(embeddedBreathRaw ? { embeddedBreathRaw } : {}),
      ...(tableProseMismatchNote ? { tableProseMismatchNote } : {}),
    };
  });

  // Second pass: resolve inherited weight / STR / vulnerability properties from base materials.
  const byId = new Map(rawRecords.map((r) => [r.id, r]));
  return rawRecords.map((rec) => {
    if (!rec.inheritsFrom) {
      return rec;
    }
    const base = byId.get(rec.inheritsFrom);
    if (!base) {
      throw new Error(`Material "${rec.name}" inherits from unknown base "${rec.inheritsFrom}".`);
    }
    return {
      ...rec,
      ...(rec.weightClass === undefined && base.weightClass !== undefined
        ? { weightClass: base.weightClass }
        : {}),
      ...(rec.minStrNormal === undefined && base.minStrNormal !== undefined
        ? { minStrNormal: base.minStrNormal }
        : {}),
      ...(rec.minStrHeavy === undefined && base.minStrHeavy !== undefined
        ? { minStrHeavy: base.minStrHeavy }
        : {}),
      ...(rec.vulnerabilityMaterial === undefined && base.vulnerabilityMaterial !== undefined
        ? { vulnerabilityMaterial: base.vulnerabilityMaterial }
        : {}),
    };
  });
}

/**
 * Parse all `Dragon Types` rows from `comprehensive_codex/Feats.tex`.
 */
export function parseDragonTypesTex(featsContent: string): DragonTypeRecord[] {
  const stripped = stripLatexComments(featsContent);
  const dragonMarker = '\\columncaption{Dragon Types}';
  const dragonStart = stripped.indexOf(dragonMarker);
  const dragonTableEnd = stripped.indexOf('\\end{dtabularx}', dragonStart);
  if (dragonStart < 0 || dragonTableEnd < 0) {
    throw new Error('Could not locate Dragon Types table in Feats.tex.');
  }

  const dragonTable = stripped.slice(dragonStart, dragonTableEnd);
  const headerIdx = dragonTable.indexOf('\\tableheaderrule');
  if (headerIdx < 0) {
    throw new Error('Could not locate \\tableheaderrule in Dragon Types table.');
  }

  const rowsText = dragonTable.slice(headerIdx + '\\tableheaderrule'.length);
  const records: DragonTypeRecord[] = [];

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

    const dragon = cols[0];
    const tagMatch = /^\\at([A-Za-z]+)$/.exec(cols[1]);
    if (!tagMatch) {
      throw new Error(`Invalid dragon tag "${cols[1]}" for dragon "${dragon}".`);
    }
    const tag = tagMatch[1];

    const sourceRaw = cols[2];
    if (sourceRaw !== 'Mundane' && sourceRaw !== 'Magical') {
      throw new Error(`Invalid dragon source "${sourceRaw}" for dragon "${dragon}".`);
    }

    const breathRaw = cols[3];
    const lineMatch = /^\\area(small|med),\s*(\d+)\s*ft\.\s*wide\s*line$/i.exec(breathRaw);
    const coneMatch = /^\\area(small|med)\s+cone$/i.exec(breathRaw);

    let breathShape: DragonTypeRecord['breathShape'];
    let breathAreaSize: DragonTypeRecord['breathAreaSize'];
    let breathLineWidthFt: number | undefined;

    if (lineMatch) {
      breathShape = 'line';
      breathAreaSize = lineMatch[1].toLowerCase() as 'small' | 'med';
      breathLineWidthFt = Number.parseInt(lineMatch[2], 10);
    } else if (coneMatch) {
      breathShape = 'cone';
      breathAreaSize = coneMatch[1].toLowerCase() as 'small' | 'med';
    } else {
      throw new Error(`Unrecognized dragon breath weapon "${breathRaw}" for dragon "${dragon}".`);
    }

    const defenseRaw = cols[4];
    if (
      defenseRaw !== 'Armor' &&
      defenseRaw !== 'Brawn' &&
      defenseRaw !== 'Fortitude' &&
      defenseRaw !== 'Mental'
    ) {
      throw new Error(`Invalid dragon defense "${defenseRaw}" for dragon "${dragon}".`);
    }

    records.push({
      dragon,
      tag,
      source: sourceRaw,
      breathShape,
      breathAreaSize,
      ...(breathLineWidthFt !== undefined ? { breathLineWidthFt } : {}),
      defense: defenseRaw,
    });
  }

  return records;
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

export function formatGeneratedMaterialsTs(
  materials: readonly MaterialRecord[],
  dragonTypes: readonly DragonTypeRecord[],
): string {
  return `// AUTO-GENERATED by src/scripts/extract_materials.ts — DO NOT EDIT MANUALLY.
// Re-generate with: npm.cmd run extract:materials

export type MaterialInheritanceKey = 'voidstone' | 'silver' | 'mithral';

export type MaterialExtraDamage =
  | { readonly kind: 'flat'; readonly value: number }
  | { readonly kind: 'dice'; readonly pool: string };

export interface MaterialRecord {
  readonly id: string;
  readonly name: string;
  readonly rawTitle: string;
  readonly itemRank: number;
  readonly costGp: number;
  readonly summary: string;
  readonly descriptionRaw: string;
  readonly inheritsFrom?: MaterialInheritanceKey;
  readonly extraDamage?: MaterialExtraDamage;
  readonly accuracyBonus?: number;
  readonly critAccuracyBonus?: number;
  readonly addElementTag?: string;
  readonly weightClass?: 'normal' | 'not_lightweight' | 'heavyweight';
  readonly minStrNormal?: number;
  readonly minStrHeavy?: number;
  readonly doubleObjectDamage?: boolean;
  readonly vulnerabilityMaterial?: 'cold iron' | 'silver';
  readonly requiresDragonType?: boolean;
  readonly embeddedBreathRaw?: string;
  readonly tableProseMismatchNote?: string;
}

export interface DragonTypeRecord {
  readonly dragon: string;
  readonly tag: string;
  readonly source: 'Mundane' | 'Magical';
  readonly breathShape: 'line' | 'cone';
  readonly breathAreaSize: 'small' | 'med';
  readonly breathLineWidthFt?: number;
  readonly defense: 'Armor' | 'Brawn' | 'Fortitude' | 'Mental';
}

export const MATERIALS_DATA: readonly MaterialRecord[] = ${formatTsValue(materials, 0)};

export const DRAGON_TYPES_DATA: readonly DragonTypeRecord[] = ${formatTsValue(dragonTypes, 0)};
`;
}

export function buildMaterialsLockFile(
  equipmentSha256: string,
  featsSha256: string,
  materials: readonly MaterialRecord[],
  dragonTypes: readonly DragonTypeRecord[],
): MaterialsLockFile {
  const sha256 = crypto
    .createHash('sha256')
    .update(`${equipmentSha256}:${featsSha256}`, 'utf8')
    .digest('hex');
  return {
    sha256,
    equipmentSha256,
    featsSha256,
    extractorVersion: MATERIALS_EXTRACTOR_VERSION,
    materialCount: materials.length,
    dragonTypeCount: dragonTypes.length,
  };
}

export function formatMaterialsLockJson(lock: MaterialsLockFile): string {
  return `${JSON.stringify(lock, null, 2)}\n`;
}

export function extractMaterialsFromContent(
  equipmentContent: string,
  featsContent: string,
): {
  materials: MaterialRecord[];
  dragonTypes: DragonTypeRecord[];
  lock: MaterialsLockFile;
  generatedTs: string;
  lockJson: string;
} {
  const equipmentSha256 = computeNormalizedSha256(equipmentContent);
  const featsSha256 = computeNormalizedSha256(featsContent);
  const materials = parseMaterialsTex(equipmentContent);
  const dragonTypes = parseDragonTypesTex(featsContent);
  const lock = buildMaterialsLockFile(equipmentSha256, featsSha256, materials, dragonTypes);
  const generatedTs = formatGeneratedMaterialsTs(materials, dragonTypes);
  const lockJson = formatMaterialsLockJson(lock);
  return { materials, dragonTypes, lock, generatedTs, lockJson };
}

export interface CheckMaterialsLockResult {
  ok: boolean;
  message: string;
  lock?: MaterialsLockFile;
}

export function checkMaterialsLock(
  paths: ExtractMaterialsPaths = DEFAULT_MATERIALS_PATHS,
): CheckMaterialsLockResult {
  if (!fs.existsSync(paths.equipmentTexPath)) {
    return {
      ok: false,
      message: `Source file missing: ${paths.equipmentTexPath}`,
    };
  }
  if (!fs.existsSync(paths.featsTexPath)) {
    return {
      ok: false,
      message: `Source file missing: ${paths.featsTexPath}`,
    };
  }
  if (!fs.existsSync(paths.lockJsonPath)) {
    return {
      ok: false,
      message: `Missing lock file (${paths.lockJsonPath}). Run: npm.cmd run extract:materials`,
    };
  }
  if (!fs.existsSync(paths.generatedTsPath)) {
    return {
      ok: false,
      message: `Missing generated materials file (${paths.generatedTsPath}). Run: npm.cmd run extract:materials`,
    };
  }

  const equipmentRaw = fs.readFileSync(paths.equipmentTexPath, 'utf8');
  const featsRaw = fs.readFileSync(paths.featsTexPath, 'utf8');
  const { lock, generatedTs } = extractMaterialsFromContent(equipmentRaw, featsRaw);

  let existingLock: MaterialsLockFile;
  try {
    existingLock = JSON.parse(fs.readFileSync(paths.lockJsonPath, 'utf8')) as MaterialsLockFile;
  } catch (err) {
    return {
      ok: false,
      message: `Invalid JSON in ${paths.lockJsonPath}: ${String(err)}. Run: npm.cmd run extract:materials`,
    };
  }

  if (existingLock.sha256 !== lock.sha256) {
    return {
      ok: false,
      message: `Materials source checksum mismatch (lock ${existingLock.sha256.slice(0, 12)} != current ${lock.sha256.slice(0, 12)}). Run: npm.cmd run extract:materials`,
    };
  }
  if (existingLock.extractorVersion !== lock.extractorVersion) {
    return {
      ok: false,
      message: `Extractor version mismatch (lock ${existingLock.extractorVersion} != current ${lock.extractorVersion}). Run: npm.cmd run extract:materials`,
    };
  }
  if (
    existingLock.materialCount !== lock.materialCount ||
    existingLock.dragonTypeCount !== lock.dragonTypeCount
  ) {
    return {
      ok: false,
      message: `Lock count mismatch (lock ${existingLock.materialCount}/${existingLock.dragonTypeCount} != current ${lock.materialCount}/${lock.dragonTypeCount}). Run: npm.cmd run extract:materials`,
    };
  }

  const existingGenerated = normalizeLineEndings(fs.readFileSync(paths.generatedTsPath, 'utf8'));
  if (existingGenerated !== generatedTs) {
    return {
      ok: false,
      message:
        'Generated materials file is out of sync with source .tex files. Run: npm.cmd run extract:materials',
    };
  }

  return {
    ok: true,
    message: `materials-lock OK (${lock.materialCount} materials, ${lock.dragonTypeCount} dragon types, sha256=${lock.sha256.slice(0, 12)})`,
    lock,
  };
}

export function writeExtractedMaterials(paths: ExtractMaterialsPaths = DEFAULT_MATERIALS_PATHS): {
  lock: MaterialsLockFile;
} {
  const equipmentRaw = fs.readFileSync(paths.equipmentTexPath, 'utf8');
  const featsRaw = fs.readFileSync(paths.featsTexPath, 'utf8');
  const { lock, generatedTs, lockJson } = extractMaterialsFromContent(equipmentRaw, featsRaw);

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
    console.log('Usage: tsx src/scripts/extract_materials.ts [--check]');
    process.exit(0);
  }

  const unknown = args.filter((arg) => arg !== '--check');
  if (unknown.length > 0) {
    console.error(`Unknown option(s): ${unknown.join(', ')}`);
    process.exit(1);
  }

  if (checkMode) {
    const result = checkMaterialsLock(DEFAULT_MATERIALS_PATHS);
    if (!result.ok) {
      console.error(`FAIL: ${result.message}`);
      process.exit(1);
    }
    console.log(`PASS: ${result.message}`);
    return;
  }

  const { lock } = writeExtractedMaterials(DEFAULT_MATERIALS_PATHS);
  console.log(
    `Extracted ${lock.materialCount} materials, ${lock.dragonTypeCount} dragon types (sha256=${lock.sha256.slice(0, 12)})`,
  );
}

if (require.main === module) {
  main();
}
