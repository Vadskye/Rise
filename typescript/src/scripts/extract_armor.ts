import fs from 'fs';
import path from 'path';
import { computeNormalizedSha256, normalizeLineEndings, stripLatexComments } from './extract_feats';

// Invariant: Armor Special Materials stays out of scope for this extractor.
export const ARMOR_EXTRACTOR_VERSION = 1;

export type ArmorUsageClass = 'light' | 'medium' | 'heavy';
export type ArmorCategory = 'body_armor' | 'shield' | 'extra';
export type ArmorMaterial = 'Leather' | 'Metal' | 'Metal or wood';
export type ArmorKind =
  | 'BuffLeather'
  | 'MailShirt'
  | 'Rawhide'
  | 'Buckler'
  | 'LeatherLamellar'
  | 'Scale'
  | 'Brigandine'
  | 'StandardShield'
  | 'Breastplate'
  | 'HalfPlate'
  | 'FullPlate'
  | 'TowerShield';

export interface GeneratedArmorRecord {
  readonly id: string;
  readonly name: string;
  readonly kind?: ArmorKind;
  readonly category: ArmorCategory;
  readonly usageClass?: ArmorUsageClass;
  readonly defense: number;
  readonly durability: number;
  readonly vitalRolls: number;
  readonly speedModifier: number;
  readonly dexMultiplier: 0.5 | 1;
  readonly dexSkillModifier: number;
  readonly material: ArmorMaterial;
  readonly itemRank: number;
  readonly costGp: number;
  readonly hasSpecialRules?: boolean;
}

export interface ArmorLockFile {
  sha256: string;
  extractorVersion: number;
  armorCount: number;
  shieldCount: number;
  extraCount: number;
}

export interface ExtractArmorPaths {
  armorTexPath: string;
  generatedTsPath: string;
  lockJsonPath: string;
}

const TS_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(TS_ROOT, '..');

export const DEFAULT_ARMOR_PATHS: ExtractArmorPaths = {
  armorTexPath: path.join(REPO_ROOT, 'comprehensive_codex', 'equipment', 'armor.tex'),
  generatedTsPath: path.join(TS_ROOT, 'src', 'generated', 'armor.generated.ts'),
  lockJsonPath: path.join(TS_ROOT, 'src', 'generated', 'armor.lock.json'),
};

const SECTION_HEADERS: Readonly<Record<string, ArmorUsageClass | 'extra'>> = {
  'Light armor': 'light',
  'Medium armor': 'medium',
  'Heavy armor': 'heavy',
  Extras: 'extra',
};

const ARMOR_KIND_BY_ID: Readonly<Record<string, ArmorKind>> = {
  'buff leather': 'BuffLeather',
  'mail shirt': 'MailShirt',
  rawhide: 'Rawhide',
  buckler: 'Buckler',
  'leather lamellar': 'LeatherLamellar',
  scale: 'Scale',
  brigandine: 'Brigandine',
  'standard shield': 'StandardShield',
  breastplate: 'Breastplate',
  'half plate': 'HalfPlate',
  'full plate': 'FullPlate',
  'tower shield': 'TowerShield',
};

const VALID_MATERIALS = new Set<ArmorMaterial>(['Leather', 'Metal', 'Metal or wood']);

function parseSignedIntCell(cell: string, field: string, armorName: string): number {
  const trimmed = cell.trim();
  if (trimmed === '\\tdash') {
    return 0;
  }
  const match = /^\\(plus|minus)(\d+)$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid ${field} cell "${cell}" for armor "${armorName}".`);
  }
  const value = Number.parseInt(match[2], 10);
  return match[1] === 'minus' ? -value : value;
}

function parseSpeedModifierCell(cell: string, armorName: string): number {
  const trimmed = cell.trim();
  if (trimmed === '\\tdash') {
    return 0;
  }
  const match = /^\\(plus|minus)(\d+)\s*ft\.?$/i.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid speed modifier cell "${cell}" for armor "${armorName}".`);
  }
  const value = Number.parseInt(match[2], 10);
  return match[1] === 'minus' ? -value : value;
}

