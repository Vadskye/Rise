import fs from 'node:fs';
import path from 'node:path';
import { Command } from 'commander';
import { ARCHETYPE_REGISTRY } from '@src/builds/archetype_registry';
import {
  resolveFeatSubChoice,
  withLoadedBuild,
  type LoadedBuildContext,
} from '@src/builds/build_loader';
import type { BuildCombatState, CharacterBuildSpec } from '@src/builds/build_spec_types';
import { parseCombatState, parseLevelsCsv } from '@src/builds/component_cli_args';
import { composeBuildSpec } from '@src/builds/components/compose';
import { STOCK_CLASS_NAMES } from '@src/builds/components/registry';
import type { ArmorTier, StockClass } from '@src/builds/components/types';
import { getArchetypeClass, getArchetypeName } from '@src/classes/archetypes';
import type { ClassArchetype } from '@src/classes/types';
import { formatAlignedMarkdownTable } from '@src/combat/benchmark/report';
import type { CompiledBuildIR } from '@src/compiler/lower/ir';
import { FEATS_DATA, type FeatRecord } from '@src/generated/feats.generated';
import type { CanonicalWeaponName } from '@src/monsters/weapons';

export type PassiveAuditMode = 'all' | 'archetypes' | 'feats';

export interface PassiveStatDelta {
  readonly label: string;
  readonly delta: number;
}

export interface ArchetypeAuditRow {
  readonly baseClass: StockClass;
  readonly archetype: Exclude<ClassArchetype, 'Blank'>;
  readonly name: string;
  readonly level: number;
  readonly unarmored: string[];
  readonly medium: string[];
  readonly heavy: string[];
  readonly activePassives: number;
}

export interface FeatAuditRow {
  readonly name: string;
  readonly deltasByLevel: Readonly<Record<number, string[]>>;
  readonly hasConditionalTag: boolean;
  readonly weaponTags?: string;
}

/** Matches NON_APPLIED_PASSIVE_KINDS in explain_character_formatters.ts. */
const NON_APPLIED_PASSIVE_KINDS = new Set([
  'pending_choice',
  'non_combat_access',
  'rank_upgrade',
  'embedded_action_ref',
  'roll_rule',
  'conditional_area_expand',
]);

const ARMOR_TIERS: readonly ArmorTier[] = ['none', 'light', 'medium', 'heavy'];
const VALID_MODES: readonly PassiveAuditMode[] = ['all', 'archetypes', 'feats'];

const CONDITIONAL_TEXT_PATTERN =
  /\b(when|while|if|against|during|unless|until|first time|once per|while enraged|while bloodied)\b/i;

const STAT_LABELS = [
  'AD',
  'Brawn',
  'Fort',
  'Ref',
  'Men',
  'Dur',
  'HP',
  'Inj',
  'Stam',
  'Att',
  'Spd',
  'Vital',
  'BaseAcc',
  'BrawlAcc',
  'StrkAcc',
  'CritAcc',
  'WDI',
  'MPwr',
  'MagPwr',
  'STR',
  'DEX',
  'CON',
  'INT',
  'PER',
  'WIL',
] as const;

type StatLabel = (typeof STAT_LABELS)[number];

interface WeaponCapture {
  readonly name: string;
  readonly accuracy: number;
  readonly rawTags: readonly string[];
}

interface BuildCapture {
  readonly stats: Readonly<Record<StatLabel, number>>;
  readonly immune: readonly string[];
  readonly resistant: readonly string[];
  readonly weapons: readonly WeaponCapture[];
  readonly activePassives: number;
}

function countActivePassives(spec: CharacterBuildSpec, compiled?: CompiledBuildIR): number {
  if (!compiled) {
    return 0;
  }
  let count = 0;
  for (const passive of compiled.passives) {
    let hasActiveKind = false;
    for (const mod of passive.mods) {
      if (NON_APPLIED_PASSIVE_KINDS.has(mod.kind)) {
        continue;
      }
      const subChoice = resolveFeatSubChoice(spec, passive.unitKey, mod);
      if ('requiresSubChoice' in mod && mod.requiresSubChoice && !subChoice) {
        continue;
      }
      hasActiveKind = true;
      break;
    }
    if (hasActiveKind) {
      count += 1;
    }
  }
  return count;
}

