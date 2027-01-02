import type { BuildComponentSelection } from '@src/builds/components/types';
import type { CombatantTurnDamageStats } from '@src/combat/combat_types';
import { getCellDpr } from './analysis';
import {
  DEFAULT_ELITE_ROLE,
  STANDARD_MONSTER_PARTY_ROLES,
  type BenchmarkCellResult,
  type BenchmarkReport,
} from './types';

export const ATTRIBUTE_SHORTHAND: Record<string, string> = {
  strength: 'Str',
  dexterity: 'Dex',
  constitution: 'Con',
  intelligence: 'Int',
  perception: 'Per',
  willpower: 'Wil',
  other: 'Other',
};

// Single source of truth for component build display names; intentionally avoids '|' so Markdown tables stay valid.
export const BUILD_NAME_SEPARATOR = ' · ';

export const MAX_ABILITIES_COLUMN_WIDTH = 70;

export function formatBuildName(selection: BuildComponentSelection): string {
  const parts = [
    selection.baseClass.charAt(0).toUpperCase() + selection.baseClass.slice(1),
    selection.focusAttributes
      ? `${ATTRIBUTE_SHORTHAND[selection.focusAttributes[0]]}/${ATTRIBUTE_SHORTHAND[selection.focusAttributes[1]]}`
      : '',
    selection.archetypes && selection.archetypes.length > 0
      ? `${selection.isolateArchetypes === true ? 'iso:' : ''}${selection.archetypes.join('+')}`
      : '',
    selection.bodyArmor ? `armor:${selection.bodyArmor}` : '',
    selection.shield ? `shield:${selection.shield}` : '',
    selection.weapons !== undefined
      ? `wpn:${selection.weaponGroup?.replace(' weapons', '') ?? (selection.weapons.join('+') || 'none')}`
      : '',
    selection.abilities ? `ab:${selection.abilities}` : '',
    selection.feats !== undefined
      ? selection.feats.length === 0
        ? 'feat:none'
        : `feat:${selection.feats.map((f) => (f.subChoice ? `${f.name}(${f.subChoice})` : f.name)).join('+')}`
      : '',
  ].filter(Boolean);
  return parts.join(BUILD_NAME_SEPARATOR);
}

export function fmtCvPct(variance: CombatantTurnDamageStats | undefined): string {
  return variance === undefined ? '-' : `${variance.cvPct.toFixed(0)}%`;
}

export function fmtAccPct(hitRate: number | undefined): string {
  return hitRate === undefined ? '-' : `${hitRate.toFixed(1)}%`;
}

export function fmtStandardActions(
  actions: BenchmarkCellResult['standardActions'],
  maxWidth: number = MAX_ABILITIES_COLUMN_WIDTH,
): string {
  if (!actions || actions.length === 0) {
    return '-';
  }
  const formatted = actions
    .filter((entry) => entry.usagePct > 1)
    .map((entry) => {
      const pct = entry.usagePct >= 0.5 ? `${Math.round(entry.usagePct)}%` : '<1%';
      return `${entry.ability} (${pct})`;
    });
  const full = formatted.join(', ');
  if (full.length <= maxWidth) {
    return full;
  }

  const ellipsis = '...';
  const suffix = `, ${ellipsis}`;
  const kept: string[] = [];
  let currentLength = 0;

  for (const item of formatted) {
    const nextLength = kept.length === 0 ? item.length : currentLength + 2 + item.length;
    if (nextLength + suffix.length > maxWidth) {
      break;
    }
    kept.push(item);
    currentLength = nextLength;
  }

  if (kept.length === 0) {
    return `${full.slice(0, Math.max(0, maxWidth - ellipsis.length))}${ellipsis}`;
  }
  return `${kept.join(', ')}${suffix}`;
}

type TableColumnAlign = 'left' | 'right';

export interface TableColumnSpec {
  header: string;
  align: TableColumnAlign;
}

