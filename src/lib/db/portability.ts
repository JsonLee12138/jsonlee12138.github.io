/**
 * Static ANSI-SQL portability auditor for Cloudflare D1 migrations and `src/lib/db/*.ts`.
 * Rejects SQLite-specific syntax that breaks zero-rewrite PostgreSQL migration.
 */

export type ForbiddenSqlRule = "AUTOINCREMENT" | "ROWID" | "GLOB" | "MATCH" | "INSERT_OR_REPLACE";

export interface PortabilityViolation {
  file: string;
  line: number;
  rule: ForbiddenSqlRule;
  excerpt: string;
}

interface SqlRuleDefinition {
  rule: ForbiddenSqlRule;
  pattern: RegExp;
}

const FORBIDDEN_SQL_RULES: readonly SqlRuleDefinition[] = [
  { rule: "AUTOINCREMENT", pattern: /\bAUTOINCREMENT\b/gi },
  { rule: "ROWID", pattern: /\b(?:_?ROWID_|ROWID)\b/gi },
  { rule: "GLOB", pattern: /\bGLOB\b/gi },
  { rule: "MATCH", pattern: /\bMATCH\b/gi },
  { rule: "INSERT_OR_REPLACE", pattern: /\b(?:INSERT\s+OR\s+REPLACE|REPLACE\s+INTO)\b/gi },
];

const SQL_STATEMENT_HINT =
  /\b(?:SELECT\b[\s\S]*?\bFROM|INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE\b[\s\S]*?\bSET|DELETE\s+FROM|REPLACE\s+INTO|(?:CREATE|ALTER|DROP)\s+(?:TABLE|INDEX|VIEW|TRIGGER)|PRAGMA\s+[a-z_]|WHERE\s+(?:NOT\s+)?[a-z_"][a-z0-9_."]*\s*(?:=|!=|<>|<=?|>=?|\bIS\b|\bIN\b|\bNOT\b|\bLIKE\b|\bGLOB\b|\bMATCH\b)|ORDER\s+BY|GROUP\s+BY|INNER\s+JOIN|LEFT\s+JOIN|ON\s+CONFLICT|PRIMARY\s+KEY)\b/i;

const SQL_OPERATOR_HINT = /\b(?:GLOB|MATCH)\s+(?:\?\d*|[:@$][a-zA-Z0-9_]+|')/i;

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
    }
  }
  return line;
}

function lineExcerpt(text: string, index: number): string {
  const lineStart = text.lastIndexOf("\n", index - 1) + 1;
  const lineEndRaw = text.indexOf("\n", index);
  const lineEnd = lineEndRaw === -1 ? text.length : lineEndRaw;
  return text.slice(lineStart, lineEnd).trim();
}

/**
 * Replace SQL comments (`-- ...`, `/* ... *\/`) and single-quoted string literals
 * (`'...'`) with spaces while preserving newlines and double-quoted identifiers.
 */
function stripSqlCommentsAndLiterals(sql: string): string {
  const out: string[] = [];
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-line SQL comment
    if (ch === "-" && next === "-") {
      out.push("  ");
      i += 2;
      while (i < len && sql[i] !== "\n") {
        out.push(" ");
        i += 1;
      }
      continue;
    }

    // Block SQL comment
    if (ch === "/" && next === "*") {
      out.push("  ");
      i += 2;
      while (i < len && !(sql[i] === "*" && sql[i + 1] === "/")) {
        out.push(sql[i] === "\n" ? "\n" : " ");
        i += 1;
      }
      if (i < len) {
        out.push("  ");
        i += 2;
      }
      continue;
    }

    // Single-quoted SQL string literal (data, not SQL keywords)
    if (ch === "'") {
      out.push("'");
      i += 1;
      while (i < len) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out.push("  ");
            i += 2;
            continue;
          }
          out.push("'");
          i += 1;
          break;
        }
        out.push(sql[i] === "\n" ? "\n" : " ");
        i += 1;
      }
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out.join("");
}

interface RawViolation {
  index: number;
  rule: ForbiddenSqlRule;
  excerpt: string;
}