function captureBuild(ctx: LoadedBuildContext): BuildCapture {
  const { creature, loaded, compiled } = ctx;
  const s = loaded.snapshot;
  const critAcc =
    s.weapons.length > 0 ? Math.max(...s.weapons.map((w) => w.critAccuracyBonus ?? 0)) : 0;

  return {
    stats: {
      AD: s.defenses.armor_defense,
      Brawn: s.defenses.brawn,
      Fort: s.defenses.fortitude,
      Ref: s.defenses.reflex,
      Men: s.defenses.mental,
      Dur: creature.durability,
      HP: s.maxHp,
      Inj: s.injuryPoint,
      Stam: s.maxStamina,
      Att: s.maxAttunementPoints,
      Spd: s.speed,
      Vital: s.vitalRollsBonus,
      BaseAcc: s.baseAccuracy,
      BrawlAcc: s.brawlingAccuracy,
      StrkAcc: s.strikeAccuracyBonus,
      CritAcc: critAcc,
      WDI: s.weaponDiceIncrement,
      MPwr: s.mundanePower,
      MagPwr: s.magicalPower,
      STR: creature.strength,
      DEX: creature.dexterity,
      CON: creature.constitution,
      INT: creature.intelligence,
      PER: creature.perception,
      WIL: creature.willpower,
    },
    immune: [...s.tagDefenses.immune].sort(),
    resistant: [...s.tagDefenses.resistant].sort(),
    weapons: s.weapons.map((w) => ({
      name: w.name,
      accuracy: w.accuracy,
      rawTags: [...w.rawTags].map(String).sort(),
    })),
    activePassives: countActivePassives(loaded.spec, compiled),
  };
}

function evaluateBuild(spec: CharacterBuildSpec, combatState: BuildCombatState): BuildCapture {
  return withLoadedBuild(spec, { passiveOnly: true, combatState }, captureBuild);
}

function formatSignedDelta(label: string, delta: number): string {
  return `${label}${delta >= 0 ? '+' : ''}${delta}`;
}

function computeCaptureDeltas(
  base: BuildCapture,
  target: BuildCapture,
): { deltas: string[]; weaponTagChanges: string[] } {
  const deltas: string[] = [];

  for (const label of STAT_LABELS) {
    const diff = target.stats[label] - base.stats[label];
    if (diff !== 0) {
      deltas.push(formatSignedDelta(label, diff));
    }
  }

  const baseImmune = new Set(base.immune);
  for (const tag of target.immune) {
    if (!baseImmune.has(tag)) {
      deltas.push(`Immune:${tag}`);
    }
  }

  const baseResistant = new Set(base.resistant);
  for (const tag of target.resistant) {
    if (!baseResistant.has(tag)) {
      deltas.push(`Resist:${tag}`);
    }
  }

  const weaponTagChanges: string[] = [];
  const weaponAccDeltas: string[] = [];
  const maxWeapons = Math.min(base.weapons.length, target.weapons.length);
  for (let i = 0; i < maxWeapons; i++) {
    const bw = base.weapons[i];
    const tw = target.weapons[i];
    const accDiff = tw.accuracy - bw.accuracy;
    if (accDiff !== 0) {
      weaponAccDeltas.push(formatSignedDelta('WpnAcc', accDiff));
    }
    const baseTags = new Set(bw.rawTags);
    const targetTags = new Set(tw.rawTags);
    for (const tag of tw.rawTags) {
      if (!baseTags.has(tag)) {
        weaponTagChanges.push(`+${tag}`);
      }
    }
    for (const tag of bw.rawTags) {
      if (!targetTags.has(tag)) {
        weaponTagChanges.push(`-${tag}`);
      }
    }
  }

  // Only emit WpnAcc if StrkAcc/BaseAcc didn't already explain the weapon accuracy change.
  if (
    weaponAccDeltas.length > 0 &&
    target.stats.StrkAcc - base.stats.StrkAcc === 0 &&
    target.stats.BaseAcc - base.stats.BaseAcc === 0
  ) {
    deltas.push(...new Set(weaponAccDeltas));
  }

  const uniqueTagChanges = [...new Set(weaponTagChanges)];
  for (const change of uniqueTagChanges) {
    deltas.push(`Tag:${change}`);
  }

  return { deltas, weaponTagChanges: uniqueTagChanges };
}

