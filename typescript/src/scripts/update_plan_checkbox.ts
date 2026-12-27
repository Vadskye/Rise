import fs from 'fs';
import path from 'path';

export interface CheckboxUpdateResult {
  content: string;
  updated: { lineNumber: number; line: string }[];
}

export function updateCheckboxes(
  raw: string,
  matchTexts: string[],
  uncheck: boolean,
  fileLabel = 'plan file',
): CheckboxUpdateResult {
  if (matchTexts.length === 0) {
    throw new Error('Expected at least one <match-substring>.');
  }

  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);
  const checkboxRe = /^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/;
  const matchedLineToQuery = new Map<number, string>();
  const targets: number[] = [];

  for (const matchText of matchTexts) {
    const matches: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (checkboxRe.test(lines[i]) && lines[i].includes(matchText)) {
        matches.push(i);
      }
    }

    if (matches.length === 0) {
      throw new Error(`No checkbox line matched "${matchText}" in ${fileLabel}.`);
    }
    if (matches.length > 1) {
      const details = matches.map((idx) => `  L${idx + 1}: ${lines[idx]}`).join('\n');
      throw new Error(
        `Ambiguous match (${matches.length} lines) for "${matchText}" in ${fileLabel}:\n${details}`,
      );
    }

    const targetIdx = matches[0];
    const existingQuery = matchedLineToQuery.get(targetIdx);
    if (existingQuery !== undefined) {
      throw new Error(
        `Multiple substrings ("${existingQuery}" and "${matchText}") matched the same line L${targetIdx + 1} in ${fileLabel}.`,
      );
    }
    matchedLineToQuery.set(targetIdx, matchText);
    targets.push(targetIdx);
  }

  const newState = uncheck ? ' ' : 'x';
  const updated: { lineNumber: number; line: string }[] = [];
  for (const targetIdx of targets) {
    const m = checkboxRe.exec(lines[targetIdx])!;
    lines[targetIdx] = `${m[1]}[${newState}]${m[3]}`;
    updated.push({ lineNumber: targetIdx + 1, line: lines[targetIdx] });
  }

  return { content: lines.join(eol), updated };
}

function main(): void {
  const args = process.argv.slice(2);
  let uncheck = false;
  const positional: string[] = [];

  for (const arg of args) {
    if (arg === '--uncheck') {
      uncheck = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: tsx src/scripts/update_plan_checkbox.ts [--uncheck] <plan-file> <match-substring>...',
      );
      process.exit(0);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length < 2) {
    console.error('Expected <plan-file> and at least one <match-substring>.');
    process.exit(1);
  }

  const [fileArg, ...matchTexts] = positional;
  const filePath = path.resolve(fileArg);
  if (!fs.existsSync(filePath)) {
    console.error(`Plan file not found: ${filePath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  let result: CheckboxUpdateResult;
  try {
    result = updateCheckboxes(raw, matchTexts, uncheck, fileArg);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  fs.writeFileSync(filePath, result.content, 'utf8');
  for (const item of result.updated) {
    console.log(`Updated line ${item.lineNumber}: ${item.line}`);
  }
}

if (require.main === module) {
  main();
}
