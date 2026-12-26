import fs from 'fs';
import path from 'path';

interface ParsedLatexError {
  logFile: string;
  line: number;
  message: string;
  activeFile: string | null;
  isGenerated: boolean;
  context: string[];
}

const REPO_ROOT = path.resolve(__dirname, '../../..');

const DEFAULT_LOGS = [
  'comprehensive_codex/latex.out/ComprehensiveCodex.log',
  'core_book/latex.out/Rise.log',
  'core_book/latex.out/TomeOfGuidance.log',
  'html_book/latex.out/Omnibook.log',
];

function updateFileStack(line: string, stack: string[]): void {
  // pdflatex opens included files with `(<path>` and closes them with `)`.
  // Walk parens sequentially; keep the heuristic conservative for real TeX file paths.
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '(') {
      const rest = line.slice(i + 1);
      const match = /^([./\\a-zA-Z0-9_-][^\s()[\]{}]*)/.exec(rest);
      if (
        match &&
        (match[1].includes('/') || match[1].includes('\\') || /\.[a-z]{2,4}$/i.test(match[1]))
      ) {
        stack.push(match[1]);
        i += 1 + match[1].length;
        continue;
      }
      stack.push('');
    } else if (ch === ')' && stack.length > 0) {
      stack.pop();
    }
    i++;
  }
}

function getActiveFile(stack: string[]): string | null {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i]) {
      return stack[i];
    }
  }
  return null;
}

export function parseLatexLog(logPath: string): ParsedLatexError[] {
  const relLog = path.relative(REPO_ROOT, logPath).replace(/\\/g, '/');
  const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/);
  const errors: ParsedLatexError[] = [];
  const stack: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('!')) {
      const activeFile = getActiveFile(stack);
      const isGenerated = Boolean(
        activeFile && /(?:^|[/\\])generated(?:[/\\]|$)/i.test(activeFile),
      );
      const context: string[] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 7); j++) {
        if (lines[j].startsWith('!')) {
          break;
        }
        context.push(lines[j]);
        if (/^l\.\d+/.test(lines[j])) {
          if (j + 1 < lines.length) {
            context.push(lines[j + 1]);
          }
          break;
        }
      }
      errors.push({
        logFile: relLog,
        line: i + 1,
        message: line,
        activeFile,
        isGenerated,
        context,
      });
    }
    updateFileStack(line, stack);
  }

  return errors;
}

function main(): void {
  const args = process.argv.slice(2);
  let jsonMode = false;
  const requested: string[] = [];

  for (const arg of args) {
    if (arg === '--json') {
      jsonMode = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: tsx src/scripts/parse_latex_log.ts [--json] [log-file ...]');
      process.exit(0);
    } else {
      requested.push(arg);
    }
  }

  const logPaths =
    requested.length > 0
      ? requested.map((p) => path.resolve(p))
      : DEFAULT_LOGS.map((rel) => path.join(REPO_ROOT, rel)).filter((abs) => fs.existsSync(abs));

  if (logPaths.length === 0) {
    console.log('No LaTeX log files found to inspect.');
    process.exit(0);
  }

  const allErrors: ParsedLatexError[] = [];
  for (const logPath of logPaths) {
    if (!fs.existsSync(logPath)) {
      console.error(`Log file not found: ${logPath}`);
      process.exit(1);
    }
    allErrors.push(...parseLatexLog(logPath));
  }

  if (jsonMode) {
    console.log(
      JSON.stringify(
        { logsScanned: logPaths.length, errorCount: allErrors.length, errors: allErrors },
        null,
        2,
      ),
    );
  } else if (allErrors.length === 0) {
    console.log(`Scanned ${logPaths.length} log file(s): 0 LaTeX errors found.`);
  } else {
    console.log(
      `Scanned ${logPaths.length} log file(s): ${allErrors.length} LaTeX error(s) found.\n`,
    );
    for (const err of allErrors) {
      const origin = err.activeFile ?? '(unknown file)';
      const genNote = err.isGenerated ? ' [GENERATED — edit source, not generated/]' : '';
      console.log(`${err.logFile}:${err.line} in ${origin}${genNote}`);
      console.log(`  ${err.message}`);
      for (const ctx of err.context) {
        console.log(`  ${ctx}`);
      }
      console.log();
    }
  }

  if (allErrors.length > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