function getStockArchetypes(
  classes?: readonly StockClass[],
): Array<{ baseClass: StockClass; archetype: Exclude<ClassArchetype, 'Blank'>; name: string }> {
  const allowed = new Set<string>(classes ?? STOCK_CLASS_NAMES);
  const entries: Array<{
    baseClass: StockClass;
    archetype: Exclude<ClassArchetype, 'Blank'>;
    name: string;
  }> = [];

  for (const key of Object.keys(ARCHETYPE_REGISTRY) as Array<Exclude<ClassArchetype, 'Blank'>>) {
    const archClass = getArchetypeClass(key).toLowerCase();
    if (!allowed.has(archClass)) {
      continue;
    }
    entries.push({
      baseClass: archClass as StockClass,
      archetype: key,
      name: getArchetypeName(key),
    });
  }

  entries.sort((a, b) => {
    if (a.baseClass !== b.baseClass) {
      return a.baseClass.localeCompare(b.baseClass);
    }
    return a.name.localeCompare(b.name);
  });

  return entries;
}

function featHasConditionalText(feat: FeatRecord): boolean {
  return feat.features.some((f) => CONDITIONAL_TEXT_PATTERN.test(f.descriptionRaw));
}

function sanitizeCell(value: string): string {
  return value.replace(/\|/g, '/');
}

function formatDeltasCell(deltas: readonly string[]): string {
  return deltas.length > 0 ? sanitizeCell(deltas.join(', ')) : '-';
}

/**
 * Audits all stock class archetypes (isolated against Blank/Blank/Blank) across
 * unarmored, medium, and heavy armor loadouts for the requested levels.
 */
export function auditArchetypePassives(options: {
  levels: readonly number[];
  classes?: readonly StockClass[];
  combatState: BuildCombatState;
}): ArchetypeAuditRow[] {
  const archetypes = getStockArchetypes(options.classes);
  const armorConfigs: readonly { key: 'unarmored' | 'medium' | 'heavy'; tier: ArmorTier }[] = [
    { key: 'unarmored', tier: 'none' },
    { key: 'medium', tier: 'medium' },
    { key: 'heavy', tier: 'heavy' },
  ];

  const baselineCache = new Map<string, BuildCapture>();
  const getBaseline = (baseClass: StockClass, level: number, tier: ArmorTier): BuildCapture => {
    const cacheKey = `${baseClass}:${level}:${tier}`;
    const existing = baselineCache.get(cacheKey);
    if (existing) {
      return existing;
    }
    const spec = composeBuildSpec({
      baseClass,
      level,
      archetypes: ['Blank', 'Blank', 'Blank'],
      isolateArchetypes: true,
      bodyArmor: tier,
      shield: 'none',
    });
    const capture = evaluateBuild(spec, options.combatState);
    baselineCache.set(cacheKey, capture);
    return capture;
  };

  const rows: ArchetypeAuditRow[] = [];
  for (const level of options.levels) {
    for (const entry of archetypes) {
      const resultsByArmor: Record<'unarmored' | 'medium' | 'heavy', string[]> = {
        unarmored: [],
        medium: [],
        heavy: [],
      };
      let activePassives = 0;

      for (const cfg of armorConfigs) {
        const base = getBaseline(entry.baseClass, level, cfg.tier);
        const spec = composeBuildSpec({
          baseClass: entry.baseClass,
          level,
          archetypes: [entry.archetype],
          isolateArchetypes: true,
          bodyArmor: cfg.tier,
          shield: 'none',
        });
        const target = evaluateBuild(spec, options.combatState);
        const { deltas } = computeCaptureDeltas(base, target);
        resultsByArmor[cfg.key] = deltas;
        if (cfg.key === 'unarmored') {
          activePassives = target.activePassives;
        }
      }

      rows.push({
        baseClass: entry.baseClass,
        archetype: entry.archetype,
        name: entry.name,
        level,
        unarmored: resultsByArmor.unarmored,
        medium: resultsByArmor.medium,
        heavy: resultsByArmor.heavy,
        activePassives,
      });
    }
  }

  return rows;
}

