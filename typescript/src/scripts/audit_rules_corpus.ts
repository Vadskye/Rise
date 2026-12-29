/**
 * Thin CLI entrypoint for the Rise rules corpus audit.
 * Usage: npm.cmd run audit:rules -- [--corpus <kind>] [--build <name>] [--unit <unitKey>] [--coverage | --stats | --summary | --unparsed] [--filter <regex> | --terms <csv> | --names <csv>] [--cluster] [--limit <n>] [--cluster-unparsed] [--min-count <n>] [--out <path>] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  formatAuditReport,
  formatCompactAuditSummary,
  parseAuditCliArgs,
  runRulesAudit,
} from '@src/scripts/audit_rules';
import {
  collectSixCorpusCoverage,
  formatSixCorpusCoverage,
} from '@src/scripts/audit_rules_coverage';
import {
  collectActiveAbilityStats,
  formatActiveAbilityStats,
} from '@src/scripts/audit_rules_stats';
import {
  collectUnparsedAbilityUnits,
  formatUnparsedAuditReport,
} from '@src/scripts/audit_rules_unparsed';

function main(): void {
  const args = parseAuditCliArgs(process.argv.slice(2));
  const report = runRulesAudit({
    ...(args.corpus !== undefined ? { corpus: args.corpus } : {}),
    ...(args.build !== undefined ? { buildName: args.build } : {}),
    ...(args.unit !== undefined ? { unitKey: args.unit } : {}),
  });

  let output: string;
  if (args.coverage) {
    const coverage = collectSixCorpusCoverage(report.units, {
      limit: args.limit,
    });
    output = args.json ? JSON.stringify(coverage, null, 2) : formatSixCorpusCoverage(coverage);
  } else if (args.stats) {
    const stats = collectActiveAbilityStats(report.units);
    output = args.json ? JSON.stringify(stats, null, 2) : formatActiveAbilityStats(stats);
  } else if (args.summary) {
    if (args.json) {
      const compactSummary = {
        counts: report.counts,
        corpusSummaries: report.corpusSummaries,
        duplicateUnitKeys: report.duplicateUnitKeys,
        missingFunctionsLikeBases: report.missingFunctionsLikeBases,
        excludedFunctionsLikeGaps: report.excludedFunctionsLikeGaps,
        unclassifiedUnitKeys: report.unclassifiedUnitKeys,
        ruleOfTwoWarnings: report.ruleOfTwoWarnings,
        ...(report.filters !== undefined ? { filters: report.filters } : {}),
        hasFailures: report.hasFailures,
      };
      output = JSON.stringify(compactSummary, null, 2);
    } else {
      output = formatCompactAuditSummary(report);
    }
  } else if (args.unparsed) {
    const summary = collectUnparsedAbilityUnits(report.units, {
      ...(args.filter !== undefined ? { filter: args.filter } : {}),
      ...(args.terms !== undefined ? { terms: args.terms } : {}),
      ...(args.names !== undefined ? { names: args.names } : {}),
      ...(args.cluster ? { cluster: true } : {}),
      minCount: args.minCount,
      limit: args.limit,
    });
    output = args.json ? JSON.stringify(summary, null, 2) : formatUnparsedAuditReport(summary);
  } else if (args.json) {
    const { units: _units, parheadRecords: _parheads, ...summary } = report;
    output = JSON.stringify(summary, null, 2);
  } else {
    output = formatAuditReport(report, {
      clusterUnparsed: args.clusterUnparsed,
      minCount: args.minCount,
    });
  }

  if (args.out !== undefined) {
    const outPath = path.resolve(args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const content = `${output.replace(/\r\n/g, '\n').trimEnd()}\n`;
    fs.writeFileSync(outPath, content, 'utf8');
    console.log(`Wrote ${args.out} (${Buffer.byteLength(content, 'utf8')} bytes)`);
  } else {
    console.log(output);
  }

  if (report.hasFailures) {
    process.exit(1);
  }
}

main();