function parseDexMultiplierCell(cell: string, armorName: string): 0.5 | 1 {
  const trimmed = cell.trim();
  if (trimmed === '\\tdash') {
    return 1;
  }
  if (trimmed === '\\mult1/2') {
    return 0.5;
  }
  throw new Error(`Invalid dex multiplier cell "${cell}" for armor "${armorName}".`);
}

function parseMaterialCell(cell: string, armorName: string): ArmorMaterial {
  const trimmed = cell.trim() as ArmorMaterial;
  if (!VALID_MATERIALS.has(trimmed)) {
    throw new Error(`Unknown material "${cell}" for armor "${armorName}".`);
  }
  return trimmed;
}

function parseItemRankAndCost(
  cell: string,
  armorName: string,
): { itemRank: number; costGp: number } {
  const match = /^(\d+)\s*\(([\d,]+)\s*gp\)$/i.exec(cell.trim());
  if (!match) {
    throw new Error(`Could not parse item rank/cost "${cell}" for armor "${armorName}".`);
  }
  const itemRank = Number.parseInt(match[1], 10);
  const costGp = Number.parseInt(match[2].replace(/,/g, ''), 10);
  return { itemRank, costGp };
}

function classifyArmor(
  id: string,
  currentSection: ArmorUsageClass | 'extra',
): { category: ArmorCategory; usageClass?: ArmorUsageClass; kind?: ArmorKind } {
  if (currentSection === 'extra') {
    return { category: 'extra' };
  }
  const isShield = id === 'buckler' || id.endsWith('shield');
  const category: ArmorCategory = isShield ? 'shield' : 'body_armor';
  const kind = ARMOR_KIND_BY_ID[id];
  if (!kind) {
    throw new Error(`Unknown armor row "${id}" (missing from ARMOR_KIND_BY_ID map).`);
  }
  return { category, usageClass: currentSection, kind };
}

/**
 * Parse the `\lcaption{Armor}` table from `comprehensive_codex/equipment/armor.tex`.
 */
export function parseArmorTex(armorContent: string): GeneratedArmorRecord[] {
  const stripped = stripLatexComments(armorContent);
  const captionMarker = '\\lcaption{Armor}';
  const captionIdx = stripped.indexOf(captionMarker);
  if (captionIdx < 0) {
    throw new Error('Could not locate \\lcaption{Armor} table in armor.tex.');
  }

  const tableStart = stripped.indexOf('\\begin{dtabularx}', captionIdx);
  const tableEnd = stripped.indexOf('\\end{dtabularx}', tableStart);
  if (tableStart < 0 || tableEnd < 0) {
    throw new Error('Could not locate dtabularx block for Armor table in armor.tex.');
  }

  const table = stripped.slice(tableStart, tableEnd);
  const headerRuleIdx = table.indexOf('\\tableheaderrule');
  if (headerRuleIdx < 0) {
    throw new Error('Could not locate \\tableheaderrule in Armor table.');
  }

  const rowsText = table.slice(headerRuleIdx + '\\tableheaderrule'.length);
  const records: GeneratedArmorRecord[] = [];
  let currentSection: ArmorUsageClass | 'extra' | undefined;

  for (const rawLine of rowsText.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    if (!line.includes('&')) {
      throw new Error(`Unexpected non-tabular line in Armor table: "${line}".`);
    }
    const cleaned = line.replace(/\\\\\s*$/, '').trim();
    const cols = cleaned.split('&').map((c) => c.trim());
    if (cols.length !== 9) {
      throw new Error(`Expected 9 columns in Armor table row, got ${cols.length}: "${line}".`);
    }

    const rawNameCell = cols[0];
    const isDataRow = rawNameCell.startsWith('\\tind');
    if (!isDataRow) {
      const sectionKey = SECTION_HEADERS[rawNameCell];
      const remainingEmpty = cols.slice(1).every((c) => c === '');
      if (!sectionKey || !remainingEmpty) {
        throw new Error(`Unknown Armor table section header row: "${line}".`);
      }
      currentSection = sectionKey;
      continue;
    }

    if (!currentSection) {
      throw new Error(`Armor row encountered before any section header: "${line}".`);
    }

    const withoutTind = rawNameCell.replace(/^\\tind\s+/, '').trim();
    const hasSpecialRules = /\\fn\{[^}]*\}/.test(withoutTind);
    const name = withoutTind.replace(/\\fn\{[^}]*\}/g, '').trim();
    if (!name) {
      throw new Error(`Empty armor name in row: "${line}".`);
    }
    const id = name.toLowerCase();

    const { category, usageClass, kind } = classifyArmor(id, currentSection);
    const defense = parseSignedIntCell(cols[1], 'defense', name);
    const durability = parseSignedIntCell(cols[2], 'durability', name);
    const vitalRolls = parseSignedIntCell(cols[3], 'vitalRolls', name);
    const speedModifier = parseSpeedModifierCell(cols[4], name);
    const dexMultiplier = parseDexMultiplierCell(cols[5], name);
    const dexSkillModifier = parseSignedIntCell(cols[6], 'dexSkillModifier', name);
    const material = parseMaterialCell(cols[7], name);
    const { itemRank, costGp } = parseItemRankAndCost(cols[8], name);

    records.push({
      id,
      name,
      ...(kind !== undefined ? { kind } : {}),
      category,
      ...(usageClass !== undefined ? { usageClass } : {}),
      defense,
      durability,
      vitalRolls,
      speedModifier,
      dexMultiplier,
      dexSkillModifier,
      material,
      itemRank,
      costGp,
      ...(hasSpecialRules ? { hasSpecialRules: true } : {}),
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
      return `${nextIndent}${formattedKey}: ${formatTsValue(v, indentLevel + 1)},`;
    });
    return `{\n${lines.join('\n')}\n${indent}}`;
  }

  throw new Error(`Unsupported value type in generated output: ${typeof value}`);
}

