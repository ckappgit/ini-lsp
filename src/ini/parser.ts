import type {
  IniComment,
  IniDiagnostic,
  IniDocument,
  IniParseOptions,
  IniProperty,
  IniSection,
  OffsetRange,
} from "./types";

function isHorizontalWhitespace(character: string | undefined): boolean {
  return character === " " || character === "\t" || character === "\f" || character === "\v";
}

function skipWhitespace(text: string, start: number, end: number): number {
  let index = start;
  while (index < end && isHorizontalWhitespace(text[index])) {
    index += 1;
  }
  return index;
}

function trimEnd(text: string, start: number, end: number): number {
  let index = end;
  while (index > start && isHorizontalWhitespace(text[index - 1])) {
    index -= 1;
  }
  return index;
}

function issue(
  issues: IniDiagnostic[],
  code: string,
  message: string,
  range: OffsetRange,
): void {
  issues.push({ code, message, range, severity: "error" });
}

function findInlineComment(text: string, start: number, end: number): number {
  for (let index = start; index < end; index += 1) {
    const character = text[index];
    if (
      (character === ";" || character === "#") &&
      index > start &&
      isHorizontalWhitespace(text[index - 1])
    ) {
      return index;
    }
  }
  return end;
}

interface Line {
  readonly number: number;
  readonly start: number;
  readonly contentStart: number;
  readonly contentEnd: number;
  readonly end: number;
}

function readLine(text: string, start: number, number: number): Line {
  let contentEnd = start;
  while (contentEnd < text.length && text[contentEnd] !== "\r" && text[contentEnd] !== "\n") {
    contentEnd += 1;
  }

  let end = contentEnd;
  if (text[end] === "\r" && text[end + 1] === "\n") {
    end += 2;
  } else if (text[end] === "\r" || text[end] === "\n") {
    end += 1;
  }

  return {
    number,
    start,
    contentStart: start === 0 && text[0] === "\uFEFF" ? 1 : start,
    contentEnd,
    end,
  };
}

export function parseIni(text: string, options: IniParseOptions): IniDocument {
  const sections: IniSection[] = [];
  const properties: IniProperty[] = [];
  const globalProperties: IniProperty[] = [];
  const comments: IniComment[] = [];
  const issues: IniDiagnostic[] = [];
  let currentSection: IniSection | null = null;

  let offset = 0;
  let lineNumber = 0;
  while (offset < text.length) {
    const line = readLine(text, offset, lineNumber);
    const start = skipWhitespace(text, line.contentStart, line.contentEnd);
    const end = trimEnd(text, start, line.contentEnd);
    const fullRange = { start: line.start, end: line.contentEnd };

    if (start < end) {
      const first = text[start];
      if (first === ";" || first === "#") {
        comments.push({
          kind: "comment",
          line: line.number,
          inline: false,
          range: fullRange,
          contentRange: { start, end: line.contentEnd },
        });
      } else if (first === "[") {
        let close = start + 1;
        while (close < line.contentEnd && text[close] !== "]") {
          close += 1;
        }
        if (close === line.contentEnd) {
          issue(
            issues,
            "unterminated-section",
            "Section header is missing a closing bracket.",
            { start, end },
          );
        } else {
          const nameStart = skipWhitespace(text, start + 1, close);
          const nameEnd = trimEnd(text, nameStart, close);
          const name = text.slice(nameStart, nameEnd);
          const nameRange = { start: nameStart, end: nameEnd };

          if (nameStart === nameEnd) {
            issue(issues, "empty-section-name", "Section name cannot be empty.", {
              start: start + 1,
              end: close,
            });
          }

          const trailingStart = skipWhitespace(text, close + 1, end);
          if (trailingStart < end) {
            const trailingCharacter = text[trailingStart];
            const isComment =
              options.allowInlineComments &&
              (trailingCharacter === ";" || trailingCharacter === "#");
            if (!isComment) {
              issue(
                issues,
                "unexpected-trailing-content",
                "Unexpected content after section header.",
                { start: trailingStart, end },
              );
            } else {
              comments.push({
                kind: "comment",
                line: line.number,
                inline: true,
                range: fullRange,
                contentRange: { start: trailingStart, end: line.contentEnd },
              });
            }
          }

          const section: IniSection = {
            kind: "section",
            line: line.number,
            name,
            range: fullRange,
            nameRange,
            properties: [],
          };
          sections.push(section);
          currentSection = section;
        }
      } else {
        let separator = -1;
        for (let index = start; index < end; index += 1) {
          const character = text[index];
          if (character === "=" || (character === ":" && options.allowColonSeparator)) {
            separator = index;
            break;
          }
        }

        if (separator === -1) {
          issue(
            issues,
            "missing-separator",
            options.allowColonSeparator
              ? "Expected a key followed by '=' or ':'."
              : "Expected a key followed by '='.",
            { start, end },
          );
        } else {
          const keyStart = start;
          const keyEnd = trimEnd(text, keyStart, separator);
          if (keyStart === keyEnd) {
            issue(issues, "empty-key", "Property key cannot be empty.", {
              start: keyStart,
              end: Math.max(keyStart, separator),
            });
          } else {
            const valueContentEnd = options.allowInlineComments
              ? findInlineComment(text, separator + 1, line.contentEnd)
              : line.contentEnd;
            const valueStart = skipWhitespace(text, separator + 1, valueContentEnd);
            const valueEnd = trimEnd(text, valueStart, valueContentEnd);
            const property: IniProperty = {
              kind: "property",
              line: line.number,
              key: text.slice(keyStart, keyEnd),
              value: text.slice(valueStart, valueEnd),
              rawValue: text.slice(separator + 1, valueContentEnd),
              range: fullRange,
              keyRange: { start: keyStart, end: keyEnd },
              separatorRange: { start: separator, end: separator + 1 },
              valueRange: { start: valueStart, end: valueEnd },
              section: currentSection,
            };
            properties.push(property);
            if (currentSection === null) {
              globalProperties.push(property);
            } else {
              currentSection.properties.push(property);
            }
            if (valueContentEnd < line.contentEnd) {
              comments.push({
                kind: "comment",
                line: line.number,
                inline: true,
                range: fullRange,
                contentRange: { start: valueContentEnd, end: line.contentEnd },
              });
            }
          }
        }
      }
    }

    offset = line.end;
    lineNumber += 1;
  }

  return { text, sections, properties, globalProperties, comments, issues };
}