function findSqlViolations(sql: string): RawViolation[] {
  const sanitized = stripSqlCommentsAndLiterals(sql);
  const rawViolations: RawViolation[] = [];

  for (const { rule, pattern } of FORBIDDEN_SQL_RULES) {
    const regex = new RegExp(pattern.source, pattern.flags);
    let match: RegExpExecArray | null = regex.exec(sanitized);
    while (match !== null) {
      rawViolations.push({
        index: match.index,
        rule,
        excerpt: lineExcerpt(sql, match.index),
      });
      match = regex.exec(sanitized);
    }
  }

  return rawViolations;
}

/**
 * Audit a raw SQL string (e.g., a migration file) for forbidden SQLite-only syntax.
 */
export function auditSqlPortability(sql: string, file = "<sql>"): PortabilityViolation[] {
  return findSqlViolations(sql)
    .map((v) => ({
      file,
      line: lineNumberAt(sql, v.index),
      rule: v.rule,
      excerpt: v.excerpt,
    }))
    .sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}

interface ExtractedLiteral {
  text: string;
  sourceLines: number[];
}

const REGEX_PRECEDER_KEYWORDS = new Set([
  "return",
  "throw",
  "case",
  "in",
  "instanceof",
  "typeof",
  "void",
  "delete",
  "new",
  "await",
  "yield",
  "else",
  "do",
]);

function isRegexAllowedAfter(prevToken: string): boolean {
  if (prevToken === "" || REGEX_PRECEDER_KEYWORDS.has(prevToken)) {
    return true;
  }
  const lastChar = prevToken[prevToken.length - 1];
  return "([{:;,=!?&|+-*%^~<>".includes(lastChar);
}

const SIMPLE_ESCAPES: Record<string, string> = {
  n: "\n",
  r: "\r",
  t: "\t",
  b: "\b",
  f: "\f",
  v: "\v",
  "0": "\0",
  "'": "'",
  '"': '"',
  "`": "`",
  "\\": "\\",
};

function decodeJsEscape(
  source: string,
  backslashIdx: number,
  curLine: number,
): { char: string | null; nextIdx: number; nextLine: number } {
  const esc = source[backslashIdx + 1];
  if (esc === undefined) {
    return { char: null, nextIdx: backslashIdx + 1, nextLine: curLine };
  }
  if (esc === "\n") {
    return { char: null, nextIdx: backslashIdx + 2, nextLine: curLine + 1 };
  }
  if (esc === "\r") {
    const step = source[backslashIdx + 2] === "\n" ? 3 : 2;
    return { char: null, nextIdx: backslashIdx + step, nextLine: curLine + 1 };
  }
  if (esc in SIMPLE_ESCAPES) {
    return { char: SIMPLE_ESCAPES[esc], nextIdx: backslashIdx + 2, nextLine: curLine };
  }
  if (esc === "x") {
    const hex = source.slice(backslashIdx + 2, backslashIdx + 4);
    if (/^[0-9a-fA-F]{2}$/.test(hex)) {
      return {
        char: String.fromCharCode(Number.parseInt(hex, 16)),
        nextIdx: backslashIdx + 4,
        nextLine: curLine,
      };
    }
  }
  if (esc === "u") {
    if (source[backslashIdx + 2] === "{") {
      const endBrace = source.indexOf("}", backslashIdx + 3);
      if (endBrace !== -1) {
        const hex = source.slice(backslashIdx + 3, endBrace);
        if (/^[0-9a-fA-F]+$/.test(hex)) {
          return {
            char: String.fromCodePoint(Number.parseInt(hex, 16)),
            nextIdx: endBrace + 1,
            nextLine: curLine,
          };
        }
      }
    } else {
      const hex = source.slice(backslashIdx + 2, backslashIdx + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        return {
          char: String.fromCharCode(Number.parseInt(hex, 16)),
          nextIdx: backslashIdx + 6,
          nextLine: curLine,
        };
      }
    }
  }
  return { char: esc, nextIdx: backslashIdx + 2, nextLine: curLine };
}

