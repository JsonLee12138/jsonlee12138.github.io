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
  { rule: "INSERT_OR_REPLACE", pattern: /\bINSERT\s+OR\s+REPLACE\b/gi },
];

const SQL_STATEMENT_HINT =
  /\b(?:SELECT\b[\s\S]*?\bFROM|INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE\b[\s\S]*?\bSET|DELETE\s+FROM|REPLACE\s+INTO|(?:CREATE|ALTER|DROP)\s+(?:TABLE|INDEX|VIEW|TRIGGER)|PRAGMA\s+[a-z_]|WHERE|ORDER\s+BY|GROUP\s+BY|HAVING|INNER\s+JOIN|LEFT\s+JOIN|ON\s+CONFLICT|PRIMARY\s+KEY)\b/i;

const SQL_OPERATOR_HINT = /\b(?:GLOB|MATCH)\s+(?:\?|:[a-z_][a-z0-9_]*|\$\d+|')/i;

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

/**
 * Audit a raw SQL string (e.g., a migration file) for forbidden SQLite-only syntax.
 */
export function auditSqlPortability(sql: string, file = "<sql>"): PortabilityViolation[] {
  const sanitized = stripSqlCommentsAndLiterals(sql);
  const violations: PortabilityViolation[] = [];

  for (const { rule, pattern } of FORBIDDEN_SQL_RULES) {
    const regex = new RegExp(pattern.source, pattern.flags);
    let match: RegExpExecArray | null = regex.exec(sanitized);
    while (match !== null) {
      violations.push({
        file,
        line: lineNumberAt(sql, match.index),
        rule,
        excerpt: lineExcerpt(sql, match.index),
      });
      match = regex.exec(sanitized);
    }
  }

  return violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}

interface ExtractedLiteral {
  text: string;
  startLine: number;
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

function readQuotedString(
  source: string,
  startIdx: number,
  quote: "'" | '"',
): { text: string; nextIdx: number } {
  let i = startIdx + 1;
  const parts: string[] = [];

  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\") {
      parts.push(source.slice(i, i + 2));
      i += 2;
      continue;
    }
    if (ch === quote) {
      return { text: parts.join(""), nextIdx: i + 1 };
    }
    parts.push(ch);
    i += 1;
  }

  return { text: parts.join(""), nextIdx: i };
}

function scanTypeScriptLiterals(source: string): ExtractedLiteral[] {
  const literals: ExtractedLiteral[] = [];
  let i = 0;
  let line = 1;
  let lastToken = "";

  const scanTemplate = (startIdx: number, startLine: number): number => {
    let idx = startIdx + 1;
    let curLine = startLine;
    const chunks: string[] = [];

    while (idx < source.length) {
      const ch = source[idx];
      if (ch === "\\") {
        const escaped = source.slice(idx, idx + 2);
        chunks.push(escaped);
        if (escaped.includes("\n")) {
          curLine += 1;
        }
        idx += 2;
        continue;
      }
      if (ch === "`") {
        literals.push({ text: chunks.join(""), startLine });
        line = curLine;
        return idx + 1;
      }
      if (ch === "$" && source[idx + 1] === "{") {
        chunks.push(" ? ");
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
            idx += 2;
            continue;
          }
          if (inner === "'" || inner === '"') {
            const nestedStartLine = curLine;
            const quoted = readQuotedString(source, idx, inner);
            for (const c of quoted.text) {
              if (c === "\n") curLine += 1;
            }
            literals.push({ text: quoted.text, startLine: nestedStartLine });
            idx = quoted.nextIdx;
            exprToken = '"';
            continue;
          }
          if (inner === "`") {
            idx = scanTemplate(idx, curLine);
            curLine = line;
            exprToken = "`";
            continue;
          }
          if (inner === "{") {
            depth += 1;
            exprToken = "{";
          } else if (inner === "}") {
            depth -= 1;
            exprToken = "}";
          } else if (!/\s/.test(inner)) {
            exprToken = inner;
          }
          idx += 1;
        }
        void exprToken;
        continue;
      }
      if (ch === "\n") {
        curLine += 1;
      }
      chunks.push(ch);
      idx += 1;
    }

    literals.push({ text: chunks.join(""), startLine });
    line = curLine;
    return idx;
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
      i += 2;
      continue;
    }

    // Regex literal
    if (ch === "/" && isRegexAllowedAfter(lastToken)) {
      i += 1;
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
      lastToken = "/";
      continue;
    }

    // Single or double quoted TS string literal
    if (ch === "'" || ch === '"') {
      const startLine = line;
      const quoted = readQuotedString(source, i, ch);
      for (const c of quoted.text) {
        if (c === "\n") line += 1;
      }
      literals.push({ text: quoted.text, startLine });
      i = quoted.nextIdx;
      lastToken = ch;
      continue;
    }

    // Template literal
    if (ch === "`") {
      i = scanTemplate(i, line);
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
    for (const violation of auditSqlPortability(literal.text, file)) {
      violations.push({
        file: violation.file,
        line: literal.startLine + violation.line - 1,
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
