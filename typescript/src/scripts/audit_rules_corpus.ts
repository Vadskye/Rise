/**
 * Thin CLI entrypoint for the Rise rules corpus audit.
 * Usage: npm.cmd run audit:rules -- [--corpus <kind>] [--build <name>] [--unit <unitKey>] [--cluster-unparsed] [--min-count <n>] [--json]
 */

import { formatAuditReport, parseAuditCliArgs, runRulesAudit } from '@src/scripts/audit_rules';

function main(): void {
  const args = parseAuditCliArgs(process.argv.slice(2));
  const report = runRulesAudit({
    ...(args.corpus !== undefined ? { corpus: args.corpus } : {}),
    ...(args.build !== undefined ? { buildName: args.build } : {}),
    ...(args.unit !== undefined ? { unitKey: args.unit } : {}),
  });

  if (args.json) {
    const { units: _units, parheadRecords: _parheads, ...summary } = report;
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      formatAuditReport(report, {
        clusterUnparsed: args.clusterUnparsed,
        minCount: args.minCount,
      }),
    );
  }

  if (report.hasFailures) {
    process.exit(1);
  }
}

main();
