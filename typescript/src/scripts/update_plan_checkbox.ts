import fs from 'fs';
import path from 'path';

function main(): void {
  const args = process.argv.slice(2);
  let uncheck = false;
  const positional: string[] = [];

  for (const arg of args) {
    if (arg === '--uncheck') {
      uncheck = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: tsx src/scripts/update_plan_checkbox.ts [--uncheck] <plan-file> <match-substring>',
      );
      process.exit(0);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length !== 2) {
    console.error('Expected <plan-file> and <match-substring>.');
    process.exit(1);
  }

  const [fileArg, matchText] = positional;
  const filePath = path.resolve(fileArg);
  if (!fs.existsSync(filePath)) {
    console.error(`Plan file not found: ${filePath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);

  const checkboxRe = /^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/;
  const matches: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (checkboxRe.test(lines[i]) && lines[i].includes(matchText)) {
      matches.push(i);
    }
  }

  if (matches.length === 0) {
    console.error(`No checkbox line matched "${matchText}" in ${fileArg}.`);
    process.exit(1);
  }
  if (matches.length > 1) {
    console.error(`Ambiguous match (${matches.length} lines) for "${matchText}" in ${fileArg}:`);
    for (const idx of matches) {
      console.error(`  L${idx + 1}: ${lines[idx]}`);
    }
    process.exit(1);
  }

  const targetIdx = matches[0];
  const m = checkboxRe.exec(lines[targetIdx])!;
  const newState = uncheck ? ' ' : 'x';
  lines[targetIdx] = `${m[1]}[${newState}]${m[3]}`;

  fs.writeFileSync(filePath, lines.join(eol), 'utf8');
  console.log(`Updated line ${targetIdx + 1}: ${lines[targetIdx]}`);
}

main();
