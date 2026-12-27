import fs from 'fs';
import path from 'path';

export interface CheckboxUpdateResult {
  content: string;
  updated: { lineNumber: number; line: string }[];
}

export interface CheckboxUpdateOptions {
  all?: boolean;
  section?: string;
}

export function updateCheckboxes(
  raw: string,
  matchTexts: string[],
  uncheck: boolean,
  fileLabel = 'plan file',
  options: CheckboxUpdateOptions = {},
): CheckboxUpdateResult {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);
  const checkboxRe = /^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/;
  const headingRe = /^(#{1,6})\s+(.*)$/;
  const newState = uncheck ? ' ' : 'x';

  if (options.all && options.section !== undefined) {
    throw new Error('Flags --all and --section are mutually exclusive.');
  }

  if (options.all || options.section !== undefined) {
    if (matchTexts.length > 0) {
      throw new Error('Cannot combine <match-substring> arguments with --all or --section.');
    }

    let start = 0;
    let end = lines.length;
    if (options.section !== undefined) {
      if (!options.section.trim()) {
        throw new Error('Flag --section requires a non-empty heading substring.');
      }
      const headingIdx = lines.findIndex((line) => {
        const m = headingRe.exec(line);
        return m !== null && m[2].includes(options.section!);
      });
      if (headingIdx === -1) {
        throw new Error(`No heading matched "${options.section}" in ${fileLabel}.`);
      }
      const level = headingRe.exec(lines[headingIdx])![1].length;
      start = headingIdx + 1;
      for (let i = start; i < lines.length; i++) {
        const m = headingRe.exec(lines[i]);
        if (m && m[1].length <= level) {
          end = i;
          break;
        }
      }
    }

    const updated: { lineNumber: number; line: string }[] = [];
    for (let i = start; i < end; i++) {
      const m = checkboxRe.exec(lines[i]);
      if (m) {
        lines[i] = `${m[1]}[${newState}]${m[3]}`;
        updated.push({ lineNumber: i + 1, line: lines[i] });
      }
    }
    if (updated.length === 0) {
      const scope =
        options.section !== undefined ? `section "${options.section}" in ${fileLabel}` : fileLabel;
      throw new Error(`No checkbox lines found in ${scope}.`);
    }
    return { content: lines.join(eol), updated };
  }

  if (matchTexts.length === 0) {
    throw new Error('Expected at least one <match-substring> (or --all / --section <heading>).');
  }

  const matchedLineToQuery = new Map<number, string>();
  const targets: number[] = [];
  const errors: string[] = [];

  for (const matchText of matchTexts) {
    const matches: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (checkboxRe.test(lines[i]) && lines[i].includes(matchText)) {
        matches.push(i);
      }
    }

    if (matches.length === 0) {
      errors.push(`No checkbox line matched "${matchText}" in ${fileLabel}.`);
      continue;
    }
    if (matches.length > 1) {
      const details = matches.map((idx) => `  L${idx + 1}: ${lines[idx]}`).join('\n');
      errors.push(
        `Ambiguous match (${matches.length} lines) for "${matchText}" in ${fileLabel}:\n${details}`,
      );
      continue;
    }

    const targetIdx = matches[0];
    const existingQuery = matchedLineToQuery.get(targetIdx);
    if (existingQuery !== undefined) {
      errors.push(
        `Multiple substrings ("${existingQuery}" and "${matchText}") matched the same line L${targetIdx + 1} in ${fileLabel}.`,
      );
      continue;
    }
    matchedLineToQuery.set(targetIdx, matchText);
    targets.push(targetIdx);
  }

  if (errors.length > 0) {
    throw new Error(errors.join('\n'));
  }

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
  let all = false;
  let section: string | undefined;
  const positional: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--uncheck') {
      uncheck = true;
    } else if (arg === '--all') {
      all = true;
    } else if (arg === '--section') {
      if (i + 1 >= args.length) {
        console.error('Flag --section requires a <heading> argument.');
        process.exit(1);
      }
      section = args[++i];
    } else if (arg.startsWith('--section=')) {
      section = arg.slice('--section='.length);
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: tsx src/scripts/update_plan_checkbox.ts [--uncheck] [--all | --section <heading>] <plan-file> [match-substring...]',
      );
      process.exit(0);
    } else {
      positional.push(arg);
    }
  }

  const minPositional = all || section !== undefined ? 1 : 2;
  if (positional.length < minPositional) {
    console.error(
      all || section !== undefined
        ? 'Expected <plan-file>.'
        : 'Expected <plan-file> and at least one <match-substring> (or --all / --section <heading>).',
    );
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
    result = updateCheckboxes(raw, matchTexts, uncheck, fileArg, { all, section });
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