export function formatAlignedMarkdownTable(columns: TableColumnSpec[], rows: string[][]): string[] {
  const widths = columns.map((col, idx) =>
    Math.max(3, col.header.length, ...rows.map((row) => row[idx].length)),
  );
  const padCell = (value: string, width: number, align: TableColumnAlign) =>
    align === 'right' ? value.padStart(width) : value.padEnd(width);
  const formatRow = (cells: string[]) =>
    `| ${cells.map((cell, idx) => padCell(cell, widths[idx], columns[idx].align)).join(' | ')} |`;
  const separator = `| ${widths
    .map((width, idx) =>
      columns[idx].align === 'right' ? `${'-'.repeat(width - 1)}:` : `:${'-'.repeat(width - 1)}`,
    )
    .join(' | ')} |`;

  return [formatRow(columns.map((col) => col.header)), separator, ...rows.map(formatRow)];
}

/**
 * Renders a concise markdown summary of the benchmark report and flagged outliers.
 */
export function buildMarkdownSummary(report: BenchmarkReport): string {
  const totalCompatWarnings = report.cells.reduce((sum, c) => sum + (c.warningCount ?? 0), 0);
  const lines: string[] = [
    '# Combat Benchmark',
    '',
    `- Seed: \`${report.seed}\``,
    `- Iterations: \`${report.iterations}\``,
    report.buildGroups ? `- Build groups: '${report.buildGroups.join(', ')}'` : '',
    report.levels ? `- Levels: \`${report.levels.join(', ')}\`` : '',
    report.encounter ? `- Encounter: \`${report.encounter}\`` : '',
    report.monsterRoles
      ? `- Monster roles: \`${report.monsterRoles.join(', ')}\``
      : `- Monster roles: \`standard party (${STANDARD_MONSTER_PARTY_ROLES.join(', ')}) + elite ${DEFAULT_ELITE_ROLE}\``,
    report.combatState !== undefined && report.combatState !== 'in_combat'
      ? `- Combat state: \`${report.combatState}\``
      : '',
    report.passiveOnly === true ? `- Passive only: \`true\`` : '',
    `- Pipeline: \`compiler\``,
    `- DPR: damage per acting combatant turn`,
    `- Thresholds: high DPR >= \`${report.thresholds.highDprRatio}\`, severe DPR >= \`${report.thresholds.severeDprRatio}\`, fast kill <= \`${report.thresholds.fastTtkRatio}\``,
    `- Cells: \`${report.cells.length}\` | Flagged outlier cells: \`${report.outliers.length}\`${totalCompatWarnings > 0 ? ` | Compatibility warnings: \`${totalCompatWarnings}\`` : ''}`,
    `- Runtime: \`${(report.durationMs / 1000).toFixed(2)}s\``,
    '',
  ].filter(Boolean);

  if (report.warnings.length > 0) {
    lines.push('## Warnings', '');
    for (const warning of report.warnings) {
      lines.push(`- ${warning}`);
    }
    lines.push('');
  }

  const columns: TableColumnSpec[] = [
    { header: 'Build', align: 'left' },
    { header: 'Lvl', align: 'right' },
    { header: 'Encounter', align: 'left' },
    { header: 'Win%', align: 'right' },
    { header: 'Turns', align: 'right' },
    { header: 'DPR', align: 'right' },
    { header: 'CV%', align: 'right' },
    { header: 'Acc%', align: 'right' },
    { header: 'Abilities', align: 'left' },
  ];

  const fmtDpr = (cell: BenchmarkCellResult): string => getCellDpr(cell).toFixed(2);

  const rows = report.cells.map((cell) => [
    cell.buildName,
    String(cell.level),
    cell.encounter,
    `${cell.winRate.toFixed(1)}%`,
    cell.turns.average.toFixed(2),
    fmtDpr(cell),
    fmtCvPct(cell.damageVariance),
    fmtAccPct(cell.standardActionHitRate),
    fmtStandardActions(cell.standardActions),
  ]);

  lines.push('## Benchmark Results', '', ...formatAlignedMarkdownTable(columns, rows));

  lines.push('');
  if (report.outliers.length > 0) {
    lines.push('## Flagged Outliers', '');
    for (const cell of report.outliers) {
      const details = cell.flags.map((f) => `${f.kind} (${f.detail})`).join('; ');
      lines.push(`- **${cell.buildName}** [${cell.encounter}]: ${details}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