/**
 * Audits every feat in FEATS_DATA against a baseline build with no feats across
 * the requested levels.
 */
export function auditFeatPassives(options: {
  levels: readonly number[];
  baseClass: StockClass;
  bodyArmor: ArmorTier;
  shield: ArmorTier;
  weapons: readonly CanonicalWeaponName[];
  combatState: BuildCombatState;
}): FeatAuditRow[] {
  const baselineByLevel = new Map<number, BuildCapture>();
  for (const level of options.levels) {
    const spec = composeBuildSpec({
      baseClass: options.baseClass,
      level,
      bodyArmor: options.bodyArmor,
      shield: options.shield,
      weapons: options.weapons,
      feats: [],
    });
    baselineByLevel.set(level, evaluateBuild(spec, options.combatState));
  }

  const rows: FeatAuditRow[] = [];
  for (const feat of FEATS_DATA) {
    const deltasByLevel: Record<number, string[]> = {};
    const allWeaponTags = new Set<string>();

    for (const level of options.levels) {
      const base = baselineByLevel.get(level)!;
      const spec = composeBuildSpec({
        baseClass: options.baseClass,
        level,
        bodyArmor: options.bodyArmor,
        shield: options.shield,
        weapons: options.weapons,
        feats: [{ name: feat.name }],
      });
      const target = evaluateBuild(spec, options.combatState);
      const { deltas, weaponTagChanges } = computeCaptureDeltas(base, target);
      deltasByLevel[level] = deltas;
      for (const tag of weaponTagChanges) {
        allWeaponTags.add(tag);
      }
    }

    rows.push({
      name: feat.name,
      deltasByLevel,
      hasConditionalTag: featHasConditionalText(feat),
      ...(allWeaponTags.size > 0 ? { weaponTags: [...allWeaponTags].join(', ') } : {}),
    });
  }

  return rows;
}

/**
 * Formats archetype and/or feat passive audit results as aligned Markdown tables.
 */
export function formatPassiveAuditMarkdown(result: {
  archetypes?: readonly ArchetypeAuditRow[];
  feats?: readonly FeatAuditRow[];
  levels: readonly number[];
  combatState: BuildCombatState;
}): string {
  const lines: string[] = [
    '# Passive Audit Report',
    '',
    `- Levels: \`${result.levels.join(', ')}\``,
    `- Combat state: \`${result.combatState}\``,
  ];

  if (result.archetypes) {
    lines.push(
      '',
      `## Archetypes (${result.archetypes.length} rows)`,
      '',
      ...formatAlignedMarkdownTable(
        [
          { header: 'Class', align: 'left' },
          { header: 'Archetype', align: 'left' },
          { header: 'Lvl', align: 'right' },
          { header: 'Active', align: 'right' },
          { header: 'Unarmored', align: 'left' },
          { header: 'Medium', align: 'left' },
          { header: 'Heavy', align: 'left' },
        ],
        result.archetypes.map((row) => [
          sanitizeCell(row.baseClass),
          sanitizeCell(row.name),
          String(row.level),
          String(row.activePassives),
          formatDeltasCell(row.unarmored),
          formatDeltasCell(row.medium),
          formatDeltasCell(row.heavy),
        ]),
      ),
    );
  }

  if (result.feats) {
    const columns = [
      { header: 'Feat', align: 'left' as const },
      ...result.levels.map((lvl) => ({ header: `L${lvl}`, align: 'left' as const })),
      { header: 'Cond', align: 'left' as const },
      { header: 'Weapon Tags', align: 'left' as const },
    ];
    lines.push(
      '',
      `## Feats (${result.feats.length} feats)`,
      '',
      ...formatAlignedMarkdownTable(
        columns,
        result.feats.map((row) => [
          sanitizeCell(row.name),
          ...result.levels.map((lvl) => formatDeltasCell(row.deltasByLevel[lvl] ?? [])),
          row.hasConditionalTag ? 'yes' : 'no',
          row.weaponTags ? sanitizeCell(row.weaponTags) : '-',
        ]),
      ),
    );
  }

  lines.push('');
  return lines.join('\n');
}