function readQuotedString(
  source: string,
  startIdx: number,
  quote: "'" | '"',
  startLine: number,
): { literal: ExtractedLiteral; nextIdx: number; nextLine: number } {
  let i = startIdx + 1;
  let line = startLine;
  const chars: string[] = [];
  const sourceLines: number[] = [];

  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\") {
      const decoded = decodeJsEscape(source, i, line);
      if (decoded.char !== null) {
        chars.push(decoded.char);
        sourceLines.push(line);
      }
      i = decoded.nextIdx;
      line = decoded.nextLine;
      continue;
    }
    if (ch === quote) {
      return {
        literal: { text: chars.join(""), sourceLines },
        nextIdx: i + 1,
        nextLine: line,
      };
    }
    chars.push(ch);
    sourceLines.push(line);
    if (ch === "\n") {
      line += 1;
    }
    i += 1;
  }

  return {
    literal: { text: chars.join(""), sourceLines },
    nextIdx: i,
    nextLine: line,
  };
}

function skipRegexLiteral(
  source: string,
  startIdx: number,
  startLine: number,
): {
  nextIdx: number;
  nextLine: number;
} {
  let i = startIdx + 1;
  let line = startLine;
  let inClass = false;

  while (i < source.length) {
    const rc = source[i];
    if (rc === "\\") {
      i += 2;
      continue;
    }
    if (rc === "[") {
      inClass = true;
    } else if (rc === "]" && inClass) {
      inClass = false;
    } else if (rc === "/" && !inClass) {
      i += 1;
      while (i < source.length && /[a-z]/i.test(source[i])) {
        i += 1;
      }
      break;
    } else if (rc === "\n") {
      line += 1;
      i += 1;
      break;
    }
    i += 1;
  }

  return { nextIdx: i, nextLine: line };
}