export function formatGeneratedArmorTs(armors: readonly GeneratedArmorRecord[]): string {
  return `// AUTO-GENERATED by src/scripts/extract_armor.ts — DO NOT EDIT MANUALLY.
// Re-generate with: npm.cmd run extract:armor

export type ArmorUsageClass = 'light' | 'medium' | 'heavy';
export type ArmorCategory = 'body_armor' | 'shield' | 'extra';
export type ArmorKind =
  | 'BuffLeather'
  | 'MailShirt'
  | 'Rawhide'
  | 'Buckler'
  | 'LeatherLamellar'
  | 'Scale'
  | 'Brigandine'
  | 'StandardShield'
  | 'Breastplate'
  | 'HalfPlate'
  | 'FullPlate'
  | 'TowerShield';

export interface GeneratedArmorRecord {
  readonly id: string;
  readonly name: string;
  readonly kind?: ArmorKind;
  readonly category: ArmorCategory;
  readonly usageClass?: ArmorUsageClass;
  readonly defense: number;
  readonly durability: number;
  readonly vitalRolls: number;
  readonly speedModifier: number;
  readonly dexMultiplier: 0.5 | 1;
  readonly dexSkillModifier: number;
  readonly material: 'Leather' | 'Metal' | 'Metal or wood';
  readonly itemRank: number;
  readonly costGp: number;
  readonly hasSpecialRules?: boolean;
}

export const ARMOR_DATA: readonly GeneratedArmorRecord[] = ${formatTsValue(armors, 0)};
`;
}

export function buildArmorLockFile(
  sha256: string,
  armors: readonly GeneratedArmorRecord[],
): ArmorLockFile {
  const armorCount = armors.filter((r) => r.category === 'body_armor').length;
  const shieldCount = armors.filter((r) => r.category === 'shield').length;
  const extraCount = armors.filter((r) => r.category === 'extra').length;
  return {
    sha256,
    extractorVersion: ARMOR_EXTRACTOR_VERSION,
    armorCount,
    shieldCount,
    extraCount,
  };
}

export function formatArmorLockJson(lock: ArmorLockFile): string {
  return `${JSON.stringify(lock, null, 2)}\n`;
}

export function extractArmorFromContent(armorContent: string): {
  armors: GeneratedArmorRecord[];
  lock: ArmorLockFile;
  generatedTs: string;
  lockJson: string;
} {
  const sha256 = computeNormalizedSha256(armorContent);
  const armors = parseArmorTex(armorContent);
  const lock = buildArmorLockFile(sha256, armors);
  const generatedTs = formatGeneratedArmorTs(armors);
  const lockJson = formatArmorLockJson(lock);
  return { armors, lock, generatedTs, lockJson };
}

