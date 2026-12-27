/**
 * Thin CLI entrypoint for the Rise rules corpus audit.
 * Usage: npm.cmd run audit:rules -- [--cluster-unparsed] [--min-count <n>] [--json]
 */

import { formatAuditReport, runRulesAudit } from '@src/scripts/audit_rules';

function parseArgs(argv: readonly string[]): {
  clusterUnparsed: boolean;
  minCount: number;
  json: boolean;
} {
  let clusterUnparsed = false;
  let minCount = 2;
  let json = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--cluster-unparsed') {
      clusterUnparsed = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--min-count') {
      const next = argv[i + 1];
      const parsed = next ? Number.parseInt(next, 10) : Number.NaN;
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --min-count value: "${next ?? ''}"`);
      }
      minCount = parsed;
      i++;
    }
  }

  return { clusterUnparsed, minCount, json };
}

const args = parseArgs(process.argv.slice(2));
const report = runRulesAudit();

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
