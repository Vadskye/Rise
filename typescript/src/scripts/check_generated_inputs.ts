import fs from 'fs';
import path from 'path';
import { stripLatexComments } from './lint_latex';

export interface GeneratedInputIssue {
  bookEntry: string;
  sourceFile: string;
  inputTarget: string;
  resolvedPath: string;
  reason: 'missing' | 'empty';
}

export interface BookEntrypoint {
  bookDir: string;
  entryTex: string;
}

const REPO_ROOT = path.resolve(__dirname, '../../..');

export const DEFAULT_BOOK_ENTRYPOINTS: readonly BookEntrypoint[] = [
  { bookDir: 'core_book', entryTex: 'Rise.tex' },
  { bookDir: 'core_book', entryTex: 'TomeOfGuidance.tex' },
  { bookDir: 'comprehensive_codex', entryTex: 'ComprehensiveCodex.tex' },
];

const INPUT_CMD_RE = /\\(?:input|include)\{([^}]+)\}/g;

function ensureTexExtension(target: string): string {
  return target.endsWith('.tex') ? target : `${target}.tex`;
}

/**
 * Extracts all non-commented \input{...} and \include{...} targets from TeX content.
 */
export function findInputs(texContent: string): string[] {
  const targets: string[] = [];
  for (const rawLine of texContent.split(/\r?\n/)) {
    const line = stripLatexComments(rawLine);
    if (!line.trim()) {
      continue;
    }
    const re = new RegExp(INPUT_CMD_RE.source, INPUT_CMD_RE.flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(line)) !== null) {
      const target = match[1].trim();
      if (target) {
        targets.push(target);
      }
    }
  }
  return targets;
}

/**
 * Extracts all non-commented \input{generated/...} and \include{generated/...}
 * targets from TeX content.
 */
export function findGeneratedInputs(texContent: string): string[] {
  return findInputs(texContent).filter((target) => {
    const normalized = target.replace(/\\/g, '/');
    return normalized.startsWith('generated/') || normalized.includes('/generated/');
  });
}

function resolveInputPath(bookDir: string, currentFile: string, target: string): string {
  const withExt = ensureTexExtension(target.replace(/\\/g, '/'));
  const relativeToBook = path.resolve(bookDir, withExt);
  if (fs.existsSync(relativeToBook)) {
    return relativeToBook;
  }
  const relativeToCurrent = path.resolve(path.dirname(currentFile), withExt);
  if (fs.existsSync(relativeToCurrent)) {
    return relativeToCurrent;
  }
  // Default to book-relative path for reporting missing generated/ files.
  return relativeToBook;
}

/**
 * Recursively follows \input/\include from a book entrypoint and reports any
 * referenced generated/*.tex files that are missing or 0 bytes.
 */
export function validateGeneratedInputs(bookDir: string, entryTex: string): GeneratedInputIssue[] {
  const absBookDir = path.resolve(bookDir);
  const absEntry = path.resolve(absBookDir, entryTex);
  const bookEntryLabel = `${path.basename(absBookDir)}/${entryTex}`;
  const issues: GeneratedInputIssue[] = [];
  const visited = new Set<string>();
  const checkedGenerated = new Set<string>();

  const walk = (filePath: string) => {
    const normalizedFile = path.resolve(filePath);
    if (visited.has(normalizedFile) || !fs.existsSync(normalizedFile)) {
      return;
    }
    visited.add(normalizedFile);

    const content = fs.readFileSync(normalizedFile, 'utf8');
    for (const target of findInputs(content)) {
      const normalizedTarget = target.replace(/\\/g, '/');
      const resolved = resolveInputPath(absBookDir, normalizedFile, normalizedTarget);
      const isGenerated =
        normalizedTarget.startsWith('generated/') || normalizedTarget.includes('/generated/');

      if (isGenerated) {
        if (!checkedGenerated.has(resolved)) {
          checkedGenerated.add(resolved);
          if (!fs.existsSync(resolved)) {
            issues.push({
              bookEntry: bookEntryLabel,
              sourceFile: path.relative(absBookDir, normalizedFile).replace(/\\/g, '/'),
              inputTarget: normalizedTarget,
              resolvedPath: resolved,
              reason: 'missing',
            });
          } else {
            const stat = fs.statSync(resolved);
            if (stat.size === 0) {
              issues.push({
                bookEntry: bookEntryLabel,
                sourceFile: path.relative(absBookDir, normalizedFile).replace(/\\/g, '/'),
                inputTarget: normalizedTarget,
                resolvedPath: resolved,
                reason: 'empty',
              });
            }
          }
        }
        continue;
      }

      if (normalizedTarget.startsWith('..') && !resolved.startsWith(absBookDir)) {
        // Still recurse into shared non-lib tex if present (skip lib/ preamble files).
        if (resolved.includes(`${path.sep}lib${path.sep}`)) {
          continue;
        }
      }

      walk(resolved);
    }
  };

  walk(absEntry);
  return issues;
}

function main(): void {
  const allIssues: GeneratedInputIssue[] = [];
  for (const { bookDir, entryTex } of DEFAULT_BOOK_ENTRYPOINTS) {
    allIssues.push(...validateGeneratedInputs(path.join(REPO_ROOT, bookDir), entryTex));
  }

  if (allIssues.length === 0) {
    console.log(
      `[check:generated] OK — all generated inputs referenced by ${DEFAULT_BOOK_ENTRYPOINTS.length} book entrypoint(s) exist and are non-empty.`,
    );
    return;
  }

  console.error(
    `[check:generated] FAILED — ${allIssues.length} missing or empty generated input(s):`,
  );
  for (const issue of allIssues) {
    const relResolved = path.relative(REPO_ROOT, issue.resolvedPath).replace(/\\/g, '/');
    console.error(
      `  [${issue.reason}] ${relResolved} (included by ${issue.bookEntry} -> ${issue.sourceFile})`,
    );
  }
  console.error('Run "npm --prefix typescript run rtgen" (or "bin/rtgen") to regenerate.');
  process.exit(1);
}

const invokedBase =
  typeof process !== 'undefined' && process.argv[1] ? path.basename(process.argv[1]) : '';
if (
  require.main === module ||
  invokedBase === 'check_generated_inputs.ts' ||
  invokedBase === 'check_generated_inputs.js'
) {
  main();
}