export interface CheckArmorLockResult {
  ok: boolean;
  message: string;
  lock?: ArmorLockFile;
}

export function checkArmorLock(
  paths: ExtractArmorPaths = DEFAULT_ARMOR_PATHS,
): CheckArmorLockResult {
  if (!fs.existsSync(paths.armorTexPath)) {
    return {
      ok: false,
      message: `Source file missing: ${paths.armorTexPath}`,
    };
  }
  if (!fs.existsSync(paths.lockJsonPath)) {
    return {
      ok: false,
      message: `Missing lock file (${paths.lockJsonPath}). Run: npm.cmd run extract:armor`,
    };
  }
  if (!fs.existsSync(paths.generatedTsPath)) {
    return {
      ok: false,
      message: `Missing generated armor file (${paths.generatedTsPath}). Run: npm.cmd run extract:armor`,
    };
  }

  const armorRaw = fs.readFileSync(paths.armorTexPath, 'utf8');
  const { lock, generatedTs } = extractArmorFromContent(armorRaw);

  let existingLock: ArmorLockFile;
  try {
    existingLock = JSON.parse(fs.readFileSync(paths.lockJsonPath, 'utf8')) as ArmorLockFile;
  } catch (err) {
    return {
      ok: false,
      message: `Invalid JSON in ${paths.lockJsonPath}: ${String(err)}. Run: npm.cmd run extract:armor`,
    };
  }

  if (existingLock.sha256 !== lock.sha256) {
    return {
      ok: false,
      message: `Armor source checksum mismatch (lock ${existingLock.sha256.slice(0, 12)} != current ${lock.sha256.slice(0, 12)}). Run: npm.cmd run extract:armor`,
    };
  }
  if (existingLock.extractorVersion !== lock.extractorVersion) {
    return {
      ok: false,
      message: `Extractor version mismatch (lock ${existingLock.extractorVersion} != current ${lock.extractorVersion}). Run: npm.cmd run extract:armor`,
    };
  }
  if (
    existingLock.armorCount !== lock.armorCount ||
    existingLock.shieldCount !== lock.shieldCount ||
    existingLock.extraCount !== lock.extraCount
  ) {
    return {
      ok: false,
      message: `Lock count mismatch (lock ${existingLock.armorCount}/${existingLock.shieldCount}/${existingLock.extraCount} != current ${lock.armorCount}/${lock.shieldCount}/${lock.extraCount}). Run: npm.cmd run extract:armor`,
    };
  }

  const existingGenerated = normalizeLineEndings(fs.readFileSync(paths.generatedTsPath, 'utf8'));
  if (existingGenerated !== generatedTs) {
    return {
      ok: false,
      message:
        'Generated armor file is out of sync with source armor.tex. Run: npm.cmd run extract:armor',
    };
  }

  return {
    ok: true,
    message: `armor-lock OK (${lock.armorCount} body armor, ${lock.shieldCount} shields, ${lock.extraCount} extra, sha256=${lock.sha256.slice(0, 12)})`,
    lock,
  };
}

export function writeExtractedArmor(paths: ExtractArmorPaths = DEFAULT_ARMOR_PATHS): {
  lock: ArmorLockFile;
} {
  const armorRaw = fs.readFileSync(paths.armorTexPath, 'utf8');
  const { lock, generatedTs, lockJson } = extractArmorFromContent(armorRaw);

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
    console.log('Usage: tsx src/scripts/extract_armor.ts [--check]');
    process.exit(0);
  }

  const unknown = args.filter((arg) => arg !== '--check');
  if (unknown.length > 0) {
    console.error(`Unknown option(s): ${unknown.join(', ')}`);
    process.exit(1);
  }

  if (checkMode) {
    const result = checkArmorLock(DEFAULT_ARMOR_PATHS);
    if (!result.ok) {
      console.error(`FAIL: ${result.message}`);
      process.exit(1);
    }
    console.log(`PASS: ${result.message}`);
    return;
  }

  const { lock } = writeExtractedArmor(DEFAULT_ARMOR_PATHS);
  console.log(
    `Extracted ${lock.armorCount} body armor, ${lock.shieldCount} shields, ${lock.extraCount} extra (sha256=${lock.sha256.slice(0, 12)})`,
  );
}

if (require.main === module) {
  main();
}