function scanTypeScriptLiterals(source: string): ExtractedLiteral[] {
  const literals: ExtractedLiteral[] = [];
  let i = 0;
  let line = 1;
  let lastToken = "";

  const scanTemplate = (
    startIdx: number,
    startLine: number,
  ): { nextIdx: number; nextLine: number } => {
    let idx = startIdx + 1;
    let curLine = startLine;
    const chars: string[] = [];
    const sourceLines: number[] = [];

    while (idx < source.length) {
      const ch = source[idx];
      if (ch === "\\") {
        const decoded = decodeJsEscape(source, idx, curLine);
        if (decoded.char !== null) {
          chars.push(decoded.char);
          sourceLines.push(curLine);
        }
        idx = decoded.nextIdx;
        curLine = decoded.nextLine;
        continue;
      }
      if (ch === "`") {
        literals.push({ text: chars.join(""), sourceLines });
        return { nextIdx: idx + 1, nextLine: curLine };
      }
      if (ch === "$" && source[idx + 1] === "{") {
        const interpLine = curLine;
        for (const placeholderChar of [" ", "?", " "]) {
          chars.push(placeholderChar);
          sourceLines.push(interpLine);
        }
        idx += 2;
        let depth = 1;
        let exprToken = "";

        while (idx < source.length && depth > 0) {
          const inner = source[idx];
          if (inner === "\n") {
            curLine += 1;
            idx += 1;
            continue;
          }
          if (/\s/.test(inner)) {
            idx += 1;
            continue;
          }
          if (inner === "/" && source[idx + 1] === "/") {
            idx += 2;
            while (idx < source.length && source[idx] !== "\n") idx += 1;
            continue;
          }
          if (inner === "/" && source[idx + 1] === "*") {
            idx += 2;
            while (idx < source.length && !(source[idx] === "*" && source[idx + 1] === "/")) {
              if (source[idx] === "\n") curLine += 1;
              idx += 1;
            }
            if (idx < source.length) idx += 2;
            continue;
          }
          if (inner === "/" && isRegexAllowedAfter(exprToken)) {
            const skipped = skipRegexLiteral(source, idx, curLine);
            idx = skipped.nextIdx;
            curLine = skipped.nextLine;
            exprToken = "/";
            continue;
          }
          if (inner === "'" || inner === '"') {
            const quoted = readQuotedString(source, idx, inner, curLine);
            literals.push(quoted.literal);
            idx = quoted.nextIdx;
            curLine = quoted.nextLine;
            exprToken = inner;
            continue;
          }
          if (inner === "`") {
            const nested = scanTemplate(idx, curLine);
            idx = nested.nextIdx;
            curLine = nested.nextLine;
            exprToken = "`";
            continue;
          }
          if (inner === "{") {
            depth += 1;
            exprToken = "{";
            idx += 1;
            continue;
          }
          if (inner === "}") {
            depth -= 1;
            exprToken = "}";
            idx += 1;
            continue;
          }
          if (/[a-zA-Z_$]/.test(inner)) {
            let end = idx + 1;
            while (end < source.length && /[a-zA-Z0-9_$]/.test(source[end])) {
              end += 1;
            }
            exprToken = source.slice(idx, end);
            idx = end;
            continue;
          }
          exprToken = inner;
          idx += 1;
        }
        continue;
      }

      chars.push(ch);
      sourceLines.push(curLine);
      if (ch === "\n") {
        curLine += 1;
      }
      idx += 1;
    }

    literals.push({ text: chars.join(""), sourceLines });
    return { nextIdx: idx, nextLine: curLine };
  };

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === "\n") {
      line += 1;
      i += 1;
      continue;
    }

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < source.length && source[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") line += 1;
        i += 1;
      }
      if (i < source.length) i += 2;
      continue;
    }

    // Regex literal
    if (ch === "/" && isRegexAllowedAfter(lastToken)) {
      const skipped = skipRegexLiteral(source, i, line);
      i = skipped.nextIdx;
      line = skipped.nextLine;
      lastToken = "/";
      continue;
    }

    // Single or double quoted TS string literal
    if (ch === "'" || ch === '"') {
      const quoted = readQuotedString(source, i, ch, line);
      literals.push(quoted.literal);
      i = quoted.nextIdx;
      line = quoted.nextLine;
      lastToken = ch;
      continue;
    }

    // Template literal
    if (ch === "`") {
      const tpl = scanTemplate(i, line);
      i = tpl.nextIdx;
      line = tpl.nextLine;
      lastToken = "`";
      continue;
    }

    // Identifier / keyword token
    if (/[a-zA-Z_$]/.test(ch)) {
      let end = i + 1;
      while (end < source.length && /[a-zA-Z0-9_$]/.test(source[end])) {
        end += 1;
      }
      lastToken = source.slice(i, end);
      i = end;
      continue;
    }

    lastToken = ch;
    i += 1;
  }

  return literals;
}

function looksLikeSql(text: string): boolean {
  return SQL_STATEMENT_HINT.test(text) || SQL_OPERATOR_HINT.test(text);
}

/**
 * Audit a TypeScript DB module (`src/lib/db/*.ts`) for SQL-bearing string/template
 * literals that contain forbidden SQLite-only syntax.
 */
export function auditTypeScriptDbPortability(
  source: string,
  file = "<module>.ts",
): PortabilityViolation[] {
  const literals = scanTypeScriptLiterals(source);
  const violations: PortabilityViolation[] = [];

  for (const literal of literals) {
    if (!looksLikeSql(literal.text)) {
      continue;
    }
    for (const violation of findSqlViolations(literal.text)) {
      violations.push({
        file,
        line: literal.sourceLines[violation.index] ?? 1,
        rule: violation.rule,
        excerpt: violation.excerpt,
      });
    }
  }

  return violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}

/**
 * Throw an Error if any ANSI-SQL portability violations are detected.
 */
export function assertPortableSql(sql: string, file = "<sql>"): void {
  const violations = auditSqlPortability(sql, file);
  if (violations.length === 0) {
    return;
  }
  const summary = violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.excerpt}`).join("\n");
  throw new Error(`Non-portable SQLite-specific syntax detected:\n${summary}`);
}