function parseMode(raw: string): PassiveAuditMode {
  const trimmed = raw.trim().toLowerCase() as PassiveAuditMode;
  if (!VALID_MODES.includes(trimmed)) {
    throw new Error(`Invalid --mode "${raw}". Expected one of: ${VALID_MODES.join(', ')}.`);
  }
  return trimmed;
}

function parseArmorTier(raw: string, flagName: string): ArmorTier {
  const trimmed = raw.trim().toLowerCase() as ArmorTier;
  if (!ARMOR_TIERS.includes(trimmed)) {
    throw new Error(`Invalid ${flagName} "${raw}". Expected one of: ${ARMOR_TIERS.join(', ')}.`);
  }
  return trimmed;
}

function parseClassesCsv(raw: string): StockClass[] {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'all') {
    return [...STOCK_CLASS_NAMES];
  }
  const parsed = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean) as StockClass[];
  if (parsed.length === 0) {
    throw new Error(`Invalid --class "${raw}".`);
  }
  for (const cls of parsed) {
    if (!STOCK_CLASS_NAMES.includes(cls)) {
      throw new Error(
        `Unknown class "${cls}" in --class. Expected one of: ${STOCK_CLASS_NAMES.join(', ')}, or "all".`,
      );
    }
  }
  return parsed;
}

function parseWeaponsCsv(raw: string): CanonicalWeaponName[] {
  const parsed = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean) as CanonicalWeaponName[];
  if (parsed.length === 0) {
    throw new Error(`Invalid --weapons "${raw}".`);
  }
  return parsed;
}

function main(): void {
  const program = new Command();
  program
    .name('audit_passives')
    .description('Audit compiled passive stat deltas for archetypes and feats.')
    .option('--mode <mode>', 'Audit mode: all, archetypes, or feats', 'all')
    .option('--levels <csv>', 'Comma-separated levels', '12,20')
    .option('--class <csv>', 'Stock class(es) for archetypes, or base class for feats')
    .option('--body-armor <tier>', 'Body armor tier for feat audit', 'none')
    .option('--shield <tier>', 'Shield tier for feat audit', 'none')
    .option('--weapons <csv>', 'Comma-separated weapons for feat audit', 'greataxe')
    .option('--combat-state <state>', 'baseline or in_combat', 'in_combat')
    .option('--out-md <path>', 'Write Markdown report to file path');

  program.parse(process.argv);
  const opts = program.opts();

  const mode = parseMode(String(opts.mode));
  const levels = parseLevelsCsv(String(opts.levels));
  const combatState = parseCombatState(String(opts.combatState));
  const classes = opts.class !== undefined ? parseClassesCsv(String(opts.class)) : undefined;
  const bodyArmor = parseArmorTier(String(opts.bodyArmor), '--body-armor');
  const shield = parseArmorTier(String(opts.shield), '--shield');
  const weapons = parseWeaponsCsv(String(opts.weapons));

  const archetypes =
    mode === 'all' || mode === 'archetypes'
      ? auditArchetypePassives({ levels, classes, combatState })
      : undefined;
  const feats =
    mode === 'all' || mode === 'feats'
      ? auditFeatPassives({
          levels,
          baseClass: classes?.[0] ?? 'fighter',
          bodyArmor,
          shield,
          weapons,
          combatState,
        })
      : undefined;

  const markdown = formatPassiveAuditMarkdown({ archetypes, feats, levels, combatState });

  if (opts.outMd) {
    const outPath = path.resolve(String(opts.outMd));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, markdown, 'utf8');
    console.log(`Wrote passive audit report to ${outPath}`);
  } else {
    console.log(markdown);
  }
}

if (require.main === module) {
  main();
}
